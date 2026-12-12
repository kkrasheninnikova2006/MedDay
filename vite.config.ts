/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages отдаёт проект по адресу https://<user>.github.io/MedDay/,
  // поэтому ассеты собираются с этим префиксом, а не от корня домена.
  base: '/MedDay/',
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  test: {
    // Сдаточный архив лежит внутри проекта и содержит копии файлов тестов:
    // запускаем только тесты из src, иначе один и тот же набор считается дважды.
    exclude: ['**/node_modules/**', '**/dist/**', '**/archive/**', '**/.pnpm-store/**', '**/e2e/**'],
  },
});
