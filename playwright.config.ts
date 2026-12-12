import { defineConfig } from '@playwright/test';

// Публичный адрес MedDay на GitHub Pages. Переопределяется через BASE_URL,
// например для локальной проверки: http://127.0.0.1:5173/MedDay/
const DEFAULT_BASE_URL = 'https://kkrasheninnikova2006.github.io/MedDay/';

const baseURL = `${(process.env.BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '')}/`;

// Локально по умолчанию используется установленный Google Chrome.
// В CI задаётся PW_BROWSER=chromium — тогда Playwright запускает свой Chromium
// без macOS-специфичных аргументов.
const useSystemChrome = (process.env.PW_BROWSER ?? 'chrome') === 'chrome';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  // HTML-отчёт нужен в CI, чтобы при падении приложить его к артефактам.
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    ...(useSystemChrome
      ? {
          channel: 'chrome',
          launchOptions: {
            args: ['--no-sandbox', '--disable-crash-reporter'],
          },
        }
      : {}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
