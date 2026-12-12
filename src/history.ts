import type {
  ClockTime,
  DoseRecord,
  DoseStatus,
  ISODate,
  LocalDateTime,
  Medication,
  MedicationForm,
  UUID,
} from './types';
import { addDays, formatDateLabel, normalizeTimes, weekdayIndex } from './schedule';

/**
 * История приёма строится непосредственно по сохранённым отметкам `state.records`.
 * Вычисленные `DoseOccurrence` здесь не используются как источник: запись остаётся
 * в истории, даже если её время, день недели или курс больше не совпадают с расписанием.
 *
 * Все операции с датами — строковые, над локальным форматом `YYYY-MM-DDTHH:mm`.
 * `Date.parse`, UTC и `toISOString` не участвуют.
 */

export type HistoryPeriod = '7d' | '30d' | 'all';
export type HistoryProfileFilter = UUID | 'all';
export type HistoryStatusFilter = DoseStatus | 'all';

export interface HistoryFilters {
  period: HistoryPeriod;
  profileId: HistoryProfileFilter;
  medicationId: UUID | 'all';
  status: HistoryStatusFilter;
}

export const HISTORY_DEFAULT_PERIOD: HistoryPeriod = '30d';

export const HISTORY_PERIODS: ReadonlyArray<{ value: HistoryPeriod; label: string }> = [
  { value: '7d', label: '7 дней' },
  { value: '30d', label: '30 дней' },
  { value: 'all', label: 'Всё время' },
];

export const HISTORY_STATUS_OPTIONS: ReadonlyArray<{ value: HistoryStatusFilter; label: string }> = [
  { value: 'all', label: 'Все' },
  { value: 'taken', label: 'Принято' },
  { value: 'skipped', label: 'Пропущено' },
];

/** Статусы, которые реально встречаются в истории: только отметки пользователя. */
const HISTORY_STATUSES: ReadonlySet<string> = new Set<DoseStatus>(['taken', 'skipped']);

const LOCAL_DATE_TIME_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])T([01]\d|2[0-3]):[0-5]\d$/;

export function defaultHistoryFilters(activeProfileId: UUID | null): HistoryFilters {
  return {
    period: HISTORY_DEFAULT_PERIOD,
    profileId: activeProfileId ?? 'all',
    medicationId: 'all',
    status: 'all',
  };
}

export function isDefaultHistoryFilters(
  filters: HistoryFilters,
  activeProfileId: UUID | null,
): boolean {
  const defaults = defaultHistoryFilters(activeProfileId);
  return (
    filters.period === defaults.period &&
    filters.profileId === defaults.profileId &&
    filters.medicationId === defaults.medicationId &&
    filters.status === defaults.status
  );
}

/** Начало периода включительно или null для «Всё время». */
export function periodStart(period: HistoryPeriod, today: ISODate): ISODate | null {
  if (period === '7d') return addDays(today, -6);
  if (period === '30d') return addDays(today, -29);
  return null;
}

/** Запись попадает в историю: её плановая дата не в будущем и не старше периода. */
export function isWithinHistoryPeriod(
  plannedAt: LocalDateTime,
  period: HistoryPeriod,
  today: ISODate,
): boolean {
  const date = plannedAt.slice(0, 10);
  if (date > today) return false;
  const from = periodStart(period, today);
  return from === null || date >= from;
}

/**
 * Защитная проверка формы сохранённой записи: хранилище валидирует только
 * контейнер `records`, поэтому отдельная запись может быть повреждена.
 * Формат `DoseRecord` при этом не меняется.
 */
export function isHistoryRecord(value: unknown): value is DoseRecord {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;

  if (typeof record.key !== 'string' || record.key.length === 0) return false;
  if (typeof record.profileId !== 'string' || record.profileId.length === 0) return false;
  if (typeof record.medicationId !== 'string' || record.medicationId.length === 0) return false;
  if (typeof record.scheduleId !== 'string' || record.scheduleId.length === 0) return false;
  if (typeof record.plannedAt !== 'string' || !LOCAL_DATE_TIME_PATTERN.test(record.plannedAt)) {
    return false;
  }
  if (typeof record.status !== 'string' || !HISTORY_STATUSES.has(record.status)) return false;

  const snapshot = record.medSnapshot;
  if (typeof snapshot !== 'object' || snapshot === null) return false;
  return typeof (snapshot as { name?: unknown }).name === 'string';
}

/**
 * Совпадает ли запись с *текущим* расписанием препарата.
 * Используется только для пометки «Вне текущего расписания», но не для показа:
 * запись остаётся в истории в любом случае.
 */
export function isInCurrentSchedule(record: DoseRecord, medications: Medication[]): boolean {
  const medication = medications.find((item) => item.id === record.medicationId);
  if (!medication || medication.profileId !== record.profileId) return false;

  const date = record.plannedAt.slice(0, 10);
  if (medication.courseStart > date) return false;
  if (medication.courseEnd && medication.courseEnd < date) return false;

  const schedule = medication.schedules.find((item) => item.id === record.scheduleId);
  if (!schedule || schedule.type !== 'weekly') return false;
  if (!schedule.weekdays.includes(weekdayIndex(date))) return false;

  return normalizeTimes(schedule.times).includes(record.plannedAt.slice(11, 16));
}

