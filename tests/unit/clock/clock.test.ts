import { describe, expect, it } from 'vitest';
import { fixedClock, manualClock } from '@industryfour/core';
import { systemClock } from '../../../apps/server/src/clock/system-clock.ts';

describe('clock interface', () => {
  it('a fixed clock always returns exactly the given time', () => {
    const clock = fixedClock('2026-12-08T08:02:00.000Z');
    expect(clock.now().toISOString()).toBe('2026-12-08T08:02:00.000Z');
    expect(clock.now().toISOString()).toBe('2026-12-08T08:02:00.000Z');
  });

  it('a manual clock moves only when told to', () => {
    const clock = manualClock('2026-12-08T08:00:00.000Z');
    expect(clock.now().toISOString()).toBe('2026-12-08T08:00:00.000Z');
    clock.advance(90_000);
    expect(clock.now().toISOString()).toBe('2026-12-08T08:01:30.000Z');
    clock.set('2027-01-01T00:00:00.000Z');
    expect(clock.now().toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('returns a new Date each time, so callers cannot move the clock by mutating it', () => {
    const clock = fixedClock('2026-12-08T08:02:00.000Z');
    clock.now().setUTCFullYear(1999);
    expect(clock.now().toISOString()).toBe('2026-12-08T08:02:00.000Z');
  });

  it('the system clock follows the real time', () => {
    const before = Date.now();
    const now = systemClock.now().getTime();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now).toBeLessThanOrEqual(Date.now());
  });

  it('rejects an invalid start time', () => {
    expect(() => fixedClock('not a time')).toThrow();
  });
});
