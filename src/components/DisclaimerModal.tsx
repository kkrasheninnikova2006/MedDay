import type { KeyboardEvent } from 'react';
import Icon from './Icon';

const DISCLAIMER_TEXT =
  'MedDay помогает вести расписание приёма, которое вы вводите сами. Приложение не заменяет врача, не назначает препараты и не даёт медицинских рекомендаций. Отметка «Принято» означает только то, что вы её поставили.';

interface DisclaimerModalProps {
  onAccept: () => void;
}

export default function DisclaimerModal({ onAccept }: DisclaimerModalProps) {
  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((element) => !element.hasAttribute('disabled'));
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div className="modal-backdrop">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="disclaimer-title"
        aria-describedby="disclaimer-text disclaimer-data"
        onKeyDown={handleKeyDown}
      >
        <span className="modal__icon" aria-hidden="true">
          <Icon name="info" size={22} />
        </span>
        <h2 id="disclaimer-title" className="modal__title">
          Что важно знать
        </h2>
        <p className="modal__text" id="disclaimer-text">
          {DISCLAIMER_TEXT}
        </p>
        <p className="modal__text" id="disclaimer-data">
          Все данные хранятся локально в браузере на этом устройстве, без пароля и без синхронизации. Профили — не
          защищённые аккаунты. Очистка данных браузера удалит всё без возможности восстановления. Для проверки
          используйте вымышленные данные.
        </p>
        <button type="button" className="btn btn--primary btn--block" onClick={onAccept} autoFocus>
          Понятно
        </button>
      </div>
    </div>
  );
}
