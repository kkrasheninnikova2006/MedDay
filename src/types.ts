export type UUID = string;
/** 'YYYY-MM-DD' */
export type ISODate = string;
/** 'HH:mm' */
export type ClockTime = string;
/** 'YYYY-MM-DDTHH:mm' — локальное время без часового пояса */
export type LocalDateTime = string;

export const MEDICATION_FORMS = [
  'tablet',
  'capsule',
  'syrup',
  'drops',
  'spray',
  'ointment',
  'injection',
  'powder',
  'other',
] as const;

export type MedicationForm = (typeof MEDICATION_FORMS)[number];

export const FORM_LABELS: Record<MedicationForm, string> = {
  tablet: 'Таблетки',
  capsule: 'Капсулы',
  syrup: 'Суспензия / сироп',
  drops: 'Капли',
  spray: 'Спрей',
  ointment: 'Мазь / крем',
  injection: 'Инъекция',
  powder: 'Порошок',
  other: 'Другое',
};

export const WEEKDAY_LABELS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const;

export const PROFILE_COLORS = [
  '#3B5B92',
  '#3F7D5B',
  '#A8641A',
  '#A6402F',
  '#6B4E9E',
  '#4F5B66',
] as const;

export const PROFILE_RELATIONSHIPS = [
  'self',
  'child',
  'mother',
  'father',
  'grandmother',
  'grandfather',
  'other',
] as const;

export type ProfileRelationship = (typeof PROFILE_RELATIONSHIPS)[number];

export const PROFILE_RELATIONSHIP_LABELS: Record<ProfileRelationship, string> = {
  self: 'Я',
  child: 'Ребёнок',
  mother: 'Мама',
  father: 'Папа',
  grandmother: 'Бабушка',
  grandfather: 'Дедушка',
  other: 'Другое',
};

export interface Profile {
  id: UUID;
  name: string;
  color: string;
  /** Необязательное родство; у профилей до этапа 4А.1 поле отсутствует. */
  relation?: ProfileRelationship;
  createdAt: string;
}

export interface WeeklySchedule {
  id: UUID;
  type: 'weekly';
  /** 0 = Пн … 6 = Вс */
  weekdays: number[];
  times: ClockTime[];
}

export type Schedule = WeeklySchedule;

export interface Medication {
  id: UUID;
  profileId: UUID;
  name: string;
  dosage?: string;
  form: MedicationForm;
  courseStart: ISODate;
  courseEnd?: ISODate;
  /** MVP 1: ровно одно расписание типа 'weekly' */
  schedules: Schedule[];
  createdAt: string;
  updatedAt?: string;
}

export interface MedicationInput {
  name: string;
  dosage: string;
  form: MedicationForm;
  courseStart: ISODate;
  courseEnd: string;
  weekdays: number[];
  times: ClockTime[];
}

export type DoseStatus = 'taken' | 'skipped';

export interface DoseRecord {
  /** `${scheduleId}@${plannedAt}` */
  key: string;
  profileId: UUID;
  medicationId: UUID;
  scheduleId: UUID;
  plannedAt: LocalDateTime;
  status: DoseStatus;
  recordedAt: string;
  medSnapshot: { name: string; dosage?: string; form: MedicationForm };
}

export interface Settings {
  onboardingShown: boolean;
}

export interface Meta {
  schemaVersion: number;
  activeProfileId: UUID | null;
  createdAt: string;
  lastSavedAt: string;
}

/** Профиль, который нельзя безопасно использовать, но который нельзя удалять. */
export interface QuarantinedProfile {
  /** Исходная позиция в массиве `medday:v1:profiles`. */
  key: number;
  /** Сырой элемент из localStorage без изменений. */
  raw: unknown;
}

/** Журнал исходного порядка профилей; хранится только в памяти. */
export type ProfileOrderEntry =
  | { kind: 'profile'; id: UUID }
  | { kind: 'quarantine'; key: number };

export interface AppState {
  profiles: Profile[];
  quarantinedProfiles: QuarantinedProfile[];
  profileOrder: ProfileOrderEntry[];
  medications: Medication[];
  records: Record<string, DoseRecord>;
  settings: Settings;
  meta: Meta;
}

export type DisplayStatus = 'taken' | 'skipped' | 'none' | 'upcoming';

export interface DoseOccurrence {
  key: string;
  profileId: UUID;
  medicationId: UUID;
  medicationName: string;
  dosage?: string;
  form: MedicationForm;
  scheduleId: UUID;
  time: ClockTime;
  plannedAt: LocalDateTime;
  record?: DoseRecord;
  displayStatus: DisplayStatus;
}
