// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import ProfilesScreen from './components/ProfilesScreen';
import type { Profile } from './types';

afterEach(cleanup);

const legacyProfile: Profile = {
  id: 'p-legacy',
  name: 'Бабушка',
  color: '#b7791f',
  createdAt: '2026-11-01T10:00:00.000Z',
};

function renderScreen(profiles: Profile[] = [legacyProfile], quarantinedProfileCount = 0) {
  const onSelect = vi.fn();
  const onCreate = vi.fn();
  const onUpdate = vi.fn();
  render(
    <ProfilesScreen
      profiles={profiles}
      activeProfileId={profiles[0]?.id ?? null}
      quarantinedProfileCount={quarantinedProfileCount}
      onSelect={onSelect}
      onCreate={onCreate}
      onUpdate={onUpdate}
    />,
  );
  return { onSelect, onCreate, onUpdate };
}

describe('ProfilesScreen: редактирование профиля', () => {
  it('делает «Редактировать» отдельной кнопкой, а не вложенной в выбор профиля', () => {
    renderScreen();

    const selectButton = screen.getByRole('button', { pressed: true });
    const editButton = screen.getByRole('button', { name: 'Редактировать профиль Бабушка' });

    expect(selectButton).not.toContainElement(editButton);
    expect(editButton).not.toContainElement(selectButton);
    expect(editButton.parentElement).toBe(selectButton.parentElement);
  });

  it('сохраняет имя, родство и старый цвет вне палитры, не меняя id', async () => {
    const user = userEvent.setup();
    const { onUpdate, onCreate } = renderScreen();

    await user.click(screen.getByRole('button', { name: 'Редактировать профиль Бабушка' }));

    expect(screen.getByRole('heading', { name: 'Редактировать профиль' })).toBeInTheDocument();
    const nameInput = screen.getByLabelText('Имя профиля');
    expect(nameInput).toHaveValue('Бабушка');

    // Старого цвета нет в палитре, но он выбран и остаётся доступным.
    expect(screen.getByRole('button', { name: 'Сохранённый цвет профиля' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await user.clear(nameInput);
    await user.type(nameInput, 'Бабушка Люда');
    await user.selectOptions(screen.getByLabelText('Родство (необязательно)'), 'grandmother');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(onUpdate).toHaveBeenCalledWith('p-legacy', 'Бабушка Люда', '#b7791f', 'grandmother');
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('меняет цвет на цвет из палитры и обновляет родство', async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderScreen([
      {
        id: 'p-son',
        name: 'Сын',
        color: '#3B5B92',
        relation: 'child',
        createdAt: '2026-11-01T10:00:00.000Z',
      },
    ]);

    await user.click(screen.getByRole('button', { name: 'Редактировать профиль Сын' }));
    expect(screen.getByLabelText('Родство (необязательно)')).toHaveValue('child');

    await user.click(screen.getByRole('button', { name: 'Цвет: Слива' }));
    expect(screen.getByText('Выбран цвет: Слива')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Родство (необязательно)'), 'other');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(onUpdate).toHaveBeenCalledWith('p-son', 'Сын', '#6B4E9E', 'other');
  });

  it('не сохраняет имя из пробелов и показывает ошибку', async () => {
    const user = userEvent.setup();
    const { onUpdate } = renderScreen();

    await user.click(screen.getByRole('button', { name: 'Редактировать профиль Бабушка' }));
    const nameInput = screen.getByLabelText('Имя профиля');
    await user.clear(nameInput);
    await user.type(nameInput, '   ');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));

    expect(screen.getByText('Укажите имя от 1 до 40 символов')).toBeInTheDocument();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe('ProfilesScreen: карантин профилей', () => {
  it('показывает нейтральное уведомление при наличии карантина', () => {
    renderScreen([legacyProfile], 2);

    const notice = screen.getByRole('status');
    expect(notice).toHaveClass('hint');
    expect(notice).toHaveTextContent(
      'Некоторые профили не удалось прочитать — они временно скрыты. Данные сохранены без изменений.',
    );
    // В уведомление не попадают сырые данные и идентификаторы карантина.
    expect(notice).not.toHaveTextContent('p-legacy');
    expect(notice).not.toHaveTextContent('relationship');
  });

  it('не показывает уведомление при пустом карантине', () => {
    renderScreen();

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
