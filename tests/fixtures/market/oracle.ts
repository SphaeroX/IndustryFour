// Task_20: hand-calculated examples of docs/research/Task_20-markt-nachfrage.md, section 3.
// The tests check the market rules against these numbers, not against the implementation.

/** M-1 / M-2: isoelastic demand, B = 40 000 pieces/day, elasticity −1.2. */
export const PRICE = {
  base: 40_000,
  elasticityPermille: -1200,
  referencePriceMinor: 4500,
  dearer: { priceMinor: 4950, demand: 35_677.04 },
  cheaper: { priceMinor: 4050, demand: 45_390.92 },
};

/** M-3: linear trend. */
export const TREND = { trendPermillePerYear: 50, day: 73, factor: 1.01 };

/** M-4: seasonal cosine with its peak on day 120. */
export const SEASON = {
  amplitudePermille: 100,
  peakDay: 120,
  atPeak: 1.1,
  day: 193,
  atDay: 1.0309017,
};

/** M-5 to M-7: awareness without advertising and its factor on demand. */
export const AWARENESS = {
  params: { startPermille: 200, basePermille: 500, decayPermillePerDay: 100, floorPermille: 50 },
  day: 10,
  awareness: 0.3953965,
  factor: 0.8107174,
  factorAtZero: 0.0952381,
};

/** M-8: M-1 times M-3 times M-6. */
export const COMBINED = { demand: 29_213.23 };

/** M-9: one customer with 400 ‰ of the market and a price sensitivity of 1500 ‰. */
export const CUSTOMER = {
  sizePermille: 400,
  priceSensitivityPermille: 1500,
  demand: 13_477.62,
};

/** M-10: memory after expired, expired, answered. */
export const MEMORY = {
  params: { penaltyPermille: 300, recoveryPermille: 200, floorPermille: 200 },
  steps: [0.7, 0.49, 0.592],
};

/** M-11: Knuth's Poisson draw. */
export const POISSON = { lambda: 1, draws: [0.5, 0.5], count: 1 };

/** M-12: an estimate of the market research. */
export const ESTIMATE = { truth: 1000, uncertaintyPermille: 200, u: 0.75, estimate: 1100 };

/** M-13: a quantity on the order raster. */
export const QUANTITY = { mean: 20_000, spreadPermille: 500, step: 500, u: 0.9, quantity: 28_000 };
