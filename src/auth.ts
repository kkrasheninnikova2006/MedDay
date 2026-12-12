import type { UUID } from './types';
import { STORAGE_UNAVAILABLE_MESSAGE } from './storage';
import type { SaveResult } from './storage';

/**
 * Демонстрационный вход.
 *
 * Это не система безопасности: логин и пароль проверяются локально, никакие
 * данные никуда не отправляются. Хеш ниже — не криптография, а только способ
 * не держать пароль в localStorage открытым текстом. Любой, у кого есть доступ
 * к браузеру, может прочитать и хранилище, и код приложения.
 */
export const AUTH_KEY = 'medday:v1:auth';

export const DEMO_LOGIN = 'demo';
export const DEMO_PASSWORD = 'medday';
/** Имитация длительности запроса: сеть не используется. */
export const AUTH_DELAY_MS = 400;

export interface AuthAccount {
  id: UUID;
  login: string;
  title: string;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

export interface AuthSession {
  accountId: UUID;
  signedInAt: string;
}

export interface AuthState {
  schemaVersion: 1;
  accounts: AuthAccount[];
  session: AuthSession | null;
  /** Последний успешный логин — подставляется в форму, пароль не запоминается. */
  lastLogin: string | null;
}

export interface AuthLoadResult {
  state: AuthState;
  /** Данные входа были повреждены и пересозданы; ключи с данными не тронуты. */
  repaired: boolean;
}

function randomSalt(): string {
  const source =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : Math.random().toString(36);
  return source.replace(/-/g, '').slice(0, 16);
}

/**
 * Не криптографический хеш (FNV-1a, два прохода по строке «соль:пароль»).
 * Задача — не хранить пароль открытым текстом. Защитой от подбора не является
 * и не заявляется.
 */
export function hashPassword(salt: string, password: string): string {
  const input = `${salt}:${password}`;
  let hash = 0x811c9dc5;
  for (let round = 0; round < 2; round += 1) {
    for (let index = 0; index < input.length; index += 1) {
      hash ^= input.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
  }
  return hash.toString(16).padStart(8, '0');
}

export function createDemoAccount(now: Date = new Date()): AuthAccount {
  const salt = randomSalt();
  return {
    id: `acc-${salt}`,
    login: DEMO_LOGIN,
    title: 'Демо-аккаунт',
    passwordSalt: salt,
    passwordHash: hashPassword(salt, DEMO_PASSWORD),
    createdAt: now.toISOString(),
  };
}

export function emptyAuthState(): AuthState {
  return {
    schemaVersion: 1,
    accounts: [createDemoAccount()],
    session: null,
    lastLogin: null,
  };
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isAccount(value: unknown): value is AuthAccount {
  if (typeof value !== 'object' || value === null) return false;
  const account = value as Partial<AuthAccount>;
  return (
    typeof account.id === 'string' &&
    typeof account.login === 'string' &&
    typeof account.passwordSalt === 'string' &&
    typeof account.passwordHash === 'string'
  );
}

function isAuthState(value: unknown): value is AuthState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Partial<AuthState>;
  return (
    state.schemaVersion === 1 &&
    Array.isArray(state.accounts) &&
    state.accounts.every(isAccount) &&
    (state.session === null ||
      (typeof state.session === 'object' &&
        typeof (state.session as AuthSession).accountId === 'string')) &&
    (state.lastLogin === null || typeof state.lastLogin === 'string')
  );
}

/** Убирает ссылку на несуществующий аккаунт и гарантирует наличие демо-учётки. */
function normalizeAuthState(state: AuthState): AuthState {
  const accounts = state.accounts.length > 0 ? state.accounts : [createDemoAccount()];
  const hasDemo = accounts.some((account) => account.login === DEMO_LOGIN);
  const withDemo = hasDemo ? accounts : [...accounts, createDemoAccount()];
  const session =
    state.session && withDemo.some((account) => account.id === state.session?.accountId)
      ? state.session
      : null;
  return { ...state, accounts: withDemo, session };
}

/**
 * Читает состояние входа. Повреждённый ключ авторизации не роняет приложение и
 * не затрагивает ключи с профилями, препаратами и отметками.
 */
export function loadAuth(): AuthLoadResult {
  const storage = getStorage();
  if (!storage) return { state: emptyAuthState(), repaired: false };

  let raw: string | null = null;
  try {
    raw = storage.getItem(AUTH_KEY);
  } catch {
    return { state: emptyAuthState(), repaired: true };
  }
  if (raw === null) return { state: emptyAuthState(), repaired: false };

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isAuthState(parsed)) return { state: emptyAuthState(), repaired: true };
    return { state: normalizeAuthState(parsed), repaired: false };
  } catch {
    return { state: emptyAuthState(), repaired: true };
  }
}

export function saveAuth(state: AuthState): SaveResult {
  const storage = getStorage();
  if (!storage) return { ok: false, message: STORAGE_UNAVAILABLE_MESSAGE };
  try {
    storage.setItem(AUTH_KEY, JSON.stringify(state));
    return { ok: true };
  } catch {
    return { ok: false, message: STORAGE_UNAVAILABLE_MESSAGE };
  }
}

/** Проверка демо-реквизитов. Вход и пароль сравниваются с локальной записью. */
export function verifyCredentials(state: AuthState, login: string, password: string): AuthAccount | null {
  const normalized = login.trim().toLowerCase();
  const account = state.accounts.find((item) => item.login === normalized);
  if (!account) return null;
  return hashPassword(account.passwordSalt, password) === account.passwordHash ? account : null;
}

export function signIn(state: AuthState, account: AuthAccount, login: string, now: Date = new Date()): AuthState {
  return {
    ...state,
    session: { accountId: account.id, signedInAt: now.toISOString() },
    lastLogin: login.trim().toLowerCase(),
  };
}

/** Выход стирает только сессию: профили, препараты и отметки остаются на месте. */
export function signOut(state: AuthState): AuthState {
  return { ...state, session: null };
}
