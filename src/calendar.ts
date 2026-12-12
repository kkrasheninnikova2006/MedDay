import type { ISODate } from './types';
import { addDays, dateFromISO, toISODate, weekdayIndex } from './schedule';

/**
 * Календарные помощники работают только с локальными календарными датами
 * формата 'YYYY-MM-DD'. Здесь нет Date.parse, Date.UTC и toISOString:
 * иначе дата могла бы сдвинуться на соседний день в зависимости от часового пояса.
 */

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

interface DateParts {
  day: string;
  month: string;
  year: string;
}

/** Локальные части даты для русских подписей. */
function getDateParts(value: ISODate): DateParts {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).formatToParts(dateFromISO(value));

  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return {
    day: get('day'),
    month: get('month'),
    year: get('year'),
  };
}

/** Первый день месяца выбранной даты. */
export function startOfMonth(value: ISODate): ISODate {
  const date = dateFromISO(value);
  return toISODate(new Date(date.getFullYear(), date.getMonth(), 1));
}

/** Последний день месяца выбранной даты. */
export function endOfMonth(value: ISODate): ISODate {
  const date = dateFromISO(value);
  return toISODate(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

/** Понедельник недели, в которую входит дата. */
export function startOfWeek(value: ISODate): ISODate {
  return addDays(value, -weekdayIndex(value));
}

/**
 * Сдвиг на месяцы с сохранением числа, насколько это возможно.
 * Например, 31 января + 1 месяц = 28/29 февраля.
 */
export function addMonths(value: ISODate, months: number): ISODate {
  const date = dateFromISO(value);
  const offset = Math.trunc(months);
  const target = new Date(date.getFullYear(), date.getMonth() + offset, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return toISODate(new Date(target.getFullYear(), target.getMonth(), Math.min(date.getDate(), lastDay)));
}

/** 42 ячейки: от понедельника перед началом месяца до воскресенья после его конца. */
export function monthGrid(value: ISODate): ISODate[] {
  const firstCell = startOfWeek(startOfMonth(value));
  return Array.from({ length: 42 }, (_, index) => addDays(firstCell, index));
}

/** Семь дат недели, начиная с понедельника. */
export function weekDates(value: ISODate): ISODate[] {
  const first = startOfWeek(value);
  return Array.from({ length: 7 }, (_, index) => addDays(first, index));
}

/** Ограничивает дату отрезком [min, max] включительно. */
export function clampDate(value: ISODate, min: ISODate, max: ISODate): ISODate {
  if (min > max) throw new RangeError('Начало диапазона не может быть позже конца');
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Дата находится позже указанного «сегодня». Обе даты — локальные календарные. */
export function isFutureDate(value: ISODate, today: ISODate): boolean {
  return value > today;
}

/** «Ноябрь 2026» — заголовок месяца без времени и без зоны. */
export function formatMonthTitle(value: ISODate): string {
  // Без дня Intl даёт именительный падеж («ноябрь»), с днём — родительный («ноября»).
  const parts = new Intl.DateTimeFormat('ru-RU', {
    month: 'long',
    year: 'numeric',
  }).formatToParts(dateFromISO(value));

  const get = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';

  return `${capitalize(get('month'))} ${get('year')}`;
}

/** «1 приём», «2 приёма», «5 приёмов» — для подписей календарных маркеров. */
export function formatDoseCount(count: number): string {
  const mod100 = Math.abs(count) % 100;
  const mod10 = Math.abs(count) % 10;

  if (mod100 >= 11 && mod100 <= 14) return `${count} приёмов`;
  if (mod10 === 1) return `${count} приём`;
  if (mod10 >= 2 && mod10 <= 4) return `${count} приёма`;
  return `${count} приёмов`;
}

/** «9–15 ноября 2026», «30 ноября – 6 декабря 2026» или «29 декабря 2025 – 4 января 2026». */
export function formatWeekRange(value: ISODate): string {
  const monday = startOfWeek(value);
  const start = getDateParts(monday);
  const end = getDateParts(addDays(monday, 6));

  if (start.year === end.year && start.month === end.month) {
    return `${start.day}–${end.day} ${start.month} ${start.year}`;
  }
  if (start.year === end.year) {
    return `${start.day} ${start.month} – ${end.day} ${end.month} ${start.year}`;
  }
  return `${start.day} ${start.month} ${start.year} – ${end.day} ${end.month} ${end.year}`;
}
