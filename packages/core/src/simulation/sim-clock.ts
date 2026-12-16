/**
 * The simulation clock (Task_17, docs/research/Task_17-simulationsuhr-wiederholbarkeit.md,
 * sections 3, 7 and 9): a fixed step of one simulated hour, a continuous
 * calendar in UTC, time standing still inside a step.
 */

/** One tick is one simulated hour. */
export const TICK_MS = 3_600_000;

/** Ticks per simulated day (the clock knows no working hours; shifts are the modules' business). */
export const TICKS_PER_DAY = 24;

export const SIMULATION_TEMPOS = ['slow', 'normal', 'fast'] as const;
export type SimulationTempo = (typeof SIMULATION_TEMPOS)[number];

/** Real length of a simulated day per tempo (approved design: 10 min, 2 min, 30 s). */
const DAY_REAL_MS: Record<SimulationTempo, number> = {
  slow: 600_000,
  normal: 120_000,
  fast: 30_000,
};

/** Shortest real time between two ticks; a tick that takes longer slows the clock. */
export function tempoIntervalMs(tempo: SimulationTempo): number {
  return DAY_REAL_MS[tempo] / TICKS_PER_DAY;
}

export const SIMULATION_CLOCK_STATES = ['paused', 'running', 'halted'] as const;
export type SimulationClockState = (typeof SIMULATION_CLOCK_STATES)[number];

/** Why the clock stopped by itself. */
export const SIMULATION_HALT_REASONS = ['budget_exhausted', 'emergency_stop'] as const;
export type SimulationHaltReason = (typeof SIMULATION_HALT_REASONS)[number];

/**
 * Phases of the outside world inside a tick, in this order (section 7). After
 * them the company's own time-dependent parts run: deadlines, inbox, agents.
 */
export const TICK_PHASES = ['deliveries', 'production', 'market', 'bank'] as const;
export type TickPhase = (typeof TICK_PHASES)[number];

/** Simulation time after `tick` ticks from `start`. */
export function timeAtTick(start: Date, tick: number): Date {
  return new Date(start.getTime() + tick * TICK_MS);
}

function calendarDay(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(at);
  const value = (type: string) => Number(parts.find((part) => part.type === type)!.value);
  return Date.UTC(value('year'), value('month') - 1, value('day')) / 86_400_000;
}

/** "Day k": calendar days in the company's time zone since the start day (day 0). */
export function simulationDay(start: Date, at: Date, timeZone: string): number {
  return calendarDay(at, timeZone) - calendarDay(start, timeZone);
}
