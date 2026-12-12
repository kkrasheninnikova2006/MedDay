import type { ISODate } from '../types';
import { WEEKDAY_LABELS } from '../types';
import { formatDoseCount } from '../calendar';
import { formatDateLabel } from '../schedule';

export type CalendarView = 'month' | 'week';

interface CalendarGridProps {
  dates: ISODate[];
  view: CalendarView;
  selectedDate: ISODate;
  today: ISODate;
  counts: ReadonlyMap<ISODate, number>;
  onSelect: (date: ISODate) => void;
}

/** Подпись дня для скринридера: дата, признак «сегодня» и план приёмов. */
function dayLabel(date: ISODate, count: number, isToday: boolean): string {
  const parts = [formatDateLabel(date)];
  if (isToday) parts.push('сегодня');
  parts.push(count > 0 ? `запланировано: ${formatDoseCount(count)}` : 'приёмов нет');
  return parts.join(', ');
}

/**
 * Сетка календаря: 42 ячейки месяца или 7 ячеек недели.
 * Маркеры показывают только запланированные приёмы — отметки пользователя
 * в counts не попадают.
 */
export default function CalendarGrid({
  dates,
  view,
  selectedDate,
  today,
  counts,
  onSelect,
}: CalendarGridProps) {
  return (
    <>
      <div className="calendar__weekdays" aria-hidden="true">
        {WEEKDAY_LABELS.map((label) => (
          <span key={label} className="calendar__weekday">
            {label}
          </span>
        ))}
      </div>

      <div
        className={`calendar__grid${view === 'week' ? ' calendar__grid--week' : ''}`}
        role="group"
        aria-label={view === 'month' ? 'Дни месяца' : 'Дни недели'}
      >
        {dates.map((date) => {
          const count = counts.get(date) ?? 0;
          const selected = date === selectedDate;
          const isToday = date === today;
          const outside = view === 'month' && date.slice(0, 7) !== selectedDate.slice(0, 7);
          const classes = [
            'calendar__day',
            outside ? 'calendar__day--outside' : '',
            isToday ? 'calendar__day--today' : '',
            selected ? 'calendar__day--selected' : '',
          ]
            .filter(Boolean)
            .join(' ');

          return (
            <button
              key={date}
              type="button"
              className={classes}
              aria-label={dayLabel(date, count, isToday)}
              aria-pressed={selected}
              aria-current={isToday ? 'date' : undefined}
              onClick={() => onSelect(date)}
            >
              <span className="calendar__day-number">{Number(date.slice(8, 10))}</span>
              <span className="calendar__markers" aria-hidden="true">
                {Array.from({ length: Math.min(count, 3) }, (_, index) => (
                  <span key={index} className="calendar__marker" />
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}
