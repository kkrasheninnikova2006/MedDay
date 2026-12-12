import { describe, expect, it } from 'vitest';
import type { DoseRecord, Medication } from './types';
import {
  countDosesForDate,
  generateDayOccurrences,
  generateRangeOccurrences,
  parseLocalDateTime,
} from './schedule';

const PROFILE_ID = 'profile-1';
const SCHEDULE_ID = 'schedule-1';

function makeMedication(overrides: Partial<Medication> = {}): Medication {
  return {
    id: 'med-1',
    profileId: PROFILE_ID,
    name: 'Тестовый препарат',
    dosage: '5 мл',
    form: 'syrup',
    courseStart: '2026-11-15',
    courseEnd: '2026-11-21',
    schedules: [
      {
        id: SCHEDULE_ID,
        type: 'weekly',
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        times: ['08:00', '20:00'],
      },
    ],
    createdAt: '2026-11-15T06:00:00.000Z',
    ...overrides,
  };
}

const dayRangeNow = parseLocalDateTime('2026-11-15T07:00').getTime();

describe('generateRangeOccurrences', () => {
  it('возвращает приёмы за диапазон, включая обе границы, и сортирует их', () => {
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [makeMedication()],
      records: {},
      from: '2026-11-15',
      to: '2026-11-16',
      now: dayRangeNow,
    });

    expect(result).toHaveLength(4);
    expect(result.map((item) => item.plannedAt)).toEqual([
      '2026-11-15T08:00',
      '2026-11-15T20:00',
      '2026-11-16T08:00',
      '2026-11-16T20:00',
    ]);
  });

  it('пересекает границу месяца и года', () => {
    const medication = makeMedication({
      courseStart: '2026-12-30',
      courseEnd: '2027-01-02',
    });
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [medication],
      records: {},
      from: '2026-12-30',
      to: '2027-01-02',
      now: dayRangeNow,
    });

    expect(result).toHaveLength(8);
    expect(result[0].plannedAt).toBe('2026-12-30T08:00');
    expect(result[result.length - 1].plannedAt).toBe('2027-01-02T20:00');
    expect(new Set(result.map((item) => item.plannedAt.slice(0, 10)))).toEqual(
      new Set(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']),
    );
  });

  it('не выходит за курс, даже если диапазон шире', () => {
    const medication = makeMedication({
      courseStart: '2026-12-31',
      courseEnd: '2027-01-01',
    });
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [medication],
      records: {},
      from: '2026-12-30',
      to: '2027-01-02',
      now: dayRangeNow,
    });

    expect(result).toHaveLength(4);
    expect(result.every((item) => item.plannedAt >= '2026-12-31T00:00')).toBe(true);
    expect(result.every((item) => item.plannedAt <= '2027-01-01T23:59')).toBe(true);
    expect(result.map((item) => item.plannedAt.slice(0, 10))).toEqual([
      '2026-12-31',
      '2026-12-31',
      '2027-01-01',
      '2027-01-01',
    ]);
  });

  it('учитывает только выбранные дни недели', () => {
    const medication = makeMedication({
      schedules: [
        {
          id: SCHEDULE_ID,
          type: 'weekly',
          weekdays: [0],
          times: ['08:00'],
        },
      ],
    });
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [medication],
      records: {},
      from: '2026-11-15',
      to: '2026-11-16',
      now: dayRangeNow,
    });

    expect(result).toHaveLength(1);
    expect(result[0].plannedAt).toBe('2026-11-16T08:00');
  });

  it('игнорирует препараты другого профиля', () => {
    const medication = makeMedication({ profileId: 'other-profile' });
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [medication],
      records: {},
      from: '2026-11-15',
      to: '2026-11-21',
      now: dayRangeNow,
    });

    expect(result).toHaveLength(0);
  });

  it('возвращает пустой массив при обратном диапазоне и при отсутствии препаратов', () => {
    expect(
      generateRangeOccurrences({
        profileId: PROFILE_ID,
        medications: [makeMedication()],
        records: {},
        from: '2026-11-21',
        to: '2026-11-15',
      }),
    ).toEqual([]);

    expect(
      generateRangeOccurrences({
        profileId: PROFILE_ID,
        medications: [],
        records: {},
        from: '2026-11-15',
        to: '2026-11-21',
      }),
    ).toEqual([]);
  });

  it('включает один день, если from равно to', () => {
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [makeMedication()],
      records: {},
      from: '2026-11-15',
      to: '2026-11-15',
      now: dayRangeNow,
    });

    expect(result).toHaveLength(2);
  });

  it('поддерживает бессрочный курс', () => {
    const medication = makeMedication({ courseStart: '2026-12-30', courseEnd: undefined });
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [medication],
      records: {},
      from: '2026-12-30',
      to: '2027-01-02',
      now: dayRangeNow,
    });

    expect(result).toHaveLength(8);
  });

  it('не создаёт и не изменяет записи о приёмах', () => {
    const records: Record<string, DoseRecord> = {};
    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [makeMedication()],
      records,
      from: '2026-11-15',
      to: '2026-11-21',
      now: dayRangeNow,
    });

    expect(records).toEqual({});
    expect(result.every((item) => item.record === undefined)).toBe(true);
  });

  it('подставляет существующую отметку и вычисляет статусы по времени', () => {
    const key = `${SCHEDULE_ID}@2026-11-15T08:00`;
    const record: DoseRecord = {
      key,
      profileId: PROFILE_ID,
      medicationId: 'med-1',
      scheduleId: SCHEDULE_ID,
      plannedAt: '2026-11-15T08:00',
      status: 'taken',
      recordedAt: '2026-11-15T08:01:00.000Z',
      medSnapshot: { name: 'Тестовый препарат', dosage: '5 мл', form: 'syrup' },
    };

    const result = generateRangeOccurrences({
      profileId: PROFILE_ID,
      medications: [makeMedication()],
      records: { [key]: record },
      from: '2026-11-15',
      to: '2026-11-16',
      now: parseLocalDateTime('2026-11-15T12:00').getTime(),
    });

    expect(result[0].displayStatus).toBe('taken');
    expect(result[0].record?.status).toBe('taken');
    expect(result[1].displayStatus).toBe('upcoming');
    expect(result[2].displayStatus).toBe('upcoming');
  });
});

