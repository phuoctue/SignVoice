import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    projects: [
      {
        extends: true,
        test: {
          name: 'backend',
          pool: 'threads',
          // scripts/*.test.cjs use node:test and are run with node --test.
          include: ['tests/**/*.test.ts'],
          exclude: ['**/tests/user-export.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'export-memory',
          include: ['tests/user-export.test.ts'],
          // RSS is process-wide; give the memory probe its own process and GC baseline.
          pool: 'forks',
          // Limit young-generation churn without forcing GC during the measurement.
          execArgv: ['--expose-gc', '--max-semi-space-size=4'],
        },
      },
    ],
    setupFiles: ['./tests/setup.ts'],
    // Hang guards. Cold app import, model index DDL and argon2 calls make a quiet 30 s a loaded 2 minutes.
    testTimeout: 60000,
    hookTimeout: 120000,
  },
});
