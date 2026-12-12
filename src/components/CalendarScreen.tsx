import { useMemo, useState } from 'react';
import type { DoseOccurrence, DoseRecord, DoseStatus, ISODate, Medication, Profile } from '../types';
import {
  addMonths,
  formatDoseCount,
  formatMonthTitle,
  formatWeekRange,
  isFutureDate,
  monthGrid,
  weekDates,
} from '../calendar';
import {
  addDays,
  formatDateLabel,
  generateDayOccurrences,
  generateRangeOccurrences,
} from '../schedule';
import CalendarGrid from './CalendarGrid';
import type { CalendarView } from './CalendarGrid';
import DoseCard from './DoseCard';
import HistoryPanel from './HistoryPanel';
import Icon from './Icon';

type CalendarMode = 'schedule' | 'history';

interface CalendarScreenProps {
  profile: Profile | null;
  profiles: Profile[];
  medications: Medication[];
  records: Record<string, DoseRecord>;
  today: ISODate;
  nowMs: number;
  onMark: (dose: DoseOccurrence, status: DoseStatus) => void;
  onCreateMedication: () => void;
  onGoProfiles: () => void;
  onGoMedications: () => void;
}

export default function CalendarScreen({
  profile,
  profiles,
  medications,
  records,
  today,
  nowMs,
  onMark,
  onCreateMedication,
  onGoProfiles,
  onGoMedications,
}: CalendarScreenProps) {
  const [view, setView] = useState<CalendarView>('month');
  const [selectedDate, setSelectedDate] = useState<ISODate>(today);
  const [mode, setMode] = useState<CalendarMode>('schedule');
  // После первого открытия история остаётся смонтированной (но скрытой),
  // чтобы фильтры сохранялись при переключении режимов.
  const [historyOpened, setHistoryOpened] = useState(false);

  const isMonthView = view === 'month';
  const isFuture = isFutureDate(selectedDate, today);
  const isToday = selectedDate === today;

  const grid = useMemo(
    () => (isMonthView ? monthGrid(selectedDate) : weekDates(selectedDate)),
    [isMonthView, selectedDate],
  );

  const profileMedications = useMemo(
    () => (profile ? medications.filter((medication) => medication.profileId === profile.id) : []),
    [medications, profile],
  );

  // Маркеры отражают план, а не отметки: records сюда намеренно не передаются.
  const counts = useMemo(() => {
    const map = new Map<ISODate, number>();
    if (!profile) return map;

    const occurrences = generateRangeOccurrences({
      profileId: profile.id,
      medications: profileMedications,
      records: {},
      from: grid[0],
      to: grid[grid.length - 1],
    });

    for (const occurrence of occurrences) {
      const date = occurrence.plannedAt.slice(0, 10);
      map.set(date, (map.get(date) ?? 0) + 1);
    }

    return map;
  }, [profile, profileMedications, grid]);

  // Открытие календаря и переключение дат только читают данные:
  // generateDayOccurrences не создаёт и не изменяет DoseRecord.
  const doses = useMemo(() => {
    if (!profile) return [];
    return generateDayOccurrences({
      profileId: profile.id,
      medications: profileMedications,
      records,
      date: selectedDate,
      now: nowMs,
    });
  }, [profile, profileMedications, records, selectedDate, nowMs]);

  const title = isMonthView ? formatMonthTitle(selectedDate) : formatWeekRange(selectedDate);
  const previousLabel = isMonthView ? 'Предыдущий месяц' : 'Предыдущая неделя';
  const nextLabel = isMonthView ? 'Следующий месяц' : 'Следующая неделя';
  const dayMeta = isToday ? 'Сегодня' : isFuture ? 'Будущая дата' : 'Прошедшая дата';

  function shift(direction: -1 | 1) {
    setSelectedDate((current) =>
      isMonthView ? addMonths(current, direction) : addDays(current, direction * 7),
    );
  }

  function toggleView(next: CalendarView) {
    setView(next);
  }

  function openHistory() {
    setHistoryOpened(true);
    setMode('history');
  }

  return (
    <section className="screen" aria-labelledby="calendar-title">
      <div className="screen__head">
        <h1 id="calendar-title">Календарь</h1>
        {mode === 'schedule' && profile ? (
          <p className="screen__subtitle">Расписание профиля «{profile.name}»</p>
        ) : null}
      </div>

      {profile ? (
        <div className="calendar__modes">
          <div className="segmented" role="group" aria-label="Режим календаря">
            <button
              type="button"
              className="segmented__item"
              aria-pressed={mode === 'schedule'}
              onClick={() => setMode('schedule')}
            >
              Расписание
            </button>
            <button
              type="button"
              className="segmented__item"
              aria-pressed={mode === 'history'}
              onClick={openHistory}
            >
              История
            </button>
          </div>
        </div>
      ) : null}

      {historyOpened ? (
        <div hidden={mode !== 'history'}>
          <HistoryPanel
            key={profile?.id ?? 'all'}
            profiles={profiles}
            activeProfileId={profile?.id ?? null}
            medications={medications}
            records={records}
            today={today}
            onGoProfiles={onGoProfiles}
            onShowSchedule={() => setMode('schedule')}
          />
        </div>
      ) : null}

      {mode === 'schedule' && !profile ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="users" size={24} />
          </span>
          <p className="empty__title">Профилей пока нет</p>
          <p className="empty__text">
            Добавьте профиль члена семьи — календарь покажет расписание приёмов именно этого профиля.
          </p>
          <button type="button" className="btn btn--primary" onClick={onGoProfiles}>
            Добавить профиль
          </button>
        </div>
      ) : null}

      {mode === 'schedule' && profile ? (
        <>
          <div className="calendar__card">
            <div className="calendar__toolbar">
              <div className="segmented" role="group" aria-label="Вид календаря">
                <button
                  type="button"
                  className="segmented__item"
                  aria-pressed={isMonthView}
                  onClick={() => toggleView('month')}
                >
                  Месяц
                </button>
                <button
                  type="button"
                  className="segmented__item"
                  aria-pressed={!isMonthView}
                  onClick={() => toggleView('week')}
                >
                  Неделя
                </button>
              </div>

              <button
                type="button"
                className="btn btn--ghost calendar__today"
                aria-label="Перейти к сегодняшнему дню"
                onClick={() => setSelectedDate(today)}
              >
                Сегодня
              </button>
            </div>

            <div className="calendar__title-row">
              <button
                type="button"
                className="calendar__step"
                aria-label={previousLabel}
                onClick={() => shift(-1)}
              >
                <Icon name="chevron-left" size={20} />
              </button>
              <h2 className="calendar__title" aria-live="polite">
                {title}
              </h2>
              <button
                type="button"
                className="calendar__step"
                aria-label={nextLabel}
                onClick={() => shift(1)}
              >
                <Icon name="chevron-right" size={20} />
              </button>
            </div>

            <CalendarGrid
              dates={grid}
              view={view}
              selectedDate={selectedDate}
              today={today}
              counts={counts}
              onSelect={setSelectedDate}
            />
          </div>

          <div className="calendar__day-panel" aria-labelledby="calendar-day-title">
            <div className="calendar__day-head">
              <h2 className="calendar__day-title" id="calendar-day-title">
                {formatDateLabel(selectedDate)}
              </h2>
              <p className="screen__subtitle">
                {dayMeta} ·{' '}
                {doses.length > 0
                  ? `запланировано: ${formatDoseCount(doses.length)}`
                  : 'приёмов по расписанию нет'}
              </p>
            </div>

            {isFuture ? (
              <p className="calendar__note">
                <Icon name="info" size={18} />
                <span>
                  Будущая дата доступна только для просмотра. Отметить «Принято» или «Пропущено» можно
                  в день приёма.
                </span>
              </p>
            ) : null}

            {doses.length > 0 ? (
              <ul className="dose-list">
                {doses.map((dose) => (
                  <li key={dose.key}>
                    <DoseCard dose={dose} onMark={onMark} canMark={!isFuture} />
                  </li>
                ))}
              </ul>
            ) : profileMedications.length === 0 ? (
              <div className="empty">
                <span className="empty__icon" aria-hidden="true">
                  <Icon name="pill" size={24} />
                </span>
                <p className="empty__title">У профиля «{profile.name}» пока нет препаратов</p>
                <p className="empty__text">
                  Добавьте препарат: укажите название, форму выпуска, курс и дни недели с временем приёма.
                </p>
                <button type="button" className="btn btn--primary" onClick={onCreateMedication}>
                  Добавить препарат
                </button>
              </div>
            ) : (
              <div className="empty">
                <span className="empty__icon" aria-hidden="true">
                  <Icon name="calendar" size={24} />
                </span>
                <p className="empty__title">На эту дату приёмов по расписанию нет</p>
                <p className="empty__text">
                  Приёмы появляются в дни недели и в период курса, указанные в расписании препарата.
                </p>
                <button type="button" className="btn btn--ghost" onClick={onGoMedications}>
                  К препаратам
                </button>
              </div>
            )}
          </div>
        </>
      ) : null}
    </section>
  );
}
