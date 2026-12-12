// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  LEGACY_STORAGE_KEYS,
  accountStorageKeys,
  clearState,
  emptyState,
  loadState,
  saveState,
} from './storage';
import type { AppState } from './types';

const CREATED_AT = '2026-11-01T10:00:00.000Z';
const ACCOUNT = 'acc-demo';
const keys = accountStorageKeys(ACCOUNT);

function makeProfile(id: string, name: string, extra: Record<string, unknown> = {}) {
  return { id, name, color: '#3B5B92', createdAt: CREATED_AT, ...extra };
}

function seedProfiles(profiles: unknown[]): void {
  localStorage.setItem(keys.profiles, JSON.stringify(profiles));
}

function seedMeta(activeProfileId: unknown): void {
  localStorage.setItem(
    keys.meta,
    JSON.stringify({
      schemaVersion: 1,
      activeProfileId,
      createdAt: CREATED_AT,
      lastSavedAt: CREATED_AT,
    }),
  );
}

function storedProfiles(): unknown[] {
  return JSON.parse(localStorage.getItem(keys.profiles) ?? '[]') as unknown[];
}

beforeEach(() => {
  localStorage.clear();
});

describe('storage: карантин профилей', () => {
  it('принимает неизвестный цвет и неизвестное relation без карантина', () => {
    seedProfiles([
      makeProfile('p-old', 'Бабушка', { color: '#b7791f', relation: 'опекун' }),
      { id: 'p-no-date', name: 'Без даты', color: '#123456' },
    ]);

    const { state, corrupted } = loadState(ACCOUNT);

    expect(corrupted).toBe(false);
    expect(state.profiles).toHaveLength(2);
    expect(state.profiles[0]).toMatchObject({
      id: 'p-old',
      color: '#b7791f',
      relation: 'опекун',
    });
    expect(state.profiles[1]).toMatchObject({
      id: 'p-no-date',
      name: 'Без даты',
      color: '#123456',
    });
    expect(state.quarantinedProfiles).toEqual([]);
  });

  it('карантинит null, примитивы и профили без id, имени или цвета', () => {
    const invalid = [
      null,
      42,
      [],
      { name: 'Без id', color: '#3B5B92', createdAt: CREATED_AT },
      { id: 'p-no-name', color: '#3B5B92', createdAt: CREATED_AT },
      { id: 'p-no-color', name: 'Без цвета', createdAt: CREATED_AT },
      { id: 7, name: 'Числовой id', color: '#3B5B92', createdAt: CREATED_AT },
      { id: '   ', name: 'Пустой id', color: '#3B5B92', createdAt: CREATED_AT },
    ];
    const valid = makeProfile('p-ok', 'Валидный');
    seedProfiles([valid, ...invalid]);

    const { state } = loadState(ACCOUNT);

    expect(state.profiles).toHaveLength(1);
    expect(state.profiles[0]).toMatchObject({ id: 'p-ok', name: 'Валидный' });
    expect(state.quarantinedProfiles.map((item) => item.raw)).toEqual(invalid);
    expect(state.profileOrder).toEqual([
      { kind: 'profile', id: 'p-ok' },
      ...invalid.map((_, index) => ({ kind: 'quarantine' as const, key: index + 1 })),
    ]);

    expect(saveState(ACCOUNT, state).ok).toBe(true);
    expect(storedProfiles()).toEqual([valid, ...invalid]);
    // Новый id отсутствующему профилю не генерируется.
    expect(storedProfiles()[3]).not.toHaveProperty('id');
  });

  it('карантинит все профили с дублирующимся id и не выбирает их активными', () => {
    const first = makeProfile('dup', 'Первый');
    const second = makeProfile('dup', 'Второй');
    const other = makeProfile('other', 'Другой');
    seedProfiles([first, second, other]);
    seedMeta('dup');

    const { state } = loadState(ACCOUNT);

    expect(state.profiles.map((profile) => profile.id)).toEqual(['other']);
    expect(state.quarantinedProfiles.map((item) => item.raw)).toEqual([first, second]);
    expect(state.meta.activeProfileId).toBe('other');

    expect(saveState(ACCOUNT, state).ok).toBe(true);
    expect(storedProfiles()).toEqual([first, second, other]);
  });

  it('сохраняет карантин и порядок после редактирования и добавления профиля', () => {
    const a = makeProfile('a', 'Аня');
    const x = null;
    const b = makeProfile('b', 'Боря');
    const y = { name: 'Без id', color: '#A6402F', createdAt: CREATED_AT };
    seedProfiles([a, x, b, y]);
    seedMeta('a');

    const loaded = loadState(ACCOUNT).state;
    expect(loaded.profileOrder).toEqual([
      { kind: 'profile', id: 'a' },
      { kind: 'quarantine', key: 1 },
      { kind: 'profile', id: 'b' },
      { kind: 'quarantine', key: 3 },
    ]);

    const bEdited = { ...loaded.profiles.find((profile) => profile.id === 'b')!, name: 'Борис' };
    const c = makeProfile('c', 'Вера');
    const modified: AppState = {
      ...loaded,
      profiles: [loaded.profiles[0], bEdited, c],
    };

    expect(saveState(ACCOUNT, modified).ok).toBe(true);
    expect(storedProfiles()).toEqual([a, x, bEdited, y, c]);

    const reloaded = loadState(ACCOUNT).state;
    expect(reloaded.profiles.map((profile) => profile.id)).toEqual(['a', 'b', 'c']);
    expect(reloaded.quarantinedProfiles.map((item) => item.raw)).toEqual([x, y]);
    expect(reloaded.profileOrder).toEqual([
      { kind: 'profile', id: 'a' },
      { kind: 'quarantine', key: 1 },
      { kind: 'profile', id: 'b' },
      { kind: 'quarantine', key: 3 },
      { kind: 'profile', id: 'c' },
    ]);
  });

  it('не теряет и не перепривязывает Medication и DoseRecord', () => {
    const valid = makeProfile('p1', 'Сын');
    const quarantined = { id: 'p-bad', name: '', color: '#3B5B92', createdAt: CREATED_AT };
    seedProfiles([valid, quarantined]);

    const medications = [
      {
        id: 'm1',
        profileId: 'p1',
        name: 'Препарат валидного профиля',
        form: 'tablet',
        courseStart: '2026-01-01',
        schedules: [],
        createdAt: CREATED_AT,
      },
      {
        id: 'm2',
        profileId: 'p-bad',
        name: 'Препарат карантинного профиля',
        form: 'tablet',
        courseStart: '2026-01-01',
        schedules: [],
        createdAt: CREATED_AT,
      },
    ];
    const records = {
      's1@2026-11-01T08:00': {
        key: 's1@2026-11-01T08:00',
        profileId: 'p1',
        medicationId: 'm1',
        scheduleId: 's1',
        plannedAt: '2026-11-01T08:00',
        status: 'taken',
        recordedAt: CREATED_AT,
        medSnapshot: { name: 'Препарат валидного профиля', form: 'tablet' },
      },
      's2@2026-11-01T09:00': {
        key: 's2@2026-11-01T09:00',
        profileId: 'p-bad',
        medicationId: 'm2',
        scheduleId: 's2',
        plannedAt: '2026-11-01T09:00',
        status: 'skipped',
        recordedAt: CREATED_AT,
        medSnapshot: { name: 'Препарат карантинного профиля', form: 'tablet' },
      },
    };
    localStorage.setItem(keys.medications, JSON.stringify(medications));
    localStorage.setItem(keys.records, JSON.stringify(records));

    const state = loadState(ACCOUNT).state;
    expect(state.quarantinedProfiles).toHaveLength(1);

    expect(saveState(ACCOUNT, state).ok).toBe(true);
    expect(JSON.parse(localStorage.getItem(keys.medications) ?? '[]')).toEqual(medications);
    expect(JSON.parse(localStorage.getItem(keys.records) ?? '{}')).toEqual(records);
  });

  it('переносит relationship в relation только у валидных профилей', () => {
    const valid = makeProfile('p1', 'Сын', { relationship: 'child' });
    const quarantined = {
      id: 'p2',
      name: '',
      color: '#A6402F',
      relationship: 'mother',
      createdAt: CREATED_AT,
    };
    seedProfiles([valid, quarantined]);

    const state = loadState(ACCOUNT).state;

    expect(state.profiles[0]).toMatchObject({ id: 'p1', relation: 'child' });
    expect(state.profiles[0]).not.toHaveProperty('relationship');
    expect(state.quarantinedProfiles[0].raw).toEqual(quarantined);

    expect(saveState(ACCOUNT, state).ok).toBe(true);
    const stored = storedProfiles() as Array<Record<string, unknown>>;
    expect(stored[0]).toMatchObject({ id: 'p1', relation: 'child' });
    expect(stored[0]).not.toHaveProperty('relationship');
    expect(stored[1]).toEqual(quarantined);
    expect(stored[1]).toHaveProperty('relationship', 'mother');
    expect(stored[1]).not.toHaveProperty('relation');
  });

  it('безопасно обрабатывает отсутствующий и некорректный activeProfileId', () => {
    const valid = makeProfile('p1', 'Сын');
    const invalid = { name: 'Без id', color: '#3B5B92', createdAt: CREATED_AT };
    seedProfiles([valid, invalid]);

    seedMeta('missing-profile');
    expect(loadState(ACCOUNT).state.meta.activeProfileId).toBe('p1');

    seedMeta(42);
    expect(loadState(ACCOUNT).state.meta.activeProfileId).toBe('p1');

    localStorage.setItem(
      keys.meta,
      JSON.stringify({ schemaVersion: 1, createdAt: CREATED_AT, lastSavedAt: CREATED_AT }),
    );
    expect(loadState(ACCOUNT).state.meta.activeProfileId).toBe('p1');

    seedProfiles([invalid]);
    seedMeta('missing-profile');
    expect(loadState(ACCOUNT).state.meta.activeProfileId).toBeNull();
  });

  it('после полного сброса карантин не возвращается, legacy-ключи не затрагиваются', () => {
    seedProfiles([
      makeProfile('p1', 'Сын'),
      { id: 'p-bad', name: '', color: '#3B5B92', createdAt: CREATED_AT },
    ]);
    seedMeta('p1');
    const legacyProfiles = '[]';
    localStorage.setItem(LEGACY_STORAGE_KEYS.profiles, legacyProfiles);

    const loaded = loadState(ACCOUNT).state;
    expect(loaded.quarantinedProfiles).toHaveLength(1);

    clearState(ACCOUNT);
    expect(localStorage.getItem(keys.profiles)).toBeNull();
    expect(localStorage.getItem(LEGACY_STORAGE_KEYS.profiles)).toBe(legacyProfiles);

    const reset = emptyState();
    expect(reset.quarantinedProfiles).toEqual([]);
    expect(reset.profileOrder).toEqual([]);

    expect(saveState(ACCOUNT, reset).ok).toBe(true);
    expect(storedProfiles()).toEqual([]);

    const reloaded = loadState(ACCOUNT).state;
    expect(reloaded.profiles).toEqual([]);
    expect(reloaded.quarantinedProfiles).toEqual([]);
    expect(reloaded.profileOrder).toEqual([]);
    expect(reloaded.meta.activeProfileId).toBeNull();
  });

  it('не перезаписывает ключ profiles, если массив профилей не читается', () => {
    const raw = '{"not":"array"}';
    localStorage.setItem(keys.profiles, raw);

    const { state, corrupted } = loadState(ACCOUNT);

    expect(corrupted).toBe(true);
    expect(state.profiles).toEqual([]);
    expect(state.quarantinedProfiles).toEqual([]);
    expect(localStorage.getItem(keys.profiles)).toBe(raw);
  });
});
