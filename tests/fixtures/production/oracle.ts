// Task_21: hand-calculated values from docs/research/Task_21-produktion-kennzahlen.md,
// section 5. The tests check the implementation against these numbers, never
// against the implementation itself.

/** P-1: one shift with losses in all three factors. */
export const OEE_SHIFT = {
  totals: { plannedBusyMinutes: 480, productionMinutes: 450, produced: 12_150, good: 11_907 },
  capacityPerHour: 1800,
  availability: 0.9375,
  performance: 0.9,
  quality: 0.98,
  oee: 0.826875,
};

/** P-2: planned maintenance is taken out before: it does not lower the figure. */
export const OEE_MAINTENANCE = {
  totals: { plannedBusyMinutes: 420, productionMinutes: 420, produced: 12_600, good: 12_600 },
  capacityPerHour: 1800,
  oee: 1,
};

/** P-4: one hour without material, one hour with half the material, six full hours. */
export const OEE_MATERIAL = {
  capacityPerHour: 1800,
  plannedBusyMinutes: 480,
  productionMinutes: 390,
  produced: 11_700,
  availability: 0.8125,
  oee: 0.8125,
};

/** P-5: the figure of a period comes from sums, never from a mean of hourly figures. */
export const OEE_SUMS = {
  capacityPerHour: 1800,
  hours: [
    { plannedBusyMinutes: 60, productionMinutes: 60, produced: 1800, good: 1800 },
    { plannedBusyMinutes: 30, productionMinutes: 6, produced: 180, good: 90 },
  ],
  oee: 0.7,
  meanOfHours: 0.55,
};

/** W-1 to W-6: Weibull with shape 2, scale from the MTBF. */
export const WEAR = {
  mtbfHours: 160,
  scaleHours: 180.54066673528203,
  scaleSquared: 32_594.93234522017,
  probabilityNew: 3.0679145143097664e-5,
  probabilityAt160: 0.009799822361482025,
  operatingHours: 1600,
  expectedWithout: 25 * Math.PI,
  expectedEvery160: 2.5 * Math.PI,
  expectedEvery80: 1.25 * Math.PI,
  /** W-7: hourly steps allow one failure per hour: Σ p(a) over the hours. */
  hourlyWithout: 76.03147089620819,
  hourlyEvery160: 7.828342747720666,
};

/** S-1 to S-3: scrap from base rate, supplier and wear; stochastic rounding. */
export const SCRAP = {
  scrapRatePermille: 12,
  wearScrapPermille: 1000,
  supplierPermille: 1500,
  halfLifeRate: 0.027,
  newRateOwnSupplier: 0.012,
  newRateOtherSupplier: 0.018,
};

/** L-1: performance loss from wear. */
export const SPEED = { capacityPerHour: 1800, speedLossPermille: 100, halfLifeRate: 1710 };

/** M-1, M-2: whole-number material use, taken before. */
export const MATERIAL = {
  quantity: 45,
  per: 10_000,
  stock: 10,
  limit: 2222,
  useForLimit: 10,
};

/** R-1: repair time from the MTTR. */
export const REPAIR = { mttrHours: 4, atZero: 1, atHalf: 3 };
