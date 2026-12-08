import { defineConfig } from 'vitest/config';

// All tests live in tests/ at the repository root (see docs/testing.md).
// Browser flows (tests/e2e, *.spec.ts) are run by Playwright, not by Vitest.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          // Recreates the database industryfour_test and applies all migrations once per run.
          globalSetup: ['tests/integration/global-setup.ts'],
        },
      },
    ],
  },
});
