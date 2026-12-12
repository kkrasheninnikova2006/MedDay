import { describe, expect, it } from 'vitest';
import type { DoseRecord, Medication } from './types';
import {
  countHistoryRecords,
  defaultHistoryFilters,
  formatHistoryDate,
  getHistoryMedicationOptions,
  groupHistoryEntries,
  isDefaultHistoryFilters,
  isHistoryRecord,
  isInCurrentSchedule,
  isWithinHistoryPeriod,
  periodStart,
  selectHistoryEntries,
  selectHistoryRecords,
} from './history';
import type { HistoryFilters } from './history';

const PROFILE_ID = 'p-1';
const OTHER_PROFILE_ID = 'p-2';
const MED_ID = 'm-1';
const TODAY = '2026-12-12';

function makeRecord(overrides: Partial<DoseRecord> = {}): DoseRecord {
  return {
    key: 's-1@2026-12-12T08:00',
    profileId: PROFILE_ID,
    medicationId: MED_ID,
    scheduleId: 's-1',
    plannedAt: '2026-12-12T08:00',
    status: 'taken',
    recordedAt: '2026-12-12T08:01:00.000Z',
    medSnapshot: { name: 'Амоксициллин', dosage: '5 мл', form: 'syrup' },
    ...overrides,
  };
}

