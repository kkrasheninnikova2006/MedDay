import type { DoseOccurrence, DoseStatus, ISODate, Profile } from '../types';
import { formatDateLabel } from '../schedule';
import DoseCard from './DoseCard';
import Icon from './Icon';

interface TodayScreenProps {
  profile: Profile | null;
  date: ISODate;
  doses: DoseOccurrence[];
  hasMedications: boolean;
  onMark: (dose: DoseOccurrence, status: DoseStatus) => void;
  onCreateMedication: () => void;
  onGoProfiles: () => void;
}

export default function TodayScreen({
  profile,
  date,
  doses,
  hasMedications,
  onMark,
  onCreateMedication,
  onGoProfiles,
}: TodayScreenProps) {
  return (
    <section className="screen" aria-labelledby="today-title">
      <div className="screen__head">
        <h1 id="today-title">Сегодня</h1>
        <p className="screen__subtitle">{formatDateLabel(date)}</p>
      </div>

      {!profile ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="users" size={24} />
          </span>
          <p className="empty__title">Профилей пока нет</p>
          <p className="empty__text">
            Добавьте профиль члена семьи — препараты и отметки ведутся отдельно для каждого профиля.
          </p>
          <button type="button" className="btn btn--primary" onClick={onGoProfiles}>
            Добавить профиль
          </button>
        </div>
      ) : doses.length > 0 ? (
        <ul className="dose-list">
          {doses.map((dose) => (
            <li key={dose.key}>
              <DoseCard dose={dose} onMark={onMark} />
            </li>
          ))}
        </ul>
      ) : hasMedications ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="sun" size={24} />
          </span>
          <p className="empty__title">На сегодня приёмов по расписанию нет</p>
          <p className="empty__text">
            Приёмы появляются в дни недели, отмеченные в расписании препарата. Проверьте расписание или добавьте
            препарат.
          </p>
          <button type="button" className="btn btn--primary" onClick={onCreateMedication}>
            Добавить препарат
          </button>
        </div>
      ) : (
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
      )}
    </section>
  );
}
