// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from './App';
import {
  ACCOUNT_DEMO_ID,
  AUTH_KEY,
  DEMO_LOGIN,
  DEMO_PASSWORD,
  hashPassword,
} from './auth';
import type { AuthAccount, AuthSession } from './auth';
import { accountStorageKeys } from './storage';

type User = ReturnType<typeof userEvent.setup>;

const demoKeys = accountStorageKeys(ACCOUNT_DEMO_ID);
const CREATED_AT = '2026-11-01T10:00:00.000Z';

function makeAccount(id: string, login: string, password: string): AuthAccount {
  const salt = `salt-${id}`;
  return {
    id,
    login,
    title: 'Тестовый аккаунт',
    passwordSalt: salt,
    passwordHash: hashPassword(salt, password),
    createdAt: CREATED_AT,
  };
}

function authStateJson(accounts: AuthAccount[], session: AuthSession | null): string {
  return JSON.stringify({
    schemaVersion: 1,
    accounts,
    session,
    lastLogin: null,
  });
}

function allStorageKeys(): string[] {
  const keys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (key !== null) keys.push(key);
  }
  return keys;
}

async function submitCredentials(user: User, login: string, password: string): Promise<void> {
  await screen.findByRole('heading', { name: 'Вход' });
  const loginField = screen.getByLabelText('Логин');
  await user.clear(loginField);
  await user.type(loginField, login);
  const passwordField = screen.getByLabelText('Пароль');
  await user.clear(passwordField);
  await user.type(passwordField, password);
  await user.click(screen.getByRole('button', { name: 'Войти' }));
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('авторизация: блокирующие состояния', () => {
  it('блокирует обычный вход при повреждённом AUTH_KEY до успешного восстановления', async () => {
    const user = userEvent.setup();
    const raw = '{не-json';
    localStorage.setItem(AUTH_KEY, raw);

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Данные входа повреждены' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Вход' })).not.toBeInTheDocument();
    expect(localStorage.getItem(AUTH_KEY)).toBe(raw);

    await user.click(screen.getByRole('button', { name: 'Создать резервную копию и восстановить' }));

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();

    const backupKey = allStorageKeys().find((key) => key.startsWith(`${AUTH_KEY}:corrupt:`));
    expect(backupKey).toBeDefined();
    expect(localStorage.getItem(backupKey!)).toBe(raw);

    await submitCredentials(user, DEMO_LOGIN, DEMO_PASSWORD);
    expect(await screen.findByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
  });

  it('не сохраняет auth и не загружает данные при конфликте сверки', async () => {
    const raw = authStateJson([makeAccount(ACCOUNT_DEMO_ID, DEMO_LOGIN, 'чужой-пароль')], null);
    localStorage.setItem(AUTH_KEY, raw);

    render(<App />);

    expect(
      await screen.findByRole('heading', { name: 'Не удалось безопасно сопоставить аккаунты' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Вход' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();
    expect(localStorage.getItem(AUTH_KEY)).toBe(raw);
    expect(localStorage.getItem(demoKeys.meta)).toBeNull();
  });

  it('блокирует неизвестный accountId и не создаёт для него namespace', async () => {
    const raw = authStateJson(
      [
        makeAccount(ACCOUNT_DEMO_ID, DEMO_LOGIN, DEMO_PASSWORD),
        makeAccount('ghost-account', 'eve', 'eve-pass'),
      ],
      { accountId: 'ghost-account', signedInAt: CREATED_AT },
    );
    localStorage.setItem(AUTH_KEY, raw);

    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Аккаунт не поддерживается' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();

    expect(
      allStorageKeys().filter((key) => key.startsWith('medday:v2:ghost-account:')),
    ).toEqual([]);
    expect(localStorage.getItem(demoKeys.meta)).toBeNull();
  });

  it('не загружает данные, если сохранение auth не удалось', async () => {
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole('heading', { name: 'Вход' });

    const realSetItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === AUTH_KEY) throw new Error('quota exceeded');
      realSetItem.call(localStorage, key, value);
    });

    await submitCredentials(user, DEMO_LOGIN, DEMO_PASSWORD);

    expect(await screen.findByRole('heading', { name: 'Не удалось сохранить данные входа' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();
    expect(localStorage.getItem(demoKeys.meta)).toBeNull();

    vi.restoreAllMocks();
    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
  });
});
