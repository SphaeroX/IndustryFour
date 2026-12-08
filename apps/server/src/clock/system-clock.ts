import type { Clock } from '@industryfour/core';

/**
 * The real time of the operating system. This file is the only place in the
 * application that reads it (ESLint rule "clockBoundary" in eslint.config.mjs).
 */
export const systemClock: Clock = {
  now: () => new Date(),
};
