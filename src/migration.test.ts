// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LEGACY_STORAGE_KEYS, STORAGE_FIELDS, accountStorageKeys } from './storage';
import type { StorageField } from './storage';
import {
  MIGRATION_ACCOUNT_ID,
  MIGRATION_MARKER_KEY,
  MIGRATION_MARKER_VALUE,
  migrateLegacyToAccDemo,
} from './migration';

const keys = accountStorageKeys(MIGRATION_ACCOUNT_ID);
const otherKeys = accountStorageKeys('acc-demo-2');

/**
 * Нарочно неканоничные строки: пробелы, переводы строк и порядок полей.
 * Миграция обязана сохранить их байт-в-байт, без повторной сериализации.
 */
const LEGACY: Record<StorageField, string> = {
  meta: '{ "schemaVersion": 1, "activeProfileId": "p1",   "createdAt": "2026-11-01T10:00:00.000Z", "lastSavedAt": "2026-11-02T10:00:00.000Z" }',
  profiles:
    '[ {"id":"p1","name":"Сын","color":"#3B5B92","relationship":"child","createdAt":"2026-11-01T10:00:00.000Z"} ]',
  medications: '[{"id":"m1","profileId":"p1","name":"Аспирин","form":"tablet"}]',
  records: '{ "s1@2026-11-01T08:00": {"status":"taken"} }',
  settings: '{"onboardingShown":true}',
};

function seedLegacy(): void {
  for (const field of STORAGE_FIELDS) {
    localStorage.setItem(LEGACY_STORAGE_KEYS[field], LEGACY[field]);
  }
}

