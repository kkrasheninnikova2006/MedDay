import { useMemo, useState } from 'react';
import type { DoseRecord, DoseStatus, ISODate, Medication, Profile, UUID } from '../types';
import { FORM_LABELS } from '../types';
import { formatDoseCount } from '../calendar';
import {
  HISTORY_PERIODS,
  HISTORY_STATUS_OPTIONS,
  countHistoryRecords,
  defaultHistoryFilters,
  formatHistoryDate,
  getHistoryMedicationOptions,
  groupHistoryEntries,
  isDefaultHistoryFilters,
  selectHistoryEntries,
} from '../history';
import type {
  HistoryEntry,
  HistoryFilters,
  HistoryPeriod,
  HistoryStatusFilter,
} from '../history';
import Icon from './Icon';
import type { IconName } from './Icon';

const STATUS_LABELS: Record<DoseStatus, string> = {
  taken: 'Принято',
  skipped: 'Пропущено',
};

const STATUS_ICONS: Record<DoseStatus, IconName> = {
  taken: 'check-circle',
  skipped: 'x-circle',
};

interface HistoryPanelProps {
  profiles: Profile[];
  activeProfileId: UUID | null;
  medications: Medication[];
  records: Record<string, DoseRecord>;
  today: ISODate;
  onGoProfiles: () => void;
  onShowSchedule: () => void;
}

interface HistoryRowProps {
  entry: HistoryEntry;
  today: ISODate;
  showProfile: boolean;
  profile?: Profile;
}

function HistoryRow({ entry, today, showProfile, profile }: HistoryRowProps) {
  const meta = [FORM_LABELS[entry.form], entry.dosage].filter(Boolean).join(' · ');

  return (
    <article
      className={`dose dose--history dose--${entry.status}`}
      aria-label={`${formatHistoryDate(entry.date, today)}: приём ${entry.time}, ${entry.name} — ${STATUS_LABELS[entry.status]}`}
    >
      <div className="dose__head">
        <span className="dose__time">{entry.time}</span>
        <span className={`chip chip--${entry.status}`}>
          <Icon name={STATUS_ICONS[entry.status]} size={14} />
          <span className="chip__label">{STATUS_LABELS[entry.status]}</span>
        </span>
      </div>

      <div className="dose__body">
        {showProfile ? (
          <p className="history__profile">
            <span
              className="history__profile-dot"
              style={{ backgroundColor: profile?.color }}
              aria-hidden="true"
            />
            {profile?.name ?? 'Профиль недоступен'}
          </p>
        ) : null}
        <h3 className="dose__name">{entry.name}</h3>
        {meta ? <p className="dose__meta">{meta}</p> : null}
        {entry.inCurrentSchedule ? null : (
          <p className="history__flag">
            <Icon name="info" size={14} />
            <span>Вне текущего расписания</span>
          </p>
        )}
      </div>
    </article>
  );
}

/**
 * Режим «История» внутри календаря. Строится только по сохранённым отметкам,
 * не создаёт и не изменяет `records`, не меняет активный профиль приложения.
 */
