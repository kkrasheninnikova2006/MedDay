// @vitest-environment jsdom
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import CalendarScreen from './components/CalendarScreen';
import type { DoseRecord, Medication, Profile } from './types';
import { parseLocalDateTime } from './schedule';

type CalendarProps = ComponentProps<typeof CalendarScreen>;

const today = '2026-11-15'; // воскресенье
const nowMs = parseLocalDateTime('2026-11-15T12:00').getTime();

const profile: Profile = {
  id: 'p-1',
  name: 'Сын',
  color: '#3B5B92',
  createdAt: '2026-11-01T00:00:00.000Z',
};

function makeMedication(overrides: Partial<Medication> = {}): Medication {
  return {
    id: 'med-1',
    profileId: profile.id,
    name: 'Амоксициллин',
    dosage: '5 мл',
    form: 'syrup',
    courseStart: '2026-11-01',
    courseEnd: '2026-11-30',
    schedules: [
      {
        id: 's-1',
        type: 'weekly',
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        times: ['08:00', '20:00'],
      },
    ],
    createdAt: '2026-11-01T00:00:00.000Z',
    ...overrides,
  };
}

const takenRecord: DoseRecord = {
  key: 's-1@2026-11-15T08:00',
  profileId: profile.id,
  medicationId: 'med-1',
  scheduleId: 's-1',
  plannedAt: '2026-11-15T08:00',
  status: 'taken',
  recordedAt: '2026-11-15T08:01:00.000Z',
  medSnapshot: { name: 'Амоксициллин', dosage: '5 мл', form: 'syrup' },
};

const DAY_NAME = /^(Понедельник|Вторник|Среда|Четверг|Пятница|Суббота|Воскресенье),/;

function getDayButtons(): HTMLElement[] {
  return screen.getAllByRole('button', { name: DAY_NAME });
}

function renderCalendar(overrides: Partial<CalendarProps> = {}) {
  const onMark = vi.fn();
  const onCreateMedication = vi.fn();
  const onGoProfiles = vi.fn();
  const onGoMedications = vi.fn();

  const utils = render(
    <CalendarScreen
      profile={profile}
      profiles={profile ? [profile] : []}
      medications={[makeMedication()]}
      records={{}}
      today={today}
      nowMs={nowMs}
      onMark={onMark}
      onCreateMedication={onCreateMedication}
      onGoProfiles={onGoProfiles}
      onGoMedications={onGoMedications}
      {...overrides}
    />,
  );

  return { ...utils, onMark, onCreateMedication, onGoProfiles, onGoMedications };
}

afterEach(cleanup);

