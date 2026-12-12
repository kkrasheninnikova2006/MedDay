// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LEGACY_STORAGE_KEYS,
  STORAGE_FIELDS,
  STORAGE_KEYS,
  accountStorageKeys,
  clearState,
  emptyState,
  loadState,
  saveState,
} from './storage';
import type { Profile } from './types';

const ACCOUNT = 'acc-demo';
const OTHER_ACCOUNT = 'acc-demo-2';
const keys = accountStorageKeys(ACCOUNT);
const otherKeys = accountStorageKeys(OTHER_ACCOUNT);

beforeEach(() => {
  localStorage.clear();
});

function storedProfiles(): Array<Record<string, unknown>> {
  return JSON.parse(localStorage.getItem(keys.profiles) ?? '[]') as Array<Record<string, unknown>>;
}

describe('storage: ключи аккаунта', () => {
  it('строит v2-ключи для указанного аккаунта и не смешивает аккаунты', () => {
    expect(keys).toEqual({
      meta: 'medday:v2:acc-demo:meta',
      profiles: 'medday:v2:acc-demo:profiles',
      medications: 'medday:v2:acc-demo:medications',
      records: 'medday:v2:acc-demo:records',
      settings: 'medday:v2:acc-demo:settings',
    });
    expect(STORAGE_FIELDS.every((field) => keys[field].startsWith('medday:v2:acc-demo:'))).toBe(true);
    expect(STORAGE_FIELDS.every((field) => !keys[field].startsWith('medday:v1:'))).toBe(true);
    expect(otherKeys.profiles).not.toBe(keys.profiles);
  });

  it('запрещает пустой идентификатор аккаунта', () => {
    expect(() => accountStorageKeys('')).toThrow();
    expect(() => accountStorageKeys('   ')).toThrow();
  });

  it('оставляет STORAGE_KEYS deprecated-алиасом legacy-ключей', () => {
    expect(STORAGE_KEYS).toBe(LEGACY_STORAGE_KEYS);
    expect(STORAGE_KEYS.profiles).toBe('medday:v1:profiles');
    expect(STORAGE_KEYS.meta).toBe('medday:v1:meta');
  });

  it('не читает legacy-ключи и не помечает их повреждёнными', () => {
    const legacyProfiles = JSON.stringify([
      { id: 'p-legacy', name: 'Бабушка', color: '#A8641A', createdAt: '2026-11-01T10:00:00.000Z' },
    ]);
    localStorage.setItem(LEGACY_STORAGE_KEYS.profiles, legacyProfiles);
    localStorage.setItem(LEGACY_STORAGE_KEYS.meta, '{не-json');

    const { state, corrupted } = loadState(ACCOUNT);

    expect(corrupted).toBe(false);
    expect(state.profiles).toEqual([]);
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS.profiles)).toBe(legacyProfiles);
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS.meta)).toBe('{не-json');
  });

  it('пишет только ключи аккаунта и не трогает legacy и другие аккаунты', () => {
    const legacyMeta = JSON.stringify({
      schemaVersion: 1,
      activeProfileId: null,
      createdAt: '2026-11-01T10:00:00.000Z',
      lastSavedAt: '2026-11-01T10:00:00.000Z',
    });
    localStorage.setItem(LEGACY_STORAGE_KEYS.meta, legacyMeta);
    localStorage.setItem(LEGACY_STORAGE_KEYS.profiles, '[]');

    const state = emptyState();
    state.profiles = [
      {
        id: 'p1',
        name: 'Сын',
        color: '#3B5B92',
        createdAt: '2026-11-01T10:00:00.000Z',
      },
    ];

    expect(saveState(ACCOUNT, state).ok).toBe(true);

    expect(storedProfiles()).toHaveLength(1);
    expect(storedProfiles()[0]).toMatchObject({ id: 'p1', name: 'Сын' });
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS.meta)).toBe(legacyMeta);
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS.profiles)).toBe('[]');
    expect(localStorage.getItem(otherKeys.meta)).toBeNull();
    expect(localStorage.getItem(otherKeys.profiles)).toBeNull();
  });

  it('изолирует данные аккаунтов при чтении', () => {
    const demo = emptyState();
    demo.profiles = [
      { id: 'p-demo', name: 'Демо', color: '#3B5B92', createdAt: '2026-11-01T10:00:00.000Z' },
    ];
    const second = emptyState();
    second.profiles = [
      { id: 'p-second', name: 'Второй', color: '#3F7D5B', createdAt: '2026-11-01T10:00:00.000Z' },
    ];

    saveState(ACCOUNT, demo);
    saveState(OTHER_ACCOUNT, second);

    expect(loadState(ACCOUNT).state.profiles.map((profile) => profile.id)).toEqual(['p-demo']);
    expect(loadState(OTHER_ACCOUNT).state.profiles.map((profile) => profile.id)).toEqual(['p-second']);
  });

  it('clearState удаляет только ключи указанного аккаунта', () => {
    saveState(ACCOUNT, emptyState());
    saveState(OTHER_ACCOUNT, emptyState());
    localStorage.setItem(LEGACY_STORAGE_KEYS.profiles, '[]');

    clearState(ACCOUNT);

    expect(STORAGE_FIELDS.map((field) => localStorage.getItem(keys[field]))).toEqual(
      STORAGE_FIELDS.map(() => null),
    );
    expect(localStorage.getItem(otherKeys.meta)).not.toBeNull();
    expect(localStorage.getItem(otherKeys.profiles)).not.toBeNull();
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS.profiles)).toBe('[]');
  });

  it('не перезаписывает повреждённый ключ аккаунта при чтении', () => {
    const raw = '{"not":"array"}';
    localStorage.setItem(keys.profiles, raw);

    const { state, corrupted } = loadState(ACCOUNT);

    expect(corrupted).toBe(true);
    expect(state.profiles).toEqual([]);
    expect(localStorage.getItem(keys.profiles)).toBe(raw);
  });
});

