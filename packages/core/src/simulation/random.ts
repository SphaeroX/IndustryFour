/**
 * Random numbers of the simulated outside world (Task_17,
 * docs/research/Task_17-simulationsuhr-wiederholbarkeit.md, section 5).
 * SplitMix64 (Steele, Lea, Flood 2014) on BigInt, and counter-based streams:
 * the stream of a subsystem in a tick is a pure function of (seed, subsystem,
 * tick). Nothing is stored, extra draws never move another stream.
 */

const MASK_64 = (1n << 64n) - 1n;
const GOLDEN_GAMMA = 0x9e3779b97f4a7c15n;
const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const TWO_POW_53 = 2 ** 53;

/** The subsystems of the outside world, each with its own stream. */
export const SIMULATION_SUBSYSTEMS = [
  'bank',
  'market',
  'suppliers',
  'production',
  'sales',
] as const;
export type SimulationSubsystem = (typeof SIMULATION_SUBSYSTEMS)[number];

export interface Random {
  /** Next 64-bit output. */
  nextBigInt(): bigint;
  /** Float in [0, 1) from the upper 53 bits. */
  next(): number;
  /** Integer in [min, max] (both included). */
  int(min: number, max: number): number;
}

export function splitMix64(seed: bigint): Random {
  let state = seed & MASK_64;
  const nextBigInt = () => {
    state = (state + GOLDEN_GAMMA) & MASK_64;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK_64;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK_64;
    return z ^ (z >> 31n);
  };
  const next = () => Number(nextBigInt() >> 11n) / TWO_POW_53;
  return {
    nextBigInt,
    next,
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
        throw new RangeError(`Invalid range ${min}..${max}`);
      }
      return min + Math.floor(next() * (max - min + 1));
    },
  };
}

/** FNV-1a, 64 bit, over the UTF-8 bytes of the text (IETF draft-eastlake-fnv). */
export function fnv1a64(text: string): bigint {
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash;
}

/** The stream of one subsystem in one tick: seed xor FNV-1a("<subsystem>:<tick>"). */
export function streamFor(seed: bigint, subsystem: SimulationSubsystem, tick: number): Random {
  return splitMix64(seed ^ fnv1a64(`${subsystem}:${tick}`));
}

/** A seed as decimal text (no sign, no leading zero), 0 to 2^64 - 1; null otherwise. */
export function parseSeed(text: string): bigint | null {
  if (!/^(0|[1-9][0-9]{0,19})$/.test(text)) return null;
  const value = BigInt(text);
  return value <= MASK_64 ? value : null;
}
