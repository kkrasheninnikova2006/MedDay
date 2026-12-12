import { useEffect, useMemo, useRef, useState } from 'react';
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
import {
  ACCOUNT_DEMO_ID,
  FIXED_ACCOUNTS,
  clearAuthBlock,
  isAuthBlocked,
  loadAuth,
  reconcileAuthState,
  repairCorruptedAuth,
  saveAuth,
  signIn as applySignIn,
  signOut as applySignOut,
  verifyCredentials,
} from './auth';
import type { AuthSaveResult, AuthState } from './auth';
import { migrateLegacyToAccDemo } from './migration';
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

type BlockedKind =
  | 'auth-blocked'
  | 'auth-unreadable'
  | 'auth-corrupted'
  | 'repair-failed'
  | 'reconcile-conflict'
  | 'auth-save-failed'
  | 'migration-conflict'
  | 'migration-error'
  | 'unknown-account'
  | 'internal-error';

type BlockedAction = 'repair' | 'retry';

interface BlockedBoot {
  status: 'blocked';
  kind: BlockedKind;
  title: string;
  message: string;
  details: string[];
  action: BlockedAction;
}

interface LoginBoot {
  status: 'login';
  auth: AuthState;
}

interface ReadyBoot {
  status: 'ready';
  auth: AuthState;
  accountId: UUID;
  state: AppState;
  corrupted: boolean;
}

type BootState = { status: 'loading' } | LoginBoot | ReadyBoot | BlockedBoot;

function blockedBoot(
  kind: BlockedKind,
  title: string,
  message: string,
  details: string[] = [],
  action: BlockedAction = 'retry',
): BlockedBoot {
  return { status: 'blocked', kind, title, message, details, action };
}

function blockedFromSaveFailure(saved: AuthSaveResult): BlockedBoot {
  if (saved.blocked) {
    return blockedBoot(
      'auth-blocked',
      'Авторизация заблокирована',
      saved.message ?? 'Не удалось ни сохранить, ни восстановить данные входа.',
      [`Статус: ${saved.status}`],
    );
  }

  return blockedBoot(
    'auth-save-failed',
    'Не удалось сохранить данные входа',
    saved.message ?? 'Запись не подтверждена, изменения не применены.',
    [`Статус: ${saved.status}`],
  );
}

/** Единственный допустимый источник accountId — фиксированный реестр. */
function resolveFixedAccountId(candidate: string): UUID | null {
  const spec = FIXED_ACCOUNTS.find((item) => item.accountId === candidate);
  return spec ? spec.accountId : null;
}

/**
 * Последовательность запуска: чтение входа → сверка → сохранение сверки →
 * (только для acc-demo) миграция legacy → загрузка состояния аккаунта.
 * Любая проблема до загрузки данных возвращает блокирующее состояние.
 */
function runBootstrap(): BootState {
  try {
    if (isAuthBlocked()) {
      return blockedBoot(
        'auth-blocked',
        'Авторизация заблокирована',
        'Предыдущая запись данных входа не была подтверждена. Проверьте состояние и повторите попытку.',
      );
    }

    const authLoad = loadAuth();

    if (authLoad.problem === 'unreadable') {
      return blockedBoot(
        'auth-unreadable',
        'Не удалось прочитать данные входа',
        'Локальное хранилище недоступно. Данные профилей и препаратов не изменялись.',
      );
    }

    if (authLoad.problem === 'corrupted') {
      return blockedBoot(
        'auth-corrupted',
        'Данные входа повреждены',
        'Ключ авторизации не изменён. Можно создать резервную копию исходной строки и безопасно восстановить вход.',
        ['Повреждённый ключ: medday:v1:auth'],
        'repair',
      );
    }

    const reconciled = reconcileAuthState(authLoad.state);

    if (reconciled.status === 'conflict') {
      return blockedBoot(
        'reconcile-conflict',
        'Не удалось безопасно сопоставить аккаунты',
        reconciled.conflict.message,
        reconciled.conflict.accountIds.map((id) => `Запись: ${id}`),
      );
    }

    let auth = reconciled.state;
    if (reconciled.changed) {
      const saved = saveAuth(auth);
      if (!saved.ok || saved.status !== 'saved') {
        return blockedFromSaveFailure(saved);
      }
    }

    if (auth.session === null) {
      return { status: 'login', auth };
    }

    const accountId = resolveFixedAccountId(auth.session.accountId);
    if (accountId === null) {
      return blockedBoot(
        'unknown-account',
        'Аккаунт не поддерживается',
        'Сессия указывает на идентификатор вне фиксированного реестра. Загрузка данных остановлена.',
        [`accountId: ${auth.session.accountId}`],
      );
    }

    const spec = FIXED_ACCOUNTS.find((item) => item.accountId === accountId);
    const account = auth.accounts.find((item) => item.id === accountId);
    if (!spec || !account || account.login !== spec.login) {
      return blockedBoot(
        'unknown-account',
        'Аккаунт не поддерживается',
        'Запись аккаунта не соответствует фиксированному реестру. Загрузка данных остановлена.',
        [`accountId: ${accountId}`],
      );
    }

    // Legacy-данные принадлежат только acc-demo; для acc-demo-2 миграция не запускается.
    if (accountId === ACCOUNT_DEMO_ID) {
      const migration = migrateLegacyToAccDemo();

      if (migration.status === 'conflict') {
        return blockedBoot(
          'migration-conflict',
          'Данные не перенесены',
          'Ключи аккаунта расходятся с legacy-источником. Ничего не изменено и не перезаписано.',
          migration.fields.map((field) => `Ключ: ${field}`),
        );
      }

      if (migration.status === 'error') {
        return blockedBoot(
          'migration-error',
          'Не удалось перенести данные',
          migration.message,
          [
            `Этап: ${migration.phase}`,
            ...(migration.field ? [`Поле: ${migration.field}`] : []),
          ],
        );
      }
    }

    const loaded = loadState(accountId);
    return {
      status: 'ready',
      auth,
      accountId,
      state: loaded.state,
      corrupted: loaded.corrupted,
    };
  } catch {
    return blockedBoot(
      'internal-error',
      'Не удалось завершить запуск',
      'При проверке данных произошла непредвиденная ошибка. Сохранённые данные не изменялись.',
    );
  }
}

