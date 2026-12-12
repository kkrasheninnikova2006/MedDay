// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from './App';
import { DEMO_LOGIN, DEMO_PASSWORD } from './auth';
import { STORAGE_KEYS } from './storage';

const CREATED_AT = '2026-11-01T10:00:00.000Z';

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

async function signIn(): Promise<void> {
  const user = userEvent.setup();
  await screen.findByRole('heading', { name: 'Вход' });
  await user.clear(screen.getByLabelText('Логин'));
  await user.type(screen.getByLabelText('Логин'), DEMO_LOGIN);
  await user.clear(screen.getByLabelText('Пароль'));
  await user.type(screen.getByLabelText('Пароль'), DEMO_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Войти' }));
  await screen.findByRole('heading', { name: 'Сегодня' });
}

describe('Уведомление о карантине профилей', () => {
  it('показывает нейтральный статус на экране «Семья» и не раскрывает сырые данные', async () => {
    localStorage.setItem(
      STORAGE_KEYS.profiles,
      JSON.stringify([
        { id: 'p-valid', name: 'Сын', color: '#3B5B92', createdAt: CREATED_AT },
        { id: 'quarantine-secret', name: '', color: '#A6402F', createdAt: CREATED_AT },
      ]),
    );
    localStorage.setItem(STORAGE_KEYS.medications, '[]');
    localStorage.setItem(STORAGE_KEYS.records, '{}');
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ onboardingShown: true }));
    localStorage.setItem(
      STORAGE_KEYS.meta,
      JSON.stringify({
        schemaVersion: 1,
        activeProfileId: 'p-valid',
        createdAt: CREATED_AT,
        lastSavedAt: CREATED_AT,
      }),
    );

    const user = userEvent.setup();
    render(<App />);
    await signIn();

    await user.click(screen.getByRole('button', { name: 'Семья' }));

    const notice = await screen.findByRole('status');
    expect(notice).toHaveTextContent(
      'Некоторые профили не удалось прочитать — они временно скрыты. Данные сохранены без изменений.',
    );
    expect(notice).not.toHaveTextContent('quarantine-secret');
    expect(screen.queryByText('quarantine-secret')).not.toBeInTheDocument();
  });
});