describe('storage: миграция поля родства', () => {
  it('читает legacy-поле relationship и сохраняет каноническое relation', () => {
    localStorage.setItem(
      keys.profiles,
      JSON.stringify([
        {
          id: 'p-legacy',
          name: 'Сын',
          color: '#3B5B92',
          relationship: 'child',
          createdAt: '2026-11-01T10:00:00.000Z',
        },
      ]),
    );

    const { state, corrupted } = loadState(ACCOUNT);
    expect(corrupted).toBe(false);
    expect(state.profiles[0]).toMatchObject({
      id: 'p-legacy',
      name: 'Сын',
      color: '#3B5B92',
      relation: 'child',
      createdAt: '2026-11-01T10:00:00.000Z',
    });
    expect(state.profiles[0]).not.toHaveProperty('relationship');

    expect(saveState(ACCOUNT, state).ok).toBe(true);
    expect(storedProfiles()[0]).toMatchObject({ id: 'p-legacy', relation: 'child' });
    expect(storedProfiles()[0]).not.toHaveProperty('relationship');
  });

  it('при наличии обоих полей отдаёт приоритет relation и удаляет relationship', () => {
    localStorage.setItem(
      keys.profiles,
      JSON.stringify([
        {
          id: 'p-both',
          name: 'Мама',
          color: '#A6402F',
          relationship: 'child',
          relation: 'mother',
          createdAt: '2026-11-01T10:00:00.000Z',
        },
      ]),
    );

    const { state } = loadState(ACCOUNT);
    expect(state.profiles[0].relation).toBe('mother');
    expect(state.profiles[0]).not.toHaveProperty('relationship');
  });

  it('не теряет каноническое relation и остальные поля профиля', () => {
    const profile: Profile = {
      id: 'p-current',
      name: 'Бабушка',
      color: '#b7791f',
      relation: 'grandmother',
      createdAt: '2026-11-01T10:00:00.000Z',
    };
    localStorage.setItem(keys.profiles, JSON.stringify([profile]));

    const { state } = loadState(ACCOUNT);
    expect(state.profiles[0]).toEqual(profile);
  });
});
