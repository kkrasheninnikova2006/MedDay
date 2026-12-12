// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ACCOUNT_DEMO2_ID,
  ACCOUNT_DEMO_ID,
  AUTH_KEY,
  clearAuthBlock,
  DEMO2_LOGIN,
  DEMO2_PASSWORD,
  DEMO_LOGIN,
  DEMO_PASSWORD,
  emptyAuthState,
  hashPassword,
  isAuthBlocked,
  loadAuth,
  reconcileAuthState,
  repairCorruptedAuth,
  saveAuth,
  signIn,
  signOut,
  verifyCredentials,
} from './auth';
import type { AuthAccount, AuthSession, AuthState } from './auth';

const NOW = new Date('2026-12-01T00:00:00.000Z');
const SIGNED_IN_AT = '2026-11-22T10:00:00.000Z';

interface AccountOptions {
  id: string;
  login?: string;
  password?: string;
  salt?: string;
  title?: string;
  createdAt?: string;
}

function makeAccount(options: AccountOptions): AuthAccount {
  const login = options.login ?? DEMO_LOGIN;
  const password = options.password ?? (login === DEMO2_LOGIN ? DEMO2_PASSWORD : DEMO_PASSWORD);
  const salt = options.salt ?? `salt-${options.id}`;
  return {
    id: options.id,
    login,
    title: options.title ?? 'Тестовый аккаунт',
    passwordSalt: salt,
    passwordHash: hashPassword(salt, password),
    createdAt: options.createdAt ?? '2026-11-01T10:00:00.000Z',
  };
}

function stateWith(
  accounts: AuthAccount[],
  session: AuthSession | null = null,
  lastLogin: string | null = null,
): AuthState {
  return { schemaVersion: 1, accounts, session, lastLogin };
}

function demoAccount(): AuthAccount {
  return makeAccount({ id: ACCOUNT_DEMO_ID });
}

function demo2Account(): AuthAccount {
  return makeAccount({ id: ACCOUNT_DEMO2_ID, login: DEMO2_LOGIN });
}

function cloneState(state: AuthState): AuthState {
  return JSON.parse(JSON.stringify(state)) as AuthState;
}

beforeEach(() => {
  vi.restoreAllMocks();
  clearAuthBlock();
  localStorage.clear();
});

describe('auth: фиксированные демо-аккаунты', () => {
  it('создаёт два фиксированных аккаунта и не хранит пароли открытым текстом', () => {
    const state = emptyAuthState();

    expect(state.schemaVersion).toBe(1);
    expect(state.accounts.map((account) => [account.id, account.login])).toEqual([
      [ACCOUNT_DEMO_ID, DEMO_LOGIN],
      [ACCOUNT_DEMO2_ID, DEMO2_LOGIN],
    ]);
    expect(state.session).toBeNull();
    expect(JSON.stringify(state)).not.toContain(DEMO_PASSWORD);
    expect(JSON.stringify(state)).not.toContain(DEMO2_PASSWORD);
  });

  it('проверяет реквизиты обоих аккаунтов', () => {
    const state = emptyAuthState();

    expect(verifyCredentials(state, DEMO_LOGIN, DEMO_PASSWORD)?.id).toBe(ACCOUNT_DEMO_ID);
    expect(verifyCredentials(state, DEMO2_LOGIN, DEMO2_PASSWORD)?.id).toBe(ACCOUNT_DEMO2_ID);
    expect(verifyCredentials(state, '  DEMO  ', DEMO_PASSWORD)?.id).toBe(ACCOUNT_DEMO_ID);
    expect(verifyCredentials(state, DEMO_LOGIN, DEMO2_PASSWORD)).toBeNull();
    expect(verifyCredentials(state, DEMO2_LOGIN, DEMO_PASSWORD)).toBeNull();
    expect(verifyCredentials(state, DEMO_LOGIN, '')).toBeNull();
    expect(verifyCredentials(state, 'unknown', DEMO_PASSWORD)).toBeNull();
  });

  it('проверяет хеш детерминированно и с зависимостью от соли', () => {
    const first = hashPassword('salt-a', DEMO_PASSWORD);
    expect(hashPassword('salt-a', DEMO_PASSWORD)).toBe(first);
    expect(hashPassword('salt-b', DEMO_PASSWORD)).not.toBe(first);
    expect(hashPassword('salt-a', 'другой')).not.toBe(first);
    expect(first).not.toContain(DEMO_PASSWORD);
  });
});

