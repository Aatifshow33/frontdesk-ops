import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // Unit tests stub database operations. Never inherit a developer database URL.
    env: { DATABASE_URL: 'postgresql://unit:unit@127.0.0.1:1/unit' },
    include: ['src/**/*.test.ts'],
    restoreMocks: true,
  },
});
