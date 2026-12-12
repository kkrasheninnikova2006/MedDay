import { test, expect } from '@playwright/test';

test('smoke: вход, профиль, препарат и отметка приёма', async ({ page }) => {
  await page.goto('./');

  // Вход с демонстрационными данными.
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible();
  await page.getByLabel('Логин').fill('demo');
  await page.getByLabel('Пароль').fill('medday');
  await page.getByRole('button', { name: 'Войти' }).click();

  // Дисклеймер при первом входе.
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Понятно' }).click();

  await expect(page.getByRole('heading', { name: 'Сегодня' })).toBeVisible();
  await expect(page.getByText('Профилей пока нет')).toBeVisible();

  // Профиль.
  await page.getByRole('button', { name: 'Добавить профиль' }).click();
  await expect(page.getByRole('heading', { name: 'Новый профиль' })).toBeVisible();
  await page.getByLabel('Имя профиля').fill('Тестовый профиль');
  await page.getByRole('button', { name: 'Сохранить' }).click();

  await expect(page.getByRole('heading', { name: 'Сегодня' })).toBeVisible();
  await expect(page.getByText('У профиля «Тестовый профиль» пока нет препаратов')).toBeVisible();

  // Препарат: все семь дней недели, время по умолчанию — 08:00.
  await page.getByRole('button', { name: 'Добавить препарат' }).click();
  await expect(page.getByRole('heading', { name: 'Новый препарат' })).toBeVisible();
  await page.getByLabel('Название препарата').fill('Тестовый препарат');

  for (const day of ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']) {
    await page.getByRole('button', { name: day, exact: true }).click();
  }

  await expect(page.getByLabel('Время приёма 1')).toHaveValue('08:00');
  await page.getByRole('button', { name: 'Сохранить' }).click();

  // Приём появился на «Сегодня»; отмечаем его как «Принято».
  const dose = page.getByRole('article', { name: 'Приём 08:00, Тестовый препарат' });
  await expect(dose).toBeVisible();

  const takenButton = dose.getByRole('button', { name: 'Принято' });
  await takenButton.click();
  await expect(takenButton).toHaveAttribute('aria-pressed', 'true');

  // После перезагрузки сессия и отметка сохраняются.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Сегодня' })).toBeVisible();

  const savedDose = page.getByRole('article', { name: 'Приём 08:00, Тестовый препарат' });
  await expect(savedDose).toBeVisible();
  await expect(savedDose.getByRole('button', { name: 'Принято' })).toHaveAttribute('aria-pressed', 'true');
});