export default function App() {
  const [boot, setBoot] = useState<BootState>({ status: 'loading' });
  const [state, setState] = useState<AppState>(() => emptyState());
  const [loadedAccountId, setLoadedAccountId] = useState<UUID | null>(null);
  const [corrupted, setCorrupted] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [form, setForm] = useState<FormState>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const bootstrapStarted = useRef(false);

  // Статусы «Ожидается» / «Без отметки» зависят от текущего времени,
  // поэтому раз в минуту пересчитываем представление.
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  /**
   * Применяет результат bootstrap атомарно для React: состояние и его
   * accountId выставляются вместе с boot, поэтому автосохранение не может
   * сработать на пустом состоянии до загрузки данных.
   */
  function applyBoot(next: BootState) {
    setBoot(next);
    if (next.status === 'ready') {
      setState(next.state);
      setLoadedAccountId(next.accountId);
      setCorrupted(next.corrupted);
      return;
    }

    setState(emptyState());
    setLoadedAccountId(null);
    setCorrupted(false);
    setForm(null);
    setTab('today');
  }

  useEffect(() => {
    if (bootstrapStarted.current) return;
    bootstrapStarted.current = true;
    applyBoot(runBootstrap());
  }, []);

  useEffect(() => {
    // Запись разрешена только для загруженного аккаунта. Любое промежуточное
    // состояние (login/blocked/loading, смена аккаунта, повреждённые данные)
    // блокирует автосохранение.
    if (boot.status !== 'ready') return;
    if (loadedAccountId !== boot.accountId) return;
    if (corrupted) return;

    const result = saveState(boot.accountId, state);
    if (!result.ok && result.message) setToast(result.message);
  }, [boot, state, loadedAccountId, corrupted]);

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

  function handleRepairAuth() {
    const result = repairCorruptedAuth();
    if (!result.ok) {
      applyBoot(
        blockedBoot(
          'repair-failed',
          'Не удалось безопасно восстановить вход',
          result.message,
          [`Этап: ${result.phase}`],
          'repair',
        ),
      );
      return;
    }

    applyBoot(runBootstrap());
  }

  function handleBlockedAction() {
    if (boot.status !== 'blocked') return;

    if (boot.action === 'repair') {
      handleRepairAuth();
      return;
    }

    if (boot.kind === 'auth-blocked') clearAuthBlock();
    applyBoot(runBootstrap());
  }

  function handleSignIn(login: string, password: string): string | null {
    if (boot.status !== 'login') return 'Вход сейчас недоступен';
    const account = verifyCredentials(boot.auth, login, password);
    if (!account) return 'Неверный логин или пароль';

    const next = applySignIn(boot.auth, account, login);
    const saved = saveAuth(next);
    if (!saved.ok || saved.status !== 'saved') {
      applyBoot(blockedFromSaveFailure(saved));
      return null;
    }

    applyBoot(runBootstrap());
    return null;
  }

  function handleSignOut() {
    if (boot.status !== 'ready') return;

    const next = applySignOut(boot.auth);
    const saved = saveAuth(next);
    if (!saved.ok || saved.status !== 'saved') {
      applyBoot(blockedFromSaveFailure(saved));
      return;
    }

    setForm(null);
    setTab('today');
    // Данные аккаунта при выходе не удаляются.
    applyBoot(runBootstrap());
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
    if (boot.status !== 'ready') return;
    // Сброс касается только текущего аккаунта; legacy-ключи не удаляются.
    clearState(boot.accountId);
    setState(emptyState());
    setCorrupted(false);
    setForm(null);
    setTab('today');
    showToast('Данные сброшены');
  }

  if (boot.status === 'loading') {
    return (
      <div className="app app--recovery">
        <main className="app__main app__main--recovery">
          <section className="recovery">
            <h1 className="recovery__title">Проверяем данные входа</h1>
            <p className="recovery__text">Это займёт мгновение: данные остаются в этом браузере.</p>
          </section>
        </main>
      </div>
    );
  }

  if (boot.status === 'blocked') {
    return (
      <div className="app app--recovery">
        <main className="app__main app__main--recovery">
          <section className="recovery" role="alert">
            <span className="recovery__icon" aria-hidden="true">
              <Icon name="alert" size={26} />
            </span>
            <h1 className="recovery__title">{boot.title}</h1>
            <p className="recovery__text">{boot.message}</p>
            {boot.details.map((detail) => (
              <p className="recovery__text" key={detail}>
                {detail}
              </p>
            ))}
            <button type="button" className="btn btn--primary" onClick={handleBlockedAction}>
              {boot.action === 'repair'
                ? boot.kind === 'repair-failed'
                  ? 'Повторить резервное копирование'
                  : 'Создать резервную копию и восстановить'
                : 'Повторить'}
            </button>
          </section>
        </main>
      </div>
    );
  }

  if (boot.status === 'login') {
    return <AuthScreen initialLogin={boot.auth.lastLogin ?? ''} onSignIn={handleSignIn} />;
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
  const accountLogin = boot.auth.accounts.find((account) => account.id === boot.accountId)?.login ?? '';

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
            accountLogin={accountLogin}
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
