// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from './App';
import { ACCOUNT_DEMO_ID, DEMO_LOGIN, DEMO_PASSWORD } from './auth';
import { addDays, todayISO } from './schedule';
import { STORAGE_KEYS, accountStorageKeys } from './storage';
import type { DoseRecord, Medication, Profile } from './types';

type User = ReturnType<typeof userEvent.setup>;

const demoKeys = accountStorageKeys(ACCOUNT_DEMO_ID);

const CREATED_AT = '2026-11-01T10:00:00.000Z';

const PROFILE_1: Profile = { id: 'p-1', name: 'Сын', color: '#3B5B92', createdAt: CREATED_AT };
const PROFILE_2: Profile = { id: 'p-2', name: 'Мама', color: '#3F7D5B', createdAt: CREATED_AT };

function makeMedication(id: string, profileId: string, name: string): Medication {
  return {
    id,
    profileId,
    name,
    dosage: '1 таблетка',
    form: 'tablet',
    courseStart: '2020-01-01',
    schedules: [{ id: `s-${id}`, type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['08:00'] }],
    createdAt: CREATED_AT,
  };
}

/** Отметка в формате приложения: ключ совпадает с расписанием препарата. */
function seedRecord(
  plannedAt: string,
  profileId: string,
  medicationId: string,
  name: string,
  status: DoseRecord['status'] = 'taken',
): DoseRecord {
  const scheduleId = `s-${medicationId}`;
  return {
    key: `${scheduleId}@${plannedAt}`,
    profileId,
    medicationId,
    scheduleId,
    plannedAt,
    status,
    recordedAt: `${plannedAt.slice(0, 10)}T09:00:00.000Z`,
    medSnapshot: { name, dosage: '1 таблетка', form: 'tablet' },
  };
}

/** Кладёт данные так, как их сохранило бы приложение; вход остаётся через форму. */
function seedState(
  profiles: Profile[],
  medications: Medication[],
  records: Record<string, DoseRecord> = {},
) {
  localStorage.setItem(STORAGE_KEYS.profiles, JSON.stringify(profiles));
  localStorage.setItem(STORAGE_KEYS.medications, JSON.stringify(medications));
  localStorage.setItem(STORAGE_KEYS.records, JSON.stringify(records));
  localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ onboardingShown: true }));
  localStorage.setItem(
    STORAGE_KEYS.meta,
    JSON.stringify({
      schemaVersion: 1,
      activeProfileId: profiles[0]?.id ?? null,
      createdAt: CREATED_AT,
      lastSavedAt: CREATED_AT,
    }),
  );
}

