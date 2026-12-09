import type { CostCurrency, ModelPriceRates } from './costs.ts';

/**
 * Start values of the price list (Task_11): data, not logic. Taken from the
 * provider's pricing page on 09.12.2026 (docs/research/Task_11-kostenzaehlung-
 * budgets.md, section 3.1). A company overrides them with entries of its own,
 * valid from a point in time; the user is to check them.
 *
 * No start value for local models (no price per call) and for Haiku 5.5
 * (two price levels by input length, which version 1 does not model).
 */
export interface DefaultModelPrice extends ModelPriceRates {
  connector: 'claude' | 'test';
  model: string;
  currency: CostCurrency;
  /** Day the value was last checked against the provider (YYYY-MM-DD). */
  checkedOn: string;
  note: string;
}

const NOTE = 'Stand der Dokumentation vom 09.12.2026, vom Nutzer zu prüfen';
const CHECKED_ON = '2026-12-09';

/** Published prices per model. */
const PUBLISHED: [
  model: string,
  input: number,
  output: number,
  write5m: number,
  write1h: number,
  read: number,
][] = [
  // Prices in micro dollars per million tokens (= $/MTok × 1,000,000).
  ['claude-fable-5-2', 8_000_000, 40_000_000, 10_000_000, 16_000_000, 200_000],
  ['claude-opus-5-5', 4_000_000, 20_000_000, 5_000_000, 8_000_000, 200_000],
  ['claude-opus-5', 5_000_000, 25_000_000, 6_250_000, 10_000_000, 500_000],
  ['claude-opus-4-8', 5_000_000, 25_000_000, 6_250_000, 10_000_000, 500_000],
  ['claude-sonnet-5-5', 2_000_000, 10_000_000, 2_500_000, 4_000_000, 100_000],
  ['claude-sonnet-5', 2_000_000, 10_000_000, 2_500_000, 4_000_000, 200_000],
  ['claude-sonnet-4-6', 3_000_000, 15_000_000, 3_750_000, 6_000_000, 300_000],
  ['claude-haiku-4-5', 1_000_000, 5_000_000, 1_250_000, 2_000_000, 100_000],
];

export const DEFAULT_MODEL_PRICES: readonly DefaultModelPrice[] = [
  ...PUBLISHED.map(([model, input, output, write5m, write1h, read]): DefaultModelPrice => ({
    connector: 'claude',
    model,
    currency: 'USD',
    inputMicrosPerMTok: input,
    outputMicrosPerMTok: output,
    cacheWrite5mMicrosPerMTok: write5m,
    cacheWrite1hMicrosPerMTok: write1h,
    cacheReadMicrosPerMTok: read,
    checkedOn: CHECKED_ON,
    note: NOTE,
  })),
  {
    // The test model costs nothing; tests that need a price set one for the company.
    connector: 'test',
    model: 'test',
    currency: 'USD',
    inputMicrosPerMTok: 0,
    outputMicrosPerMTok: 0,
    cacheWrite5mMicrosPerMTok: 0,
    cacheWrite1hMicrosPerMTok: 0,
    cacheReadMicrosPerMTok: 0,
    checkedOn: CHECKED_ON,
    note: NOTE,
  },
];

/** The start value for a model, if any. */
export function defaultPriceOf(connector: string, model: string): DefaultModelPrice | undefined {
  return DEFAULT_MODEL_PRICES.find(
    (price) => price.connector === connector && price.model === model,
  );
}
