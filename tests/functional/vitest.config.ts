import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/functional/**/*.test.ts'],
    setupFiles: ['./vitest.setup.ts'],
    fileParallelism: false,
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