export interface HistoryEntry {
  key: string;
  profileId: UUID;
  medicationId: UUID;
  plannedAt: LocalDateTime;
  /** Локальная календарная дата приёма, `YYYY-MM-DD`. */
  date: ISODate;
  /** Время приёма, `HH:mm`. */
  time: ClockTime;
  /** Исторические данные из `medSnapshot`, а не из текущего препарата. */
  name: string;
  dosage?: string;
  form: MedicationForm;
  status: DoseStatus;
  inCurrentSchedule: boolean;
}

export function toHistoryEntry(record: DoseRecord, medications: Medication[]): HistoryEntry {
  return {
    key: record.key,
    profileId: record.profileId,
    medicationId: record.medicationId,
    plannedAt: record.plannedAt,
    date: record.plannedAt.slice(0, 10),
    time: record.plannedAt.slice(11, 16),
    name: record.medSnapshot.name,
    dosage: record.medSnapshot.dosage || undefined,
    form: record.medSnapshot.form,
    status: record.status,
    inCurrentSchedule: isInCurrentSchedule(record, medications),
  };
}

function compareRecordsDesc(a: DoseRecord, b: DoseRecord): number {
  if (a.plannedAt !== b.plannedAt) return a.plannedAt < b.plannedAt ? 1 : -1;
  return a.key.localeCompare(b.key);
}

export interface SelectHistoryParams {
  records: Record<string, DoseRecord>;
  filters: HistoryFilters;
  today: ISODate;
}

/** Отметки, подходящие под период, профиль, препарат и статус, новые сверху. */
export function selectHistoryRecords(params: SelectHistoryParams): DoseRecord[] {
  const { records, filters, today } = params;
  const result: DoseRecord[] = [];

  for (const record of Object.values(records)) {
    if (!isHistoryRecord(record)) continue;
    if (!isWithinHistoryPeriod(record.plannedAt, filters.period, today)) continue;
    if (filters.profileId !== 'all' && record.profileId !== filters.profileId) continue;
    if (filters.medicationId !== 'all' && record.medicationId !== filters.medicationId) continue;
    if (filters.status !== 'all' && record.status !== filters.status) continue;
    result.push(record);
  }

  return result.sort(compareRecordsDesc);
}

export interface SelectHistoryEntriesParams extends SelectHistoryParams {
  medications: Medication[];
}

/** Готовые к отображению строки истории, новые сверху. */
export function selectHistoryEntries(params: SelectHistoryEntriesParams): HistoryEntry[] {
  return selectHistoryRecords(params).map((record) => toHistoryEntry(record, params.medications));
}

export interface HistoryGroup {
  date: ISODate;
  entries: HistoryEntry[];
}

/** Группирует уже отсортированные по убыванию записи по локальным датам. */
export function groupHistoryEntries(entries: HistoryEntry[]): HistoryGroup[] {
  const groups: HistoryGroup[] = [];

  for (const entry of entries) {
    const last = groups[groups.length - 1];
    if (last && last.date === entry.date) {
      last.entries.push(entry);
    } else {
      groups.push({ date: entry.date, entries: [entry] });
    }
  }

  return groups;
}

export interface HistoryMedicationOption {
  id: UUID;
  name: string;
}

/**
 * Препараты, встречающиеся в отметках выбранного профиля. Подпись — актуальное
 * название, если препарат ещё существует, иначе последнее историческое название
 * из `medSnapshot` (препарат мог быть удалён или переименован).
 */
export function getHistoryMedicationOptions(params: {
  records: Record<string, DoseRecord>;
  medications: Medication[];
  profileId: HistoryProfileFilter;
}): HistoryMedicationOption[] {
  const currentNames = new Map<UUID, string>(
    params.medications.map((medication) => [medication.id, medication.name]),
  );
  const latest = new Map<UUID, { name: string; plannedAt: string }>();

  for (const record of Object.values(params.records)) {
    if (!isHistoryRecord(record)) continue;
    if (params.profileId !== 'all' && record.profileId !== params.profileId) continue;

    const currentName = currentNames.get(record.medicationId);
    const known = latest.get(record.medicationId);
    const name = currentName ?? record.medSnapshot.name;

    if (!known || record.plannedAt > known.plannedAt) {
      latest.set(record.medicationId, { name, plannedAt: record.plannedAt });
    }
  }

  return [...latest.entries()]
    .map(([id, value]) => ({ id, name: value.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.id.localeCompare(b.id));
}

/** Количество отметок профиля без учёта периода и остальных фильтров. */
export function countHistoryRecords(params: {
  records: Record<string, DoseRecord>;
  profileId: HistoryProfileFilter;
  today: ISODate;
}): number {
  let count = 0;

  for (const record of Object.values(params.records)) {
    if (!isHistoryRecord(record)) continue;
    if (params.profileId !== 'all' && record.profileId !== params.profileId) continue;
    if (record.plannedAt.slice(0, 10) > params.today) continue;
    count += 1;
  }

  return count;
}

/** «Воскресенье, 15 ноября»; год добавляется только для другого года. */
export function formatHistoryDate(date: ISODate, today: ISODate): string {
  const label = formatDateLabel(date);
  return date.slice(0, 4) === today.slice(0, 4) ? label : `${label} ${date.slice(0, 4)}`;
}
