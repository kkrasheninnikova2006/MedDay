import { describe, expect, it } from 'vitest';
import {
  addMonths,
  clampDate,
  endOfMonth,
  formatDoseCount,
  formatMonthTitle,
  formatWeekRange,
  isFutureDate,
  monthGrid,
  startOfMonth,
  startOfWeek,
  weekDates,
} from './calendar';
import { addDays, weekdayIndex } from './schedule';

describe('границы месяца', () => {
  it('находит первый и последний день месяца', () => {
    expect(startOfMonth('2026-11-15')).toBe('2026-11-01');
    expect(endOfMonth('2026-11-15')).toBe('2026-11-30');
  });

  it('учитывает месяцы разной длины', () => {
    expect(endOfMonth('2026-01-15')).toBe('2026-01-31');
    expect(endOfMonth('2026-04-15')).toBe('2026-04-30');
    expect(endOfMonth('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
  });
});

describe('addMonths', () => {
  it('сохраняет число и ограничивает его длиной целевого месяца', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2026-08-31', 1)).toBe('2026-09-30');
  });

  it('переходит через границу года в обе стороны', () => {
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('не меняет дату при нулевом сдвиге', () => {
    expect(addMonths('2026-11-15', 0)).toBe('2026-11-15');
  });
});

describe('начало недели', () => {
  it('начинает неделю с понедельника', () => {
    expect(weekdayIndex('2026-11-15')).toBe(6); // воскресенье
    expect(startOfWeek('2026-11-15')).toBe('2026-11-09');
    expect(startOfWeek('2026-11-09')).toBe('2026-11-09');
    expect(startOfWeek('2026-11-11')).toBe('2026-11-09');
  });

  it('переходит через границу года', () => {
    expect(startOfWeek('2026-01-01')).toBe('2025-12-29');
  });
});

describe('monthGrid', () => {
  it('строит 42 последовательные ячейки, начиная с понедельника', () => {
    const grid = monthGrid('2026-11-15');

    expect(grid).toHaveLength(42);
    expect(new Set(grid).size).toBe(42);
    expect(grid[0]).toBe('2026-10-26');
    expect(grid[41]).toBe('2026-12-06');
    expect(grid.every((date, index) => date === addDays(grid[0], index))).toBe(true);
    expect(weekdayIndex(grid[0])).toBe(0);
    expect(weekdayIndex(grid[41])).toBe(6);
    expect(grid).toContain('2026-11-01');
    expect(grid).toContain('2026-11-30');
  });

  it('не добавляет лишнюю неделю, если месяц начинается с понедельника', () => {
    const grid = monthGrid('2026-06-15');

    expect(grid[0]).toBe('2026-06-01');
    expect(grid[41]).toBe('2026-07-12');
  });

  it('корректно проходит через декабрь и високосный февраль', () => {
    const december = monthGrid('2026-12-15');
    expect(december[0]).toBe('2026-11-30');
    expect(december[41]).toBe('2027-01-10');

    const february = monthGrid('2028-02-10');
    expect(february).toHaveLength(42);
    expect(february).toContain('2028-02-01');
    expect(february).toContain('2028-02-29');
  });
});

describe('weekDates', () => {
  it('возвращает семь дат с понедельника по воскресенье', () => {
    expect(weekDates('2026-11-15')).toEqual([
      '2026-11-09',
      '2026-11-10',
      '2026-11-11',
      '2026-11-12',
      '2026-11-13',
      '2026-11-14',
      '2026-11-15',
    ]);
  });

  it('переходит через границу года', () => {
    expect(weekDates('2026-01-01')).toEqual([
      '2025-12-29',
      '2025-12-30',
      '2025-12-31',
      '2026-01-01',
      '2026-01-02',
      '2026-01-03',
      '2026-01-04',
    ]);
  });
});

describe('clampDate', () => {
  const min = '2026-11-01';
  const max = '2026-11-30';

  it('оставляет дату внутри диапазона', () => {
    expect(clampDate('2026-11-15', min, max)).toBe('2026-11-15');
    expect(clampDate(min, min, max)).toBe(min);
    expect(clampDate(max, min, max)).toBe(max);
  });

  it('ограничивает дату границами диапазона', () => {
    expect(clampDate('2026-10-31', min, max)).toBe(min);
    expect(clampDate('2026-12-01', min, max)).toBe(max);
  });

  it('сообщает об ошибке при обратном диапазоне', () => {
    expect(() => clampDate('2026-11-15', max, min)).toThrow(RangeError);
  });
});

describe('isFutureDate', () => {
  it('сравнивает локальные календарные даты без времени', () => {
    expect(isFutureDate('2026-12-01', '2026-11-30')).toBe(true);
    expect(isFutureDate('2026-11-30', '2026-11-30')).toBe(false);
    expect(isFutureDate('2026-11-29', '2026-11-30')).toBe(false);
    expect(isFutureDate('2027-01-01', '2026-12-31')).toBe(true);
  });
});

describe('форматирование', () => {
  it('показывает заголовок месяца с большой буквы', () => {
    expect(formatMonthTitle('2026-11-15')).toBe('Ноябрь 2026');
    expect(formatMonthTitle('2027-01-01')).toBe('Январь 2027');
  });

  it('показывает неделю в пределах одного месяца', () => {
    expect(formatWeekRange('2026-11-15')).toBe('9–15 ноября 2026');
  });

  it('показывает неделю на стыке месяцев', () => {
    expect(formatWeekRange('2026-12-01')).toBe('30 ноября – 6 декабря 2026');
  });

  it('показывает неделю на стыке годов', () => {
    expect(formatWeekRange('2026-01-01')).toBe('29 декабря 2025 – 4 января 2026');
  });

  it('склоняет количество приёмов для подписи маркеров', () => {
    expect(formatDoseCount(1)).toBe('1 приём');
    expect(formatDoseCount(2)).toBe('2 приёма');
    expect(formatDoseCount(4)).toBe('4 приёма');
    expect(formatDoseCount(5)).toBe('5 приёмов');
    expect(formatDoseCount(11)).toBe('11 приёмов');
    expect(formatDoseCount(21)).toBe('21 приём');
    expect(formatDoseCount(22)).toBe('22 приёма');
  });
});

describe('локальные даты и переходы', () => {
  it('не сдвигает даты на границе перехода на летнее время', () => {
    expect(startOfMonth('2026-03-29')).toBe('2026-03-01');
    expect(monthGrid('2026-03-29')).toContain('2026-03-29');
    expect(weekDates('2026-03-29')).toContain('2026-03-29');
    expect(addMonths('2026-03-29', 1)).toBe('2026-04-29');
    expect(addDays('2026-03-28', 1)).toBe('2026-03-29');
  });

  it('не сдвигает дату на границе перехода на зимнее время', () => {
    expect(startOfMonth('2026-10-25')).toBe('2026-10-01');
    expect(monthGrid('2026-10-25')).toContain('2026-10-25');
    expect(addMonths('2026-10-25', 1)).toBe('2026-11-25');
    expect(addDays('2026-10-24', 1)).toBe('2026-10-25');
  });
});
