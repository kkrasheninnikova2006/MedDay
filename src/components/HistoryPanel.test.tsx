// @vitest-environment jsdom
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import HistoryPanel from './HistoryPanel';
import type { DoseRecord, Medication, Profile } from '../types';

type PanelProps = ComponentProps<typeof HistoryPanel>;

const today = '2026-12-12';

const profile: Profile = {
  id: 'p-1',
  name: 'Сын',
  color: '#3B5B92',
  createdAt: '2026-11-01T00:00:00.000Z',
};

const otherProfile: Profile = {
  id: 'p-2',
  name: 'Мама',
  color: '#3F7D5B',
  createdAt: '2026-11-01T00:00:00.000Z',
};

function makeMedication(overrides: Partial<Medication> = {}): Medication {
  return {
    id: 'm-1',
    profileId: profile.id,
    name: 'Амоксициллин',
    dosage: '5 мл',
    form: 'syrup',
    courseStart: '2026-01-01',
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

function makeRecord(plannedAt: string, overrides: Partial<DoseRecord> = {}): DoseRecord {
  return {
    key: `s-1@${plannedAt}`,
    profileId: profile.id,
    medicationId: 'm-1',
    scheduleId: 's-1',
    plannedAt,
    status: 'taken',
    recordedAt: '2026-12-12T09:00:00.000Z',
    medSnapshot: { name: 'Амоксициллин', dosage: '5 мл', form: 'syrup' },
    ...overrides,
  };
}

function recordsMap(...items: DoseRecord[]): Record<string, DoseRecord> {
  return Object.fromEntries(items.map((record) => [record.key, record]));
}

function renderPanel(overrides: Partial<PanelProps> = {}) {
  const onGoProfiles = vi.fn();
  const onShowSchedule = vi.fn();

  const utils = render(
    <HistoryPanel
      profiles={[profile]}
      activeProfileId={profile.id}
      medications={[makeMedication()]}
      records={{}}
      today={today}
      onGoProfiles={onGoProfiles}
      onShowSchedule={onShowSchedule}
      {...overrides}
    />,
  );

  return { ...utils, onGoProfiles, onShowSchedule };
}

afterEach(cleanup);

describe('история: фильтры по умолчанию', () => {
  it('показывает активный профиль, 30 дней и все статусы', () => {
    renderPanel({
      records: recordsMap(
        makeRecord('2026-12-12T08:00'),
        makeRecord('2026-12-12T20:00', { status: 'skipped' }),
        makeRecord('2026-12-01T08:00'),
      ),
    });

    expect(screen.getByText('История приёма профиля «Сын»')).toBeInTheDocument();
    expect(screen.getByLabelText('Профиль')).toHaveValue(profile.id);
    expect(screen.getByRole('button', { name: '30 дней' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'true');

    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(3);
    expect(screen.getByText('Показано: 3 приёма')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /12 декабря/ })).toBeInTheDocument();
    expect(within(rows[0]).getByText('Пропущено')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Принято')).toBeInTheDocument();
  });

  it('по умолчанию не показывает отметки другого профиля', async () => {
    const user = userEvent.setup();
    const own = makeRecord('2026-12-11T08:00');
    const foreign = makeRecord('2026-12-12T09:00', {
      profileId: otherProfile.id,
      medSnapshot: { name: 'Ибупрофен', form: 'tablet' },
    });

    renderPanel({ profiles: [profile, otherProfile], records: recordsMap(own, foreign) });

    expect(screen.getAllByRole('article')).toHaveLength(1);

    await user.selectOptions(screen.getByLabelText('Профиль'), 'all');

    expect(screen.getByText('История приёма всех профилей')).toBeInTheDocument();
    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Мама')).toBeInTheDocument();
    expect(within(rows[0]).getByText('Ибупрофен')).toBeInTheDocument();
  });

  it('показывает исторический снапшот, а не текущее название препарата', () => {
    renderPanel({
      medications: [makeMedication({ name: 'Новое название', dosage: '10 мл' })],
      records: recordsMap(
        makeRecord('2026-12-11T08:00', {
          medSnapshot: { name: 'Старое название', dosage: '5 мл', form: 'syrup' },
        }),
      ),
    });

    const row = screen.getByRole('article');
    expect(within(row).getByText('Старое название')).toBeInTheDocument();
    expect(within(row).getByText('Суспензия / сироп · 5 мл')).toBeInTheDocument();
    expect(within(row).queryByText('Новое название')).not.toBeInTheDocument();
  });
});

describe('история: период, препарат и статус', () => {
  it('переключает 7 дней, 30 дней и всё время', async () => {
    const user = userEvent.setup();
    renderPanel({
      records: recordsMap(
        makeRecord('2026-12-12T08:00'),
        makeRecord('2026-12-01T08:00'),
        makeRecord('2020-01-01T08:00'),
      ),
    });

    expect(screen.getAllByRole('article')).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '7 дней' }));
    expect(screen.getAllByRole('article')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Всё время' }));
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: /2020/ })).toBeInTheDocument();
  });

  it('фильтрует по препарату, включая удалённый из списка', async () => {
    const user = userEvent.setup();
    const live = makeRecord('2026-12-12T08:00');
    const deleted = makeRecord('2026-12-11T08:00', {
      medicationId: 'm-old',
      scheduleId: 's-old',
      medSnapshot: { name: 'Старый препарат', form: 'tablet' },
    });

    renderPanel({ records: recordsMap(live, deleted) });

    const select = screen.getByLabelText('Препарат');
    expect(within(select).getByRole('option', { name: 'Все препараты' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Амоксициллин' })).toBeInTheDocument();
    expect(within(select).getByRole('option', { name: 'Старый препарат' })).toBeInTheDocument();

    await user.selectOptions(select, 'm-old');

    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('Старый препарат')).toBeInTheDocument();
  });

  it('фильтрует по статусу', async () => {
    const user = userEvent.setup();
    renderPanel({
      records: recordsMap(
        makeRecord('2026-12-12T08:00'),
        makeRecord('2026-12-11T08:00', { status: 'skipped' }),
      ),
    });

    await user.click(screen.getByRole('button', { name: 'Пропущено' }));

    const rows = screen.getAllByRole('article');
    expect(rows).toHaveLength(1);
    expect(within(rows[0]).getByText('Пропущено')).toBeInTheDocument();
    expect(screen.getByText('Показано: 1 приём')).toBeInTheDocument();
  });

  it('показывает пустое состояние по фильтрам и сбрасывает их', async () => {
    const user = userEvent.setup();
    renderPanel({ records: recordsMap(makeRecord('2026-12-12T08:00')) });

    await user.click(screen.getByRole('button', { name: '7 дней' }));
    await user.click(screen.getByRole('button', { name: 'Пропущено' }));

    expect(screen.getByText('По выбранным фильтрам ничего не найдено')).toBeInTheDocument();

    const resets = screen.getAllByRole('button', { name: 'Сбросить фильтры' });
    expect(resets.length).toBeGreaterThan(0);
    await user.click(resets[0]);

    expect(screen.getByRole('button', { name: '30 дней' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Все' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Профиль')).toHaveValue(profile.id);
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });
});

describe('история: записи вне расписания и пустые состояния', () => {
  it('помечает только запись, которая больше не совпадает с расписанием', () => {
    renderPanel({
      medications: [
        makeMedication({
          schedules: [
            { id: 's-1', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['09:00'] },
          ],
        }),
      ],
      records: recordsMap(
        makeRecord('2026-12-12T09:00'),
        makeRecord('2026-12-12T08:00'),
      ),
    });

    const rows = screen.getAllByRole('article');
    expect(within(rows[0]).queryByText('Вне текущего расписания')).not.toBeInTheDocument();
    expect(within(rows[1]).getByText('Вне текущего расписания')).toBeInTheDocument();
  });

  it('не содержит кнопок отметки и объясняет отсутствие автопропусков', () => {
    renderPanel({ records: recordsMap(makeRecord('2026-12-12T08:00')) });

    const row = screen.getByRole('article');
    expect(within(row).queryByRole('button')).not.toBeInTheDocument();
    expect(
      screen.getByText(/В историю попадают только ваши отметки/),
    ).toBeInTheDocument();
  });

  it('показывает пустое состояние без отметок и ведёт к расписанию', async () => {
    const user = userEvent.setup();
    const { onShowSchedule } = renderPanel();

    expect(screen.getByText('Отметок пока нет')).toBeInTheDocument();
    expect(screen.getByText(/пропуски не создаются автоматически/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'К расписанию' }));
    expect(onShowSchedule).toHaveBeenCalledTimes(1);
  });

  it('без профилей предлагает добавить профиль', async () => {
    const user = userEvent.setup();
    const { onGoProfiles } = renderPanel({ profiles: [], activeProfileId: null });

    expect(screen.getByText('Профилей пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Период' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Добавить профиль' }));
    expect(onGoProfiles).toHaveBeenCalledTimes(1);
  });
});
