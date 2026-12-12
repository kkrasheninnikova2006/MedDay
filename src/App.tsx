import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import type {
  AppState,
  DoseOccurrence,
  DoseStatus,
  Medication,
  MedicationInput,
  Profile,
  ProfileRelationship,
  UUID,
} from './types';
import { PROFILE_COLORS } from './types';
import { generateDayOccurrences, normalizeTimes, todayISO } from './schedule';
import { clearState, emptyState, loadState, newId, saveState } from './storage';
import { loadAuth, saveAuth, signIn as applySignIn, signOut as applySignOut, verifyCredentials } from './auth';
import type { AuthState } from './auth';
import AuthScreen from './components/AuthScreen';
import TodayScreen from './components/TodayScreen';
import CalendarScreen from './components/CalendarScreen';
import ProfilesScreen from './components/ProfilesScreen';
import MedicationsScreen from './components/MedicationsScreen';
import MedicationForm from './components/MedicationForm';
import SettingsScreen from './components/SettingsScreen';
import DisclaimerModal from './components/DisclaimerModal';
import BrandMark from './components/BrandMark';
import Icon from './components/Icon';

type Tab = 'today' | 'calendar' | 'medications' | 'profiles' | 'settings';

type FormState = { mode: 'create' } | { mode: 'edit'; id: UUID } | null;

const TAB_LABELS: Record<Exclude<Tab, 'settings'>, string> = {
  today: 'Сегодня',
  calendar: 'Календарь',
  medications: 'Препараты',
  profiles: 'Семья',
};

const TAB_ICONS = {
  today: 'sun',
  calendar: 'calendar',
  medications: 'pill',
  profiles: 'users',
} as const;

const APP_VERSION = '0.1.0';