describe('countDosesForDate', () => {
  it('считает только запланированные приёмы и учитывает границы курса', () => {
    const medication = makeMedication();

    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-14' })).toBe(0);
    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-15' })).toBe(2);
    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-16' })).toBe(2);
    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-21' })).toBe(2);
    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-22' })).toBe(0);
  });

  it('совпадает с количеством, которое возвращает generateDayOccurrences', () => {
    const medication = makeMedication();
    const params = { profileId: PROFILE_ID, medications: [medication], date: '2026-11-15' as const };

    const expected = generateDayOccurrences({ ...params, records: {} }).length;
    expect(countDosesForDate(params)).toBe(expected);
  });

  it('не смешивает профили', () => {
    const medication = makeMedication({ profileId: 'other-profile' });
    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-15' })).toBe(0);
  });

  it('учитывает дни недели расписания', () => {
    const medication = makeMedication({
      schedules: [
        {
          id: SCHEDULE_ID,
          type: 'weekly',
          weekdays: [0],
          times: ['08:00'],
        },
      ],
    });

    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-15' })).toBe(0);
    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-16' })).toBe(1);
  });

  it('возвращает ноль вне курса и для пустого списка препаратов', () => {
    const medication = makeMedication({ courseStart: '2026-11-15', courseEnd: '2026-11-21' });

    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [medication], date: '2026-11-01' })).toBe(0);
    expect(countDosesForDate({ profileId: PROFILE_ID, medications: [], date: '2026-11-15' })).toBe(0);
  });
});
