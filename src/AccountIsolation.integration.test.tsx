// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from './App';
import {
  ACCOUNT_DEMO2_ID,
  ACCOUNT_DEMO_ID,
  DEMO2_LOGIN,
  DEMO2_PASSWORD,
  DEMO_LOGIN,
  DEMO_PASSWORD,
} from './auth';
import { MIGRATION_MARKER_KEY } from './migration';
import { STORAGE_KEYS, accountStorageKeys } from './storage';

type User = ReturnType<typeof userEvent.setup>;

const demoKeys = accountStorageKeys(ACCOUNT_DEMO_ID);
const demo2Keys = accountStorageKeys(ACCOUNT_DEMO2_ID);
const CREATED_AT = '2026-11-01T10:00:00.000Z';

function storedProfiles(keys: ReturnType<typeof accountStorageKeys>): Array<{ id: string; name: string }> {
  return JSON.parse(localStorage.getItem(keys.profiles) ?? '[]') as Array<{ id: string; name: string }>;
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

async function signInAs(user: User, login: string, password: string): Promise<void> {
  await submitCredentials(user, login, password);
  await screen.findByRole('heading', { name: 'Сегодня' });
}

async function acceptDisclaimer(user: User): Promise<void> {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Понятно' }));
}

async function createProfile(user: User, name: string): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Семья' }));
  await user.type(screen.getByLabelText('Имя профиля'), name);
  await user.click(screen.getByRole('button', { name: 'Сохранить' }));
}

async function signOut(user: User): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Настройки' }));
  await user.click(screen.getByRole('button', { name: 'Выйти' }));
  await screen.findByRole('heading', { name: 'Вход' });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

describe('изоляция данных аккаунтов', () => {
  it('разделяет данные demo и demo2 через полный сценарий входа и выхода', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Аккаунт demo: создаём собственный профиль.
    await signInAs(user, DEMO_LOGIN, DEMO_PASSWORD);
    await acceptDisclaimer(user);
    await createProfile(user, 'Сын');

    await waitFor(() =>
      expect(storedProfiles(demoKeys).map((profile) => profile.name)).toEqual(['Сын']),
    );
    expect(storedProfiles(demo2Keys)).toEqual([]);

    // Аккаунт demo2: данные demo не видны.
    await signOut(user);
    await signInAs(user, DEMO2_LOGIN, DEMO2_PASSWORD);
    await acceptDisclaimer(user);

    expect(screen.getByText('Профилей пока нет')).toBeInTheDocument();
    expect(storedProfiles(demo2Keys)).toEqual([]);
    expect(screen.queryByRole('option', { name: 'Сын' })).not.toBeInTheDocument();

    // Аккаунт demo2: создаём отдельные данные.
    await createProfile(user, 'Дочь');
    await waitFor(() =>
      expect(storedProfiles(demo2Keys).map((profile) => profile.name)).toEqual(['Дочь']),
    );
    expect(storedProfiles(demoKeys).map((profile) => profile.name)).toEqual(['Сын']);

    // Возврат в demo: его данные на месте, данные demo2 не появились.
    await signOut(user);
    await signInAs(user, DEMO_LOGIN, DEMO_PASSWORD);

    expect(screen.getByRole('combobox')).toHaveDisplayValue('Сын');
    expect(screen.queryByRole('option', { name: 'Дочь' })).not.toBeInTheDocument();
    expect(storedProfiles(demoKeys).map((profile) => profile.name)).toEqual(['Сын']);
    expect(storedProfiles(demo2Keys).map((profile) => profile.name)).toEqual(['Дочь']);
  });

  it('переносит legacy-данные только в acc-demo и не наполняет acc-demo-2', async () => {
    const user = userEvent.setup();
    const legacy = {
      profiles: JSON.stringify([
        { id: 'p-legacy', name: 'Бабушка', color: '#A8641A', createdAt: CREATED_AT },
      ]),
      medications: JSON.stringify([
        {
          id: 'm-legacy',
          profileId: 'p-legacy',
          name: 'Аспирин',
          form: 'tablet',
          courseStart: '2026-01-01',
          schedules: [
            { id: 's-legacy', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['08:00'] },
          ],
          createdAt: CREATED_AT,
        },
      ]),
      records: JSON.stringify({}),
      settings: JSON.stringify({ onboardingShown: true }),
      meta: JSON.stringify({
        schemaVersion: 1,
        activeProfileId: 'p-legacy',
        createdAt: CREATED_AT,
        lastSavedAt: CREATED_AT,
      }),
    };

    for (const field of Object.keys(legacy) as Array<keyof typeof legacy>) {
      localStorage.setItem(STORAGE_KEYS[field], legacy[field]);
    }

    render(<App />);
    await signInAs(user, DEMO_LOGIN, DEMO_PASSWORD);

    expect(screen.getByRole('combobox')).toHaveDisplayValue('Бабушка');
    await waitFor(() =>
      expect(storedProfiles(demoKeys).map((profile) => profile.name)).toEqual(['Бабушка']),
    );
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).not.toBeNull();
    expect(localStorage.getItem(demo2Keys.profiles)).toBeNull();

    // demo2 не получает legacy-данные.
    await signOut(user);
    await signInAs(user, DEMO2_LOGIN, DEMO2_PASSWORD);
    await acceptDisclaimer(user);

    expect(screen.getByText('Профилей пока нет')).toBeInTheDocument();
    expect(storedProfiles(demo2Keys)).toEqual([]);
    expect(screen.queryByText('Бабушка')).not.toBeInTheDocument();

    // Legacy-ключи не изменены ни одним из входов.
    for (const field of Object.keys(legacy) as Array<keyof typeof legacy>) {
      expect(localStorage.getItem(STORAGE_KEYS[field])).toBe(legacy[field]);
    }
  });
});
