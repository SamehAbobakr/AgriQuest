import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Unit tests live in tests/unit (jsdom + Testing Library). The database behaviour tests in tests/db are
// standalone Node scripts (PGlite); run them with `npm run test:db`.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{js,jsx}'],
    setupFiles: ['tests/unit/setup.js'],
    restoreMocks: true,
    clearMocks: true,
  },
});
