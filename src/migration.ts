import { LEGACY_STORAGE_KEYS, STORAGE_FIELDS, accountStorageKeys } from './storage';
import type { StorageField } from './storage';

/** Аккаунт, в который переносятся legacy-данные. */
export const MIGRATION_ACCOUNT_ID = 'acc-demo';

/**
 * Маркер завершённой миграции. Служебный ключ, а не одна из пяти сущностей:
 * он позволяет отличить «миграция уже выполнена, v2 — источник истины» от
 * «миграция ещё не начиналась или была прервана».
 */
export const MIGRATION_MARKER_KEY = `medday:v2:${MIGRATION_ACCOUNT_ID}:__migration`;

/** Значение маркера; пишется и проверяется точным сравнением строк. */
export const MIGRATION_MARKER_VALUE = 'migrated:v1';

export type MigrationPhase = 'read' | 'write' | 'verify' | 'marker';

export type MigrationResult =
  | { status: 'migrated'; copied: StorageField[] }
  | { status: 'already-migrated' }
  | { status: 'conflict'; fields: StorageField[] }
  | { status: 'error'; phase: MigrationPhase; field?: StorageField; message: string };

interface ReadOutcome {
  ok: boolean;
  value: string | null;
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readValue(storage: Storage, key: string): ReadOutcome {
  try {
    return { ok: true, value: storage.getItem(key) };
  } catch {
    return { ok: false, value: null };
  }
}

function writeValue(storage: Storage, key: string, value: string): boolean {
  try {
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function failure(phase: MigrationPhase, message: string, field?: StorageField): MigrationResult {
  return field === undefined
    ? { status: 'error', phase, message }
    : { status: 'error', phase, field, message };
}

/**
 * Переносит пять legacy-ключей `medday:v1:*` в `medday:v2:acc-demo:*`.
 *
 * Правила:
 * - значения копируются сырыми строками, без JSON.parse/stringify;
 * - legacy-ключи только читаются, never удаляются и не перезаписываются;
 * - существующие v2-ключи не перезаписываются: совпадающие принимаются,
 *   различающиеся дают конфликт без единой записи;
 * - каждая запись проверяется обратным чтением и точным сравнением строк;
 * - маркер пишется последним и только после проверки всех пяти сущностей;
 * - при наличии маркера миграция считается завершённой без повторных сравнений.
 */
export function migrateLegacyToAccDemo(): MigrationResult {
  const storage = getStorage();
  if (!storage) return failure('read', 'Локальное хранилище недоступно');

  const markerRead = readValue(storage, MIGRATION_MARKER_KEY);
  if (!markerRead.ok) return failure('marker', 'Не удалось прочитать маркер миграции');

  if (markerRead.value !== null) {
    // Маркер пишется только после полной проверки, поэтому его наличие —
    // достаточный признак завершённости; повторно v2 с legacy не сравниваем.
    return { status: 'already-migrated' };
  }

  const keys = accountStorageKeys(MIGRATION_ACCOUNT_ID);

  // Снимок всех значений до любых записей: конфликт должен блокировать
  // миграцию целиком, а не оставлять её наполовину применённой.
  const legacyValues = new Map<StorageField, string>();
  const targetValues = new Map<StorageField, string | null>();
  const conflicts: StorageField[] = [];

  for (const field of STORAGE_FIELDS) {
    const legacyRead = readValue(storage, LEGACY_STORAGE_KEYS[field]);
    if (!legacyRead.ok) {
      return failure('read', `Не удалось прочитать legacy-ключ ${LEGACY_STORAGE_KEYS[field]}`, field);
    }

    const targetRead = readValue(storage, keys[field]);
    if (!targetRead.ok) {
      return failure('read', `Не удалось прочитать ключ ${keys[field]}`, field);
    }

    if (legacyRead.value === null) continue;

    legacyValues.set(field, legacyRead.value);
    targetValues.set(field, targetRead.value);

    if (targetRead.value !== null && targetRead.value !== legacyRead.value) {
      conflicts.push(field);
    }
  }

  if (conflicts.length > 0) return { status: 'conflict', fields: conflicts };

  const copied: StorageField[] = [];

  for (const field of STORAGE_FIELDS) {
    const legacyValue = legacyValues.get(field);
    if (legacyValue === undefined || targetValues.get(field) !== null) continue;

    if (!writeValue(storage, keys[field], legacyValue)) {
      return failure('write', `Не удалось записать ключ ${keys[field]}`, field);
    }

    const check = readValue(storage, keys[field]);
    if (!check.ok) {
      return failure('verify', `Не удалось перечитать ключ ${keys[field]} после записи`, field);
    }
    if (check.value !== legacyValue) {
      return failure('verify', `Значение ключа ${keys[field]} не совпало с legacy после записи`, field);
    }

    copied.push(field);
  }

  // Финальная проверка всех пяти сущностей перед записью маркера.
  for (const field of STORAGE_FIELDS) {
    const legacyValue = legacyValues.get(field);
    if (legacyValue === undefined) continue;

    const check = readValue(storage, keys[field]);
    if (!check.ok) {
      return failure('verify', `Не удалось перечитать ключ ${keys[field]}`, field);
    }
    if (check.value !== legacyValue) {
      return failure('verify', `Ключ ${keys[field]} расходится с legacy`, field);
    }
  }

  if (!writeValue(storage, MIGRATION_MARKER_KEY, MIGRATION_MARKER_VALUE)) {
    return failure('marker', 'Не удалось записать маркер миграции');
  }

  const markerCheck = readValue(storage, MIGRATION_MARKER_KEY);
  if (!markerCheck.ok) {
    return failure('marker', 'Не удалось перечитать маркер миграции');
  }
  if (markerCheck.value !== MIGRATION_MARKER_VALUE) {
    return failure('marker', 'Значение маркера миграции не совпало после записи');
  }

  return { status: 'migrated', copied };
}
