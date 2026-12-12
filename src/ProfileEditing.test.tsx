// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from './App';
import { ACCOUNT_DEMO_ID, DEMO_LOGIN, DEMO_PASSWORD } from './auth';
import { todayISO, weekdayIndex } from './schedule';
import { accountStorageKeys } from './storage';
import { WEEKDAY_LABELS } from './types';

type User = ReturnType<typeof userEvent.setup>;

const demoKeys = accountStorageKeys(ACCOUNT_DEMO_ID);

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

async function signIn(user: User): Promise<void> {
  await screen.findByRole('heading', { name: 'Вход' });
  await user.clear(screen.getByLabelText('Логин'));
  await user.type(screen.getByLabelText('Логин'), DEMO_LOGIN);
  await user.clear(screen.getByLabelText('Пароль'));
  await user.type(screen.getByLabelText('Пароль'), DEMO_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Войти' }));
  await screen.findByRole('heading', { name: 'Сегодня' });
}

async function acceptDisclaimer(user: User): Promise<void> {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Понятно' }));
}

describe('Редактирование профиля', () => {
  it('сохраняет id профиля и связи с препаратом и историей приёма', async () => {
    const user = userEvent.setup();
    const app = render(<App />);
    await signIn(user);
    await acceptDisclaimer(user);

    // Создаём профиль и препарат, чтобы проверить связи после редактирования.
    await user.click(screen.getByRole('button', { name: 'Семья' }));
    await user.type(screen.getByLabelText('Имя профиля'), 'Сын');
    await user.selectOptions(screen.getByLabelText('Родство (необязательно)'), 'child');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    const createdProfiles = JSON.parse(localStorage.getItem(demoKeys.profiles) ?? '[]') as Array<{
      id: string;
      createdAt: string;
    }>;
    expect(createdProfiles).toHaveLength(1);
    const profileId = createdProfiles[0].id;
    const createdAt = createdProfiles[0].createdAt;

    await user.click(screen.getByRole('button', { name: 'Препараты' }));
    await user.click(screen.getByRole('button', { name: 'Добавить препарат' }));
    await user.type(screen.getByLabelText('Название препарата'), 'Амоксициллин');
    await user.click(screen.getByRole('button', { name: WEEKDAY_LABELS[weekdayIndex(todayISO())] }));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Амоксициллин')).toBeInTheDocument();

    // История приёма привязана к профилю через profileId.
    await user.click(screen.getByRole('button', { name: 'Сегодня' }));
    const dose = screen.getByLabelText('Приём 08:00, Амоксициллин');
    await user.click(within(dose).getByRole('button', { name: 'Принято' }));
    await waitFor(() => {
      const records = JSON.parse(localStorage.getItem(demoKeys.records) ?? '{}') as Record<
        string,
        { profileId: string }
      >;
      expect(Object.keys(records)).toHaveLength(1);
      expect(Object.values(records)[0].profileId).toBe(profileId);
    });

    // Редактируем имя, цвет и родство существующего профиля.
    await user.click(screen.getByRole('button', { name: 'Семья' }));
    await user.click(screen.getByRole('button', { name: 'Редактировать профиль Сын' }));

    const nameInput = screen.getByLabelText('Имя профиля');
    expect(nameInput).toHaveValue('Сын');
    expect(screen.getByLabelText('Родство (необязательно)')).toHaveValue('child');

    await user.clear(nameInput);
    await user.type(nameInput, 'Сынок');
    await user.selectOptions(screen.getByLabelText('Родство (необязательно)'), 'other');
    await user.click(screen.getByRole('button', { name: 'Цвет: Терракота' }));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => {
      const profiles = JSON.parse(localStorage.getItem(demoKeys.profiles) ?? '[]') as Array<{
        id: string;
        name: string;
        color: string;
        relation?: string;
        createdAt: string;
      }>;
      expect(profiles).toHaveLength(1);
      expect(profiles[0]).toMatchObject({
        id: profileId,
        name: 'Сынок',
        color: '#A6402F',
        relation: 'other',
        createdAt,
      });
    });

    expect(screen.getByRole('combobox')).toHaveDisplayValue('Сынок');
    expect(screen.getByText('Другое')).toBeInTheDocument();

    const medications = JSON.parse(localStorage.getItem(demoKeys.medications) ?? '[]') as Array<{
      profileId: string;
    }>;
    expect(medications).toHaveLength(1);
    expect(medications[0].profileId).toBe(profileId);

    const records = JSON.parse(localStorage.getItem(demoKeys.records) ?? '{}') as Record<
      string,
      { profileId: string }
    >;
    expect(Object.values(records)[0].profileId).toBe(profileId);

    // Отметка приёма не потерялась после редактирования профиля.
    await user.click(screen.getByRole('button', { name: 'Сегодня' }));
    const doseAfterEdit = screen.getByLabelText('Приём 08:00, Амоксициллин');
    expect(within(doseAfterEdit).getByRole('button', { name: 'Принято' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // После перезагрузки родство читается из канонического поля relation.
    app.unmount();
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Сынок');
    await user.click(screen.getByRole('button', { name: 'Семья' }));
    expect(screen.getByText('Другое')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Редактировать профиль Сынок' }));
    expect(screen.getByLabelText('Родство (необязательно)')).toHaveValue('other');
  });
});
