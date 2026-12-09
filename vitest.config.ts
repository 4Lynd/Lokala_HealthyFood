import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/routing/**/*.test.ts',
      'packages/shared/**/*.test.ts',
      'apps/api/**/*.test.ts',
      'apps/web/**/*.test.ts',
    ],
    setupFiles: ['./vitest.setup.ts'],
    fileParallelism: false,
  },
});