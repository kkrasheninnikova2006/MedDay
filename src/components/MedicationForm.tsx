import { useState } from 'react';
import type { FormEvent } from 'react';
import type { ClockTime, Medication, MedicationForm as MedicationFormValue, MedicationInput } from '../types';
import { FORM_LABELS, MEDICATION_FORMS, WEEKDAY_LABELS } from '../types';
import { normalizeTimes, todayISO } from '../schedule';
import Icon from './Icon';

interface MedicationFormProps {
  title: string;
  submitLabel: string;
  initial?: Medication;
  onSubmit: (input: MedicationInput) => void;
  onCancel: () => void;
}

const TIME_CANDIDATES = ['08:00', '12:00', '18:00', '20:00'];
const MAX_TIMES = 10;
const MAX_NAME = 60;
const MAX_DOSAGE = 40;

interface FormErrors {
  name?: string;
  courseStart?: string;
  courseEnd?: string;
  weekdays?: string;
  times?: string;
}

export default function MedicationForm({ title, submitLabel, initial, onSubmit, onCancel }: MedicationFormProps) {
  const initialSchedule = initial?.schedules[0];

  const [name, setName] = useState(initial?.name ?? '');
  const [dosage, setDosage] = useState(initial?.dosage ?? '');
  const [form, setForm] = useState<MedicationFormValue>(initial?.form ?? 'tablet');
  const [courseStart, setCourseStart] = useState(initial?.courseStart ?? todayISO());
  const [courseEnd, setCourseEnd] = useState(initial?.courseEnd ?? '');
  const [weekdays, setWeekdays] = useState<number[]>(initialSchedule?.weekdays ?? []);
  const [times, setTimes] = useState<string[]>(initialSchedule?.times ?? ['08:00']);
  const [errors, setErrors] = useState<FormErrors>({});

  function toggleWeekday(index: number) {
    setWeekdays((current) =>
      current.includes(index) ? current.filter((value) => value !== index) : [...current, index].sort((a, b) => a - b),
    );
    setErrors((current) => ({ ...current, weekdays: undefined }));
  }

  function changeTime(index: number, value: string) {
    setTimes((current) => current.map((time, position) => (position === index ? value : time)));
    setErrors((current) => ({ ...current, times: undefined }));
  }

  function addTime() {
    if (times.length >= MAX_TIMES) return;
    const candidate = TIME_CANDIDATES.find((time) => !times.includes(time)) ?? '12:00';
    setTimes((current) => [...current, candidate]);
  }

  function removeTime(index: number) {
    setTimes((current) => current.filter((_, position) => position !== index));
    setErrors((current) => ({ ...current, times: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors: FormErrors = {};
    const trimmedName = name.trim();
    const normalizedTimes = normalizeTimes(times);

    if (trimmedName.length === 0) nextErrors.name = 'Введите название препарата';
    else if (trimmedName.length > MAX_NAME) nextErrors.name = `Не длиннее ${MAX_NAME} символов`;

    if (!courseStart) nextErrors.courseStart = 'Укажите дату начала курса';
    if (courseEnd && courseStart && courseEnd < courseStart) {
      nextErrors.courseEnd = 'Дата окончания не может быть раньше начала';
    }
    if (weekdays.length === 0) nextErrors.weekdays = 'Выберите хотя бы один день недели';
    if (normalizedTimes.length === 0) nextErrors.times = 'Добавьте хотя бы одно время приёма';

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onSubmit({
      name: trimmedName,
      dosage: dosage.trim().slice(0, MAX_DOSAGE),
      form,
      courseStart,
      courseEnd,
      weekdays,
      times: normalizedTimes as ClockTime[],
    });
  }

  return (
    <form className="screen form" onSubmit={handleSubmit} noValidate aria-labelledby="med-form-title">
      <div className="screen__head">
        <h1 id="med-form-title">{title}</h1>
        <p className="screen__subtitle">Приложение не проверяет дозировку и схему приёма — вводите их по назначению врача.</p>
      </div>

      <section className="form-section" aria-labelledby="med-about-title">
        <div className="form-section__head">
          <h2 id="med-about-title" className="form-section__title">
            О препарате
          </h2>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="med-name">
            Название препарата
          </label>
          <input
            id="med-name"
            className="input"
            value={name}
            maxLength={MAX_NAME}
            placeholder="Например, Амоксициллин"
            aria-required="true"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'med-name-error' : undefined}
            onChange={(event) => {
              setName(event.target.value);
              setErrors((current) => ({ ...current, name: undefined }));
            }}
          />
          {errors.name ? (
            <p className="field__error" id="med-name-error" role="alert">
              {errors.name}
            </p>
          ) : null}
        </div>

        <div className="field-row">
          <div className="field">
            <label className="field__label" htmlFor="med-dosage">
              Дозировка (необязательно)
            </label>
            <input
              id="med-dosage"
              className="input"
              value={dosage}
              maxLength={MAX_DOSAGE}
              placeholder="Как указано в назначении"
              onChange={(event) => setDosage(event.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor="med-form">
              Форма выпуска
            </label>
            <div className="select-wrap">
              <select
                id="med-form"
                className="input"
                value={form}
                aria-required="true"
                onChange={(event) => setForm(event.target.value as MedicationFormValue)}
              >
                {MEDICATION_FORMS.map((value) => (
                  <option key={value} value={value}>
                    {FORM_LABELS[value]}
                  </option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} className="select-wrap__chevron" />
            </div>
          </div>
        </div>
      </section>

      <section className="form-section" aria-labelledby="med-course-title">
        <div className="form-section__head">
          <h2 id="med-course-title" className="form-section__title">
            Курс
          </h2>
        </div>

        <div className="field-row">
          <div className="field">
            <label className="field__label" htmlFor="med-course-start">
              Начало курса
            </label>
            <input
              id="med-course-start"
              className="input"
              type="date"
              value={courseStart}
              aria-required="true"
              aria-invalid={Boolean(errors.courseStart)}
              aria-describedby={errors.courseStart ? 'med-course-start-error' : undefined}
              onChange={(event) => {
                setCourseStart(event.target.value);
                setErrors((current) => ({ ...current, courseStart: undefined, courseEnd: undefined }));
              }}
            />
            {errors.courseStart ? (
              <p className="field__error" id="med-course-start-error" role="alert">
                {errors.courseStart}
              </p>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="med-course-end">
              Окончание курса (необязательно)
            </label>
            <input
              id="med-course-end"
              className="input"
              type="date"
              value={courseEnd}
              aria-invalid={Boolean(errors.courseEnd)}
              aria-describedby={errors.courseEnd ? 'med-course-end-error' : undefined}
              onChange={(event) => {
                setCourseEnd(event.target.value);
                setErrors((current) => ({ ...current, courseEnd: undefined }));
              }}
            />
            {errors.courseEnd ? (
              <p className="field__error" id="med-course-end-error" role="alert">
                {errors.courseEnd}
              </p>
            ) : null}
          </div>
        </div>

        <p className="form__hint">Если дата окончания не указана, курс считается бессрочным.</p>
      </section>

      <section className="form-section" aria-labelledby="med-schedule-title">
        <div className="form-section__head">
          <h2 id="med-schedule-title" className="form-section__title">
            Расписание
          </h2>
        </div>

        <fieldset
          className="field"
          aria-describedby={errors.weekdays ? 'med-weekdays-error' : undefined}
          aria-invalid={Boolean(errors.weekdays)}
        >
          <legend className="field__label">Дни приёма</legend>
          <div className="chip-row">
            {WEEKDAY_LABELS.map((label, index) => (
              <button
                key={label}
                type="button"
                className="chip-toggle"
                aria-pressed={weekdays.includes(index)}
                aria-label={label}
                onClick={() => toggleWeekday(index)}
              >
                {label}
              </button>
            ))}
          </div>
          {errors.weekdays ? (
            <p className="field__error" id="med-weekdays-error" role="alert">
              {errors.weekdays}
            </p>
          ) : null}
        </fieldset>

        <fieldset
          className="field"
          aria-describedby={errors.times ? 'med-times-error' : undefined}
          aria-invalid={Boolean(errors.times)}
        >
          <legend className="field__label">Время приёма</legend>
          <div className="time-list">
            {times.map((time, index) => (
              <div className="time-row" key={`${index}-${times.length}`}>
                <input
                  className="input input--time"
                  type="time"
                  value={time}
                  aria-label={`Время приёма ${index + 1}`}
                  onChange={(event) => changeTime(index, event.target.value)}
                />
                {times.length > 1 ? (
                  <button
                    type="button"
                    className="btn btn--ghost"
                    aria-label={`Удалить время ${index + 1}`}
                    onClick={() => removeTime(index)}
                  >
                    Удалить
                  </button>
                ) : null}
              </div>
            ))}
          </div>
          {times.length < MAX_TIMES ? (
            <button type="button" className="btn btn--add" onClick={addTime}>
              + Добавить время
            </button>
          ) : null}
          {errors.times ? (
            <p className="field__error" id="med-times-error" role="alert">
              {errors.times}
            </p>
          ) : null}
        </fieldset>
      </section>

      <div className="form__actions form__actions--sticky">
        <button type="submit" className="btn btn--primary">
          {submitLabel}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Отмена
        </button>
      </div>
    </form>
  );
}
