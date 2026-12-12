import { describe, expect, it } from 'vitest';
import type { DoseRecord, Medication } from './types';
import {
  addDays,
  formatWeekdays,
  generateDayOccurrences,
  getDisplayStatus,
  normalizeTimes,
  occurrenceKey,
  parseLocalDateTime,
  weekdayIndex,
} from './schedule';

const SCHEDULE_ID = 'schedule-1';
const PROFILE_ID = 'profile-1';

function makeMedication(overrides: Partial<Medication> = {}): Medication {
  return {
    id: 'med-1',
    profileId: PROFILE_ID,
    name: 'Амоксициллин',
    dosage: '5 мл',
    form: 'syrup',
    courseStart: '2026-11-15',
    courseEnd: '2026-11-21',
    schedules: [{ id: SCHEDULE_ID, type: 'weekly', weekdays: [6], times: ['20:00', '08:00'] }],
    createdAt: '2026-11-15T06:00:00.000Z',
    ...overrides,
  };
}

describe('даты и дни недели', () => {
  it('15 ноября 2026 — воскресенье (индекс 6), 16 ноября — понедельник (0)', () => {
    expect(weekdayIndex('2026-11-15')).toBe(6);
    expect(weekdayIndex('2026-11-16')).toBe(0);
  });

  it('addDays переходит через границу месяца', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
  });

  it('parseLocalDateTime не сдвигает время', () => {
    const date = parseLocalDateTime('2026-11-15T08:00');
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(10);
    expect(date.getDate()).toBe(15);
    expect(date.getHours()).toBe(8);
    expect(date.getMinutes()).toBe(0);
  });
});

describe('normalizeTimes', () => {
  it('удаляет дубликаты и сортирует', () => {
    expect(normalizeTimes(['20:00', '08:00', '20:00'])).toEqual(['08:00', '20:00']);
  });

  it('отбрасывает невалидные значения', () => {
    expect(normalizeTimes(['8:00', '25:00', '', '09:30'])).toEqual(['09:30']);
  });
});

describe('formatWeekdays', () => {
  it('показывает «Ежедневно» для всех дней', () => {
    expect(formatWeekdays([0, 1, 2, 3, 4, 5, 6])).toBe('Ежедневно');
  });

  it('перечисляет дни по порядку', () => {
    expect(formatWeekdays([6, 2, 0])).toBe('Пн, Ср, Вс');
  });
});

describe('generateDayOccurrences', () => {
  const base = {
    profileId: PROFILE_ID,
    records: {},
    now: parseLocalDateTime('2026-11-15T07:00').getTime(),
  };

  it('создаёт приёмы на совпадающий день недели, отсортированные по времени', () => {
    const result = generateDayOccurrences({ ...base, medications: [makeMedication()], date: '2026-11-15' });
    expect(result.map((item) => item.time)).toEqual(['08:00', '20:00']);
    expect(result[0].key).toBe(occurrenceKey(SCHEDULE_ID, '2026-11-15T08:00'));
    expect(result[0].medicationName).toBe('Амоксициллин');
  });

  it('не создаёт приёмы в день, которого нет в расписании', () => {
    const result = generateDayOccurrences({ ...base, medications: [makeMedication()], date: '2026-11-16' });
    expect(result).toHaveLength(0);
  });

  it('не создаёт приёмы до начала и после окончания курса', () => {
    const before = generateDayOccurrences({ ...base, medications: [makeMedication()], date: '2026-11-08' });
    const after = generateDayOccurrences({ ...base, medications: [makeMedication()], date: '2026-11-22' });
    expect(before).toHaveLength(0);
    expect(after).toHaveLength(0);
  });

  it('без даты окончания курс бессрочный', () => {
    const medication = makeMedication({ courseEnd: undefined });
    expect(weekdayIndex('2026-12-27')).toBe(6);
    const result = generateDayOccurrences({ ...base, medications: [medication], date: '2026-12-27' });
    expect(result).toHaveLength(2);
  });

  it('игнорирует препараты другого профиля', () => {
    const medication = makeMedication({ profileId: 'other-profile' });
    const result = generateDayOccurrences({ ...base, medications: [medication], date: '2026-11-15' });
    expect(result).toHaveLength(0);
  });

  it('подставляет отметку по ключу расписания и даты', () => {
    const key = occurrenceKey(SCHEDULE_ID, '2026-11-15T08:00');
    const record: DoseRecord = {
      key,
      profileId: PROFILE_ID,
      medicationId: 'med-1',
      scheduleId: SCHEDULE_ID,
      plannedAt: '2026-11-15T08:00',
      status: 'taken',
      recordedAt: '2026-11-15T08:01:00.000Z',
      medSnapshot: { name: 'Амоксициллин', dosage: '5 мл', form: 'syrup' },
    };
    const result = generateDayOccurrences({
      ...base,
      records: { [key]: record },
      medications: [makeMedication()],
      date: '2026-11-15',
    });
    expect(result[0].displayStatus).toBe('taken');
    expect(result[0].record?.status).toBe('taken');
    expect(result[1].displayStatus).toBe('upcoming');
  });
});

describe('getDisplayStatus', () => {
  const plannedAt = '2026-11-15T08:00';

  it('до наступления времени — «Ожидается»', () => {
    expect(getDisplayStatus(undefined, plannedAt, parseLocalDateTime('2026-11-15T07:59').getTime())).toBe('upcoming');
  });

  it('после наступления времени без отметки — «Без отметки», а не «Пропущено»', () => {
    expect(getDisplayStatus(undefined, plannedAt, parseLocalDateTime('2026-11-15T23:00').getTime())).toBe('none');
    expect(getDisplayStatus(undefined, plannedAt, parseLocalDateTime('2026-11-20T12:00').getTime())).toBe('none');
  });

  it('отметка пользователя имеет приоритет', () => {
    const record = { status: 'skipped' } as DoseRecord;
    expect(getDisplayStatus(record, plannedAt, parseLocalDateTime('2026-11-20T12:00').getTime())).toBe('skipped');
  });
});