export default function HistoryPanel({
  profiles,
  activeProfileId,
  medications,
  records,
  today,
  onGoProfiles,
  onShowSchedule,
}: HistoryPanelProps) {
  // Панель перемонтируется по key при смене активного профиля, поэтому
  // начальные фильтры всегда соответствуют активному профилю.
  const [filters, setFilters] = useState<HistoryFilters>(() => defaultHistoryFilters(activeProfileId));

  const medicationOptions = useMemo(
    () => getHistoryMedicationOptions({ records, medications, profileId: filters.profileId }),
    [records, medications, filters.profileId],
  );

  // Если выбранного препарата больше нет в опциях (например, сменился профиль),
  // показываем «Все препараты», не меняя состояние фильтров из рендера.
  const medicationId =
    filters.medicationId !== 'all' &&
    !medicationOptions.some((option) => option.id === filters.medicationId)
      ? 'all'
      : filters.medicationId;

  const entries = useMemo(
    () =>
      selectHistoryEntries({
        records,
        filters: { ...filters, medicationId },
        today,
        medications,
      }),
    [records, filters, medicationId, today, medications],
  );

  const groups = useMemo(() => groupHistoryEntries(entries), [entries]);

  const totalForProfile = useMemo(
    () => countHistoryRecords({ records, profileId: filters.profileId, today }),
    [records, filters.profileId, today],
  );

  const profilesById = useMemo(
    () => new Map(profiles.map((profile) => [profile.id, profile])),
    [profiles],
  );

  const resetVisible = !isDefaultHistoryFilters(filters, activeProfileId);

  const context =
    filters.profileId === 'all'
      ? 'История приёма всех профилей'
      : `История приёма профиля «${profilesById.get(filters.profileId)?.name ?? 'Неизвестный профиль'}»`;

  function updatePeriod(period: HistoryPeriod) {
    setFilters((current) => ({ ...current, period }));
  }

  function updateStatus(status: HistoryStatusFilter) {
    setFilters((current) => ({ ...current, status }));
  }

  function updateProfile(profileId: string) {
    setFilters((current) => ({
      ...current,
      profileId: profileId as UUID | 'all',
      medicationId: 'all',
    }));
  }

  function updateMedication(value: string) {
    setFilters((current) => ({ ...current, medicationId: value as UUID | 'all' }));
  }

  function resetFilters() {
    setFilters(defaultHistoryFilters(activeProfileId));
  }

  if (profiles.length === 0) {
    return (
      <div className="empty">
        <span className="empty__icon" aria-hidden="true">
          <Icon name="users" size={24} />
        </span>
        <p className="empty__title">Профилей пока нет</p>
        <p className="empty__text">
          Добавьте профиль члена семьи — история покажет отметки приёмов именно этого профиля.
        </p>
        <button type="button" className="btn btn--primary" onClick={onGoProfiles}>
          Добавить профиль
        </button>
      </div>
    );
  }

  return (
    <div className="history__panel">
      <p className="screen__subtitle">{context}</p>

      <div className="calendar__card history__filters">
        <div className="segmented" role="group" aria-label="Период">
          {HISTORY_PERIODS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="segmented__item"
              aria-pressed={filters.period === option.value}
              onClick={() => updatePeriod(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="history__selects">
          <div className="field">
            <label className="field__label" htmlFor="history-profile">
              Профиль
            </label>
            <div className="select-wrap">
              <select
                id="history-profile"
                className="input"
                value={filters.profileId}
                onChange={(event) => updateProfile(event.target.value)}
              >
                <option value="all">Все профили</option>
                {profiles.map((profile) => (
                  <option key={profile.id} value={profile.id}>
                    {profile.name}
                  </option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} className="select-wrap__chevron" />
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="history-medication">
              Препарат
            </label>
            <div className="select-wrap">
              <select
                id="history-medication"
                className="input"
                value={medicationId}
                disabled={medicationOptions.length === 0}
                onChange={(event) => updateMedication(event.target.value)}
              >
                <option value="all">Все препараты</option>
                {medicationOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} className="select-wrap__chevron" />
            </div>
          </div>
        </div>

        <div className="history__status-row">
          <div className="segmented" role="group" aria-label="Статус">
            {HISTORY_STATUS_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className="segmented__item"
                aria-pressed={filters.status === option.value}
                onClick={() => updateStatus(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {resetVisible ? (
            <button type="button" className="btn btn--ghost history__reset" onClick={resetFilters}>
              Сбросить фильтры
            </button>
          ) : null}
        </div>
      </div>

      <p className="calendar__note">
        <Icon name="info" size={18} />
        <span>
          В историю попадают только ваши отметки. Приёмы без отметки здесь не появляются — пропуски не
          создаются автоматически.
        </span>
      </p>

      {totalForProfile === 0 ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="calendar" size={24} />
          </span>
          <p className="empty__title">Отметок пока нет</p>
          <p className="empty__text">
            Здесь появятся приёмы, которые вы отметили как «Принято» или «Пропущено».
          </p>
          <button type="button" className="btn btn--ghost" onClick={onShowSchedule}>
            К расписанию
          </button>
        </div>
      ) : groups.length === 0 ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="info" size={24} />
          </span>
          <p className="empty__title">По выбранным фильтрам ничего не найдено</p>
          <p className="empty__text">Измените период или сбросьте фильтры.</p>
          <button type="button" className="btn btn--ghost" onClick={resetFilters}>
            Сбросить фильтры
          </button>
        </div>
      ) : (
        <>
          <p className="history__summary" aria-live="polite">
            Показано: {formatDoseCount(entries.length)}
          </p>

          {groups.map((group) => (
            <section
              key={group.date}
              className="history__group"
              aria-labelledby={`history-day-${group.date}`}
            >
              <div className="history__day-head">
                <h2 className="history__date" id={`history-day-${group.date}`}>
                  {formatHistoryDate(group.date, today)}
                </h2>
                <span className="history__day-count">{formatDoseCount(group.entries.length)}</span>
              </div>

              <ul className="dose-list">
                {group.entries.map((entry) => (
                  <li key={entry.key}>
                    <HistoryRow
                      entry={entry}
                      today={today}
                      showProfile={filters.profileId === 'all'}
                      profile={profilesById.get(entry.profileId)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
