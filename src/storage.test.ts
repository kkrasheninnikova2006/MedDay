// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_KEYS, loadState, saveState } from './storage';
import type { Profile } from './types';

beforeEach(() => {
  localStorage.clear();
});

function storedProfiles(): Array<Record<string, unknown>> {
  return JSON.parse(localStorage.getItem(STORAGE_KEYS.profiles) ?? '[]') as Array<Record<string, unknown>>;
}

describe('storage: миграция поля родства', () => {
  it('читает legacy-поле relationship и сохраняет каноническое relation', () => {
    localStorage.setItem(
      STORAGE_KEYS.profiles,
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

    const { state, corrupted } = loadState();
    expect(corrupted).toBe(false);
    expect(state.profiles[0]).toMatchObject({
      id: 'p-legacy',
      name: 'Сын',
      color: '#3B5B92',
      relation: 'child',
      createdAt: '2026-11-01T10:00:00.000Z',
    });
    expect(state.profiles[0]).not.toHaveProperty('relationship');

    expect(saveState(state).ok).toBe(true);
    expect(storedProfiles()[0]).toMatchObject({ id: 'p-legacy', relation: 'child' });
    expect(storedProfiles()[0]).not.toHaveProperty('relationship');
  });

  it('при наличии обоих полей отдаёт приоритет relation и удаляет relationship', () => {
    localStorage.setItem(
      STORAGE_KEYS.profiles,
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

    const { state } = loadState();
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
    localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify([profile]));

    const { state } = loadState();
    expect(state.profiles[0]).toEqual(profile);
  });
});