describe('auth: сессия', () => {
  it('сохраняет сессию и последний логин, выход её снимает', () => {
    const state = emptyAuthState();
    const account = verifyCredentials(state, DEMO_LOGIN, DEMO_PASSWORD)!;

    const signed = signIn(state, account, ' demo ');
    expect(signed.session?.accountId).toBe(ACCOUNT_DEMO_ID);
    expect(signed.lastLogin).toBe(DEMO_LOGIN);

    expect(saveAuth(signed).ok).toBe(true);
    const loaded = loadAuth();
    expect(loaded.repaired).toBe(false);
    expect(loaded.problem).toBeNull();
    expect(loaded.state.session?.accountId).toBe(ACCOUNT_DEMO_ID);
    expect(loaded.state.lastLogin).toBe(DEMO_LOGIN);

    expect(signOut(loaded.state).session).toBeNull();
  });

  it('сохраняет signedInAt без изменений при перепривязке старой сессии', () => {
    const legacy = makeAccount({ id: 'legacy-random-id', title: 'Старый демо' });
    const state = stateWith([legacy], { accountId: 'legacy-random-id', signedInAt: SIGNED_IN_AT });

    const result = reconcileAuthState(state, NOW);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.state.session).toEqual({ accountId: ACCOUNT_DEMO_ID, signedInAt: SIGNED_IN_AT });
  });
});

