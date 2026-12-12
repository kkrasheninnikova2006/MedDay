import Icon from './Icon';

const DISCLAIMER_TEXT =
  'MedDay помогает вести расписание приёма, которое вы вводите сами. Приложение не заменяет врача, не назначает препараты и не даёт медицинских рекомендаций. Отметка «Принято» означает только то, что вы её поставили.';

interface SettingsScreenProps {
  version: string;
  accountLogin: string;
  onSignOut: () => void;
}

export default function SettingsScreen({ version, accountLogin, onSignOut }: SettingsScreenProps) {
  return (
    <section className="screen" aria-labelledby="settings-title">
      <div className="screen__head">
        <h1 id="settings-title">Настройки</h1>
      </div>

      <div className="settings-stack">
        <section className="card settings-card" aria-labelledby="about-title">
          <div className="settings-card__head">
            <span className="settings-card__icon" aria-hidden="true">
              <Icon name="info" size={20} />
            </span>
            <h2 id="about-title" className="settings-card__title">
              О приложении и дисклеймер
            </h2>
          </div>
          <p className="settings-card__text">{DISCLAIMER_TEXT}</p>
          <span className="settings-card__version">Версия {version} · MVP 1</span>
        </section>

        <section className="card settings-card" aria-labelledby="data-title">
          <div className="settings-card__head">
            <span className="settings-card__icon" aria-hidden="true">
              <Icon name="shield" size={20} />
            </span>
            <h2 id="data-title" className="settings-card__title">
              Данные на устройстве
            </h2>
          </div>
          <p className="settings-card__text">
            Все данные хранятся только в этом браузере на этом устройстве и не синхронизируются. Профили не являются
            защищёнными аккаунтами: пароля и разграничения доступа нет, записи доступны любому, у кого есть доступ к
            устройству. Очистка данных браузера удалит всё без возможности восстановления. Для проверки используйте
            вымышленные данные.
          </p>
        </section>

        <section className="card settings-card" aria-labelledby="account-title">
          <div className="settings-card__head">
            <span className="settings-card__icon" aria-hidden="true">
              <Icon name="users" size={20} />
            </span>
            <h2 id="account-title" className="settings-card__title">
              Аккаунт
            </h2>
          </div>
          <p className="settings-card__text">
            {accountLogin ? (
              <>
                Вы вошли как <b>{accountLogin}</b>. Вход демонстрационный: реквизиты проверяются в этом браузере, без
                внешних сервисов, и не защищают данные паролем. При выходе профили, препараты и отметки остаются на
                месте.
              </>
            ) : (
              'Вход демонстрационный: профили, препараты и отметки хранятся в этом браузере и не защищены паролем.'
            )}
          </p>
          <button type="button" className="btn settings-card__action" onClick={onSignOut}>
            Выйти
          </button>
        </section>
      </div>
    </section>
  );
}
