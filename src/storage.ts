import type {
  AppState,
  DoseRecord,
  Medication,
  Meta,
  Profile,
  ProfileOrderEntry,
  QuarantinedProfile,
  Settings,
  UUID,
} from './types';

const LEGACY_PREFIX = 'medday:v1:';
const ACCOUNT_PREFIX = 'medday:v2:';

/**
 * Ключи данных до появления аккаунтов. Используются только как источник
 * миграции: приложение их не читает и не изменяет.
 */
export const LEGACY_STORAGE_KEYS = {
  meta: `${LEGACY_PREFIX}meta`,
  profiles: `${LEGACY_PREFIX}profiles`,
  medications: `${LEGACY_PREFIX}medications`,
  records: `${LEGACY_PREFIX}records`,
  settings: `${LEGACY_PREFIX}settings`,
} as const;

/**
 * @deprecated Временный алиас legacy-ключей для совместимости импортов в тестах.
 * Рабочий код обязан использовать `accountStorageKeys(accountId)`.
 */
export const STORAGE_KEYS = LEGACY_STORAGE_KEYS;

/** Сущности, которые хранятся отдельно для каждого аккаунта. */
export const STORAGE_FIELDS = ['meta', 'profiles', 'medications', 'records', 'settings'] as const;

export type StorageField = (typeof STORAGE_FIELDS)[number];

export type AccountStorageKeys = Record<StorageField, string>;

/**
 * Временное значение по умолчанию для этапа 1: App.tsx ещё не передаёт
 * идентификатор аккаунта. На этапе 2 параметр станет обязательным.
 */
export const DEFAULT_ACCOUNT_ID: UUID = 'acc-demo';

/**
 * Ключи данных аккаунта в изолированном пространстве `medday:v2:<accountId>:*`.
 * Пустой идентификатор запрещён: иначе можно случайно попасть в чужое или
 * общее пространство имён.
 */
export function accountStorageKeys(accountId: UUID): AccountStorageKeys {
  if (typeof accountId !== 'string' || accountId.trim().length === 0) {
    throw new Error('accountStorageKeys: идентификатор аккаунта должен быть непустой строкой');
  }

  const prefix = `${ACCOUNT_PREFIX}${accountId}:`;
  return {
    meta: `${prefix}meta`,
    profiles: `${prefix}profiles`,
    medications: `${prefix}medications`,
    records: `${prefix}records`,
    settings: `${prefix}settings`,
  };
}

export const STORAGE_UNAVAILABLE_MESSAGE =
  'Не удалось сохранить данные в браузере: локальное хранилище недоступно или переполнено. Уже сохранённые данные не изменены.';

