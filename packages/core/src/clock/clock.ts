/**
 * The only source of time (Roadmap/README.md, rule 3). Nothing reads the system
 * time directly: the server injects the system clock, tests a fixed or manual
 * clock, and the simulation (Task_17) its own clock.
 */
export interface Clock {
  /** Current time. A new Date on every call. */
  now(): Date;
}

/** A clock that can be moved by hand (tests, later stepping through a simulation). */
export interface ManualClock extends Clock {
  advance(milliseconds: number): void;
  set(time: string | Date): void;
}

function toTime(time: string | Date): number {
  const value = typeof time === 'string' ? Date.parse(time) : time.getTime();
  if (Number.isNaN(value)) throw new RangeError(`Invalid time: ${String(time)}`);
  return value;
}

export function fixedClock(time: string | Date): Clock {
  const value = toTime(time);
  return { now: () => new Date(value) };
}

export function manualClock(start: string | Date): ManualClock {
  let value = toTime(start);
  return {
    now: () => new Date(value),
    advance: (milliseconds) => {
      value += milliseconds;
    },
    set: (time) => {
      value = toTime(time);
    },
  };
}