async function signIn(user: User): Promise<void> {
  await screen.findByRole('heading', { name: 'Вход' });
  await user.type(screen.getByLabelText('Логин'), DEMO_LOGIN);
  await user.type(screen.getByLabelText('Пароль'), DEMO_PASSWORD);
  await user.click(screen.getByRole('button', { name: 'Войти' }));
  await screen.findByRole('heading', { name: 'Сегодня' });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

describe('навигация и календарь в приложении', () => {
  it('показывает четыре вкладки в утверждённом порядке', async () => {
    const user = userEvent.setup();
    seedState([], []);
    render(<App />);
    await signIn(user);

    const nav = screen.getByRole('navigation', { name: 'Основная навигация' });
    const tabs = within(nav).getAllByRole('button');
    expect(tabs).toHaveLength(4);
    expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
      'Сегодня',
      'Календарь',
      'Препараты',
      'Семья',
    ]);

    await user.click(within(nav).getByRole('button', { name: 'Календарь' }));
    expect(screen.getByRole('heading', { name: 'Календарь' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Календарь' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    await user.click(within(nav).getByRole('button', { name: 'Препараты' }));
    expect(screen.getByRole('heading', { name: 'Препараты' })).toBeInTheDocument();

    await user.click(within(nav).getByRole('button', { name: 'Семья' }));
    expect(screen.getByRole('heading', { name: 'Семья' })).toBeInTheDocument();
  });

  it('открытие календаря и переходы по датам не создают записи DoseRecord', async () => {
    const user = userEvent.setup();
    seedState([PROFILE_1], [makeMedication('m-1', PROFILE_1.id, 'Амоксициллин')]);
    render(<App />);
    await signIn(user);

    await waitFor(() => expect(localStorage.getItem(demoKeys.records)).toBe('{}'));

    await user.click(screen.getByRole('button', { name: 'Календарь' }));
    expect(screen.getByLabelText('Приём 08:00, Амоксициллин')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Следующий месяц' }));
    await user.click(screen.getByRole('button', { name: 'Предыдущий месяц' }));
    await user.click(screen.getByRole('button', { name: 'Неделя' }));
    await user.click(screen.getByRole('button', { name: 'Следующая неделя' }));
    await user.click(screen.getByRole('button', { name: 'Предыдущая неделя' }));
    await user.click(screen.getByRole('button', { name: 'Перейти к сегодняшнему дню' }));
    await user.click(screen.getByRole('button', { name: 'Месяц' }));

    expect(localStorage.getItem(demoKeys.records)).toBe('{}');
  });

  it('показывает расписание активного профиля и обновляет его при переключении', async () => {
    const user = userEvent.setup();
    seedState(
      [PROFILE_1, PROFILE_2],
      [
        makeMedication('m-1', PROFILE_1.id, 'Амоксициллин'),
        makeMedication('m-2', PROFILE_2.id, 'Ибупрофен'),
      ],
    );
    render(<App />);
    await signIn(user);

    await user.click(screen.getByRole('button', { name: 'Календарь' }));
    expect(screen.getByText('Расписание профиля «Сын»')).toBeInTheDocument();
    expect(screen.getByLabelText('Приём 08:00, Амоксициллин')).toBeInTheDocument();
    expect(screen.queryByLabelText('Приём 08:00, Ибупрофен')).not.toBeInTheDocument();

    const select = screen.getByRole('combobox');
    await user.selectOptions(
      select,
      within(select).getByRole('option', { name: 'Мама' }) as HTMLOptionElement,
    );

    expect(screen.getByText('Расписание профиля «Мама»')).toBeInTheDocument();
    expect(screen.getByLabelText('Приём 08:00, Ибупрофен')).toBeInTheDocument();
    expect(screen.queryByLabelText('Приём 08:00, Амоксициллин')).not.toBeInTheDocument();

    await user.selectOptions(
      select,
      within(select).getByRole('option', { name: 'Сын' }) as HTMLOptionElement,
    );
    expect(screen.getByLabelText('Приём 08:00, Амоксициллин')).toBeInTheDocument();
  });

  it('не даёт отметить приём на будущую дату', async () => {
    const user = userEvent.setup();
    seedState([PROFILE_1], [makeMedication('m-1', PROFILE_1.id, 'Амоксициллин')]);
    render(<App />);
    await signIn(user);

    await user.click(screen.getByRole('button', { name: 'Календарь' }));
    await user.click(screen.getByRole('button', { name: 'Неделя' }));
    await user.click(screen.getByRole('button', { name: 'Следующая неделя' }));

    expect(screen.getByText(/Будущая дата ·/)).toBeInTheDocument();
    expect(screen.getByText(/Будущая дата доступна только для просмотра/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Принято' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Пропущено' })).not.toBeInTheDocument();
    expect(localStorage.getItem(demoKeys.records)).toBe('{}');

    // Текущая дата по-прежнему доступна для отметки.
    await user.click(screen.getByRole('button', { name: 'Перейти к сегодняшнему дню' }));
    await user.click(screen.getByRole('button', { name: 'Принято' }));
    await waitFor(() =>
      expect(localStorage.getItem(demoKeys.records)).toContain('"status":"taken"'),
    );
  });

  it('строит историю по сохранённым отметкам и фильтрует по периоду', async () => {
    const user = userEvent.setup();
    const today = todayISO();
    const recentAt = `${addDays(today, -1)}T08:00`;
    const weekAt = `${addDays(today, -10)}T08:00`;
    const oldAt = `${addDays(today, -40)}T08:00`;
    const records = {
      [`s-m-1@${recentAt}`]: seedRecord(recentAt, PROFILE_1.id, 'm-1', 'Амоксициллин'),
      [`s-m-1@${weekAt}`]: seedRecord(weekAt, PROFILE_1.id, 'm-1', 'Амоксициллин', 'skipped'),
      [`s-m-1@${oldAt}`]: seedRecord(oldAt, PROFILE_1.id, 'm-1', 'Амоксициллин'),
    };

    seedState([PROFILE_1], [makeMedication('m-1', PROFILE_1.id, 'Амоксициллин')], records);
    render(<App />);
    await signIn(user);

    expect(screen.queryByRole('group', { name: 'Режим календаря' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Календарь' }));
    await user.click(screen.getByRole('button', { name: 'История' }));

    expect(screen.getByRole('group', { name: 'Режим календаря' })).toBeInTheDocument();
    expect(screen.getByText('История приёма профиля «Сын»')).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.getByText('Показано: 2 приёма')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '7 дней' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Всё время' }));
    expect(screen.getAllByRole('article')).toHaveLength(3);

    expect(JSON.parse(localStorage.getItem(demoKeys.records) ?? '{}')).toEqual(records);
  });

  it('показывает снапшот отметки и помечает приём вне текущего расписания', async () => {
    const user = userEvent.setup();
    const at = `${addDays(todayISO(), -2)}T08:00`;
    const medication = makeMedication('m-1', PROFILE_1.id, 'Новое название');
    medication.schedules = [
      {
        id: 's-m-1',
        type: 'weekly',
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        times: ['09:00'],
      },
    ];
    const record = seedRecord(at, PROFILE_1.id, 'm-1', 'Старое название');

    seedState([PROFILE_1], [medication], { [record.key]: record });
    render(<App />);
    await signIn(user);

    await user.click(screen.getByRole('button', { name: 'Календарь' }));
    await user.click(screen.getByRole('button', { name: 'История' }));

    const row = screen.getByRole('article');
    expect(within(row).getByText('Старое название')).toBeInTheDocument();
    expect(within(row).getByText('Вне текущего расписания')).toBeInTheDocument();
  });

  it('при смене активного профиля сбрасывает фильтры истории', async () => {
    const user = userEvent.setup();
    const at = `${addDays(todayISO(), -1)}T08:00`;
    const firstRecord = seedRecord(at, PROFILE_1.id, 'm-1', 'Амоксициллин');
    const secondRecord = seedRecord(at, PROFILE_2.id, 'm-2', 'Ибупрофен');

    seedState(
      [PROFILE_1, PROFILE_2],
      [
        makeMedication('m-1', PROFILE_1.id, 'Амоксициллин'),
        makeMedication('m-2', PROFILE_2.id, 'Ибупрофен'),
      ],
      { [firstRecord.key]: firstRecord, [secondRecord.key]: secondRecord },
    );
    render(<App />);
    await signIn(user);

    await user.click(screen.getByRole('button', { name: 'Календарь' }));
    await user.click(screen.getByRole('button', { name: 'История' }));

    expect(screen.getByLabelText('Профиль')).toHaveValue(PROFILE_1.id);
    expect(screen.getAllByRole('article')).toHaveLength(1);

    await user.selectOptions(screen.getByLabelText('Профиль'), 'all');
    expect(screen.getAllByRole('article')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '7 дней' }));
    await user.selectOptions(screen.getByLabelText('Активный профиль'), PROFILE_2.id);

    expect(screen.getByLabelText('Профиль')).toHaveValue(PROFILE_2.id);
    expect(screen.getByRole('button', { name: '30 дней' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('Ибупрофен')).toBeInTheDocument();
  });

  it('не создаёт автоматических отметок при открытии истории', async () => {
    const user = userEvent.setup();
    seedState([PROFILE_1], [makeMedication('m-1', PROFILE_1.id, 'Амоксициллин')]);
    render(<App />);
    await signIn(user);

    await user.click(screen.getByRole('button', { name: 'Календарь' }));
    await user.click(screen.getByRole('button', { name: 'История' }));

    expect(screen.getByText('Отметок пока нет')).toBeInTheDocument();
    expect(localStorage.getItem(demoKeys.records)).toBe('{}');
  });
});
