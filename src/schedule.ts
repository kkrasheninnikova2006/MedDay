import type {
  ClockTime,
  DisplayStatus,
  DoseOccurrence,
  DoseRecord,
  ISODate,
  LocalDateTime,
  Medication,
  UUID,
} from './types';
import { WEEKDAY_LABELS } from './types';

const MAX_DOSES_PER_DAY = 100;
const MAX_TIMES_PER_SCHEDULE = 10;

export function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Локальная дата в формате 'YYYY-MM-DD'. */
export function toISODate(date: Date): ISODate {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function dateFromISO(value: ISODate): Date {
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Строго локальное разбирание 'YYYY-MM-DDTHH:mm' без участия UTC. */
export function parseLocalDateTime(value: LocalDateTime): Date {
  const [datePart, timePart] = value.split('T');
  const [year, month, day] = datePart.split('-').map(Number);
  const [hours, minutes] = timePart.split(':').map(Number);
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

/** 0 = Пн … 6 = Вс */
export function weekdayIndex(value: ISODate): number {
  return (dateFromISO(value).getDay() + 6) % 7;
}

export function addDays(value: ISODate, days: number): ISODate {
  const date = dateFromISO(value);
  date.setDate(date.getDate() + days);
  return toISODate(date);
}

export function formatDateLabel(value: ISODate): string {
  const label = new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(dateFromISO(value));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

export function formatDateShort(value: ISODate): string {
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dateFromISO(value));
}

export function formatCourseRange(start: ISODate, end?: ISODate): string {
  return end ? `${formatDateShort(start)} — ${formatDateShort(end)}` : `с ${formatDateShort(start)}, бессрочно`;
}

export function formatWeekdays(weekdays: number[]): string {
  const sorted = [...weekdays].sort((a, b) => a - b);
  if (sorted.length === 7) return 'Ежедневно';
  return sorted.map((index) => WEEKDAY_LABELS[index]).join(', ');
}

export function occurrenceKey(scheduleId: UUID, plannedAt: LocalDateTime): string {
  return `${scheduleId}@${plannedAt}`;
}

export function isValidClockTime(value: string): value is ClockTime {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** Убирает пустые и невалидные значения, дубликаты; сортирует по времени. */
export function normalizeTimes(times: string[]): ClockTime[] {
  const unique = new Set<string>();
  for (const time of times) {
    if (isValidClockTime(time)) unique.add(time);
  }
  return [...unique]
    .sort((a, b) => minutesOfDay(a) - minutesOfDay(b))
    .slice(0, MAX_TIMES_PER_SCHEDULE);
}

export function minutesOfDay(time: ClockTime): number {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function getDisplayStatus(
  record: DoseRecord | undefined,
  plannedAt: LocalDateTime,
  nowMs: number,
): DisplayStatus {
  if (record) return record.status;
  return parseLocalDateTime(plannedAt).getTime() > nowMs ? 'upcoming' : 'none';
}

export interface GenerateParams {
  profileId: UUID;
  medications: Medication[];
  records: Record<string, DoseRecord>;
  date: ISODate;
  now?: number;
}

/** Приёмы активного профиля на конкретную дату, отсортированные по времени. */
export function generateDayOccurrences(params: GenerateParams): DoseOccurrence[] {
  const { profileId, medications, records, date } = params;
  const nowMs = params.now ?? Date.now();
  const weekday = weekdayIndex(date);
  const occurrences: DoseOccurrence[] = [];

  for (const medication of medications) {
    if (medication.profileId !== profileId) continue;
    if (medication.courseStart > date) continue;
    if (medication.courseEnd && medication.courseEnd < date) continue;

    for (const schedule of medication.schedules) {
      if (schedule.type !== 'weekly') continue;
      if (!schedule.weekdays.includes(weekday)) continue;

      for (const time of normalizeTimes(schedule.times)) {
        const plannedAt: LocalDateTime = `${date}T${time}`;
        const key = occurrenceKey(schedule.id, plannedAt);
        const record = records[key];
        occurrences.push({
          key,
          profileId: medication.profileId,
          medicationId: medication.id,
          medicationName: medication.name,
          dosage: medication.dosage,
          form: medication.form,
          scheduleId: schedule.id,
          time,
          plannedAt,
          record,
          displayStatus: getDisplayStatus(record, plannedAt, nowMs),
        });
      }
    }
  }

  return occurrences
    .sort((a, b) => a.plannedAt.localeCompare(b.plannedAt))
    .slice(0, MAX_DOSES_PER_DAY * Math.max(1, medications.length));
}

export interface GenerateRangeParams {
  profileId: UUID;
  medications: Medication[];
  records: Record<string, DoseRecord>;
  from: ISODate;
  to: ISODate;
  now?: number;
}

/**
 * Приёмы активного профиля за диапазон дат включительно. Функция только
 * вычисляет представление: записи в records не создаются и не изменяются.
 */
export function generateRangeOccurrences(params: GenerateRangeParams): DoseOccurrence[] {
  const { profileId, medications, records, from, to } = params;
  if (from > to) return [];

  const nowMs = params.now ?? Date.now();
  const occurrences: DoseOccurrence[] = [];
  let date = from;

  while (date <= to) {
    occurrences.push(...generateDayOccurrences({ profileId, medications, records, date, now: nowMs }));
    date = addDays(date, 1);
  }

  return occurrences.sort((a, b) => a.plannedAt.localeCompare(b.plannedAt));
}

export interface CountDosesParams {
  profileId: UUID;
  medications: Medication[];
  date: ISODate;
}

/**
 * Количество запланированных приёмов на дату — для календарных отметок.
 * Отметки пользователя не участвуют: даже отменённая запись не уменьшает план.
 */
export function countDosesForDate(params: CountDosesParams): number {
  return generateDayOccurrences({
    profileId: params.profileId,
    medications: params.medications,
    records: {},
    date: params.date,
    now: 0,
  }).length;
}
