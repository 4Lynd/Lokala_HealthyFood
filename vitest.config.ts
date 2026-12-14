import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/routing/**/*.test.ts',
      'packages/shared/**/*.test.ts',
      'packages/design-tokens/**/*.test.ts',
      'apps/api/**/*.test.ts',
      'apps/web/**/*.test.ts',
      'apps/mobile/**/*.test.ts',
    ],
    setupFiles: ['./vitest.setup.ts'],
    fileParallelism: false,
  },
});