// @ts-check

import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import prettierConfig from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

// Architecture boundaries (docs/architecture.md). Each one is proven by a
// counter-test in tests/unit/architecture/import-boundaries.test.ts.
export const coreBoundary = {
  files: ['packages/core/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex: '^(?![.])',
            message:
              'packages/core depends on nothing but the language itself: only relative imports.',
          },
        ],
      },
    ],
  },
};

export const webBoundary = {
  files: ['apps/web/**/*.{ts,tsx}'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex: '^(node:|pg$|drizzle-orm|fastify|@fastify/|@node-rs/|@industryfour/server)',
            message: 'The web UI talks only to the HTTP interface of the server.',
          },
          {
            regex: '(^|/)(apps/)?server/src(/|$)',
            message: 'The web UI talks only to the HTTP interface of the server.',
          },
        ],
      },
    ],
  },
};

// Task_04: the audit program (npm run audit:verify) recomputes the hash chain
// with its own code. Borrowing the application's code would let one bug hide
// itself in both places. Counter-test: tests/unit/architecture/audit-boundary.test.ts.
export const auditBoundary = {
  files: ['tools/audit/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        patterns: [
          {
            regex: '(^@industryfour/|(^|/)(apps|packages)/)',
            message:
              'The audit program checks the application and must not reuse its code: only node modules, pg and its own files.',
          },
        ],
      },
    ],
  },
};

// Rule 3 (Roadmap/README.md): time only through the clock interface
// (packages/core/src/clock). The system clock file is the single exception.
export const clockBoundary = {
  files: ['apps/**/*.{ts,tsx}', 'packages/**/*.{ts,tsx}', 'tools/**/*.ts'],
  ignores: ['apps/server/src/clock/system-clock.ts'],
  rules: {
    'no-restricted-syntax': [
      'error',
      {
        selector: "NewExpression[callee.name='Date'][arguments.length=0]",
        message: 'Read the time from the clock interface (Clock.now()), not from the system.',
      },
      {
        selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
        message: 'Read the time from the clock interface (Clock.now()), not from the system.',
      },
    ],
  },
};

// Task_17: the outside world of the simulation draws only from the seeded
// streams (packages/core/src/simulation/random.ts), never from the system's
// randomness or a stopwatch. Counter-test: tests/unit/architecture/simulation-randomness.test.ts.
const SYSTEM_RANDOMNESS =
  'The simulation draws only from its seeded streams (streamFor), never from the system.';
export const simulationRandomness = {
  files: ['packages/core/src/simulation/**/*.ts', 'apps/server/src/simulation/**/*.ts'],
  rules: {
    'no-restricted-properties': [
      'error',
      { object: 'Math', property: 'random', message: SYSTEM_RANDOMNESS },
      { object: 'crypto', property: 'getRandomValues', message: SYSTEM_RANDOMNESS },
      { object: 'crypto', property: 'randomUUID', message: SYSTEM_RANDOMNESS },
      { object: 'performance', property: 'now', message: SYSTEM_RANDOMNESS },
    ],
  },
};
export const simulationServerRandomness = {
  files: ['apps/server/src/simulation/**/*.ts'],
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: [
          {
            name: 'node:crypto',
            importNames: ['randomInt', 'randomBytes', 'randomUUID', 'getRandomValues', 'webcrypto'],
            message: SYSTEM_RANDOMNESS,
          },
          { name: 'node:perf_hooks', message: SYSTEM_RANDOMNESS },
        ],
      },
    ],
  },
};

export default defineConfig(
  globalIgnores([
    '**/node_modules/',
    '**/dist/',
    '**/build/',
    'coverage/',
    'test-results/',
    'playwright-report/',
    // Hand-maintained design reference (Task_01, Task_02), not application code.
    'docs/',
  ]),
  {
    files: ['**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
  },
  coreBoundary,
  webBoundary,
  auditBoundary,
  clockBoundary,
  simulationRandomness,
  simulationServerRandomness,
  prettierConfig,
);