describe('auth: reconcileAuthState', () => {
  it('не меняет уже каноническое состояние', () => {
    const state = emptyAuthState();
    const result = reconcileAuthState(state, NOW);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.changed).toBe(false);
    expect(result.rebound).toEqual([]);
    expect(result.removed).toEqual([]);
  });

  it('переносит старый случайный id demo на acc-demo, сохраняя credentials, title и createdAt', () => {
    const legacy = makeAccount({
      id: 'legacy-random-id',
      title: 'Старый демо',
      salt: 'legacy-salt',
      createdAt: '2026-10-15T09:30:00.000Z',
    });
    const state = stateWith([legacy], { accountId: legacy.id, signedInAt: SIGNED_IN_AT });

    const result = reconcileAuthState(state, NOW);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;

    const demo = result.state.accounts.find((account) => account.id === ACCOUNT_DEMO_ID)!;
    expect(demo).toMatchObject({
      id: ACCOUNT_DEMO_ID,
      login: DEMO_LOGIN,
      title: legacy.title,
      passwordSalt: legacy.passwordSalt,
      passwordHash: legacy.passwordHash,
      createdAt: legacy.createdAt,
    });
    expect(result.state.accounts).toHaveLength(2);
    expect(result.state.accounts.some((account) => account.id === ACCOUNT_DEMO2_ID)).toBe(true);
    expect(result.rebound).toEqual([{ from: 'legacy-random-id', to: ACCOUNT_DEMO_ID }]);
    expect(result.changed).toBe(true);
  });

  it('не перезаписывает существующий demo2 и его credentials', () => {
    const customDemo2 = makeAccount({
      id: ACCOUNT_DEMO2_ID,
      login: DEMO2_LOGIN,
      salt: 'custom-demo2-salt',
      title: 'Мой второй',
      createdAt: '2026-09-01T00:00:00.000Z',
    });
    const state = stateWith([demoAccount(), customDemo2]);

    const result = reconcileAuthState(state, NOW);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    const demo2 = result.state.accounts.find((account) => account.id === ACCOUNT_DEMO2_ID)!;
    expect(demo2).toEqual(customDemo2);
    expect(result.state.accounts).toHaveLength(2);
  });

  it('переносит случайный id demo2 на acc-demo-2', () => {
    const legacy = makeAccount({ id: 'legacy-demo2', login: DEMO2_LOGIN });
    const state = stateWith([demoAccount(), legacy]);

    const result = reconcileAuthState(state, NOW);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.state.accounts.map((account) => account.id)).toEqual([
      ACCOUNT_DEMO_ID,
      ACCOUNT_DEMO2_ID,
    ]);
    expect(result.rebound).toEqual([{ from: 'legacy-demo2', to: ACCOUNT_DEMO2_ID }]);
  });

  it('сворачивает эквивалентные дубликаты demo детерминированно, независимо от порядка', () => {
    const older = makeAccount({ id: 'demo-older', createdAt: '2026-10-01T00:00:00.000Z' });
    const newer = makeAccount({ id: 'demo-newer', createdAt: '2026-11-01T00:00:00.000Z' });
    const third = makeAccount({ id: 'demo-third', createdAt: '2026-12-01T00:00:00.000Z' });
    const second = demo2Account();
    const records = [older, newer, third, second];

    const permutations = [
      [0, 1, 2, 3],
      [3, 2, 1, 0],
      [1, 3, 0, 2],
    ].map((order) =>
      reconcileAuthState(
        stateWith(order.map((index) => records[index])),
        NOW,
      ),
    );

    expect(permutations[0].status).toBe('ok');
    if (permutations[0].status !== 'ok') return;

    const demos = permutations[0].state.accounts.filter((account) => account.login === DEMO_LOGIN);
    expect(demos).toHaveLength(1);
    expect(demos[0].id).toBe(ACCOUNT_DEMO_ID);
    expect(demos[0].createdAt).toBe('2026-10-01T00:00:00.000Z');
    expect(permutations[0].removed.sort()).toEqual(['demo-newer', 'demo-third']);

    const serialized = permutations.map((result) => {
      expect(result.status).toBe('ok');
      return result.status === 'ok' ? JSON.stringify(result.state) : '';
    });
    expect(new Set(serialized).size).toBe(1);
  });

  it('возвращает конфликт при неподтверждённых credentials и не меняет состояние', () => {
    const valid = demoAccount();
    const broken = makeAccount({ id: 'demo-broken', password: 'другой' });
    const state = stateWith([valid, broken]);
    const snapshot = cloneState(state);

    const result = reconcileAuthState(state, NOW);

    expect(result).toEqual({
      status: 'conflict',
      conflict: {
        code: 'unverified-credentials',
        message: expect.stringContaining('demo'),
        accountIds: ['demo-broken'],
      },
    });
    expect(JSON.stringify(state)).toBe(JSON.stringify(snapshot));
  });

  it('возвращает конфликт при неподтверждённых credentials demo2', () => {
    const broken = makeAccount({ id: 'demo2-broken', login: DEMO2_LOGIN, password: 'чужой' });

    const result = reconcileAuthState(stateWith([demoAccount(), broken]), NOW);

    expect(result.status).toBe('conflict');
    if (result.status !== 'conflict') return;
    expect(result.conflict.code).toBe('unverified-credentials');
    expect(result.conflict.accountIds).toEqual(['demo2-broken']);
  });

  it('возвращает конфликт, если канонический id занят другим логином', () => {
    const alien = makeAccount({ id: ACCOUNT_DEMO_ID, login: DEMO2_LOGIN });

    const result = reconcileAuthState(stateWith([alien]), NOW);

    expect(result.status).toBe('conflict');
    if (result.status !== 'conflict') return;
    expect(result.conflict.code).toBe('reserved-account-id');
    expect(result.conflict.accountIds).toEqual([ACCOUNT_DEMO_ID]);
  });

  it('возвращает конфликт при дублирующемся id', () => {
    const first = demoAccount();
    const second = makeAccount({ id: ACCOUNT_DEMO_ID, login: DEMO2_LOGIN });

    const result = reconcileAuthState(stateWith([first, second]), NOW);

    expect(result.status).toBe('conflict');
    if (result.status !== 'conflict') return;
    expect(result.conflict.code).toBe('duplicate-account-id');
  });

  it('перенаправляет сессию удалённого дубликата на acc-demo', () => {
    const canonical = demoAccount();
    const extra = makeAccount({ id: 'demo-extra', createdAt: '2026-12-05T00:00:00.000Z' });
    const state = stateWith([canonical, extra], { accountId: 'demo-extra', signedInAt: SIGNED_IN_AT });

    const result = reconcileAuthState(state, NOW);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.state.session).toEqual({ accountId: ACCOUNT_DEMO_ID, signedInAt: SIGNED_IN_AT });
  });

  it('снимает сессию, указывающую на несуществующий аккаунт', () => {
    const state = emptyAuthState();
    state.session = { accountId: 'ghost', signedInAt: SIGNED_IN_AT };

    const result = reconcileAuthState(state, NOW);

    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.state.session).toBeNull();
  });

  it('даёт одинаковый результат при любом порядке входных записей', () => {
    const records = [
      makeAccount({ id: 'legacy-a', createdAt: '2026-10-01T00:00:00.000Z' }),
      makeAccount({ id: 'legacy-b', createdAt: '2026-10-02T00:00:00.000Z' }),
      makeAccount({ id: 'legacy-c', login: DEMO2_LOGIN }),
    ];
    const session = { accountId: 'legacy-b', signedInAt: SIGNED_IN_AT };

    const variants = [
      [0, 1, 2],
      [2, 1, 0],
      [1, 2, 0],
      [0, 2, 1],
    ].map((order) =>
      reconcileAuthState(stateWith(order.map((index) => records[index]), { ...session }), NOW),
    );

    const serialized = variants.map((result) => {
      expect(result.status).toBe('ok');
      return result.status === 'ok' ? JSON.stringify(result.state) : '';
    });
    expect(new Set(serialized).size).toBe(1);
  });
});

