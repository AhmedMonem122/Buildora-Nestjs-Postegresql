import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.integration-spec.ts'],
    exclude: ['node_modules/**', 'dist/**', 'coverage/**'],
    setupFiles: [],
    // Neon integration tests share one database and one small pool. Running
    // files in parallel causes transaction-start timeouts and noisy cleanup.
    fileParallelism: false,
  },
});
