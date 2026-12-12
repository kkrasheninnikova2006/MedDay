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
export const DEMO2_LOGIN = 'demo2';
export const DEMO2_PASSWORD = 'medday2';
/** Имитация длительности запроса: сеть не используется. */
export const AUTH_DELAY_MS = 400;

/** Канонические идентификаторы фиксированных демо-аккаунтов. */
export const ACCOUNT_DEMO_ID: UUID = 'acc-demo';
export const ACCOUNT_DEMO2_ID: UUID = 'acc-demo-2';

export interface FixedAccountSpec {
  accountId: UUID;
  login: string;
  password: string;
  title: string;
}

/** Единственный источник истины о фиксированных аккаунтах. */
export const FIXED_ACCOUNTS: readonly FixedAccountSpec[] = [
  { accountId: ACCOUNT_DEMO_ID, login: DEMO_LOGIN, password: DEMO_PASSWORD, title: 'Демо-аккаунт' },
  { accountId: ACCOUNT_DEMO2_ID, login: DEMO2_LOGIN, password: DEMO2_PASSWORD, title: 'Второй демо-аккаунт' },
];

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

export type AuthProblem = 'corrupted' | 'unreadable';

export interface AuthLoadResult {
  state: AuthState;
  /** Данные входа были повреждены и не могут быть использованы как есть. */
  repaired: boolean;
  /** Исходная строка AUTH_KEY без изменений; null, если ключа не было. */
  raw: string | null;
  problem: AuthProblem | null;
  blocked: boolean;
}

export type AuthSaveStatus = 'saved' | 'storage-unavailable' | 'verification-failed' | 'restore-failed';

export interface AuthSaveResult extends SaveResult {
  status: AuthSaveStatus;
  /** true — запись не подтверждена и предыдущее значение восстановить не удалось. */
  blocked: boolean;
}

export type AuthRepairPhase = 'read' | 'backup-write' | 'backup-verify' | 'clear' | 'clear-verify';

export type AuthRepairResult =
  | { ok: true; backupKey: string | null }
  | { ok: false; phase: AuthRepairPhase; message: string };

export type AuthConflictCode =
  | 'auth-blocked'
  | 'duplicate-account-id'
  | 'reserved-account-id'
  | 'unverified-credentials';

export interface AuthConflict {
  code: AuthConflictCode;
  message: string;
  accountIds: UUID[];
}

export type ReconcileResult =
  | {
      status: 'ok';
      state: AuthState;
      changed: boolean;
      rebound: Array<{ from: UUID; to: UUID }>;
      removed: UUID[];
    }
  | { status: 'conflict'; conflict: AuthConflict };

const AUTH_VERIFY_FAILED_MESSAGE =
  'Не удалось подтвердить запись данных входа: сохранённое значение не совпало. Изменения не применены.';
const AUTH_RESTORE_FAILED_MESSAGE =
  'Не удалось подтвердить запись данных входа и восстановить предыдущее значение. Авторизация заблокирована.';

/** Блокировка текущей сессии: включается, когда надёжное состояние восстановить нельзя. */
let authBlocked = false;

export function isAuthBlocked(): boolean {
  return authBlocked;
}

/** Снимает блокировку после ручного устранения причины (например, после успешного ремонта). */
export function clearAuthBlock(): void {
  authBlocked = false;
}

