import { useState } from 'react';
import type { FormEvent } from 'react';
import { AUTH_DELAY_MS, DEMO2_LOGIN, DEMO2_PASSWORD, DEMO_LOGIN, DEMO_PASSWORD } from '../auth';
import BrandMark from './BrandMark';

interface AuthScreenProps {
  initialLogin: string;
  /** Возвращает текст ошибки или null при успехе. */
  onSignIn: (login: string, password: string) => string | null;
}

interface AuthErrors {
  login?: string;
  password?: string;
  form?: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

/**
 * Экран демонстрационного входа. Проверка реквизитов локальная, задержка перед
 * ответом имитирует работу сервиса; сетевых запросов нет.
 */
export default function AuthScreen({ initialLogin, onSignIn }: AuthScreenProps) {
  const [login, setLogin] = useState(initialLogin);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<AuthErrors>({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors: AuthErrors = {};
    if (login.trim().length === 0) nextErrors.login = 'Введите логин';
    if (password.length === 0) nextErrors.password = 'Введите пароль';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    await delay(AUTH_DELAY_MS);

    const error = onSignIn(login, password);
    if (error) {
      setErrors({ form: error });
      setPassword('');
      setSubmitting(false);
    }
    // При успехе экран размонтируется вместе с формой — состояние сбрасывать не нужно.
  }

  return (
    <div className="auth">
      <main className="auth__panel" aria-labelledby="auth-title">
        <div className="auth__brand">
          <BrandMark size={34} />
          <span className="auth__wordmark">MedDay</span>
        </div>

        <div className="auth__intro">
          <h1 id="auth-title" className="auth__title">
            Вход
          </h1>
          <p className="auth__subtitle">
            Расписание приёма лекарств для семьи. Вход демонстрационный: реквизиты проверяются в этом браузере, без
            обращения к внешним сервисам.
          </p>
        </div>

        <form className="auth__form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label className="field__label" htmlFor="auth-login">
              Логин
            </label>
            <input
              id="auth-login"
              className="input"
              name="login"
              value={login}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              aria-required="true"
              aria-invalid={Boolean(errors.login)}
              aria-describedby={errors.login ? 'auth-login-error' : undefined}
              onChange={(event) => {
                setLogin(event.target.value);
                setErrors((current) => ({ ...current, login: undefined, form: undefined }));
              }}
            />
            {errors.login ? (
              <p className="field__error" id="auth-login-error" role="alert">
                {errors.login}
              </p>
            ) : null}
          </div>

          <div className="field">
            <label className="field__label" htmlFor="auth-password">
              Пароль
            </label>
            <input
              id="auth-password"
              className="input"
              name="password"
              type="password"
              value={password}
              autoComplete="current-password"
              aria-required="true"
              aria-invalid={Boolean(errors.password || errors.form)}
              aria-describedby={errors.password ? 'auth-password-error' : errors.form ? 'auth-form-error' : undefined}
              onChange={(event) => {
                setPassword(event.target.value);
                setErrors((current) => ({ ...current, password: undefined, form: undefined }));
              }}
            />
            {errors.password ? (
              <p className="field__error" id="auth-password-error" role="alert">
                {errors.password}
              </p>
            ) : null}
          </div>

          <button type="submit" className="btn btn--primary btn--block" disabled={submitting} aria-busy={submitting}>
            {submitting ? 'Входим…' : 'Войти'}
          </button>

          {errors.form ? (
            <p className="field__error" id="auth-form-error" role="alert">
              {errors.form}
            </p>
          ) : null}
        </form>

        <p className="auth__hint">
          Демо-доступ: <b>{DEMO_LOGIN}</b> / <b>{DEMO_PASSWORD}</b> или <b>{DEMO2_LOGIN}</b> /{' '}
          <b>{DEMO2_PASSWORD}</b>. Данные хранятся только в этом браузере. Вход не защищает их паролем: любой, у кого
          есть доступ к устройству, может открыть приложение.
        </p>
      </main>
    </div>
  );
}
