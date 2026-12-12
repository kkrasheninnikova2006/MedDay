// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTH_KEY,
  DEMO_LOGIN,
  DEMO_PASSWORD,
  emptyAuthState,
  hashPassword,
  loadAuth,
  saveAuth,
  signIn,
  signOut,
  verifyCredentials,
} from './auth';
import { STORAGE_KEYS } from './storage';

beforeEach(() => {
  localStorage.clear();
});

describe('демо-авторизация', () => {
  it('создаёт демо-аккаунт и не хранит пароль открытым текстом', () => {
    const state = emptyAuthState();

    expect(state.accounts).toHaveLength(1);
    expect(state.accounts[0].login).toBe(DEMO_LOGIN);
    expect(state.session).toBeNull();
    expect(JSON.stringify(state)).not.toContain(DEMO_PASSWORD);
  });

  it('проверяет верные и неверные реквизиты', () => {
    const state = emptyAuthState();

    expect(verifyCredentials(state, DEMO_LOGIN, DEMO_PASSWORD)?.login).toBe(DEMO_LOGIN);
    expect(verifyCredentials(state, '  DEMO  ', DEMO_PASSWORD)?.login).toBe(DEMO_LOGIN);
    expect(verifyCredentials(state, DEMO_LOGIN, 'неверный')).toBeNull();
    expect(verifyCredentials(state, 'unknown', DEMO_PASSWORD)).toBeNull();
    expect(verifyCredentials(state, DEMO_LOGIN, '')).toBeNull();
  });

  it('хеш детерминирован, зависит от соли и не совпадает с паролем', () => {
    const first = hashPassword('salt-a', DEMO_PASSWORD);
    expect(hashPassword('salt-a', DEMO_PASSWORD)).toBe(first);
    expect(hashPassword('salt-b', DEMO_PASSWORD)).not.toBe(first);
    expect(hashPassword('salt-a', 'другой')).not.toBe(first);
    expect(first).not.toContain(DEMO_PASSWORD);
  });

  it('сохраняет сессию и последний логин, выход её снимает', () => {
    const state = emptyAuthState();
    const account = state.accounts[0];

    const signed = signIn(state, account, ' demo ');
    expect(signed.session?.accountId).toBe(account.id);
    expect(signed.lastLogin).toBe('demo');

    saveAuth(signed);
    const loaded = loadAuth();
    expect(loaded.repaired).toBe(false);
    expect(loaded.state.session?.accountId).toBe(account.id);
    expect(loaded.state.lastLogin).toBe('demo');

    expect(signOut(loaded.state).session).toBeNull();
  });

  it('битые данные входа не затрагивают ключи с профилями и отметками', () => {
    const profiles = JSON.stringify([{ id: 'p1', name: 'Сын', color: '#3B5B92', createdAt: '2026-11-01T10:00:00.000Z' }]);
    const records = JSON.stringify({ 'k@2026-11-22T08:00': { status: 'taken' } });
    localStorage.setItem(STORAGE_KEYS.profiles, profiles);
    localStorage.setItem(STORAGE_KEYS.records, records);
    localStorage.setItem(AUTH_KEY, '{не-json');

    const loaded = loadAuth();

    expect(loaded.repaired).toBe(true);
    expect(loaded.state.session).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.profiles)).toBe(profiles);
    expect(localStorage.getItem(STORAGE_KEYS.records)).toBe(records);
  });

  it('снимает устаревшую сессию и восстанавливает демо-аккаунт', () => {
    localStorage.setItem(
      AUTH_KEY,
      JSON.stringify({
        schemaVersion: 1,
        accounts: [],
        session: { accountId: 'ghost', signedInAt: '2026-11-22T10:00:00.000Z' },
        lastLogin: null,
      }),
    );

    const loaded = loadAuth();

    expect(loaded.state.session).toBeNull();
    expect(loaded.state.accounts.some((account) => account.login === DEMO_LOGIN)).toBe(true);
  });
});
