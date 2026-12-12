import type { Medication, Profile, UUID } from '../types';
import { FORM_LABELS } from '../types';
import { formatCourseRange, formatWeekdays } from '../schedule';
import Icon from './Icon';

interface MedicationsScreenProps {
  profile: Profile | null;
  medications: Medication[];
  onEdit: (id: UUID) => void;
  onCreate: () => void;
  onGoProfiles: () => void;
}

export default function MedicationsScreen({
  profile,
  medications,
  onEdit,
  onCreate,
  onGoProfiles,
}: MedicationsScreenProps) {
  return (
    <section className="screen" aria-labelledby="medications-title">
      <div className="screen__head screen__head--row">
        <div>
          <h1 id="medications-title">Препараты</h1>
          <p className="screen__subtitle">{profile ? `Профиль: ${profile.name}` : 'Профиль не выбран'}</p>
        </div>
        {profile ? (
          <button type="button" className="btn btn--primary" onClick={onCreate}>
            + Препарат
          </button>
        ) : null}
      </div>

      {!profile ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="users" size={24} />
          </span>
          <p className="empty__title">Сначала выберите профиль</p>
          <p className="empty__text">Препараты привязаны к профилю члена семьи.</p>
          <button type="button" className="btn btn--primary" onClick={onGoProfiles}>
            Перейти к профилям
          </button>
        </div>
      ) : medications.length === 0 ? (
        <div className="empty">
          <span className="empty__icon" aria-hidden="true">
            <Icon name="pill" size={24} />
          </span>
          <p className="empty__title">Препаратов пока нет</p>
          <p className="empty__text">
            Добавьте препарат с названием, формой выпуска, курсом и расписанием по дням недели.
          </p>
          <button type="button" className="btn btn--primary" onClick={onCreate}>
            Добавить препарат
          </button>
        </div>
      ) : (
        <ul className="med-list">
          {medications.map((medication) => {
            const schedule = medication.schedules[0];
            const meta = [FORM_LABELS[medication.form], medication.dosage].filter(Boolean).join(' · ');
            return (
              <li key={medication.id}>
                <button
                  type="button"
                  className="card med-card"
                  onClick={() => onEdit(medication.id)}
                  aria-label={`Изменить препарат ${medication.name}`}
                >
                  <span className="med-card__icon" aria-hidden="true">
                    <Icon name="pill" size={20} />
                  </span>
                  <span className="med-card__content">
                    <span className="med-card__top">
                      <span className="med-card__name">{medication.name}</span>
                      <span className="med-card__edit">
                        <Icon name="edit" size={14} />
                        Изменить
                      </span>
                    </span>
                    <span className="med-card__meta">{meta}</span>
                    <span className="med-card__row">
                      <Icon name="calendar" size={16} />
                      <span className="med-card__row-text">
                        Курс: {formatCourseRange(medication.courseStart, medication.courseEnd)}
                      </span>
                    </span>
                    {schedule ? (
                      <span className="med-card__row">
                        <Icon name="clock" size={16} />
                        <span>{formatWeekdays(schedule.weekdays)}</span>
                        <span className="med-card__times">
                          {schedule.times.map((time) => (
                            <span key={time} className="time-chip">
                              {time}
                            </span>
                          ))}
                        </span>
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
