import type { DisplayStatus, DoseOccurrence, DoseStatus } from '../types';
import { FORM_LABELS } from '../types';
import Icon from './Icon';
import type { IconName } from './Icon';

const STATUS_LABELS: Record<DisplayStatus, string> = {
  taken: 'Принято',
  skipped: 'Пропущено',
  none: 'Без отметки',
  upcoming: 'Ожидается',
};

const STATUS_ICONS: Record<DisplayStatus, IconName> = {
  taken: 'check-circle',
  skipped: 'x-circle',
  none: 'minus-circle',
  upcoming: 'clock',
};

interface DoseCardProps {
  dose: DoseOccurrence;
  onMark: (dose: DoseOccurrence, status: DoseStatus) => void;
  /** Будущие даты доступны только для просмотра. */
  canMark?: boolean;
}

export default function DoseCard({ dose, onMark, canMark = true }: DoseCardProps) {
  const meta = [FORM_LABELS[dose.form], dose.dosage].filter(Boolean).join(' · ');

  return (
    <article className={`dose dose--${dose.displayStatus}`} aria-label={`Приём ${dose.time}, ${dose.medicationName}`}>
      <div className="dose__head">
        <span className="dose__time">{dose.time}</span>
        <span className={`chip chip--${dose.displayStatus}`}>
          <Icon name={STATUS_ICONS[dose.displayStatus]} size={14} />
          <span className="chip__label">{STATUS_LABELS[dose.displayStatus]}</span>
        </span>
      </div>

      <div className="dose__body">
        <h3 className="dose__name">{dose.medicationName}</h3>
        {meta ? <p className="dose__meta">{meta}</p> : null}
      </div>

      {canMark ? (
        <div className="dose__actions">
          <button
            type="button"
            className="btn btn--status btn--taken"
            aria-pressed={dose.displayStatus === 'taken'}
            onClick={() => onMark(dose, 'taken')}
          >
            <Icon name="check" size={16} />
            <span>Принято</span>
          </button>
          <button
            type="button"
            className="btn btn--status btn--skipped"
            aria-pressed={dose.displayStatus === 'skipped'}
            onClick={() => onMark(dose, 'skipped')}
          >
            <Icon name="x-circle" size={16} />
            <span>Пропущено</span>
          </button>
        </div>
      ) : (
        <p className="dose__view-only">
          <Icon name="info" size={14} />
          <span>Только просмотр</span>
        </p>
      )}
    </article>
  );
}
