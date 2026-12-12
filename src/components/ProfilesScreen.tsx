import { useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import type { Profile, ProfileRelationship, UUID } from '../types';
import {
  PROFILE_COLORS,
  PROFILE_RELATIONSHIPS,
  PROFILE_RELATIONSHIP_LABELS,
} from '../types';
import Icon from './Icon';

const COLOR_NAMES = ['Индиго', 'Шалфей', 'Янтарь', 'Терракота', 'Слива', 'Графит'];
const MAX_NAME_LENGTH = 40;

interface ProfilesScreenProps {
  profiles: Profile[];
  activeProfileId: UUID | null;
  quarantinedProfileCount?: number;
  onSelect: (id: UUID) => void;
  onCreate: (name: string, color: string, relation?: ProfileRelationship) => void;
  onUpdate: (id: UUID, name: string, color: string, relation?: ProfileRelationship) => void;
}

function profileInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

function isProfileRelationship(value: unknown): value is ProfileRelationship {
  return typeof value === 'string' && (PROFILE_RELATIONSHIPS as readonly string[]).includes(value);
}

export default function ProfilesScreen({
  profiles,
  activeProfileId,
  quarantinedProfileCount = 0,
  onSelect,
  onCreate,
  onUpdate,
}: ProfilesScreenProps) {
  const [formOpen, setFormOpen] = useState(profiles.length === 0);
  const [editingId, setEditingId] = useState<UUID | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string>(PROFILE_COLORS[0]);
  const [relation, setRelation] = useState<ProfileRelationship | ''>('');
  const [error, setError] = useState<string | null>(null);

  const editingProfile = editingId ? profiles.find((profile) => profile.id === editingId) ?? null : null;
  // Старый цвет профиля может отсутствовать в палитре — показываем его отдельным сваотчем.
  const legacyColor =
    editingProfile && !PROFILE_COLORS.some((value) => value === editingProfile.color)
      ? editingProfile.color
      : null;
  const colorOptions = [
    ...(legacyColor ? [{ value: legacyColor, label: 'Сохранённый' }] : []),
    ...PROFILE_COLORS.map((value, index) => ({ value, label: COLOR_NAMES[index] })),
  ];
  const selectedColorName = colorOptions.find((option) => option.value === color)?.label ?? '';

  function resetForm() {
    setEditingId(null);
    setName('');
    setColor(PROFILE_COLORS[0]);
    setRelation('');
    setError(null);
  }

  function handleCreateClick() {
    resetForm();
    setFormOpen(true);
  }

  function handleEditClick(profile: Profile) {
    setEditingId(profile.id);
    setName(profile.name);
    setColor(profile.color);
    setRelation(isProfileRelationship(profile.relation) ? profile.relation : '');
    setError(null);
    setFormOpen(true);
  }

  function handleCancel() {
    setFormOpen(false);
    resetForm();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_NAME_LENGTH) {
      setError('Укажите имя от 1 до 40 символов');
      return;
    }
    const nextRelation = relation || undefined;
    if (editingId) {
      onUpdate(editingId, trimmed, color, nextRelation);
    } else {
      onCreate(trimmed, color, nextRelation);
    }
    setFormOpen(false);
    resetForm();
  }

  return (
    <section className="screen" aria-labelledby="profiles-title">
      <div className="screen__head screen__head--row">
        <div>
          <h1 id="profiles-title">Семья</h1>
          <p className="screen__subtitle">Профили хранятся в этом браузере и не защищены паролем</p>
        </div>
        {!formOpen ? (
          <button type="button" className="btn btn--primary" onClick={handleCreateClick}>
            + Профиль
          </button>
        ) : null}
      </div>

      {quarantinedProfileCount > 0 ? (
        <p className="hint" role="status">
          Некоторые профили не удалось прочитать — они временно скрыты. Данные сохранены без изменений.
        </p>
      ) : null}

      {profiles.length === 0 ? (
        <p className="hint">Добавьте первого члена семьи, чтобы начать вести расписание.</p>
      ) : (
        <ul className="profile-list">
          {profiles.map((profile) => {
            const isActive = profile.id === activeProfileId;
            return (
              <li key={profile.id}>
                <div
                  className={`profile-card${isActive ? ' profile-card--active' : ''}`}
                  style={{ '--profile-color': profile.color } as CSSProperties}
                >
                  <button
                    type="button"
                    className="profile-card__select"
                    aria-pressed={isActive}
                    onClick={() => onSelect(profile.id)}
                  >
                    <span className="profile-card__avatar" aria-hidden="true">
                      {profileInitial(profile.name)}
                    </span>
                    <span className="profile-card__body">
                      <span className="profile-card__name-row">
                        <span className="profile-card__name">{profile.name}</span>
                        {isProfileRelationship(profile.relation) ? (
                          <span className="profile-card__relation">
                            {PROFILE_RELATIONSHIP_LABELS[profile.relation]}
                          </span>
                        ) : null}
                      </span>
                      <span className="profile-card__state">{isActive ? 'Активен' : 'Выбрать'}</span>
                    </span>
                    {isActive ? (
                      <Icon name="check" size={20} className="profile-card__check" />
                    ) : (
                      <Icon name="chevron-right" size={20} className="profile-card__chevron" />
                    )}
                  </button>
                  <button
                    type="button"
                    className="profile-card__edit"
                    aria-label={`Редактировать профиль ${profile.name}`}
                    title="Редактировать"
                    onClick={() => handleEditClick(profile)}
                  >
                    <Icon name="edit" size={18} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {formOpen ? (
        <form className="card form profile-form" onSubmit={handleSubmit} noValidate aria-labelledby="profile-form-title">
          <h2 id="profile-form-title" className="form__title">
            {editingId ? 'Редактировать профиль' : 'Новый профиль'}
          </h2>

          <div className="profile-form__preview">
            <span
              className="profile-form__avatar"
              style={{ '--profile-color': color } as CSSProperties}
              aria-hidden="true"
            >
              {profileInitial(name) || '?'}
            </span>
            <div className="field">
              <label className="field__label" htmlFor="profile-name">
                Имя профиля
              </label>
              <input
                id="profile-name"
                className="input"
                value={name}
                maxLength={MAX_NAME_LENGTH}
                placeholder="Например, Сын"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? 'profile-name-error' : undefined}
                onChange={(event) => {
                  setName(event.target.value);
                  setError(null);
                }}
              />
              {error ? (
                <p className="field__error" id="profile-name-error" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          </div>

          <div className="field">
            <label className="field__label" htmlFor="profile-relation">
              Родство (необязательно)
            </label>
            <div className="select-wrap">
              <select
                id="profile-relation"
                className="input"
                value={relation}
                onChange={(event) => {
                  const value = event.target.value;
                  setRelation(isProfileRelationship(value) ? value : '');
                }}
              >
                <option value="">Не указано</option>
                {PROFILE_RELATIONSHIPS.map((value) => (
                  <option key={value} value={value}>
                    {PROFILE_RELATIONSHIP_LABELS[value]}
                  </option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} className="select-wrap__chevron" />
            </div>
          </div>

          <fieldset className="field">
            <legend className="field__label">Цвет профиля</legend>
            <div className="color-row">
              {colorOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`color-swatch${color === option.value ? ' color-swatch--active' : ''}`}
                  style={{ backgroundColor: option.value }}
                  aria-label={option.label === 'Сохранённый' ? 'Сохранённый цвет профиля' : `Цвет: ${option.label}`}
                  aria-pressed={color === option.value}
                  onClick={() => setColor(option.value)}
                >
                  {color === option.value ? <Icon name="check" size={18} /> : null}
                </button>
              ))}
            </div>
            <p className="color-row__name">Выбран цвет: {selectedColorName}</p>
          </fieldset>

          <div className="form__actions">
            <button type="submit" className="btn btn--primary">
              Сохранить
            </button>
            <button type="button" className="btn" onClick={handleCancel}>
              Отмена
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