describe('auth: проверка реквизитов при дубликатах', () => {
  it('выбирает каноническую запись независимо от порядка массива', () => {
    const canonical = demoAccount();
    const extra = makeAccount({ id: 'demo-extra' });

    for (const accounts of [[extra, canonical], [canonical, extra]]) {
      const account = verifyCredentials(stateWith(accounts), DEMO_LOGIN, DEMO_PASSWORD);
      expect(account?.id).toBe(ACCOUNT_DEMO_ID);
    }
  });

  it('отказывает при неоднозначных дубликатах без канонического id', () => {
    const first = makeAccount({ id: 'demo-a' });
    const second = makeAccount({ id: 'demo-b' });

    for (const accounts of [[first, second], [second, first]]) {
      expect(verifyCredentials(stateWith(accounts), DEMO_LOGIN, DEMO_PASSWORD)).toBeNull();
    }
  });

  it('отказывает, если среди записей с логином есть неподтверждённая', () => {
    const valid = demoAccount();
    const broken = makeAccount({ id: 'demo-broken', password: 'чужой' });

    for (const accounts of [[valid, broken], [broken, valid]]) {
      expect(verifyCredentials(stateWith(accounts), DEMO_LOGIN, DEMO_PASSWORD)).toBeNull();
    }
  });
});

describe('auth: повреждённый AUTH_KEY', () => {
  it('loadAuth возвращает исходную строку и не трогает ключ', () => {
    const raw = '{не-json';
    localStorage.setItem(AUTH_KEY, raw);

    const loaded = loadAuth();

    expect(loaded.repaired).toBe(true);
    expect(loaded.problem).toBe('corrupted');
    expect(loaded.raw).toBe(raw);
    expect(loaded.blocked).toBe(false);
    expect(loaded.state.accounts.map((account) => account.id)).toEqual([
      ACCOUNT_DEMO_ID,
      ACCOUNT_DEMO2_ID,
    ]);
    expect(localStorage.getItem(AUTH_KEY)).toBe(raw);
  });

  it('loadAuth читает корректное состояние без ремонта', () => {
    const state = emptyAuthState();
    localStorage.setItem(AUTH_KEY, JSON.stringify(state));

    const loaded = loadAuth();

    expect(loaded.repaired).toBe(false);
    expect(loaded.problem).toBeNull();
    expect(loaded.raw).toBe(JSON.stringify(state));
    expect(loaded.state.accounts).toHaveLength(2);
  });

  it('создаёт уникальную резервную копию и только потом очищает AUTH_KEY', () => {
    const raw = '{"accounts": "битые"}';
    localStorage.setItem(AUTH_KEY, raw);

    const result = repairCorruptedAuth();

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.backupKey).toContain(`${AUTH_KEY}:corrupt:`);
    expect(localStorage.getItem(result.backupKey!)).toBe(raw);
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();
    expect(isAuthBlocked()).toBe(false);
  });

  it('создаёт разные резервные копии для разных повреждённых строк', () => {
    localStorage.setItem(AUTH_KEY, 'первая');
    const first = repairCorruptedAuth();
    localStorage.setItem(AUTH_KEY, 'вторая');
    const second = repairCorruptedAuth();

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(first.backupKey).not.toBe(second.backupKey);
    expect(localStorage.getItem(first.backupKey!)).toBe('первая');
    expect(localStorage.getItem(second.backupKey!)).toBe('вторая');
  });

  it('не ремонтирует корректный ключ', () => {
    const raw = JSON.stringify(emptyAuthState());
    localStorage.setItem(AUTH_KEY, raw);

    const result = repairCorruptedAuth();

    expect(result).toEqual({ ok: true, backupKey: null });
    expect(localStorage.getItem(AUTH_KEY)).toBe(raw);
  });

  it('при ошибке записи резервной копии оставляет AUTH_KEY нетронутым и блокирует вход', () => {
    const raw = '{не-json';
    localStorage.setItem(AUTH_KEY, raw);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    const result = repairCorruptedAuth();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.phase).toBe('backup-write');
    expect(isAuthBlocked()).toBe(true);
    expect(localStorage.getItem(AUTH_KEY)).toBe(raw);
    expect(verifyCredentials(emptyAuthState(), DEMO_LOGIN, DEMO_PASSWORD)).toBeNull();
  });

  it('при несовпадении резервной копии оставляет AUTH_KEY нетронутым и блокирует вход', () => {
    const raw = '{не-json';
    localStorage.setItem(AUTH_KEY, raw);
    const realGet = Storage.prototype.getItem;
    const realSet = Storage.prototype.setItem;
    const written = new Set<string>();

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string, value: string) => {
      realSet.call(localStorage, key, value);
      written.add(key);
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key: string) => {
      if (written.has(key)) return 'подменённая копия';
      return realGet.call(localStorage, key);
    });

    const result = repairCorruptedAuth();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.phase).toBe('backup-verify');
    expect(isAuthBlocked()).toBe(true);
    expect(realGet.call(localStorage, AUTH_KEY)).toBe(raw);
  });

  it('при ошибке очистки оставляет AUTH_KEY нетронутым и блокирует вход', () => {
    const raw = '{не-json';
    localStorage.setItem(AUTH_KEY, raw);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('remove denied');
    });

    const result = repairCorruptedAuth();

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.phase).toBe('clear');
    expect(isAuthBlocked()).toBe(true);
    expect(localStorage.getItem(AUTH_KEY)).toBe(raw);
  });

  it('clearAuthBlock снимает блокировку после ручного вмешательства', () => {
    localStorage.setItem(AUTH_KEY, '{не-json');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    repairCorruptedAuth();
    expect(isAuthBlocked()).toBe(true);

    clearAuthBlock();
    expect(isAuthBlocked()).toBe(false);
    expect(verifyCredentials(emptyAuthState(), DEMO_LOGIN, DEMO_PASSWORD)?.id).toBe(ACCOUNT_DEMO_ID);
  });
});

