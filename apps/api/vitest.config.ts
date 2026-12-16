import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts', 'test/**/*.spec.ts'],
    // The database tests share one PostgreSQL database: run files one after another.
    fileParallelism: false,
    testTimeout: 20_000
  }
});