export default function App() {
  const [boot] = useState(loadState);
  const [corrupted, setCorrupted] = useState(boot.corrupted);
  const [state, setState] = useState<AppState>(boot.state);
  // Вход хранится отдельным ключом и не влияет на данные профилей.
  const [auth, setAuth] = useState<AuthState>(() => loadAuth().state);
  const session = auth.session;
  const [tab, setTab] = useState<Tab>('today');
  const [form, setForm] = useState<FormState>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Статусы «Ожидается» / «Без отметки» зависят от текущего времени,
  // поэтому раз в минуту пересчитываем представление.
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    // До входа приложение ничего не записывает: существующие данные не трогаются.
    if (!session || corrupted) return;
    const result = saveState(state);
    if (!result.ok && result.message) setToast(result.message);
  }, [state, corrupted, session]);

  useEffect(() => {
    if (toast === null) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const today = todayISO(new Date(nowMs));
  const profile = useMemo(
    () => state.profiles.find((item) => item.id === state.meta.activeProfileId) ?? null,
    [state.profiles, state.meta.activeProfileId],
  );
  const profileMedications = useMemo(
    () => (profile ? state.medications.filter((medication) => medication.profileId === profile.id) : []),
    [state.medications, profile],
  );
  const doses = useMemo(() => {
    if (!profile) return [];
    return generateDayOccurrences({
      profileId: profile.id,
      medications: state.medications,
      records: state.records,
      date: today,
      now: nowMs,
    });
  }, [profile, state.medications, state.records, today, nowMs]);

  const profileStyle = { '--profile-color': profile?.color ?? PROFILE_COLORS[0] } as CSSProperties;
  const showDisclaimer = !corrupted && !state.settings.onboardingShown;

  function showToast(message: string) {
    setToast(message);
  }

  function handleSignIn(login: string, password: string): string | null {
    const account = verifyCredentials(auth, login, password);
    if (!account) return 'Неверный логин или пароль';
    const next = applySignIn(auth, account, login);
    setAuth(next);
    const result = saveAuth(next);
    if (!result.ok && result.message) showToast(result.message);
    return null;
  }

  function handleSignOut() {
    const next = applySignOut(auth);
    setAuth(next);
    // Данные профилей, препаратов и отметок при выходе не изменяются.
    const result = saveAuth(next);
    if (!result.ok && result.message) showToast(result.message);
    setForm(null);
    setTab('today');
  }

  function handleCreateProfile(name: string, color: string, relation?: ProfileRelationship) {
    const newProfile: Profile = {
      id: newId(),
      name,
      color,
      ...(relation ? { relation } : {}),
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      profiles: [...prev.profiles, newProfile],
      meta: { ...prev.meta, activeProfileId: newProfile.id },
    }));
    setTab('today');
    showToast(`Профиль «${newProfile.name}» добавлен`);
  }

  function handleUpdateProfile(
    id: UUID,
    name: string,
    color: string,
    relation?: ProfileRelationship,
  ) {
    // id и createdAt не меняются: препараты и записи истории ссылаются на id профиля.
    setState((prev) => ({
      ...prev,
      profiles: prev.profiles.map((item) =>
        item.id === id
          ? {
              ...item,
              name,
              color,
              relation,
            }
          : item,
      ),
    }));
    showToast('Изменения сохранены');
  }

  function handleSelectProfile(id: UUID) {
    setState((prev) => ({ ...prev, meta: { ...prev.meta, activeProfileId: id } }));
  }

  function handleMark(dose: DoseOccurrence, status: DoseStatus) {
    // Защита на уровне данных: будущую дату нельзя отметить даже в обход UI.
    if (dose.plannedAt.slice(0, 10) > today) {
      showToast('Нельзя отметить будущий приём');
      return;
    }
    const removing = state.records[dose.key]?.status === status;
    setState((prev) => {
      const records = { ...prev.records };
      if (removing) {
        delete records[dose.key];
      } else {
        records[dose.key] = {
          key: dose.key,
          profileId: dose.profileId,
          medicationId: dose.medicationId,
          scheduleId: dose.scheduleId,
          plannedAt: dose.plannedAt,
          status,
          recordedAt: new Date().toISOString(),
          medSnapshot: { name: dose.medicationName, dosage: dose.dosage, form: dose.form },
        };
      }
      return { ...prev, records };
    });
    if (removing) showToast('Отметка снята');
    else showToast(status === 'taken' ? 'Отмечено: принято' : 'Отмечено: пропущено');
  }

  function handleSubmitMedication(input: MedicationInput) {
    const activeProfileId = state.meta.activeProfileId;
    if (!activeProfileId) {
      showToast('Сначала добавьте профиль');
      return;
    }
    const now = new Date().toISOString();
    const doseTimes = normalizeTimes(input.times);
    const weekdays = [...new Set(input.weekdays)].sort((a, b) => a - b);
    const dosage = input.dosage.trim() || undefined;
    const courseEnd = input.courseEnd || undefined;

    if (form && form.mode === 'edit') {
      const editingId = form.id;
      setState((prev) => ({
        ...prev,
        medications: prev.medications.map((medication) =>
          medication.id === editingId
            ? {
                ...medication,
                name: input.name,
                dosage,
                form: input.form,
                courseStart: input.courseStart,
                courseEnd,
                // id расписания сохраняется, чтобы уже поставленные отметки не потерялись
                schedules: [
                  {
                    id: medication.schedules[0]?.id ?? newId(),
                    type: 'weekly' as const,
                    weekdays,
                    times: doseTimes,
                  },
                ],
                updatedAt: now,
              }
            : medication,
        ),
      }));
      showToast('Изменения сохранены');
    } else {
      const medication: Medication = {
        id: newId(),
        profileId: activeProfileId,
        name: input.name,
        dosage,
        form: input.form,
        courseStart: input.courseStart,
        courseEnd,
        schedules: [{ id: newId(), type: 'weekly', weekdays, times: doseTimes }],
        createdAt: now,
      };
      setState((prev) => ({ ...prev, medications: [...prev.medications, medication] }));
      showToast('Препарат добавлен');
    }
    setForm(null);
  }

  function handleResetData() {
    clearState();
    setState(emptyState());
    setCorrupted(false);
    setForm(null);
    setTab('today');
    showToast('Данные сброшены');
  }

  // Без сессии показывается только вход: ни шапки, ни профилей, ни приёмов.
  if (!session) {
    return <AuthScreen initialLogin={auth.lastLogin ?? ''} onSignIn={handleSignIn} />;
  }

  if (corrupted) {
    return (
      <div className="app app--recovery">
        <main className="app__main app__main--recovery">
          <section className="recovery">
            <span className="recovery__icon" aria-hidden="true">
              <Icon name="alert" size={26} />
            </span>
            <h1 className="recovery__title">Не удалось прочитать сохранённые данные</h1>
            <p className="recovery__text">
              Данные в браузере повреждены или имеют неизвестный формат, поэтому приложение не может их показать.
              Можно начать заново — текущие записи будут удалены.
            </p>
            <button type="button" className="btn btn--primary" onClick={handleResetData}>
              Сбросить данные
            </button>
          </section>
        </main>
      </div>
    );
  }

  const editingMedication = form && form.mode === 'edit' ? state.medications.find((item) => item.id === form.id) : undefined;

  return (
    <div className={`app${form ? ' app--form' : ''}`} style={profileStyle}>
      <header className="app-header">
        <div className="app-header__inner">
          <div className="app-header__brand">
            <BrandMark size={30} className="brand-mark" />
            <span className="app-header__wordmark">MedDay</span>
          </div>

          {!form ? (
            <nav className="app-nav" aria-label="Основная навигация">
              <div className="app-nav__track">
                {(Object.keys(TAB_LABELS) as Array<Exclude<Tab, 'settings'>>).map((key) => (
                  <button
                    key={key}
                    type="button"
                    className="app-nav__item"
                    aria-current={tab === key ? 'page' : undefined}
                    onClick={() => setTab(key)}
                  >
                    <span className="app-nav__icon">
                      <Icon name={TAB_ICONS[key]} size={20} />
                    </span>
                    <span className="app-nav__label">{TAB_LABELS[key]}</span>
                  </button>
                ))}
              </div>
            </nav>
          ) : null}

          <div className="app-header__controls">
            <div className="profile-switcher">
              <span
                className={`profile-switcher__avatar${profile ? '' : ' profile-switcher__avatar--empty'}`}
                style={profile ? ({ '--profile-color': profile.color } as CSSProperties) : undefined}
                aria-hidden="true"
              >
                {profile ? profile.name.trim().charAt(0).toUpperCase() : <Icon name="users" size={15} />}
              </span>
              <label className="visually-hidden" htmlFor="profile-select">
                Активный профиль
              </label>
              <select
                id="profile-select"
                className={`profile-switcher__select${state.profiles.length === 0 ? ' profile-switcher__select--empty' : ''}`}
                value={state.meta.activeProfileId ?? ''}
                disabled={state.profiles.length === 0}
                onChange={(event) => handleSelectProfile(event.target.value)}
              >
                {state.profiles.length === 0 ? <option value="">Нет профиля</option> : null}
                {state.profiles.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <Icon name="chevron-down" size={16} className="profile-switcher__chevron" />
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label="Настройки"
              aria-current={tab === 'settings' ? 'page' : undefined}
              onClick={() => setTab('settings')}
            >
              <Icon name="settings" size={20} />
            </button>
          </div>
        </div>
      </header>

      <main className="app__main">
        {form ? (
          <MedicationForm
            title={form.mode === 'edit' ? 'Изменить препарат' : 'Новый препарат'}
            submitLabel="Сохранить"
            initial={editingMedication}
            onSubmit={handleSubmitMedication}
            onCancel={() => setForm(null)}
          />
        ) : tab === 'today' ? (
          <TodayScreen
            profile={profile}
            date={today}
            doses={doses}
            hasMedications={profileMedications.length > 0}
            onMark={handleMark}
            onCreateMedication={() => setForm({ mode: 'create' })}
            onGoProfiles={() => setTab('profiles')}
          />
        ) : tab === 'calendar' ? (
          <CalendarScreen
            profile={profile}
            profiles={state.profiles}
            medications={state.medications}
            records={state.records}
            today={today}
            nowMs={nowMs}
            onMark={handleMark}
            onCreateMedication={() => setForm({ mode: 'create' })}
            onGoProfiles={() => setTab('profiles')}
            onGoMedications={() => setTab('medications')}
          />
        ) : tab === 'profiles' ? (
          <ProfilesScreen
            profiles={state.profiles}
            activeProfileId={state.meta.activeProfileId}
            quarantinedProfileCount={state.quarantinedProfiles.length}
            onSelect={handleSelectProfile}
            onCreate={handleCreateProfile}
            onUpdate={handleUpdateProfile}
          />
        ) : tab === 'medications' ? (
          <MedicationsScreen
            profile={profile}
            medications={profileMedications}
            onEdit={(id) => setForm({ mode: 'edit', id })}
            onCreate={() => setForm({ mode: 'create' })}
            onGoProfiles={() => setTab('profiles')}
          />
        ) : (
          <SettingsScreen
            version={APP_VERSION}
            accountLogin={auth.accounts.find((account) => account.id === session.accountId)?.login ?? ''}
            onSignOut={handleSignOut}
          />
        )}
      </main>

      {toast ? (
        <div className="toast" role="status" aria-live="polite" aria-atomic="true">
          {toast}
        </div>
      ) : null}

      {showDisclaimer ? (
        <DisclaimerModal
          onAccept={() =>
            setState((prev) => ({ ...prev, settings: { ...prev.settings, onboardingShown: true } }))
          }
        />
      ) : null}
    </div>
  );
}
