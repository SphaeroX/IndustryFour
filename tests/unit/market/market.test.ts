import { describe, expect, it } from 'vitest';
import {
  awarenessAt,
  awarenessFactor,
  expectedDemand,
  generateDayRequests,
  marketResearch,
  memoryAfter,
  memoryOf,
  orderQuantity,
  poissonDraw,
  priceFactor,
  researchEstimate,
  seasonFactor,
  splitMix64,
  trendFactor,
  type MarketKnobs,
  type MarketProductKind,
  type Random,
} from '@industryfour/core';
import {
  AWARENESS,
  COMBINED,
  CUSTOMER,
  ESTIMATE,
  MEMORY,
  POISSON,
  PRICE,
  QUANTITY,
  SEASON,
  TREND,
} from '../../fixtures/market/oracle.ts';

// Task_20: the rules of the market without a database (docs/research/Task_20-markt-nachfrage.md).

/** A random stream that returns the given numbers in order. */
function scripted(values: number[]): Random {
  let index = 0;
  const next = () => {
    if (index >= values.length) throw new Error('script exhausted');
    return values[index++]!;
  };
  return { next, nextBigInt: () => 0n, int: (min) => min };
}

const NEUTRAL_KIND: MarketProductKind = {
  key: 'normschrauben',
  baseDemandPerDay: PRICE.base,
  referencePriceMinor: PRICE.referencePriceMinor,
  pricePer: 1000,
  unitCostMinor: 3600,
  elasticityPermille: PRICE.elasticityPermille,
  trendPermillePerYear: 0,
  seasonAmplitudePermille: 0,
  seasonPeakDay: 0,
  volatilityPermille: 0,
};

const KNOBS: MarketKnobs = {
  awarenessStartPermille: 500,
  awarenessBasePermille: 500,
  awarenessDecayPermillePerDay: 20,
  awarenessFloorPermille: 50,
  orderSharePermille: 400,
  maxMessagesPerDay: 12,
  quantitySpreadPermille: 500,
  quantityStep: 500,
  priceSpreadPermille: 100,
  memoryPenaltyPermille: 300,
  memoryRecoveryPermille: 200,
  memoryFloorPermille: 200,
  researchUncertaintyPermille: 200,
  researchTrendUncertaintyPermille: 30,
  researchPeriodDays: 30,
};

const CUSTOMERS = [
  {
    key: 'gross',
    sizePermille: 600,
    priceSensitivityPermille: 800,
    patienceDays: 3,
    meanOrderQuantity: 10_000,
  },
  {
    key: 'klein',
    sizePermille: 400,
    priceSensitivityPermille: 1400,
    patienceDays: 5,
    meanOrderQuantity: 4_000,
  },
];

describe('demand from price, trend, season and awareness (oracle M-1 to M-9)', () => {
  it('follows the isoelastic price rule', () => {
    const dearer = PRICE.base * priceFactor(PRICE.dearer.priceMinor / 4500, -1200);
    const cheaper = PRICE.base * priceFactor(PRICE.cheaper.priceMinor / 4500, -1200);
    expect(dearer).toBeCloseTo(PRICE.dearer.demand, 2);
    expect(cheaper).toBeCloseTo(PRICE.cheaper.demand, 2);
  });

  it('computes trend and season', () => {
    expect(trendFactor(TREND.day, TREND.trendPermillePerYear)).toBeCloseTo(TREND.factor, 10);
    expect(trendFactor(10_000, -1000)).toBe(0);
    expect(seasonFactor(SEASON.peakDay, SEASON.amplitudePermille, SEASON.peakDay)).toBeCloseTo(
      SEASON.atPeak,
      10,
    );
    expect(seasonFactor(SEASON.day, SEASON.amplitudePermille, SEASON.peakDay)).toBeCloseTo(
      SEASON.atDay,
      6,
    );
  });

  it('averages the season away over a whole year', () => {
    let sum = 0;
    for (let day = 0; day < 365; day++) sum += seasonFactor(day, 300, 77);
    expect(sum / 365).toBeCloseTo(1, 10);
  });

  it('lets awareness return to its base level and turns it into a factor', () => {
    const awareness = awarenessAt(AWARENESS.day, AWARENESS.params);
    expect(awareness).toBeCloseTo(AWARENESS.awareness, 6);
    expect(awarenessFactor(awareness, AWARENESS.params)).toBeCloseTo(AWARENESS.factor, 6);
    expect(awarenessFactor(0, AWARENESS.params)).toBeCloseTo(AWARENESS.factorAtZero, 6);
    expect(awarenessFactor(0.5, AWARENESS.params)).toBe(1);
    // A campaign adds a decaying contribution; awareness never leaves [0, 1].
    const campaign = [{ day: 5, effectPermille: 300 }];
    expect(awarenessAt(5, AWARENESS.params, campaign)).toBeGreaterThan(
      awarenessAt(5, AWARENESS.params),
    );
    expect(awarenessAt(6, AWARENESS.params, [{ day: 5, effectPermille: 5000 }])).toBe(1);
  });

  it('multiplies all factors (M-8) and splits demand by customer (M-9)', () => {
    const kind = { ...NEUTRAL_KIND, trendPermillePerYear: TREND.trendPermillePerYear };
    const combined = expectedDemand({
      kind,
      day: TREND.day,
      priceMinor: PRICE.dearer.priceMinor,
      awareness: awarenessAt(AWARENESS.day, AWARENESS.params),
      awarenessParams: AWARENESS.params,
    });
    expect(combined).toBeCloseTo(COMBINED.demand, 1);
    const customer = expectedDemand({
      kind: NEUTRAL_KIND,
      day: 0,
      priceMinor: PRICE.dearer.priceMinor,
      awareness: AWARENESS.params.basePermille / 1000,
      awarenessParams: AWARENESS.params,
      customer: { ...CUSTOMERS[0]!, ...CUSTOMER },
    });
    expect(customer).toBeCloseTo(CUSTOMER.demand, 1);
  });

  it('takes the reference price when the company has no offer', () => {
    const at = (priceMinor: number | null) =>
      expectedDemand({
        kind: NEUTRAL_KIND,
        day: 0,
        priceMinor,
        awareness: 0.5,
        awarenessParams: AWARENESS.params,
      });
    expect(at(null)).toBe(at(PRICE.referencePriceMinor));
  });
});

