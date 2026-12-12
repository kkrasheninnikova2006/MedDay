// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from './App';
import { ACCOUNT_DEMO_ID, AUTH_KEY, DEMO_LOGIN, DEMO_PASSWORD } from './auth';
import { MIGRATION_MARKER_KEY } from './migration';
import { todayISO, weekdayIndex } from './schedule';
import { STORAGE_KEYS, accountStorageKeys } from './storage';
import { WEEKDAY_LABELS } from './types';

type User = ReturnType<typeof userEvent.setup>;

const demoKeys = accountStorageKeys(ACCOUNT_DEMO_ID);

beforeEach(() => {
  localStorage.clear();
});

afterEach(cleanup);

/** Заполняет и отправляет форму входа, не дожидаясь приложения. */
async function submitCredentials(user: User): Promise<void> {
  await screen.findByRole('heading', { name: 'Вход' });
  // Логин может быть предзаполнен последним значением — очищаем перед вводом.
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

async function acceptDisclaimer(user: User): Promise<void> {
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('button', { name: 'Понятно' }));
}

async function createProfile(user: User, name: string, needOpenForm = false): Promise<void> {
  await user.click(screen.getByRole('button', { name: 'Семья' }));
  if (needOpenForm) {
    await user.click(screen.getByRole('button', { name: '+ Профиль' }));
  }
  await user.type(screen.getByLabelText('Имя профиля'), name);
  await user.click(screen.getByRole('button', { name: 'Сохранить' }));
}

function getDoseCards(): HTMLElement[] {
  return screen.getAllByLabelText(/^Приём \d{2}:\d{2}, /);
}

