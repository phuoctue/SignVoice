import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    // RSS is process-wide across threads; give the export memory probe its own process and GC baseline.
    poolMatchGlobs: [['**/tests/user-export.test.ts', 'forks']],
    // Limit transient young-generation churn without forcing GC while the stream is measured.
    poolOptions: { forks: { execArgv: ['--expose-gc', '--max-semi-space-size=4'] } },
    // scripts/*.test.cjs use node:test and are run with node --test.
    include: ['tests/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
