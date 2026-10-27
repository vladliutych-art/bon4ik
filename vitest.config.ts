import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Тесты интерфейса: jsdom вместо браузера. Отдельно от vite.config, чтобы не поднимать серверные функции из /api.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
