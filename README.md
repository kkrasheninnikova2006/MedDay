# MedDay

Семейный органайзер приёма лекарств: несколько профилей членов семьи, препараты с недельным расписанием и отметки «Принято» / «Пропущено» на сегодня.

Приложение работает целиком в браузере, без сервера и без сетевых запросов. Приложение не назначает препараты, не рассчитывает дозировки и не даёт медицинских рекомендаций.


## Демо-доступ

| Логин | Пароль |
| --- | --- |
| `demo` | `medday` |
| `demo2` | `medday2` |

Вход демонстрационный: реквизиты проверяются локально, в браузере, и **не защищают данные**. Каждый аккаунт имеет отдельное пространство хранения данных. Подробности — в [ARCHITECTURE.md](https://github.com/kkrasheninnikova2006/MedDay/blob/main/ARCHITECTURE.md).

## Публикация

Приложение опубликовано на GitHub Pages:

**https://kkrasheninnikova2006.github.io/MedDay/**

Публикация автоматическая: push в `main` запускает
[Deploy to GitHub Pages](https://github.com/kkrasheninnikova2006/MedDay/actions/workflows/deploy-pages.yml).
После успешного деплоя workflow выполняет smoke-тест опубликованной версии.
История запусков — в [GitHub Actions](https://github.com/kkrasheninnikova2006/MedDay/actions).

## Запуск

Нужен Node.js 20.19+ или 22.12+ (в CI используется Node.js 24) и pnpm 11.28.5.

```bash
pnpm install
pnpm dev          # http://127.0.0.1:5173/MedDay/
```

Первый запуск: экран входа → демо-доступ → дисклеймер → «Сегодня». Далее создайте профиль, препарат с курсом и расписанием — на «Сегодня» появятся приёмы, которые можно отмечать.

## Скрипты

| Команда | Что делает |
|---|---|
| `pnpm dev` | dev-сервер на `127.0.0.1:5173/MedDay/` |
| `pnpm test` | 206 тестов Vitest + jsdom |
| `pnpm test:e2e` | 1 Playwright smoke-тест опубликованного приложения |
| `pnpm typecheck` | `tsc --noEmit` |
| `pnpm build` | проверка типов и сборка в `dist/` |
| `pnpm preview` | предпросмотр собранной версии |

## Тестирование

- `pnpm test` — 206 unit/integration-тестов Vitest в jsdom.
- `pnpm test:e2e` — один Playwright smoke-тест против опубликованного адреса.

Локально Playwright по умолчанию использует установленный Google Chrome
(`channel: 'chrome'`); macOS-флаги уже заданы в `playwright.config.ts`.
Для запуска на Chromium Playwright:

```bash
pnpm exec playwright install chromium
PW_BROWSER=chromium pnpm test:e2e
```

Адрес приложения можно переопределить:
`BASE_URL=http://127.0.0.1:5173/MedDay/ pnpm test:e2e`.
В CI используется Chromium, `PW_BROWSER=chromium` задаётся в workflow.

## Структура

```
src/
  App.tsx              состояние приложения, вход/выход, гейт рендера
  auth.ts              демонстрационная авторизация и её хранение
  storage.ts           чтение и запись localStorage
  schedule.ts          генерация приёмов, статусы, локальные даты
  types.ts             доменные типы
  styles.css           дизайн-система «Тихий день»
  components/          экраны и элементы интерфейса
e2e/smoke.spec.ts      Playwright smoke-тест
playwright.config.ts   конфигурация Playwright
.github/workflows/     CI: deploy-pages.yml (build → deploy → smoke)
docs/design/           скриншоты ключевых состояний
scripts/make-archive.sh сборка сдаточного архива
```

## Данные

Данные приложения хранятся локально в `localStorage` браузера. Для каждого демонстрационного аккаунта используется отдельное пространство ключей `medday:v2:<accountId>:<entity>`. Оно включает профили, препараты, записи приёма, настройки и метаданные.

Демонстрационная авторизация хранится отдельно. Данные сохраняются после перезагрузки страницы и перезапуска браузера, но не синхронизируются между устройствами. При очистке данных браузера они могут быть удалены.

Миграция прежних данных выполняется с проверкой целостности. Исходные ключи старого формата не удаляются.

Полное описание модели данных, ключей, потока сохранения и ограничений — в [ARCHITECTURE.md](https://github.com/kkrasheninnikova2006/MedDay/blob/main/ARCHITECTURE.md).

## Документация

- [PRD.md](./PRD.md) — требования и сценарий (v0.4)
- [DESIGN.md](./DESIGN.md) — дизайн-система «Тихий день»
- [ARCHITECTURE.md](./ARCHITECTURE.md) — структура данных, хранение, ограничения
- [HANDOFF.md](./HANDOFF.md) — состояние проекта и результаты проверок
- [REFLECTION.md](./REFLECTION.md) — рефлексия по работе с ИИ
- [docs/VIDEO.md](./docs/VIDEO.md) — сценарий видео для сдачи

## Сборка архива для сдачи

```bash
bash scripts/make-archive.sh
```

Скрипт собирает `archive/MedDay-IDZ1-2/` и `archive/MedDay-IDZ1-2.zip` без `node_modules`, кэша пакетов, `dist`, временных профилей браузера и личных путей.
