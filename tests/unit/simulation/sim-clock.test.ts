import { describe, expect, it } from 'vitest';
import {
  SIMULATION_TEMPOS,
  TICK_PHASES,
  TICK_MS,
  simulationDay,
  tempoIntervalMs,
  timeAtTick,
} from '@industryfour/core';

// Test oracles O-5, O-6 and O-10 (docs/research/Task_17-simulationsuhr-wiederholbarkeit.md).
describe('simulation time (O-5, O-6)', () => {
  const start = new Date('2027-01-04T07:00:00.000Z'); // 08:00 Europe/Berlin

  it('moves exactly one hour per tick', () => {
    expect(TICK_MS).toBe(3_600_000);
    expect(timeAtTick(start, 0).toISOString()).toBe('2027-01-04T07:00:00.000Z');
    expect(timeAtTick(start, 1).toISOString()).toBe('2027-01-04T08:00:00.000Z');
    expect(timeAtTick(start, 1000).getTime()).toBe(start.getTime() + 1000 * 3_600_000);
  });

  it('counts calendar days in the time zone of the company', () => {
    expect(simulationDay(start, timeAtTick(start, 0), 'Europe/Berlin')).toBe(0);
    expect(simulationDay(start, timeAtTick(start, 15), 'Europe/Berlin')).toBe(0);
    expect(simulationDay(start, timeAtTick(start, 16), 'Europe/Berlin')).toBe(1);
    expect(simulationDay(start, timeAtTick(start, 40), 'Europe/Berlin')).toBe(2);
  });

  it('runs in UTC across the change to summer time', () => {
    const march = new Date('2027-03-27T07:00:00.000Z'); // 08:00 CET
    const after = timeAtTick(march, 24);
    expect(after.toISOString()).toBe('2027-03-28T07:00:00.000Z');
    const wall = new Intl.DateTimeFormat('de-DE', {
      timeZone: 'Europe/Berlin',
      hour: '2-digit',
      minute: '2-digit',
    }).format(after);
    expect(wall).toBe('09:00');
    expect(simulationDay(march, after, 'Europe/Berlin')).toBe(1);
  });
});

describe('tempo (O-10)', () => {
  it('has the three steps of the approved design', () => {
    expect(SIMULATION_TEMPOS).toEqual(['slow', 'normal', 'fast']);
    expect(tempoIntervalMs('slow')).toBe(25_000); // 1 day = 10 min
    expect(tempoIntervalMs('normal')).toBe(5_000); // 1 day = 2 min
    expect(tempoIntervalMs('fast')).toBe(1_250); // 1 day = 30 s
  });
});

describe('order inside a tick', () => {
  it('runs the outside world in a fixed order', () => {
    expect(TICK_PHASES).toEqual(['deliveries', 'production', 'market', 'bank']);
  });
});
