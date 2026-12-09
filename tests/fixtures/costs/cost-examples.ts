/**
 * Worked examples of docs/research/Task_11-kostenzaehlung-budgets.md, section 7.
 * Prices in dollar per million tokens as the provider publishes them; the
 * expected cost in micro dollars (µ) was computed by hand. The tests check the
 * implementation against these numbers, never the other way round.
 */
export interface CostExample {
  id: number;
  label: string;
  /** $/MTok as published (input, output, cache write 5 min, 1 h, cache read). */
  dollarsPerMTok: {
    input: string;
    output: string;
    write5m?: string;
    write1h?: string;
    read?: string;
  };
  tokens: { input: number; output: number; write5m?: number; write1h?: number; read?: number };
  expectedMicros: number;
}

export const COST_EXAMPLES: CostExample[] = [
  {
    id: 1,
    label: 'Opus 5.5, 1,000 in, 500 out',
    dollarsPerMTok: { input: '4', output: '20' },
    tokens: { input: 1000, output: 500 },
    expectedMicros: 14_000,
  },
  {
    id: 2,
    label: 'Sonnet 5.5, 12,345 in, 678 out',
    dollarsPerMTok: { input: '2', output: '10' },
    tokens: { input: 12_345, output: 678 },
    expectedMicros: 31_470,
  },
  {
    id: 3,
    label: 'Haiku 4.5, one token each',
    dollarsPerMTok: { input: '1', output: '5' },
    tokens: { input: 1, output: 1 },
    expectedMicros: 6,
  },
  {
    id: 4,
    label: 'a fraction of a micro is rounded up',
    dollarsPerMTok: { input: '0.10', output: '0.50' },
    tokens: { input: 7, output: 0 },
    expectedMicros: 1,
  },
  {
    id: 5,
    label: 'Opus 5.5 with cache reads and 5-minute cache writes',
    dollarsPerMTok: { input: '4', output: '20', write5m: '5', write1h: '8', read: '0.20' },
    tokens: { input: 100, output: 50, write5m: 2000, read: 10_000 },
    expectedMicros: 13_400,
  },
  {
    id: 6,
    label: 'Fable 5.2, a full context and a long answer',
    dollarsPerMTok: { input: '8', output: '40' },
    tokens: { input: 1_000_000, output: 128_000 },
    expectedMicros: 13_120_000,
  },
  {
    id: 8,
    label: 'the test model costs nothing',
    dollarsPerMTok: { input: '0', output: '0' },
    tokens: { input: 10, output: 5 },
    expectedMicros: 0,
  },
];

/** Example 7: a million calls of example 4 sum to exactly a million micros. */
export const SUM_OF_ROUNDED_CALLS = { calls: 1_000_000, eachMicros: 1, totalMicros: 1_000_000 };

/** Display (section 7). */
export const DISPLAY_EXAMPLES: {
  micros: number;
  decimals: 2 | 4;
  de: string;
  en: string;
}[] = [
  { micros: 14_000, decimals: 2, de: '0,01 $', en: '$0.01' },
  { micros: 5_000, decimals: 2, de: '0,01 $', en: '$0.01' },
  { micros: 4_999, decimals: 2, de: '< 0,01 $', en: '< $0.01' },
  { micros: 1_234_565_000, decimals: 2, de: '1.234,57 $', en: '$1,234.57' },
  { micros: 0, decimals: 2, de: '0,00 $', en: '$0.00' },
  { micros: 14_000, decimals: 4, de: '0,0140 $', en: '$0.0140' },
  { micros: 49, decimals: 4, de: '< 0,0001 $', en: '< $0.0001' },
  { micros: 50, decimals: 4, de: '0,0001 $', en: '$0.0001' },
];

/**
 * Periods (section 5): calendar month in the time zone of the company.
 * Europe/Berlin unless said otherwise.
 */
export const PERIOD_EXAMPLES: { at: string; timeZone: string; period: string }[] = [
  { at: '2026-03-31T21:59:59.999Z', timeZone: 'Europe/Berlin', period: '2026-03' },
  { at: '2026-03-31T22:00:00.000Z', timeZone: 'Europe/Berlin', period: '2026-04' },
  { at: '2026-12-31T22:59:59.999Z', timeZone: 'Europe/Berlin', period: '2026-12' },
  { at: '2026-12-31T23:00:00.000Z', timeZone: 'Europe/Berlin', period: '2027-01' },
  { at: '2026-03-29T00:59:59.000Z', timeZone: 'Europe/Berlin', period: '2026-03' },
  { at: '2026-03-29T01:00:00.000Z', timeZone: 'Europe/Berlin', period: '2026-03' },
  { at: '2026-10-31T22:59:59.999Z', timeZone: 'Europe/Berlin', period: '2026-10' },
  { at: '2026-10-31T23:00:00.000Z', timeZone: 'Europe/Berlin', period: '2026-11' },
  { at: '2026-04-30T23:59:59.999Z', timeZone: 'UTC', period: '2026-04' },
  { at: '2026-05-01T00:00:00.000Z', timeZone: 'UTC', period: '2026-05' },
];