function legacySnapshot(): Record<string, string | null> {
  const snapshot: Record<string, string | null> = {};
  for (const field of STORAGE_FIELDS) snapshot[field] = localStorage.getItem(LEGACY_STORAGE_KEYS[field]);
  return snapshot;
}

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('migration: перенос legacy → acc-demo', () => {
  it('на пустом legacy-хранилище завершается без копирования и пишет маркер', () => {
    const result = migrateLegacyToAccDemo();

    expect(result).toEqual({ status: 'migrated', copied: [] });
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBe(MIGRATION_MARKER_VALUE);
    for (const field of STORAGE_FIELDS) {
      expect(localStorage.getItem(keys[field])).toBeNull();
      expect(localStorage.getItem(LEGACY_STORAGE_KEYS[field])).toBeNull();
    }
  });

  it('копирует все пять legacy-ключей и не изменяет исходные строки', () => {
    seedLegacy();
    const before = legacySnapshot();

    const result = migrateLegacyToAccDemo();

    expect(result).toEqual({ status: 'migrated', copied: [...STORAGE_FIELDS] });
    for (const field of STORAGE_FIELDS) {
      expect(localStorage.getItem(keys[field])).toBe(LEGACY[field]);
      expect(localStorage.getItem(LEGACY_STORAGE_KEYS[field])).toBe(before[field]);
    }
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBe(MIGRATION_MARKER_VALUE);
  });

  it('сохраняет исходные строки точно, без JSON-нормализации', () => {
    const raw = '[\n  {"id":"p1",  "name":"Сын",   "color":"#3B5B92"}\n]';
    localStorage.setItem(LEGACY_STORAGE_KEYS.profiles, raw);

    const result = migrateLegacyToAccDemo();

    expect(result.status).toBe('migrated');
    expect(localStorage.getItem(keys.profiles)).toBe(raw);
    expect(localStorage.getItem(keys.profiles)).toContain('  ');
    expect(localStorage.getItem(keys.profiles)).toContain('\n');
  });

  it('повторный запуск после успешной миграции ничего не сравнивает и не меняет', () => {
    seedLegacy();
    expect(migrateLegacyToAccDemo().status).toBe('migrated');

    const second = migrateLegacyToAccDemo();
    expect(second).toEqual({ status: 'already-migrated' });

    // Пользователь отредактировал данные после миграции: v2 расходится с legacy,
    // но маркер есть, поэтому повторной миграции и конфликта быть не должно.
    localStorage.setItem(keys.profiles, '[{"id":"p1","name":"Отредактировано"}]');
    localStorage.setItem(keys.records, '{"manual":true}');

    const third = migrateLegacyToAccDemo();
    expect(third).toEqual({ status: 'already-migrated' });
    expect(localStorage.getItem(keys.profiles)).toBe('[{"id":"p1","name":"Отредактировано"}]');
    expect(localStorage.getItem(keys.records)).toBe('{"manual":true}');
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS.profiles)).toBe(LEGACY.profiles);
  });

  it('принимает уже существующий совпадающий v2-ключ и копирует остальные', () => {
    seedLegacy();
    localStorage.setItem(keys.medications, LEGACY.medications);

    const result = migrateLegacyToAccDemo();

    expect(result.status).toBe('migrated');
    if (result.status !== 'migrated') return;
    expect(result.copied).toEqual(['meta', 'profiles', 'records', 'settings']);
    for (const field of STORAGE_FIELDS) {
      expect(localStorage.getItem(keys[field])).toBe(LEGACY[field]);
    }
  });

  it('возвращает конфликт при различающемся существующем v2 и ничего не пишет', () => {
    seedLegacy();
    localStorage.setItem(keys.records, '{"other":true}');

    const result = migrateLegacyToAccDemo();

    expect(result).toEqual({ status: 'conflict', fields: ['records'] });
    expect(localStorage.getItem(keys.records)).toBe('{"other":true}');
    // Конфликт блокирует миграцию целиком: остальные ключи не скопированы.
    expect(localStorage.getItem(keys.profiles)).toBeNull();
    expect(localStorage.getItem(keys.medications)).toBeNull();
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();
  });

  it('не перезаписывает существующий v2-ключ даже частично', () => {
    localStorage.setItem(LEGACY_STORAGE_KEYS.settings, LEGACY.settings);
    const existing = '{"onboardingShown":false}';
    localStorage.setItem(keys.settings, existing);

    const result = migrateLegacyToAccDemo();

    expect(result).toEqual({ status: 'conflict', fields: ['settings'] });
    expect(localStorage.getItem(keys.settings)).toBe(existing);
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();
  });

  it('возвращает ошибку, если чтение хранилища недоступно', () => {
    seedLegacy();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage read denied');
    });

    const result = migrateLegacyToAccDemo();

    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.phase).toBe('marker');
  });

  it('возвращает ошибку записи и не пишет маркер', () => {
    seedLegacy();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    const result = migrateLegacyToAccDemo();

    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.phase).toBe('write');

    vi.restoreAllMocks();
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();
  });

  it('не сообщает об успехе, если значение после записи не совпало с legacy', () => {
    seedLegacy();
    const realGet = Storage.prototype.getItem;
    const realSet = Storage.prototype.setItem;

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string, value: string) => {
      realSet.call(localStorage, key, value);
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key: string) => {
      const value = realGet.call(localStorage, key);
      return key === keys.profiles && value !== null ? `${value} ` : value;
    });

    const result = migrateLegacyToAccDemo();

    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.phase).toBe('verify');
    expect(result.field).toBe('profiles');

    vi.restoreAllMocks();
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();
  });

  it('пишет маркер последним и только после проверки всех сущностей', () => {
    seedLegacy();
    const writtenKeys: string[] = [];
    const realSet = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string, value: string) => {
      realSet.call(localStorage, key, value);
      writtenKeys.push(key);
    });

    expect(migrateLegacyToAccDemo().status).toBe('migrated');

    expect(writtenKeys).toHaveLength(6);
    expect(writtenKeys[writtenKeys.length - 1]).toBe(MIGRATION_MARKER_KEY);
    expect(writtenKeys.slice(0, 5)).toEqual(STORAGE_FIELDS.map((field) => keys[field]));
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBe(MIGRATION_MARKER_VALUE);
  });

  it('при существующем маркере не переносит данные и не создаёт v2-ключи', () => {
    seedLegacy();
    localStorage.setItem(MIGRATION_MARKER_KEY, MIGRATION_MARKER_VALUE);

    const result = migrateLegacyToAccDemo();

    expect(result).toEqual({ status: 'already-migrated' });
    for (const field of STORAGE_FIELDS) {
      expect(localStorage.getItem(keys[field])).toBeNull();
      expect(localStorage.getItem(LEGACY_STORAGE_KEYS[field])).toBe(LEGACY[field]);
    }
  });

  it('не переносит legacy-данные в acc-demo-2', () => {
    seedLegacy();

    expect(migrateLegacyToAccDemo().status).toBe('migrated');

    for (const field of STORAGE_FIELDS) {
      expect(localStorage.getItem(otherKeys[field])).toBeNull();
    }
  });
});