export function newId(): UUID {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function emptyState(): AppState {
  const now = new Date().toISOString();
  return {
    profiles: [],
    quarantinedProfiles: [],
    profileOrder: [],
    medications: [],
    records: {},
    settings: { onboardingShown: false },
    meta: {
      schemaVersion: 1,
      activeProfileId: null,
      createdAt: now,
      lastSavedAt: now,
    },
  };
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isRecordObject(value: unknown): value is Record<string, DoseRecord> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProfilesArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isMedications(value: unknown): value is Medication[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'object' && item !== null);
}

function isSettings(value: unknown): value is Settings {
  return typeof value === 'object' && value !== null;
}

function isMeta(value: unknown): value is Meta {
  return typeof value === 'object' && value !== null && 'schemaVersion' in value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Проверяет только поля, без которых профиль нельзя безопасно показать
 * и связать с препаратами и историей: id, имя и цвет.
 * Цвет не обязан входить в палитру, а relation может быть неизвестным.
 */
function normalizeProfile(raw: Record<string, unknown>): Profile | null {
  const { id, name, color } = raw;

  if (typeof id !== 'string' || id.trim().length === 0) return null;
  if (typeof name !== 'string' || name.trim().length === 0) return null;
  if (typeof color !== 'string' || color.trim().length === 0) return null;

  // Если legacy-поля нет, не пересобираем объект: сохраняем исходные поля и их порядок.
  if (!Object.prototype.hasOwnProperty.call(raw, 'relationship')) return raw as unknown as Profile;

  const { relationship, ...rest } = raw;
  // Каноническое relation имеет приоритет; legacy relationship переносим.
  const relationValue = rest.relation !== undefined ? rest.relation : relationship;
  // Остальные поля, включая createdAt, сохраняем как есть.
  return (relationValue === undefined ? rest : { ...rest, relation: relationValue }) as unknown as Profile;
}

interface ParsedProfiles {
  profiles: Profile[];
  quarantinedProfiles: QuarantinedProfile[];
  profileOrder: ProfileOrderEntry[];
}

/**
 * Поэлементно разбирает массив профилей. Некорректные элементы не удаляются,
 * а попадают в карантин вместе с исходной позицией. Профили с дублирующимся
 * id карантинятся все: иначе нельзя однозначно связать с ними Medication
 * и DoseRecord.
 */
function parseProfiles(rawProfiles: unknown[]): ParsedProfiles {
  const candidates = rawProfiles.map((raw) => (isPlainObject(raw) ? normalizeProfile(raw) : null));
  const idCounts = new Map<string, number>();

  for (const candidate of candidates) {
    if (!candidate) continue;
    idCounts.set(candidate.id, (idCounts.get(candidate.id) ?? 0) + 1);
  }

  const profiles: Profile[] = [];
  const quarantinedProfiles: QuarantinedProfile[] = [];
  const profileOrder: ProfileOrderEntry[] = [];

  rawProfiles.forEach((raw, key) => {
    const candidate = candidates[key];
    if (candidate && idCounts.get(candidate.id) === 1) {
      profiles.push(candidate);
      profileOrder.push({ kind: 'profile', id: candidate.id });
    } else {
      quarantinedProfiles.push({ key, raw });
      profileOrder.push({ kind: 'quarantine', key });
    }
  });

  return { profiles, quarantinedProfiles, profileOrder };
}

/**
 * Собирает массив для localStorage: журнал порядка сохраняет позиции
 * карантинных элементов, а новые валидные профили без слота добавляются в конец.
 */
function buildProfilesForStorage(state: AppState): unknown[] {
  const profilesById = new Map(state.profiles.map((profile) => [profile.id, profile]));
  const quarantineByKey = new Map(state.quarantinedProfiles.map((item) => [item.key, item.raw]));
  const written = new Set<UUID>();
  const stored: unknown[] = [];

  for (const entry of state.profileOrder) {
    if (entry.kind === 'profile') {
      const profile = profilesById.get(entry.id);
      if (profile) {
        stored.push(profile);
        written.add(profile.id);
      }
      continue;
    }

    // has() важен: сырой элемент карантина может быть null.
    if (quarantineByKey.has(entry.key)) {
      stored.push(quarantineByKey.get(entry.key));
    }
  }

  for (const profile of state.profiles) {
    if (!written.has(profile.id)) stored.push(profile);
  }

  return stored;
}

export interface LoadResult {
  state: AppState;
  corrupted: boolean;
}

/**
 * Читает состояние аккаунта из его v2-пространства ключей. Legacy-ключи
 * (`medday:v1:*`) не читаются: их переносит отдельная миграция.
 * Битые или неожиданные данные не роняют приложение: возвращается пустое
 * состояние и флаг corrupted.
 *
 * @param accountId идентификатор аккаунта; на этапе 1 допускается значение
 * по умолчанию, на этапе 2 параметр станет обязательным.
 */
export function loadState(accountId: UUID = DEFAULT_ACCOUNT_ID): LoadResult {
  const storage = getStorage();
  if (!storage) return { state: emptyState(), corrupted: false };

  const keys = accountStorageKeys(accountId);
  let corrupted = false;

  const read = <T>(key: string, fallback: T, validate: (value: unknown) => value is T): T => {
    let raw: string | null = null;
    try {
      raw = storage.getItem(key);
    } catch {
      corrupted = true;
      return fallback;
    }
    if (raw === null) return fallback;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!validate(parsed)) {
        corrupted = true;
        return fallback;
      }
      return parsed;
    } catch {
      corrupted = true;
      return fallback;
    }
  };

  const base = emptyState();
  const parsedProfiles = parseProfiles(
    read<unknown[]>(keys.profiles, [], isProfilesArray),
  );
  const state: AppState = {
    profiles: parsedProfiles.profiles,
    quarantinedProfiles: parsedProfiles.quarantinedProfiles,
    profileOrder: parsedProfiles.profileOrder,
    medications: read(keys.medications, base.medications, isMedications),
    records: read(keys.records, base.records, isRecordObject),
    settings: read(keys.settings, base.settings, isSettings),
    meta: read(keys.meta, base.meta, isMeta),
  };

  // Активным может быть только валидный профиль; карантинные и чужие id
  // заменяем на первый доступный профиль или null.
  const activeProfileId = state.meta.activeProfileId;
  const activeIsValid =
    typeof activeProfileId === 'string' &&
    state.profiles.some((profile) => profile.id === activeProfileId);
  state.meta.activeProfileId = activeIsValid
    ? activeProfileId
    : state.profiles[0]?.id ?? null;

  return { state, corrupted };
}

export interface SaveResult {
  ok: boolean;
  message?: string;
}

/**
 * Сохраняет пять ключей аккаунта. Запись неатомарна: при обрыве часть ключей
 * может остаться обновлённой, это известное ограничение localStorage.
 * Legacy-ключи не читаются и не изменяются.
 *
 * Поддерживаются обе формы вызова: `saveState(state)` (временный мост для
 * App.tsx на этапе 1) и `saveState(accountId, state)`.
 */
export function saveState(state: AppState): SaveResult;
export function saveState(accountId: UUID, state: AppState): SaveResult;
export function saveState(accountIdOrState: UUID | AppState, maybeState?: AppState): SaveResult {
  const accountId = typeof accountIdOrState === 'string' ? accountIdOrState : DEFAULT_ACCOUNT_ID;
  const state = (typeof accountIdOrState === 'string' ? maybeState : accountIdOrState) as AppState;

  const storage = getStorage();
  if (!storage) return { ok: false, message: STORAGE_UNAVAILABLE_MESSAGE };

  const keys = accountStorageKeys(accountId);
  const meta: Meta = { ...state.meta, schemaVersion: 1, lastSavedAt: new Date().toISOString() };
  const storedProfiles = buildProfilesForStorage(state);

  try {
    storage.setItem(keys.profiles, JSON.stringify(storedProfiles));
    storage.setItem(keys.medications, JSON.stringify(state.medications));
    storage.setItem(keys.records, JSON.stringify(state.records));
    storage.setItem(keys.settings, JSON.stringify(state.settings));
    storage.setItem(keys.meta, JSON.stringify(meta));
    return { ok: true };
  } catch {
    return { ok: false, message: STORAGE_UNAVAILABLE_MESSAGE };
  }
}

/**
 * Удаляет только пять ключей указанного аккаунта. Legacy-ключи и данные
 * других аккаунтов не затрагиваются.
 */
export function clearState(accountId: UUID = DEFAULT_ACCOUNT_ID): void {
  const storage = getStorage();
  if (!storage) return;

  const keys = accountStorageKeys(accountId);
  try {
    for (const field of STORAGE_FIELDS) storage.removeItem(keys[field]);
  } catch {
    // Ничего не делаем: сброс недоступного хранилища не является ошибкой.
  }
}