describe('MedDay MVP 1', () => {
  it('начинает работу с формы входа и не пускает без верных данных', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();

    // Пустые поля
    await user.click(screen.getByRole('button', { name: 'Войти' }));
    expect(screen.getByText('Введите логин')).toBeInTheDocument();
    expect(screen.getByText('Введите пароль')).toBeInTheDocument();

    // Неверный пароль
    await user.type(screen.getByLabelText('Логин'), DEMO_LOGIN);
    await user.type(screen.getByLabelText('Пароль'), 'неверный');
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByText('Неверный логин или пароль')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Сегодня' })).not.toBeInTheDocument();
    expect(localStorage.getItem(AUTH_KEY)).toBeNull();

    // Верный пароль
    await user.type(screen.getByLabelText('Пароль'), DEMO_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Войти' }));

    expect(await screen.findByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
    expect(localStorage.getItem(AUTH_KEY)).toContain(DEMO_LOGIN);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  it('при первом запуске показывает дисклеймер, после закрытия — пустое состояние', async () => {
    const user = userEvent.setup();
    render(<App />);
    await signIn(user);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('не заменяет врача');
    await user.click(within(dialog).getByRole('button', { name: 'Понятно' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('Профилей пока нет')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
    await waitFor(() =>
      expect(localStorage.getItem(demoKeys.settings)).toContain('"onboardingShown":true'),
    );
  });

  it('проверяет валидацию формы препарата', async () => {
    const user = userEvent.setup();
    render(<App />);
    await signIn(user);
    await acceptDisclaimer(user);
    await createProfile(user, 'Сын');

    await user.click(screen.getByRole('button', { name: 'Препараты' }));
    await user.click(screen.getByRole('button', { name: 'Добавить препарат' }));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(screen.getByText('Введите название препарата')).toBeInTheDocument();
    expect(screen.getByText('Выберите хотя бы один день недели')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Название препарата'), 'Тестовый препарат');
    await user.click(screen.getByRole('button', { name: WEEKDAY_LABELS[weekdayIndex(todayISO())] }));

    fireEvent.change(screen.getByLabelText('Начало курса'), { target: { value: '2026-11-20' } });
    fireEvent.change(screen.getByLabelText('Окончание курса (необязательно)'), {
      target: { value: '2026-11-18' },
    });
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(screen.getByText('Дата окончания не может быть раньше начала')).toBeInTheDocument();
    expect(screen.getByLabelText('Название препарата')).toBeInTheDocument();
  });

  it('проходит сценарий: профили, препарат, приёмы, отметки, сохранение и редактирование', async () => {
    const user = userEvent.setup();
    const first = render(<App />);
    await signIn(user);
    await acceptDisclaimer(user);

    // 1. Два профиля
    await createProfile(user, 'Сын');
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Сын');

    await createProfile(user, 'Мама', true);
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Мама');

    // 2. Переключение на «Сын»
    const select = screen.getByRole('combobox');
    await user.selectOptions(select, within(select).getByRole('option', { name: 'Сын' }) as HTMLOptionElement);
    expect(select).toHaveDisplayValue('Сын');

    // 3. Добавление препарата с расписанием на сегодняшний день недели
    await user.click(screen.getByRole('button', { name: 'Препараты' }));
    expect(screen.getByText('Препаратов пока нет')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Добавить препарат' }));

    await user.type(screen.getByLabelText('Название препарата'), 'Амоксициллин');
    await user.type(screen.getByLabelText('Дозировка (необязательно)'), '5 мл');
    await user.selectOptions(screen.getByLabelText('Форма выпуска'), 'syrup');
    await user.click(screen.getByRole('button', { name: WEEKDAY_LABELS[weekdayIndex(todayISO())] }));
    await user.click(screen.getByRole('button', { name: '+ Добавить время' }));
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Амоксициллин')).toBeInTheDocument();

    // 4. Приёмы на сегодня
    await user.click(screen.getByRole('button', { name: 'Сегодня' }));
    const doses = getDoseCards();
    expect(doses).toHaveLength(2);

    // До действия статус «Пропущено» не выставляется
    expect(within(doses[0]).getByText(/^(Ожидается|Без отметки)$/)).toBeInTheDocument();
    expect(within(doses[0]).getByRole('button', { name: 'Пропущено' })).toHaveAttribute('aria-pressed', 'false');

    // 5. Отметки
    await user.click(within(doses[0]).getByRole('button', { name: 'Принято' }));
    expect(within(doses[0]).getByRole('button', { name: 'Принято' })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(doses[1]).getByRole('button', { name: 'Пропущено' }));
    expect(within(doses[1]).getByRole('button', { name: 'Пропущено' })).toHaveAttribute('aria-pressed', 'true');

    // 6. Снятие отметки повторным нажатием
    await user.click(within(doses[0]).getByRole('button', { name: 'Принято' }));
    expect(within(doses[0]).getByRole('button', { name: 'Принято' })).toHaveAttribute('aria-pressed', 'false');

    // 7. Данные записаны в account-scoped localStorage (acc-demo)
    await waitFor(() => {
      expect(localStorage.getItem(demoKeys.medications)).toContain('Амоксициллин');
      expect(localStorage.getItem(demoKeys.records)).toContain('"status":"skipped"');
    });

    // 8. Сохранение после перезагрузки: сессия и данные на месте
    first.unmount();
    render(<App />);
    expect(screen.queryByRole('heading', { name: 'Вход' })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Сын');

    const reloaded = getDoseCards();
    expect(reloaded).toHaveLength(2);
    const skippedAfterReload = reloaded.filter(
      (card) => within(card).getByRole('button', { name: 'Пропущено' }).getAttribute('aria-pressed') === 'true',
    );
    expect(skippedAfterReload).toHaveLength(1);

    // 9. Изоляция профилей
    const selectAfterReload = screen.getByRole('combobox');
    await user.selectOptions(
      selectAfterReload,
      within(selectAfterReload).getByRole('option', { name: 'Мама' }) as HTMLOptionElement,
    );
    expect(screen.getByText('У профиля «Мама» пока нет препаратов')).toBeInTheDocument();

    // 10. Возврат и редактирование препарата
    await user.selectOptions(
      selectAfterReload,
      within(selectAfterReload).getByRole('option', { name: 'Сын' }) as HTMLOptionElement,
    );
    await user.click(screen.getByRole('button', { name: 'Препараты' }));
    await user.click(screen.getByRole('button', { name: 'Изменить препарат Амоксициллин' }));

    const nameInput = screen.getByLabelText('Название препарата');
    expect(nameInput).toHaveValue('Амоксициллин');
    await user.clear(nameInput);
    await user.type(nameInput, 'Амоксициллин, суспензия');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Амоксициллин, суспензия')).toBeInTheDocument();

    // 11. Отметка не потерялась после редактирования
    await user.click(screen.getByRole('button', { name: 'Сегодня' }));
    const edited = getDoseCards();
    expect(edited).toHaveLength(2);
    expect(within(edited[0]).getByText('Амоксициллин, суспензия')).toBeInTheDocument();
    const stillSkipped = edited.filter(
      (card) => within(card).getByRole('button', { name: 'Пропущено' }).getAttribute('aria-pressed') === 'true',
    );
    expect(stillSkipped).toHaveLength(1);
  });

  it('выход из аккаунта не удаляет данные и возвращает на форму входа', async () => {
    const user = userEvent.setup();
    render(<App />);
    await signIn(user);
    await acceptDisclaimer(user);
    await createProfile(user, 'Сын');

    await user.click(screen.getByRole('button', { name: 'Настройки' }));
    expect(screen.getByText(/Вы вошли как/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Выйти' }));

    expect(await screen.findByRole('heading', { name: 'Вход' })).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(demoKeys.profiles)).toContain('Сын'));
    expect(JSON.parse(localStorage.getItem(AUTH_KEY) ?? '{}').session).toBeNull();

    await signIn(user);
    expect(screen.getByRole('heading', { name: 'Сегодня' })).toBeInTheDocument();
    expect(screen.getByRole('combobox')).toHaveDisplayValue('Сын');
  });

  it('не теряет данные, созданные до появления входа', async () => {
    const createdAt = '2026-11-01T10:00:00.000Z';
    const profile = { id: 'p-legacy', name: 'Бабушка', color: '#A8641A', createdAt };
    const medication = {
      id: 'm-legacy',
      profileId: 'p-legacy',
      name: 'Аспирин',
      dosage: '100 мг',
      form: 'tablet',
      courseStart: '2026-01-01',
      schedules: [{ id: 's-legacy', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['08:00'] }],
      createdAt,
    };
    const profilesJson = JSON.stringify([profile]);
    const medicationsJson = JSON.stringify([medication]);
    localStorage.setItem(STORAGE_KEYS.profiles, profilesJson);
    localStorage.setItem(STORAGE_KEYS.medications, medicationsJson);
    localStorage.setItem(STORAGE_KEYS.records, JSON.stringify({}));
    localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify({ onboardingShown: true }));
    localStorage.setItem(
      STORAGE_KEYS.meta,
      JSON.stringify({ schemaVersion: 1, activeProfileId: 'p-legacy', createdAt, lastSavedAt: createdAt }),
    );
    const legacy = {
      meta: localStorage.getItem(STORAGE_KEYS.meta),
      profiles: profilesJson,
      medications: medicationsJson,
      records: localStorage.getItem(STORAGE_KEYS.records),
      settings: localStorage.getItem(STORAGE_KEYS.settings),
    };

    const user = userEvent.setup();
    render(<App />);
    await signIn(user);

    expect(screen.getByRole('combobox')).toHaveDisplayValue('Бабушка');
    expect(screen.getByLabelText('Приём 08:00, Аспирин')).toBeInTheDocument();

    // Данные перенесены в namespace acc-demo и доступны приложению.
    await waitFor(() => {
      const migrated = JSON.parse(localStorage.getItem(demoKeys.profiles) ?? '[]') as Array<{
        id: string;
        name: string;
      }>;
      expect(migrated).toHaveLength(1);
      expect(migrated[0]).toMatchObject({ id: 'p-legacy', name: 'Бабушка' });
    });
    const migratedMedications = JSON.parse(localStorage.getItem(demoKeys.medications) ?? '[]') as Array<{
      id: string;
    }>;
    expect(migratedMedications.map((item) => item.id)).toEqual(['m-legacy']);
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).not.toBeNull();

    // Пять legacy-ключей не удалены и не перезаписаны.
    expect(localStorage.getItem(STORAGE_KEYS.meta)).toBe(legacy.meta);
    expect(localStorage.getItem(STORAGE_KEYS.profiles)).toBe(legacy.profiles);
    expect(localStorage.getItem(STORAGE_KEYS.medications)).toBe(legacy.medications);
    expect(localStorage.getItem(STORAGE_KEYS.records)).toBe(legacy.records);
    expect(localStorage.getItem(STORAGE_KEYS.settings)).toBe(legacy.settings);
    expect(localStorage.getItem(AUTH_KEY)).toContain(DEMO_LOGIN);
  });

  it('показывает экран восстановления при повреждённых данных', async () => {
    const raw = '{не-json';
    localStorage.setItem(STORAGE_KEYS.profiles, raw);
    const user = userEvent.setup();
    render(<App />);

    await submitCredentials(user);

    expect(await screen.findByText('Не удалось прочитать сохранённые данные')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Сбросить данные' }));

    expect(screen.getByText('Профилей пока нет')).toBeInTheDocument();
    await waitFor(() => expect(localStorage.getItem(demoKeys.profiles)).toBe('[]'));
    expect(localStorage.getItem(STORAGE_KEYS.profiles)).toBe(raw);
    expect(localStorage.getItem(MIGRATION_MARKER_KEY)).not.toBeNull();
  });
});