describe('properties that hold for every parameter choice', () => {
  const kinds = [-3000, -1200, -500, 0].map((elasticityPermille) => ({
    ...NEUTRAL_KIND,
    elasticityPermille,
  }));

  it('never gives more demand for a higher price', () => {
    for (const kind of kinds) {
      for (const customer of CUSTOMERS) {
        let before = Infinity;
        for (let priceMinor = 1; priceMinor <= 20_000; priceMinor += 499) {
          const demand = expectedDemand({
            kind,
            day: 40,
            priceMinor,
            awareness: 0.4,
            awarenessParams: AWARENESS.params,
            customer,
          });
          expect(demand).toBeLessThanOrEqual(before);
          before = demand;
        }
      }
    }
  });

  it('never gives less demand for more awareness, and very little without any', () => {
    let before = -Infinity;
    for (let step = 0; step <= 20; step++) {
      const demand = expectedDemand({
        kind: NEUTRAL_KIND,
        day: 0,
        priceMinor: null,
        awareness: step / 20,
        awarenessParams: AWARENESS.params,
      });
      expect(demand).toBeGreaterThanOrEqual(before);
      before = demand;
    }
    const none = expectedDemand({
      kind: NEUTRAL_KIND,
      day: 0,
      priceMinor: null,
      awareness: 0,
      awarenessParams: AWARENESS.params,
    });
    expect(none / PRICE.base).toBeLessThan(0.1);
  });
});

describe('customer memory (M-10)', () => {
  it('falls with expired inquiries and recovers with answered ones', () => {
    let memory = 1;
    const outcomes = ['expired', 'expired', 'answered'] as const;
    outcomes.forEach((outcome, index) => {
      memory = memoryAfter(memory, outcome, MEMORY.params);
      expect(memory).toBeCloseTo(MEMORY.steps[index]!, 10);
    });
    expect(memoryOf([...outcomes], MEMORY.params)).toBeCloseTo(0.592, 10);
    expect(memoryOf(Array(20).fill('expired'), MEMORY.params)).toBe(0.2);
  });
});