function blockAuth(): void {
  authBlocked = true;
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

function createFixedAccount(spec: FixedAccountSpec, now: Date = new Date()): AuthAccount {
  const salt = randomSalt();
  return {
    id: spec.accountId,
    login: spec.login,
    title: spec.title,
    passwordSalt: salt,
    passwordHash: hashPassword(salt, spec.password),
    createdAt: now.toISOString(),
  };
}

/** Канонический демо-аккаунт `acc-demo` для нового состояния. */
export function createDemoAccount(now: Date = new Date()): AuthAccount {
  return createFixedAccount(FIXED_ACCOUNTS[0], now);
}

export function emptyAuthState(): AuthState {
  return {
    schemaVersion: 1,
    accounts: FIXED_ACCOUNTS.map((spec) => createFixedAccount(spec)),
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

function parseAuthState(raw: string): AuthState | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isAuthState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function hasValidPassword(account: AuthAccount, password: string): boolean {
  return hashPassword(account.passwordSalt, password) === account.passwordHash;
}

function compareAccounts(first: AuthAccount, second: AuthAccount): number {
  if (first.createdAt !== second.createdAt) return first.createdAt < second.createdAt ? -1 : 1;
  if (first.id === second.id) return 0;
  return first.id < second.id ? -1 : 1;
}

function conflict(code: AuthConflictCode, message: string, accountIds: UUID[]): ReconcileResult {
  return { status: 'conflict', conflict: { code, message, accountIds } };
}

interface GroupResolution {
  account: AuthAccount;
  rebound: Array<{ from: UUID; to: UUID }>;
  removed: UUID[];
}

function resolveGroup(records: AuthAccount[], spec: FixedAccountSpec, now: Date): GroupResolution {
  if (records.length === 0) {
    return { account: createFixedAccount(spec, now), rebound: [], removed: [] };
  }

  // Порядок массива не важен: канонический — либо запись с целевым id,
  // либо детерминированно самая старая (при равенстве — меньший id).
  const canonical = records.find((account) => account.id === spec.accountId) ?? records[0];
  const account = canonical.id === spec.accountId ? canonical : { ...canonical, id: spec.accountId };
  const removed = records.filter((item) => item !== canonical).map((item) => item.id);
  const rebound =
    canonical.id === spec.accountId ? [] : [{ from: canonical.id, to: spec.accountId }];

  return { account, rebound, removed };
}

/**
 * Приводит состояние входа к двум фиксированным аккаунтам.
 *
 * До любых изменений проверяются пароли ВСЕХ записей с данным логином.
 * Правила:
 * - `demo`/`medday` → `acc-demo`, `demo2`/`medday2` → `acc-demo-2`;
 * - старый случайный id переносится на канонический, credentials, title,
 *   createdAt и signedInAt сохраняются;
 * - лишние эквивалентные дубликаты удаляются детерминированно;
 * - неоднозначность (неподтверждённые credentials, занятый канонический id,
 *   дублирующийся id) — блокирующий конфликт без изменений.
 */
export function reconcileAuthState(state: AuthState, now: Date = new Date()): ReconcileResult {
  if (authBlocked) {
    return conflict('auth-blocked', 'Авторизация заблокирована: состояние входа не может быть изменено.', []);
  }

  const seenIds = new Set<UUID>();
  for (const account of state.accounts) {
    if (seenIds.has(account.id)) {
      return conflict(
        'duplicate-account-id',
        `Идентификатор ${account.id} встречается более одного раза.`,
        [account.id],
      );
    }
    seenIds.add(account.id);
  }

  for (const account of state.accounts) {
    if (account.id === ACCOUNT_DEMO_ID && account.login !== DEMO_LOGIN) {
      return conflict(
        'reserved-account-id',
        `Идентификатор ${ACCOUNT_DEMO_ID} занят записью с логином «${account.login}».`,
        [account.id],
      );
    }
    if (account.id === ACCOUNT_DEMO2_ID && account.login !== DEMO2_LOGIN) {
      return conflict(
        'reserved-account-id',
        `Идентификатор ${ACCOUNT_DEMO2_ID} занят записью с логином «${account.login}».`,
        [account.id],
      );
    }
  }

  const demoRecords = state.accounts
    .filter((account) => account.login === DEMO_LOGIN)
    .sort(compareAccounts);
  const demo2Records = state.accounts
    .filter((account) => account.login === DEMO2_LOGIN)
    .sort(compareAccounts);

  // Проверка всех записей до любых мутаций: смесь подтверждённых и
  // неподтверждённых credentials — неоднозначность.
  const invalidDemo = demoRecords.filter((account) => !hasValidPassword(account, DEMO_PASSWORD));
  if (invalidDemo.length > 0) {
    return conflict(
      'unverified-credentials',
      'Не удалось подтвердить пароль одной или нескольких записей demo.',
      invalidDemo.map((account) => account.id),
    );
  }

  const invalidDemo2 = demo2Records.filter((account) => !hasValidPassword(account, DEMO2_PASSWORD));
  if (invalidDemo2.length > 0) {
    return conflict(
      'unverified-credentials',
      'Не удалось подтвердить пароль одной или нескольких записей demo2.',
      invalidDemo2.map((account) => account.id),
    );
  }

  const demoResolution = resolveGroup(demoRecords, FIXED_ACCOUNTS[0], now);
  const demo2Resolution = resolveGroup(demo2Records, FIXED_ACCOUNTS[1], now);

  const demoIds = new Set(demoRecords.map((account) => account.id));
  const demo2Ids = new Set(demo2Records.map((account) => account.id));
  const keptIds = new Set(state.accounts.map((account) => account.id));

  let session = state.session;
  if (session !== null) {
    const currentId = session.accountId;
    if (demoIds.has(currentId) || currentId === ACCOUNT_DEMO_ID) {
      session = { ...session, accountId: ACCOUNT_DEMO_ID };
    } else if (demo2Ids.has(currentId) || currentId === ACCOUNT_DEMO2_ID) {
      session = { ...session, accountId: ACCOUNT_DEMO2_ID };
    } else if (!keptIds.has(currentId)) {
      session = null;
    }
  }

  const others = state.accounts.filter(
    (account) => account.login !== DEMO_LOGIN && account.login !== DEMO2_LOGIN,
  );
  const accounts = [demoResolution.account, demo2Resolution.account, ...others].sort((first, second) => {
    if (first.id === second.id) return 0;
    return first.id < second.id ? -1 : 1;
  });

  const nextState: AuthState = { ...state, schemaVersion: 1, accounts, session };
  const changed = JSON.stringify(nextState) !== JSON.stringify(state);

  return {
    status: 'ok',
    state: nextState,
    changed,
    rebound: [...demoResolution.rebound, ...demo2Resolution.rebound],
    removed: [...demoResolution.removed, ...demo2Resolution.removed],
  };
}

/**
 * Читает состояние входа. Функция ничего не пишет: повреждённый ключ
 * возвращается как есть вместе с `problem` и исходной строкой, а решение
 * о резервной копии и очистке принимает `repairCorruptedAuth`.
 */
export function loadAuth(): AuthLoadResult {
  const storage = getStorage();
  if (!storage) {
    return {
      state: emptyAuthState(),
      repaired: false,
      raw: null,
      problem: 'unreadable',
      blocked: authBlocked,
    };
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(AUTH_KEY);
  } catch {
    return {
      state: emptyAuthState(),
      repaired: false,
      raw: null,
      problem: 'unreadable',
      blocked: authBlocked,
    };
  }

  if (raw === null) {
    return {
      state: emptyAuthState(),
      repaired: false,
      raw: null,
      problem: null,
      blocked: authBlocked,
    };
  }

  const parsed = parseAuthState(raw);
  if (parsed === null) {
    return {
      state: emptyAuthState(),
      repaired: true,
      raw,
      problem: 'corrupted',
      blocked: authBlocked,
    };
  }

  return { state: parsed, repaired: false, raw, problem: null, blocked: authBlocked };
}

function findFreeBackupKey(storage: Storage): string | null {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = `${AUTH_KEY}:corrupt:${Date.now()}-${attempt}`;
    try {
      if (storage.getItem(candidate) === null) return candidate;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Ремонт повреждённого AUTH_KEY.
 *
 * Порядок строгий: уникальная резервная копия исходной строки → обратное
 * чтение и точное сравнение → только затем удаление активного ключа.
 * При любой ошибке активный ключ остаётся нетронутым, а авторизация
 * блокируется. Корректный ключ не ремонтируется.
 */
export function repairCorruptedAuth(): AuthRepairResult {
  const storage = getStorage();
  if (!storage) {
    blockAuth();
    return { ok: false, phase: 'read', message: 'Локальное хранилище недоступно' };
  }

  let raw: string | null = null;
  try {
    raw = storage.getItem(AUTH_KEY);
  } catch {
    blockAuth();
    return { ok: false, phase: 'read', message: 'Не удалось прочитать ключ авторизации' };
  }

  if (raw === null) return { ok: true, backupKey: null };
  if (parseAuthState(raw) !== null) return { ok: true, backupKey: null };

  const backupKey = findFreeBackupKey(storage);
  if (backupKey === null) {
    blockAuth();
    return { ok: false, phase: 'backup-write', message: 'Не удалось подобрать ключ для резервной копии' };
  }

  try {
    storage.setItem(backupKey, raw);
  } catch {
    blockAuth();
    return { ok: false, phase: 'backup-write', message: 'Не удалось записать резервную копию' };
  }

  let backup: string | null = null;
  try {
    backup = storage.getItem(backupKey);
  } catch {
    blockAuth();
    return { ok: false, phase: 'backup-verify', message: 'Не удалось перечитать резервную копию' };
  }
  if (backup !== raw) {
    blockAuth();
    return { ok: false, phase: 'backup-verify', message: 'Резервная копия не совпала с исходной строкой' };
  }

  try {
    storage.removeItem(AUTH_KEY);
  } catch {
    blockAuth();
    return { ok: false, phase: 'clear', message: 'Не удалось очистить повреждённый ключ авторизации' };
  }

  let afterClear: string | null = null;
  try {
    afterClear = storage.getItem(AUTH_KEY);
  } catch {
    blockAuth();
    return { ok: false, phase: 'clear-verify', message: 'Не удалось проверить очистку ключа авторизации' };
  }
  if (afterClear !== null) {
    blockAuth();
    return { ok: false, phase: 'clear-verify', message: 'Повреждённый ключ авторизации не был очищен' };
  }

  clearAuthBlock();
  return { ok: true, backupKey };
}

function restoreAuthRaw(storage: Storage, raw: string | null): boolean {
  try {
    if (raw === null) storage.removeItem(AUTH_KEY);
    else storage.setItem(AUTH_KEY, raw);
    return storage.getItem(AUTH_KEY) === raw;
  } catch {
    return false;
  }
}

/**
 * Сохраняет состояние входа и подтверждает запись обратным чтением.
 * При несовпадении пытается восстановить исходную строку; если и это
 * не удалось — блокирует авторизацию.
 */
export function saveAuth(state: AuthState): AuthSaveResult {
  const storage = getStorage();
  if (!storage) {
    return {
      ok: false,
      status: 'storage-unavailable',
      blocked: false,
      message: STORAGE_UNAVAILABLE_MESSAGE,
    };
  }

  let previous: string | null = null;
  try {
    previous = storage.getItem(AUTH_KEY);
  } catch {
    return {
      ok: false,
      status: 'storage-unavailable',
      blocked: false,
      message: STORAGE_UNAVAILABLE_MESSAGE,
    };
  }

  const next = JSON.stringify(state);

  try {
    storage.setItem(AUTH_KEY, next);
  } catch {
    return {
      ok: false,
      status: 'storage-unavailable',
      blocked: false,
      message: STORAGE_UNAVAILABLE_MESSAGE,
    };
  }

  let written: string | null = null;
  try {
    written = storage.getItem(AUTH_KEY);
  } catch {
    written = null;
  }

  if (written === next) return { ok: true, status: 'saved', blocked: false };

  if (restoreAuthRaw(storage, previous)) {
    return { ok: false, status: 'verification-failed', blocked: false, message: AUTH_VERIFY_FAILED_MESSAGE };
  }

  blockAuth();
  return { ok: false, status: 'restore-failed', blocked: true, message: AUTH_RESTORE_FAILED_MESSAGE };
}

/**
 * Проверка реквизитов без зависимости от порядка массива.
 * Если среди записей с логином есть неподтверждённые или несколько
 * равнозначных — результат неоднозначен и вход отклоняется.
 */
export function verifyCredentials(state: AuthState, login: string, password: string): AuthAccount | null {
  if (authBlocked) return null;

  const normalized = login.trim().toLowerCase();
  const candidates = state.accounts.filter((item) => item.login === normalized);
  if (candidates.length === 0) return null;

  const valid = candidates.filter(
    (item) => hashPassword(item.passwordSalt, password) === item.passwordHash,
  );
  if (valid.length !== candidates.length) return null;

  if (valid.length > 1) {
    const canonicalId =
      normalized === DEMO_LOGIN ? ACCOUNT_DEMO_ID : normalized === DEMO2_LOGIN ? ACCOUNT_DEMO2_ID : null;
    return canonicalId === null ? null : valid.find((item) => item.id === canonicalId) ?? null;
  }

  return valid[0] ?? null;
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