describe('auth: запись AUTH_KEY с проверкой', () => {
  it('подтверждает успешную запись обратным чтением', () => {
    const state = emptyAuthState();

    const result = saveAuth(state);

    expect(result).toMatchObject({ ok: true, status: 'saved', blocked: false });
    expect(localStorage.getItem(AUTH_KEY)).toBe(JSON.stringify(state));
  });

  it('не пишет при недоступном хранилище и сохраняет предыдущее значение', () => {
    const previous = JSON.stringify(emptyAuthState());
    localStorage.setItem(AUTH_KEY, previous);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });

    const result = saveAuth(emptyAuthState());

    expect(result).toMatchObject({ ok: false, status: 'storage-unavailable', blocked: false });
    expect(localStorage.getItem(AUTH_KEY)).toBe(previous);
  });

  it('восстанавливает предыдущую строку, если чтение после записи не совпало', () => {
    const previous = JSON.stringify(emptyAuthState());
    localStorage.setItem(AUTH_KEY, previous);
    const realGet = Storage.prototype.getItem;
    let authReads = 0;

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key: string) => {
      if (key !== AUTH_KEY) return realGet.call(localStorage, key);
      authReads += 1;
      if (authReads === 1) return previous;
      if (authReads === 2) return 'подменённое значение';
      return realGet.call(localStorage, key);
    });

    const result = saveAuth(emptyAuthState());

    expect(result).toMatchObject({ ok: false, status: 'verification-failed', blocked: false });
    expect(realGet.call(localStorage, AUTH_KEY)).toBe(previous);
    expect(isAuthBlocked()).toBe(false);
  });

  it('блокирует авторизацию, если восстановление предыдущей строки не удалось', () => {
    const previous = JSON.stringify(emptyAuthState());
    localStorage.setItem(AUTH_KEY, previous);
    const realGet = Storage.prototype.getItem;
    let authReads = 0;

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation((key: string) => {
      if (key !== AUTH_KEY) return realGet.call(localStorage, key);
      authReads += 1;
      if (authReads === 1) return previous;
      return 'повреждённое значение';
    });

    const result = saveAuth(emptyAuthState());

    expect(result).toMatchObject({ ok: false, status: 'restore-failed', blocked: true });
    expect(isAuthBlocked()).toBe(true);
    expect(verifyCredentials(emptyAuthState(), DEMO_LOGIN, DEMO_PASSWORD)).toBeNull();
  });
});
