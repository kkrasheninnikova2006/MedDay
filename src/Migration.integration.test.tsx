// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from './App';
import { ACCOUNT_DEMO_ID, DEMO_LOGIN, DEMO_PASSWORD } from './auth';
import { MIGRATION_MARKER_KEY } from './migration';
import { STORAGE_KEYS, accountStorageKeys } from './storage';

type User = ReturnType<typeof userEvent.setup>;

const demoKeys = accountStorageKeys(ACCOUNT_DEMO_ID);
const CREATED_AT = '2026-11-01T10:00:00.000Z';

interface LegacySeed {
  profiles: string;
  medications: string;
  records: string;
  settings: string;
  meta: string;
}

function seedLegacyState(): LegacySeed {
  const seed: LegacySeed = {
    profiles: JSON.stringify([
      { id: 'p-legacy', name: 'Бабушка', color: '#A8641A', createdAt: CREATED_AT },
    ]),
    medications: JSON.stringify([]),
    records: JSON.stringify({}),
    settings: JSON.stringify({ onboardingShown: true }),
    meta: JSON.stringify({
      schemaVersion: 1,
      activeProfileId: 'p-legacy',
      createdAt: CREATED_AT,
      lastSavedAt: CREATED_AT,
    }),
  };

  localStorage.setItem(STORAGE_KEYS.profiles, seed.profiles);
  localStorage.setItem(STORAGE_KEYS.medications, seed.medications);
  localStorage.setItem(STORAGE_KEYS.records, seed.records);
  localStorage.setItem(STORAGE_KEYS.settings, seed.settings);
  localStorage.setItem(STORAGE_KEYS.meta, seed.meta);
  return seed;
}

async function submitCredentials(user: User): Promise<void> {
  await screen.findByRole('heading', { name: 'Вход' });
  const loginField = screen.getByLabelText('Логин');
  await user.clear(loginField);
  await user.type(loginField, DEMO_LOGIN);
  const passwordField = screen.getByLabelText('Пароль');
  await user.clear(passwordField);
  await user.type(passwordField, DEMO_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Войти' }));
}

async function signIn(user: User): Promise<void> {
  await submitCredentials(user);
  await screen.findByRole('heading', { name: 'Сегодня' });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('миграция legacy-данных через приложение', () => {
  it('не загружает данные и не пишет autosave при конфликте миграции', async () => {
    const user = userEvent.setup();
    const legacyProfiles = JSON.stringify([
      { id: 'p-legacy', name: 'Бабушка', color: '#A8641A', createdAt: CREATED_AT },
    ]);
    const existingV2 = JSON.stringify([
      { id: 'p-v2', name: 'Уже в аккаунте', color: '#3B5B92', createdAt: CREATED_AT },
    ]);
    localStorage.setItem(STORAGE_KEYS.profiles, legacyProfiles);
    localStorage.setItem(demoKeys.profiles, existingV2);

    render(<App />);
    await submitCredentials(user);

    expect(await screen.findByRole('heading', { name: 'Данные не перенесены' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();
    // Существующее v2-значение не перезаписано, autosave не выполнялся.
    expect(localStorage.getItem(demoKeys.profiles)).toBe(existingV2);
    expect(localStorage.getItem(demoKeys.meta)).toBeNull();
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();
    expect(localStorage.getItem(STORAGE_KEYS.profiles)).toBe(legacyProfiles);
  });

  it('блокирует загрузку при ошибке миграции и завершает её после повтора', async () => {
    const user = userEvent.setup();
    const seed = seedLegacyState();
    const realSetItem = Storage.prototype.setItem;

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((key: string, value: string) => {
      if (key === demoKeys.records) throw new Error('quota exceeded');
      realSetItem.call(localStorage, key, value);
    });

    render(<App />);
    await submitCredentials(user);

    expect(await screen.findByRole('heading', { name: 'Не удалось перенести данные' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();
    // Часть ключей уже скопирована, проблемный ключ не записан.
    expect(localStorage.getItem(demoKeys.profiles)).toBe(seed.profiles);
    expect(localStorage.getItem(demoKeys.records)).toBeNull();
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).toBeNull();

    vi.restoreAllMocks();
    await user.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
    expect(await screen.findByRole('combobox')).toHaveDisplayValue('Бабушка');
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).not.toBeNull();
    await waitFor(() => expect(localStorage.getItem(demoKeys.records)).toBe('{}'));
  });

  it('сброс данных аккаунта не удаляет legacy-ключи и маркер миграции', async () => {
    const user = userEvent.setup();
    const corrupt = '{не-json';
    localStorage.setItem(STORAGE_KEYS.profiles, corrupt);

    render(<App />);
    await submitCredentials(user);

    expect(
      await screen.findByRole('heading', { name: 'Не удалось прочитать сохранённые данные' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Сбросить данные' }));

    expect(await screen.findByText('Профилей пока нет')).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(demoKeys.profiles)).toBe('[]'));
    expect(localStorage.getItem(STORAGE_KEYS.profiles)).toBe(corrupt);
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).not.toBeNull();
  });

  it('повторный запуск после успешной миграции не копирует legacy заново', async () => {
    const user = userEvent.setup();
    seedLegacyState();

    const first = render(<App />);
    await signIn(user);
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Бабушка');
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).not.toBeNull();

    const changedLegacy = JSON.stringify([
      { id: 'p-new', name: 'Новая', color: '#000000', createdAt: CREATED_AT },
    ]);
    localStorage.setItem(STORAGE_KEYS.profiles, changedLegacy);

    first.unmount();
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Бабушка');
    expect(screen.queryByText('Новая')).not.toBeInTheDocument();

    const migrated = JSON.parse(localStorage.getItem(demoKeys.profiles) ?? '[]') as Array<{
      name: string;
    }>;
    expect(migrated.map((profile) => profile.name)).toEqual(['Бабушка']);
    expect(localStorage.getItem(STORAGE_KEYS.profiles)).toBe(changedLegacy);
  });
});