describe('drawing single messages (M-11, M-13)', () => {
  it('draws a Poisson count after Knuth', () => {
    expect(poissonDraw(POISSON.lambda, scripted(POISSON.draws))).toBe(POISSON.count);
    expect(poissonDraw(0, scripted([]))).toBe(0);
  });

  it('puts a quantity on the raster around the mean', () => {
    const { mean, spreadPermille, step, u, quantity } = QUANTITY;
    expect(orderQuantity(mean, spreadPermille, step, u)).toBe(quantity);
    expect(orderQuantity(100, 500, 500, 0)).toBe(500);
  });

  it('gives the same requests for the same seed and different ones for another', () => {
    const day = (seed: bigint) =>
      generateDayRequests({
        day: 12,
        kinds: [NEUTRAL_KIND],
        customers: CUSTOMERS,
        offers: { normschrauben: 4500 },
        memories: {},
        knobs: KNOBS,
        random: splitMix64(seed),
      });
    expect(day(4711n)).toEqual(day(4711n));
    expect(day(4711n)).not.toEqual(day(4712n));
  });

  it('only asks without an offer, caps the messages of a day and keeps the expected volume', () => {
    let units = 0;
    let days = 0;
    for (let seed = 1n; seed <= 400n; seed++) {
      const result = generateDayRequests({
        day: 0,
        kinds: [NEUTRAL_KIND],
        customers: CUSTOMERS,
        offers: {},
        memories: {},
        knobs: { ...KNOBS, maxMessagesPerDay: 100 },
        random: splitMix64(seed),
      });
      for (const request of result.requests) {
        expect(request.type).toBe('inquiry');
        expect(request.priceMinor).toBeGreaterThanOrEqual(4050);
        expect(request.priceMinor).toBeLessThanOrEqual(4950);
        units += request.quantity;
      }
      days++;
    }
    // E[N]·E[q] = D̄: 40 000 pieces a day; 400 days keep the mean within a few percent.
    expect(units / days / PRICE.base).toBeGreaterThan(0.93);
    expect(units / days / PRICE.base).toBeLessThan(1.07);

    const capped = generateDayRequests({
      day: 0,
      kinds: [{ ...NEUTRAL_KIND, baseDemandPerDay: 400_000 }],
      customers: CUSTOMERS,
      offers: { normschrauben: 4500 },
      memories: {},
      knobs: { ...KNOBS, maxMessagesPerDay: 3 },
      random: splitMix64(7n),
    });
    expect(capped.requests).toHaveLength(3);
    expect(capped.capped).toBeGreaterThan(0);
  });

  it('lets a customer with a poor memory ask less often', () => {
    const count = (memory: number) => {
      let total = 0;
      for (let seed = 1n; seed <= 200n; seed++) {
        total += generateDayRequests({
          day: 0,
          kinds: [NEUTRAL_KIND],
          customers: CUSTOMERS,
          offers: {},
          memories: { gross: memory, klein: memory },
          knobs: { ...KNOBS, maxMessagesPerDay: 100 },
          random: splitMix64(seed),
        }).requests.length;
      }
      return total;
    };
    expect(count(0.3)).toBeLessThan(count(1) * 0.5);
  });
});

describe('market research sees estimates (M-12)', () => {
  it('stays within the uncertainty around the truth', () => {
    expect(researchEstimate(ESTIMATE.truth, ESTIMATE.uncertaintyPermille, ESTIMATE.u)).toBe(
      ESTIMATE.estimate,
    );
    for (let u = 0; u < 1; u += 0.01) {
      const estimate = researchEstimate(ESTIMATE.truth, ESTIMATE.uncertaintyPermille, u);
      expect(estimate).toBeGreaterThanOrEqual(800);
      expect(estimate).toBeLessThanOrEqual(1200);
    }
  });
});

describe('the research tool of the market (M-12, section 2.7)', () => {
  const research = (seed: bigint, day: number) =>
    marketResearch({ seed, day, kinds: [NEUTRAL_KIND], customers: CUSTOMERS, knobs: KNOBS });

  it('gives estimates within ± U around the truth and names the uncertainty', () => {
    for (let seed = 1n; seed <= 50n; seed++) {
      const report = research(seed, 10);
      const truth = CUSTOMERS.reduce(
        (sum, customer) =>
          sum +
          expectedDemand({
            kind: NEUTRAL_KIND,
            day: 10,
            priceMinor: null,
            awareness: awarenessAt(10, {
              startPermille: KNOBS.awarenessStartPermille,
              basePermille: KNOBS.awarenessBasePermille,
              decayPermillePerDay: KNOBS.awarenessDecayPermillePerDay,
            }),
            awarenessParams: {
              basePermille: KNOBS.awarenessBasePermille,
              floorPermille: KNOBS.awarenessFloorPermille,
            },
            customer: { ...customer, priceSensitivityPermille: 1000 },
          }),
        0,
      );
      const product = report.products[0]!;
      const u = KNOBS.researchUncertaintyPermille / 1000;
      expect(report.uncertaintyPermille).toBe(KNOBS.researchUncertaintyPermille);
      expect(product.demandPerDay).toBeGreaterThanOrEqual(Math.floor(truth * (1 - u)));
      expect(product.demandPerDay).toBeLessThanOrEqual(Math.ceil(truth * (1 + u)));
      expect(product.priceLevelMinor).toBeGreaterThanOrEqual(
        Math.floor(NEUTRAL_KIND.referencePriceMinor * (1 - u)),
      );
      expect(product.priceLevelMinor).toBeLessThanOrEqual(
        Math.ceil(NEUTRAL_KIND.referencePriceMinor * (1 + u)),
      );
      expect(
        Math.abs(product.trendPermillePerYear - NEUTRAL_KIND.trendPermillePerYear),
      ).toBeLessThanOrEqual(KNOBS.researchTrendUncertaintyPermille);
    }
  });

  it('is the same within a period and for the same seed, and changes with the next period', () => {
    const first = research(4711n, 3).products[0]!;
    expect(research(4711n, 3).products[0]).toEqual(first);
    // Same period: the price level and the trend estimate do not move.
    const later = research(4711n, 25).products[0]!;
    expect(later.priceLevelMinor).toBe(first.priceLevelMinor);
    expect(later.trendPermillePerYear).toBe(first.trendPermillePerYear);
    const periods = new Set<number>();
    for (let day = 0; day < 30 * 20; day += 30)
      periods.add(research(4711n, day).products[0]!.priceLevelMinor);
    expect(periods.size).toBeGreaterThan(1);
  });
});