function makeMedication(overrides: Partial<Medication> = {}): Medication {
  return {
    id: MED_ID,
    profileId: PROFILE_ID,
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

function recordsOf(...items: DoseRecord[]): Record<string, DoseRecord> {
  return Object.fromEntries(items.map((record) => [record.key, record]));
}

function filters(overrides: Partial<HistoryFilters> = {}): HistoryFilters {
  return { ...defaultHistoryFilters(PROFILE_ID), ...overrides };
}

describe('период истории', () => {
  it('считает начало 7 и 30 дней по локальным календарным датам', () => {
    expect(periodStart('7d', '2026-12-12')).toBe('2026-12-06');
    expect(periodStart('30d', '2026-12-12')).toBe('2026-11-13');
    expect(periodStart('all', '2026-12-12')).toBeNull();
  });

  it('пересекает границы месяца и года', () => {
    expect(periodStart('7d', '2026-12-01')).toBe('2026-11-25');
    expect(periodStart('30d', '2026-01-05')).toBe('2025-12-07');
    expect(periodStart('30d', '2028-03-01')).toBe('2028-02-01');
  });

  it('включает границу периода и сегодняшнюю дату целиком', () => {
    expect(isWithinHistoryPeriod('2026-12-06T00:00', '7d', TODAY)).toBe(true);
    expect(isWithinHistoryPeriod('2026-12-06T23:59', '7d', TODAY)).toBe(true);
    expect(isWithinHistoryPeriod('2026-12-12T23:59', '7d', TODAY)).toBe(true);
    expect(isWithinHistoryPeriod('2026-12-05T23:59', '7d', TODAY)).toBe(false);
  });

  it('в «Всё время» включает старые записи, но не будущие', () => {
    expect(isWithinHistoryPeriod('2020-01-01T08:00', 'all', TODAY)).toBe(true);
    expect(isWithinHistoryPeriod('2026-12-13T00:00', 'all', TODAY)).toBe(false);
    expect(isWithinHistoryPeriod('2027-01-01T08:00', '30d', TODAY)).toBe(false);
  });

  it('фильтрует записи по периоду через селектор', () => {
    const records = recordsOf(
      makeRecord({ key: 's-1@2026-12-12T08:00' }),
      makeRecord({ key: 's-1@2026-12-05T08:00', plannedAt: '2026-12-05T08:00' }),
      makeRecord({ key: 's-1@2020-01-01T08:00', plannedAt: '2020-01-01T08:00' }),
    );

    expect(
      selectHistoryRecords({ records, filters: filters({ period: '7d' }), today: TODAY }),
    ).toHaveLength(1);
    expect(
      selectHistoryRecords({ records, filters: filters({ period: '30d' }), today: TODAY }),
    ).toHaveLength(2);
    expect(
      selectHistoryRecords({ records, filters: filters({ period: 'all' }), today: TODAY }),
    ).toHaveLength(3);
  });

  it('относит поздно поставленную отметку к плановой дате, а не к recordedAt', () => {
    const record = makeRecord({
      key: 's-1@2026-12-11T20:00',
      plannedAt: '2026-12-11T20:00',
      recordedAt: '2026-12-12T09:00:00.000Z',
    });

    const entries = selectHistoryEntries({
      records: recordsOf(record),
      filters: filters({ period: '7d' }),
      today: TODAY,
      medications: [makeMedication()],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].date).toBe('2026-12-11');
    expect(entries[0].time).toBe('20:00');
  });
});

describe('фильтры профиля, препарата и статуса', () => {
  it('по умолчанию показывает только выбранный профиль', () => {
    const own = makeRecord();
    const foreign = makeRecord({
      key: 's-1@2026-12-12T09:00',
      plannedAt: '2026-12-12T09:00',
      profileId: OTHER_PROFILE_ID,
    });

    const selected = selectHistoryRecords({
      records: recordsOf(own, foreign),
      filters: filters(),
      today: TODAY,
    });

    expect(selected.map((record) => record.key)).toEqual([own.key]);
  });

  it('«Все профили» показывает отметки всех профилей', () => {
    const own = makeRecord();
    const foreign = makeRecord({
      key: 's-1@2026-12-12T09:00',
      plannedAt: '2026-12-12T09:00',
      profileId: OTHER_PROFILE_ID,
    });

    const selected = selectHistoryRecords({
      records: recordsOf(own, foreign),
      filters: filters({ profileId: 'all' }),
      today: TODAY,
    });

    expect(selected).toHaveLength(2);
  });

  it('фильтрует по препарату и не путает похожие названия', () => {
    const first = makeRecord();
    const second = makeRecord({
      key: 's-2@2026-12-12T08:00',
      medicationId: 'm-2',
      scheduleId: 's-2',
      medSnapshot: { name: 'Амоксициллин', dosage: '5 мл', form: 'syrup' },
    });

    const selected = selectHistoryRecords({
      records: recordsOf(first, second),
      filters: filters({ medicationId: 'm-2' }),
      today: TODAY,
    });

    expect(selected.map((record) => record.key)).toEqual([second.key]);
  });

  it('фильтрует по статусу', () => {
    const taken = makeRecord();
    const skipped = makeRecord({
      key: 's-1@2026-12-11T08:00',
      plannedAt: '2026-12-11T08:00',
      status: 'skipped',
    });

    expect(
      selectHistoryRecords({
        records: recordsOf(taken, skipped),
        filters: filters({ status: 'skipped' }),
        today: TODAY,
      }).map((record) => record.key),
    ).toEqual([skipped.key]);
  });

  it('комбинирует все фильтры одновременно', () => {
    const match = makeRecord({ status: 'skipped' });
    const wrongStatus = makeRecord({
      key: 's-1@2026-12-12T09:00',
      plannedAt: '2026-12-12T09:00',
      status: 'taken',
    });
    const wrongMedication = makeRecord({
      key: 's-2@2026-12-12T08:00',
      medicationId: 'm-2',
      scheduleId: 's-2',
      status: 'skipped',
    });
    const tooOld = makeRecord({
      key: 's-1@2026-10-01T08:00',
      plannedAt: '2026-10-01T08:00',
      status: 'skipped',
    });

    const selected = selectHistoryRecords({
      records: recordsOf(match, wrongStatus, wrongMedication, tooOld),
      filters: filters({ period: '7d', medicationId: MED_ID, status: 'skipped' }),
      today: TODAY,
    });

    expect(selected.map((record) => record.key)).toEqual([match.key]);
  });

  it('сообщает, отличаются ли фильтры от дефолтных', () => {
    expect(defaultHistoryFilters(null)).toEqual({
      period: '30d',
      profileId: 'all',
      medicationId: 'all',
      status: 'all',
    });
    expect(defaultHistoryFilters(PROFILE_ID).profileId).toBe(PROFILE_ID);
    expect(isDefaultHistoryFilters(defaultHistoryFilters(PROFILE_ID), PROFILE_ID)).toBe(true);
    expect(
      isDefaultHistoryFilters({ ...defaultHistoryFilters(PROFILE_ID), period: '7d' }, PROFILE_ID),
    ).toBe(false);
    expect(
      isDefaultHistoryFilters(defaultHistoryFilters(PROFILE_ID), OTHER_PROFILE_ID),
    ).toBe(false);
  });
});

describe('medSnapshot и опции препаратов', () => {
  it('берёт название, дозировку и форму из снапшота, а не из текущего препарата', () => {
    const record = makeRecord({
      medSnapshot: { name: 'Старое название', dosage: '2 мл', form: 'drops' },
    });

    const entries = selectHistoryEntries({
      records: recordsOf(record),
      filters: filters(),
      today: TODAY,
      medications: [makeMedication({ name: 'Новое название', dosage: '5 мл', form: 'syrup' })],
    });

    expect(entries[0]).toMatchObject({
      name: 'Старое название',
      dosage: '2 мл',
      form: 'drops',
    });
  });

  it('не выводит пустую дозировку', () => {
    const record = makeRecord({ medSnapshot: { name: 'Капли', form: 'drops' } });

    const entries = selectHistoryEntries({
      records: recordsOf(record),
      filters: filters(),
      today: TODAY,
      medications: [],
    });

    expect(entries[0].dosage).toBeUndefined();
  });

  it('строит опции по отметкам профиля и подписывает удалённый препарат снапшотом', () => {
    const live = makeRecord();
    const deletedOld = makeRecord({
      key: 's-old@2026-12-10T08:00',
      plannedAt: '2026-12-10T08:00',
      medicationId: 'm-old',
      scheduleId: 's-old',
      medSnapshot: { name: 'Старое имя', form: 'tablet' },
    });
    const deletedNew = makeRecord({
      key: 's-old@2026-12-11T08:00',
      plannedAt: '2026-12-11T08:00',
      medicationId: 'm-old',
      scheduleId: 's-old',
      medSnapshot: { name: 'Последнее имя', form: 'tablet' },
    });
    const foreign = makeRecord({
      key: 's-2@2026-12-11T09:00',
      plannedAt: '2026-12-11T09:00',
      profileId: OTHER_PROFILE_ID,
      medicationId: 'm-foreign',
      medSnapshot: { name: 'Чужой препарат', form: 'other' },
    });

    const options = getHistoryMedicationOptions({
      records: recordsOf(live, deletedOld, deletedNew, foreign),
      medications: [makeMedication({ name: 'Амоксициллин сейчас' })],
      profileId: PROFILE_ID,
    });

    expect(options).toEqual([
      { id: MED_ID, name: 'Амоксициллин сейчас' },
      { id: 'm-old', name: 'Последнее имя' },
    ]);
  });

  it('для удалённого препарата без снапшота не падает', () => {
    const record = makeRecord({
      medicationId: 'm-gone',
      medSnapshot: { name: 'Удалённый', form: 'other' },
    });

    const options = getHistoryMedicationOptions({
      records: recordsOf(record),
      medications: [],
      profileId: PROFILE_ID,
    });

    expect(options).toEqual([{ id: 'm-gone', name: 'Удалённый' }]);
  });
});

describe('соответствие текущему расписанию', () => {
  const record = makeRecord({
    key: 's-1@2026-11-15T08:00',
    plannedAt: '2026-11-15T08:00',
  });

  it('считает запись актуальной при совпадении времени, дня и курса', () => {
    expect(isInCurrentSchedule(record, [makeMedication()])).toBe(true);
  });

  it('помечает запись вне расписания после изменения времени', () => {
    const medication = makeMedication({
      schedules: [{ id: 's-1', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['09:00'] }],
    });

    expect(isInCurrentSchedule(record, [medication])).toBe(false);
  });

  it('помечает запись вне расписания после изменения дня недели', () => {
    const medication = makeMedication({
      schedules: [{ id: 's-1', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5], times: ['08:00', '20:00'] }],
    });

    expect(isInCurrentSchedule(record, [medication])).toBe(false);
  });

  it('учитывает границы курса', () => {
    expect(isInCurrentSchedule(record, [makeMedication({ courseStart: '2026-11-16' })])).toBe(false);
    expect(isInCurrentSchedule(record, [makeMedication({ courseEnd: '2026-11-14' })])).toBe(false);
  });

  it('помечает запись вне расписания, если расписание или препарат исчезли', () => {
    expect(isInCurrentSchedule(record, [])).toBe(false);
    expect(
      isInCurrentSchedule(record, [
        makeMedication({
          schedules: [{ id: 's-new', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['08:00'] }],
        }),
      ]),
    ).toBe(false);
  });

  it('ищет расписание по id, а не по позиции в массиве', () => {
    const medication = makeMedication({
      schedules: [
        { id: 's-other', type: 'weekly', weekdays: [0], times: ['07:00'] },
        { id: 's-1', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['08:00', '20:00'] },
      ],
    });

    expect(isInCurrentSchedule(record, [medication])).toBe(true);
  });

  it('не считает запись актуальной для препарата другого профиля', () => {
    expect(isInCurrentSchedule(record, [makeMedication({ profileId: OTHER_PROFILE_ID })])).toBe(false);
  });

  it('оставляет запись в истории, даже если расписание больше не совпадает', () => {
    const medication = makeMedication({
      schedules: [{ id: 's-1', type: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: ['09:00'] }],
    });

    const entries = selectHistoryEntries({
      records: recordsOf(record),
      filters: filters(),
      today: TODAY,
      medications: [medication],
    });

    expect(entries).toHaveLength(1);
    expect(entries[0].inCurrentSchedule).toBe(false);
  });
});

describe('сортировка и группировка', () => {
  it('сортирует новые сверху и детерминированно разрешает совпадение времени', () => {
    const later = makeRecord({ key: 's-b@2026-12-12T20:00', plannedAt: '2026-12-12T20:00' });
    const sameTimeA = makeRecord({ key: 's-a@2026-12-12T08:00' });
    const sameTimeB = makeRecord({ key: 's-b@2026-12-12T08:00' });
    const older = makeRecord({ key: 's-1@2026-12-11T08:00', plannedAt: '2026-12-11T08:00' });

    const selected = selectHistoryRecords({
      records: recordsOf(later, sameTimeB, sameTimeA, older),
      filters: filters(),
      today: TODAY,
    });

    expect(selected.map((record) => record.key)).toEqual([
      's-b@2026-12-12T20:00',
      's-a@2026-12-12T08:00',
      's-b@2026-12-12T08:00',
      's-1@2026-12-11T08:00',
    ]);
  });

  it('группирует записи по датам в порядке убывания', () => {
    const records = recordsOf(
      makeRecord({ key: 's-1@2026-12-12T20:00', plannedAt: '2026-12-12T20:00' }),
      makeRecord({ key: 's-1@2026-12-12T08:00' }),
      makeRecord({ key: 's-1@2026-12-11T08:00', plannedAt: '2026-12-11T08:00' }),
    );

    const entries = selectHistoryEntries({
      records,
      filters: filters(),
      today: TODAY,
      medications: [],
    });

    const groups = groupHistoryEntries(entries);
    expect(groups.map((group) => group.date)).toEqual(['2026-12-12', '2026-12-11']);
    expect(groups[0].entries.map((entry) => entry.time)).toEqual(['20:00', '08:00']);
    expect(groups[1].entries).toHaveLength(1);
  });
});

describe('подписи и защита данных', () => {
  it('добавляет год только к датам другого года', () => {
    expect(formatHistoryDate('2026-11-15', TODAY)).toBe('Воскресенье, 15 ноября');
    expect(formatHistoryDate('2025-01-04', TODAY)).toBe('Суббота, 4 января 2025');
  });

  it('считает отметки профиля без периода и остальных фильтров', () => {
    const records = recordsOf(
      makeRecord(),
      makeRecord({ key: 's-1@2026-12-11T08:00', plannedAt: '2026-12-11T08:00' }),
      makeRecord({ key: 's-1@2026-12-20T08:00', plannedAt: '2026-12-20T08:00' }),
      makeRecord({
        key: 's-2@2026-12-11T09:00',
        plannedAt: '2026-12-11T09:00',
        profileId: OTHER_PROFILE_ID,
      }),
    );

    expect(countHistoryRecords({ records, profileId: PROFILE_ID, today: TODAY })).toBe(2);
    expect(countHistoryRecords({ records, profileId: 'all', today: TODAY })).toBe(3);
  });

  it('пропускает повреждённые записи', () => {
    const brokenDate = {
      ...makeRecord(),
      key: 'bad-date',
      plannedAt: '12.12.2026',
    } as unknown as DoseRecord;
    const brokenStatus = {
      ...makeRecord(),
      key: 'bad-status',
      status: 'none',
    } as unknown as DoseRecord;
    const brokenSnapshot = {
      ...makeRecord(),
      key: 'bad-snapshot',
      medSnapshot: {},
    } as unknown as DoseRecord;

    expect(isHistoryRecord(brokenDate)).toBe(false);
    expect(isHistoryRecord(brokenStatus)).toBe(false);
    expect(isHistoryRecord(brokenSnapshot)).toBe(false);
    expect(isHistoryRecord(makeRecord())).toBe(true);

    const records: Record<string, DoseRecord> = {
      'bad-date': brokenDate,
      'bad-status': brokenStatus,
      'bad-snapshot': brokenSnapshot,
    };
    expect(
      selectHistoryRecords({ records, filters: filters({ period: 'all' }), today: TODAY }),
    ).toEqual([]);
  });

  it('не изменяет входной объект records', () => {
    const records = recordsOf(makeRecord());
    const before = JSON.stringify(records);

    selectHistoryEntries({
      records,
      filters: filters(),
      today: TODAY,
      medications: [makeMedication()],
    });
    getHistoryMedicationOptions({ records, medications: [], profileId: 'all' });
    countHistoryRecords({ records, profileId: 'all', today: TODAY });

    expect(JSON.stringify(records)).toBe(before);
    expect(Object.keys(records)).toEqual(['s-1@2026-12-12T08:00']);
  });
});