describe('календарь: месяц и неделя', () => {
  it('показывает 42 ячейки, дни недели с понедельника и выделяет сегодня', async () => {
    const user = userEvent.setup();
    renderCalendar();

    expect(screen.getByRole('heading', { name: 'Календарь' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ноябрь 2026' })).toBeInTheDocument();
    expect(getDayButtons()).toHaveLength(42);

    for (const label of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }

    const todayButton = screen.getByRole('button', { name: /^Воскресенье, 15 ноября/ });
    expect(todayButton).toHaveAttribute('aria-pressed', 'true');
    expect(todayButton).toHaveAttribute('aria-current', 'date');
    expect(todayButton.className).toContain('calendar__day--today');

    await user.click(screen.getByRole('button', { name: /^Понедельник, 16 ноября/ }));

    expect(screen.getByRole('button', { name: /^Понедельник, 16 ноября/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(todayButton).toHaveAttribute('aria-pressed', 'false');
    expect(todayButton).toHaveAttribute('aria-current', 'date');
    expect(screen.getByRole('heading', { name: 'Понедельник, 16 ноября' })).toBeInTheDocument();
    expect(screen.getAllByLabelText(/^Приём \d{2}:\d{2}, /)).toHaveLength(2);
  });

  it('переключает предыдущий и следующий месяц', async () => {
    const user = userEvent.setup();
    renderCalendar();

    await user.click(screen.getByRole('button', { name: 'Следующий месяц' }));
    expect(screen.getByRole('heading', { name: 'Декабрь 2026' })).toBeInTheDocument();
    expect(getDayButtons()).toHaveLength(42);
    expect(screen.getByRole('button', { name: /^Вторник, 15 декабря/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Предыдущий месяц' }));
    expect(screen.getByRole('heading', { name: 'Ноябрь 2026' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Следующий месяц' }));
    await user.click(screen.getByRole('button', { name: 'Перейти к сегодняшнему дню' }));
    expect(screen.getByRole('heading', { name: 'Ноябрь 2026' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Воскресенье, 15 ноября/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('переключает недели и возвращается к сегодняшнему дню', async () => {
    const user = userEvent.setup();
    renderCalendar();

    await user.click(screen.getByRole('button', { name: 'Неделя' }));
    expect(screen.getByRole('button', { name: 'Неделя' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: '9–15 ноября 2026' })).toBeInTheDocument();
    expect(getDayButtons()).toHaveLength(7);

    await user.click(screen.getByRole('button', { name: 'Следующая неделя' }));
    expect(screen.getByRole('heading', { name: '16–22 ноября 2026' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Воскресенье, 22 ноября/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('heading', { name: 'Воскресенье, 22 ноября' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Предыдущая неделя' }));
    expect(screen.getByRole('heading', { name: '9–15 ноября 2026' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Следующая неделя' }));
    await user.click(screen.getByRole('button', { name: 'Перейти к сегодняшнему дню' }));
    expect(screen.getByRole('heading', { name: '9–15 ноября 2026' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Воскресенье, 15 ноября/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Месяц' }));
    expect(screen.getByRole('heading', { name: 'Ноябрь 2026' })).toBeInTheDocument();
    expect(getDayButtons()).toHaveLength(42);
  });
});

describe('календарь: маркеры и расписание выбранного дня', () => {
  it('маркеры считают план, а не сохранённые отметки', () => {
    const records = { [takenRecord.key]: takenRecord };
    renderCalendar({ records });

    const day = screen.getByRole('button', { name: /^Воскресенье, 15 ноября/ });
    expect(day).toHaveAccessibleName(/запланировано: 2 приёма/);
    expect(day.querySelectorAll('.calendar__marker')).toHaveLength(2);

    const card = screen.getByLabelText('Приём 08:00, Амоксициллин');
    expect(within(card).getByRole('button', { name: 'Принято' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('не создаёт и не изменяет записи при переключении дат', async () => {
    const user = userEvent.setup();
    const records: Record<string, DoseRecord> = {};
    renderCalendar({ records });

    await user.click(screen.getByRole('button', { name: 'Следующий месяц' }));
    await user.click(screen.getByRole('button', { name: 'Неделя' }));
    await user.click(screen.getByRole('button', { name: /^Среда, 16 декабря/ }));

    expect(records).toEqual({});
  });

  it('на прошедшую и текущую дату показывает кнопки отметки', async () => {
    const user = userEvent.setup();
    const { onMark } = renderCalendar();

    expect(screen.getAllByRole('button', { name: 'Принято' })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: 'Пропущено' })).toHaveLength(2);

    await user.click(screen.getAllByRole('button', { name: 'Принято' })[0]);
    expect(onMark).toHaveBeenCalledTimes(1);
    expect(onMark.mock.calls[0][1]).toBe('taken');

    await user.click(screen.getByRole('button', { name: /^Вторник, 10 ноября/ }));
    expect(screen.getByRole('heading', { name: 'Вторник, 10 ноября' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Принято' })).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: /^Воскресенье, 15 ноября/ }));
    expect(screen.getAllByRole('button', { name: 'Пропущено' })).toHaveLength(2);
  });

  it('будущие даты доступны только для просмотра', async () => {
    const user = userEvent.setup();
    const { onMark } = renderCalendar();

    await user.click(screen.getByRole('button', { name: /^Пятница, 20 ноября/ }));

    expect(screen.getByRole('heading', { name: 'Пятница, 20 ноября' })).toBeInTheDocument();
    expect(screen.getByText(/Будущая дата доступна только для просмотра/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Принято' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Пропущено' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Только просмотр')).toHaveLength(2);
    expect(onMark).not.toHaveBeenCalled();
  });
});

describe('календарь: пустые состояния', () => {
  it('без профиля предлагает добавить профиль', async () => {
    const user = userEvent.setup();
    const { onGoProfiles } = renderCalendar({ profile: null, medications: [] });

    expect(screen.getByText('Профилей пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ноябрь 2026' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить профиль' }));
    expect(onGoProfiles).toHaveBeenCalledTimes(1);
  });

  it('без препаратов предлагает создать препарат', async () => {
    const user = userEvent.setup();
    const { onCreateMedication } = renderCalendar({ medications: [] });

    expect(screen.getByText('У профиля «Сын» пока нет препаратов')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Добавить препарат' }));
    expect(onCreateMedication).toHaveBeenCalledTimes(1);
  });

  it('без приёмов на дату объясняет расписание и ведёт к препаратам', async () => {
    const user = userEvent.setup();
    const { onGoMedications } = renderCalendar({
      medications: [makeMedication({ courseStart: '2026-11-16', courseEnd: '2026-11-20' })],
    });

    expect(screen.getByText('На эту дату приёмов по расписанию нет')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'К препаратам' }));
    expect(onGoMedications).toHaveBeenCalledTimes(1);
  });
});

describe('календарь: режим истории', () => {
  it('переключает режимы, сохраняет фильтры и выбранную дату', async () => {
    const user = userEvent.setup();
    renderCalendar();

    await user.click(screen.getByRole('button', { name: 'Следующий месяц' }));
    expect(screen.getByRole('heading', { name: 'Декабрь 2026' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'История' }));

    expect(screen.getByRole('heading', { name: 'Календарь' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Режим календаря' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'История' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByText('История приёма профиля «Сын»')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Дни месяца' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '7 дней' }));
    expect(screen.getByRole('button', { name: '7 дней' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Расписание' }));
    expect(screen.getByRole('heading', { name: 'Декабрь 2026' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '7 дней' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'История' }));
    expect(screen.getByRole('button', { name: '7 дней' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('без профиля не показывает переключатель режимов', () => {
    renderCalendar({ profile: null, medications: [], profiles: [] });

    expect(screen.queryByRole('group', { name: 'Режим календаря' })).not.toBeInTheDocument();
    expect(screen.getByText('Профилей пока нет')).toBeInTheDocument();
  });
});
