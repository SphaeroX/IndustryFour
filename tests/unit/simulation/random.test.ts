import { describe, expect, it } from 'vitest';
import {
  fnv1a64,
  parseSeed,
  splitMix64,
  streamFor,
  SIMULATION_SUBSYSTEMS,
} from '@industryfour/core';

// Test oracles O-1 to O-4 from docs/research/Task_17-simulationsuhr-wiederholbarkeit.md.
describe('SplitMix64 (O-1, O-2)', () => {
  it('gives the reference integers for seed 1234567 (Rosetta Code)', () => {
    const random = splitMix64(1234567n);
    expect([1, 2, 3, 4, 5].map(() => random.nextBigInt())).toEqual([
      6457827717110365317n,
      3203168211198807973n,
      9817491932198370423n,
      4593380528125082431n,
      16408922859458223821n,
    ]);
  });

  it('gives the reference distribution of floats for seed 987654321 (Rosetta Code)', () => {
    const random = splitMix64(987654321n);
    const counts = [0, 0, 0, 0, 0];
    for (let i = 0; i < 100_000; i++) counts[Math.floor(random.next() * 5)]! += 1;
    expect(counts).toEqual([20027, 19892, 20073, 19978, 20030]);
  });

  it('keeps floats in [0, 1) and integers inside their bounds', () => {
    const random = splitMix64(42n);
    for (let i = 0; i < 1000; i++) {
      const value = random.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const integer = random.int(3, 7);
      expect(integer).toBeGreaterThanOrEqual(3);
      expect(integer).toBeLessThanOrEqual(7);
      expect(Number.isInteger(integer)).toBe(true);
    }
  });
});

describe('FNV-1a 64 (O-3)', () => {
  it('gives the reference hashes of the IETF draft', () => {
    expect(fnv1a64('')).toBe(0xcbf29ce484222325n);
    expect(fnv1a64('a')).toBe(0xaf63dc4c8601ec8cn);
    expect(fnv1a64('foobar')).toBe(0x85944171f73967e8n);
  });
});

describe('streams per subsystem and tick (O-4)', () => {
  const seed = 4711n;
  const draw = (subsystem: (typeof SIMULATION_SUBSYSTEMS)[number], tick: number, n: number) => {
    const random = streamFor(seed, subsystem, tick);
    return Array.from({ length: n }, () => random.nextBigInt());
  };

  it('is a pure function of seed, subsystem and tick', () => {
    expect(draw('market', 5, 4)).toEqual(draw('market', 5, 4));
  });

  it('differs between subsystems, ticks and seeds', () => {
    expect(draw('market', 5, 3)).not.toEqual(draw('production', 5, 3));
    expect(draw('market', 5, 3)).not.toEqual(draw('market', 6, 3));
    const other = streamFor(4712n, 'market', 5);
    expect(draw('market', 5, 1)).not.toEqual([other.nextBigInt()]);
  });

  it('does not move other subsystems or later ticks when one subsystem draws more', () => {
    const production = draw('production', 5, 3);
    const nextTick = draw('market', 6, 3);
    draw('market', 5, 1000);
    expect(draw('production', 5, 3)).toEqual(production);
    expect(draw('market', 6, 3)).toEqual(nextTick);
  });

  it('starts from seed xor FNV-1a of "<subsystem>:<tick>"', () => {
    const expected = splitMix64(seed ^ fnv1a64('bank:12'));
    expect(streamFor(seed, 'bank', 12).nextBigInt()).toBe(expected.nextBigInt());
  });
});

describe('seeds', () => {
  it('accepts decimal text up to 2^64 - 1 and nothing else', () => {
    expect(parseSeed('4711')).toBe(4711n);
    expect(parseSeed('18446744073709551615')).toBe(18446744073709551615n);
    expect(parseSeed('18446744073709551616')).toBeNull();
    expect(parseSeed('-1')).toBeNull();
    expect(parseSeed('12a')).toBeNull();
    expect(parseSeed('')).toBeNull();
    expect(parseSeed('007')).toBeNull();
  });
});
