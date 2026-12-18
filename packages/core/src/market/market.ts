import { fnv1a64, splitMix64, type Random } from '../simulation/random.ts';

/**
 * The rules of the simulated market (Task_20, docs/research/Task_20-markt-nachfrage.md).
 * Pure functions: the rule set decides whether, how much and at what price a
 * customer asks or orders; the AI only words the mail. All numbers come from
 * the scenario, nothing is fixed here.
 */

/** A kind of product of the market (scenario `productKinds[]`). */
export interface MarketProductKind {
  key: string;
  /** Pieces a day at the reference price, normal awareness, without trend and season. */
  baseDemandPerDay: number;
  /** Price level of the market in cent per `pricePer` pieces. */
  referencePriceMinor: number;
  /** Pieces a price refers to (screws: 1000). */
  pricePer: number;
  /** Cost of `pricePer` pieces in cent (used by the benchmark strategy). */
  unitCostMinor: number;
  /** Price elasticity in ‰ (−1200: 1 % dearer gives 1.2 % less). */
  elasticityPermille: number;
  trendPermillePerYear: number;
  seasonAmplitudePermille: number;
  seasonPeakDay: number;
  /** Day-to-day fluctuation σ of the lognormal shock in ‰. */
  volatilityPermille: number;
}

/** A simulated customer (scenario `customers[]`). */
export interface MarketCustomer {
  key: string;
  /** Share of the market in ‰ (the shares of a scenario add up to 1000). */
  sizePermille: number;
  /** 1000: as price-conscious as the market; more: reacts more strongly to price. */
  priceSensitivityPermille: number;
  /** Days an inquiry waits for an answer before the customer gives up. */
  patienceDays: number;
  meanOrderQuantity: number;
}

/** The knobs of the market (scenario `market`); all of them are required with product kinds. */
export const MARKET_KNOBS = [
  'awarenessStartPermille',
  'awarenessBasePermille',
  'awarenessDecayPermillePerDay',
  'awarenessFloorPermille',
  'orderSharePermille',
  'maxMessagesPerDay',
  'quantitySpreadPermille',
  'quantityStep',
  'priceSpreadPermille',
  'memoryPenaltyPermille',
  'memoryRecoveryPermille',
  'memoryFloorPermille',
  'researchUncertaintyPermille',
  'researchTrendUncertaintyPermille',
  'researchPeriodDays',
] as const;
export type MarketKnob = (typeof MARKET_KNOBS)[number];
export type MarketKnobs = Record<MarketKnob, number>;

export interface AwarenessParams {
  startPermille: number;
  basePermille: number;
  decayPermillePerDay: number;
  floorPermille: number;
}

export interface MemoryParams {
  penaltyPermille: number;
  recoveryPermille: number;
  floorPermille: number;
}

/** Spending on advertising on a day and its effect on awareness (Task_23 feeds it). */
export interface MarketingCampaign {
  day: number;
  effectPermille: number;
}

export type RequestOutcome = 'answered' | 'expired';
export type CustomerRequestType = 'inquiry' | 'order' | 'complaint';
export const CUSTOMER_REQUEST_STATUSES = ['open', 'answered', 'expired'] as const;
export type CustomerRequestStatus = (typeof CUSTOMER_REQUEST_STATUSES)[number];

/** A message the rule set decided on: who, what, how much and at what price. */
export interface CustomerRequestDraft {
  customerKey: string;
  productKind: string;
  type: CustomerRequestType;
  quantity: number;
  /** The customer's idea of the price, cent per `pricePer` pieces. */
  priceMinor: number;
}

/** Upper bound of the rate of one Poisson draw (numerics, research section 6). */
const MAX_LAMBDA = 50;
const DAYS_PER_YEAR = 365;

export const awarenessOf = (knobs: MarketKnobs): AwarenessParams => ({
  startPermille: knobs.awarenessStartPermille,
  basePermille: knobs.awarenessBasePermille,
  decayPermillePerDay: knobs.awarenessDecayPermillePerDay,
  floorPermille: knobs.awarenessFloorPermille,
});

export const memoryParamsOf = (knobs: MarketKnobs): MemoryParams => ({
  penaltyPermille: knobs.memoryPenaltyPermille,
  recoveryPermille: knobs.memoryRecoveryPermille,
  floorPermille: knobs.memoryFloorPermille,
});

/** `(p / p_ref) ^ (ε · s)`: never more for a higher price while ε ≤ 0. */
export function priceFactor(
  priceRatio: number,
  elasticityPermille: number,
  sensitivityPermille = 1000,
): number {
  return Math.pow(priceRatio, (elasticityPermille / 1000) * (sensitivityPermille / 1000));
}

/** Linear trend, never below zero. */
export function trendFactor(day: number, trendPermillePerYear: number): number {
  return Math.max(0, 1 + ((trendPermillePerYear / 1000) * day) / DAYS_PER_YEAR);
}

/** Cosine season with its peak on `peakDay`; averages to 1 over 365 days. */
export function seasonFactor(day: number, amplitudePermille: number, peakDay: number): number {
  return 1 + (amplitudePermille / 1000) * Math.cos((2 * Math.PI * (day - peakDay)) / DAYS_PER_YEAR);
}

/**
 * Awareness on a day (Nerlove/Arrow, discrete): back to its base level with the
 * decay rate, plus decaying contributions of campaigns; within [0, 1].
 */
export function awarenessAt(
  day: number,
  params: Pick<AwarenessParams, 'startPermille' | 'basePermille' | 'decayPermillePerDay'>,
  campaigns: readonly MarketingCampaign[] = [],
): number {
  const keep = 1 - params.decayPermillePerDay / 1000;
  const base = params.basePermille / 1000;
  let value = base + (params.startPermille / 1000 - base) * Math.pow(keep, day);
  for (const campaign of campaigns) {
    if (campaign.day <= day) {
      value += (campaign.effectPermille / 1000) * Math.pow(keep, day - campaign.day);
    }
  }
  return Math.min(1, Math.max(0, value));
}

/** Effect of awareness on demand, 1 at the base level, the floor share at zero. */
export function awarenessFactor(
  awareness: number,
  params: Pick<AwarenessParams, 'basePermille' | 'floorPermille'>,
): number {
  const floor = params.floorPermille / 1000;
  const at = (value: number) => floor + (1 - floor) * value;
  return at(awareness) / at(params.basePermille / 1000);
}

export interface DemandInput {
  kind: MarketProductKind;
  day: number;
  /** Offer price of the company; null: none, the reference price counts. */
  priceMinor: number | null;
  awareness: number;
  awarenessParams: Pick<AwarenessParams, 'basePermille' | 'floorPermille'>;
  /** One customer; without: the whole market. */
  customer?: Pick<MarketCustomer, 'sizePermille' | 'priceSensitivityPermille'>;
  /** Memory of that customer (1: good service). */
  memory?: number;
}

/** Expected pieces a day (research section 2.2). */
export function expectedDemand(input: DemandInput): number {
  const { kind, day, customer } = input;
  const price = Math.max(1, input.priceMinor ?? kind.referencePriceMinor);
  const share = customer ? customer.sizePermille / 1000 : 1;
  return (
    kind.baseDemandPerDay *
    share *
    priceFactor(
      price / kind.referencePriceMinor,
      kind.elasticityPermille,
      customer?.priceSensitivityPermille,
    ) *
    trendFactor(day, kind.trendPermillePerYear) *
    seasonFactor(day, kind.seasonAmplitudePermille, kind.seasonPeakDay) *
    awarenessFactor(input.awareness, input.awarenessParams) *
    (input.memory ?? 1)
  );
}

/** One answered or expired inquiry changes the memory of its customer. */
export function memoryAfter(memory: number, outcome: RequestOutcome, params: MemoryParams): number {
  if (outcome === 'expired') {
    return Math.max(params.floorPermille / 1000, memory * (1 - params.penaltyPermille / 1000));
  }
  return Math.min(1, memory + (params.recoveryPermille / 1000) * (1 - memory));
}

/** Memory of a customer from its closed requests in order (start 1). */
export function memoryOf(outcomes: readonly RequestOutcome[], params: MemoryParams): number {
  return outcomes.reduce((memory, outcome) => memoryAfter(memory, outcome, params), 1);
}

/** Poisson count after Knuth (product of uniform numbers until below e^−λ). */
export function poissonDraw(lambda: number, random: Random): number {
  if (!(lambda > 0)) return 0;
  const limit = Math.exp(-Math.min(lambda, MAX_LAMBDA));
  let count = 0;
  let product = random.next();
  while (product > limit) {
    count += 1;
    product *= random.next();
  }
  return count;
}

/** Lognormal shock with mean 1 (Box-Muller); 1 without volatility (no draw). */
export function dailyShock(random: Random, volatilityPermille: number): number {
  if (volatilityPermille <= 0) return 1;
  const sigma = volatilityPermille / 1000;
  const u1 = 1 - random.next(); // (0, 1]: the logarithm stays finite
  const u2 = random.next();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.exp(sigma * z - (sigma * sigma) / 2);
}

/** Quantity around the mean within the spread, on the raster, at least one step. */
export function orderQuantity(
  mean: number,
  spreadPermille: number,
  step: number,
  u: number,
): number {
  const raw = mean * (1 + (spreadPermille / 1000) * (2 * u - 1));
  return Math.max(step, step * Math.round(raw / step));
}

/** An estimate within ± uncertainty (relative) around the truth, rounded. */
export function researchEstimate(truth: number, uncertaintyPermille: number, u: number): number {
  return Math.round(truth * (1 + (uncertaintyPermille / 1000) * (2 * u - 1)));
}

/** An estimate within ± an absolute uncertainty (for a trend near zero). */
export function researchAbsoluteEstimate(truth: number, uncertainty: number, u: number): number {
  return Math.round(truth + uncertainty * (2 * u - 1));
}

export interface DayRequestsInput {
  day: number;
  kinds: readonly MarketProductKind[];
  customers: readonly MarketCustomer[];
  /** Offer price of the company per product kind (cent per `pricePer`); missing: none. */
  offers: Readonly<Record<string, number>>;
  /** Memory per customer key; missing: 1. */
  memories: Readonly<Record<string, number>>;
  knobs: MarketKnobs;
  campaigns?: readonly MarketingCampaign[];
  random: Random;
}

/**
 * The messages of one company day (research section 2.6): a shock per product
 * kind, then per customer and kind a Poisson count, then type, quantity and
 * price of each message. Stable order; at most `maxMessagesPerDay` messages.
 */
export function generateDayRequests(input: DayRequestsInput): {
  requests: CustomerRequestDraft[];
  capped: number;
} {
  const { knobs, random } = input;
  const awarenessParams = awarenessOf(knobs);
  const awareness = awarenessAt(input.day, awarenessParams, input.campaigns);
  const shocks = input.kinds.map((kind) => dailyShock(random, kind.volatilityPermille));
  const requests: CustomerRequestDraft[] = [];
  for (const customer of input.customers) {
    input.kinds.forEach((kind, index) => {
      const offer = input.offers[kind.key];
      const demand = expectedDemand({
        kind,
        day: input.day,
        priceMinor: offer ?? null,
        awareness,
        awarenessParams,
        customer,
        memory: input.memories[customer.key] ?? 1,
      });
      const lambda = Math.min(MAX_LAMBDA, (demand * shocks[index]!) / customer.meanOrderQuantity);
      const count = poissonDraw(lambda, random);
      const price = offer ?? kind.referencePriceMinor;
      for (let n = 0; n < count; n++) {
        const type: CustomerRequestType =
          offer !== undefined && random.next() < knobs.orderSharePermille / 1000
            ? 'order'
            : 'inquiry';
        const quantity = orderQuantity(
          customer.meanOrderQuantity,
          knobs.quantitySpreadPermille,
          knobs.quantityStep,
          random.next(),
        );
        const priceMinor = Math.max(
          1,
          Math.round(price * (1 + (knobs.priceSpreadPermille / 1000) * (2 * random.next() - 1))),
        );
        requests.push({
          customerKey: customer.key,
          productKind: kind.key,
          type,
          quantity,
          priceMinor,
        });
      }
    });
  }
  const limit = Math.max(0, knobs.maxMessagesPerDay);
  return { requests: requests.slice(0, limit), capped: Math.max(0, requests.length - limit) };
}

export interface BenchmarkInput {
  kinds: readonly MarketProductKind[];
  knobs: MarketKnobs;
  /** Offer price = unit cost · markup (‰), per product kind. */
  markupPermille: number;
  /** Salaries and fixed fees of a year (cent). */
  fixedCostsPerYearMinor: number;
  days?: number;
}

/**
 * The simple benchmark strategy over a year (research section 4): offer at cost
 * times markup, answer every inquiry, no advertising. Returns the expected
 * contribution margin and the ratio R to the fixed costs.
 */
export function benchmarkYear(input: BenchmarkInput): {
  marginMinor: number;
  ratio: number;
} {
  const days = input.days ?? DAYS_PER_YEAR;
  const params = awarenessOf(input.knobs);
  let margin = 0;
  for (let day = 0; day < days; day++) {
    const awareness = awarenessAt(day, params);
    for (const kind of input.kinds) {
      const price = Math.round((kind.unitCostMinor * input.markupPermille) / 1000);
      const pieces = expectedDemand({
        kind,
        day,
        priceMinor: price,
        awareness,
        awarenessParams: params,
      });
      margin += (pieces * (price - kind.unitCostMinor)) / kind.pricePer;
    }
  }
  const marginMinor = Math.round(margin);
  return { marginMinor, ratio: marginMinor / input.fixedCostsPerYearMinor };
}

export interface MarketResearchInput {
  seed: bigint;
  /** Company day of the question. */
  day: number;
  kinds: readonly MarketProductKind[];
  customers: readonly Pick<MarketCustomer, 'sizePermille'>[];
  knobs: MarketKnobs;
  campaigns?: readonly MarketingCampaign[];
}

export interface MarketResearchReport {
  /** First day of the period the estimates hold for. */
  periodStartDay: number;
  periodDays: number;
  /** ± relative uncertainty of demand and price level (‰). */
  uncertaintyPermille: number;
  /** ± absolute uncertainty of the trend (‰ per year). */
  trendUncertaintyPermille: number;
  products: {
    key: string;
    /** Pieces a day at the price level of the market, all customers. */
    demandPerDay: number;
    /** Usual price of the market (cent per `pricePer`). */
    priceLevelMinor: number;
    pricePer: number;
    trendPermillePerYear: number;
  }[];
}

/**
 * Estimates of the market (research section 2.7), never the true parameters:
 * each lies within the uncertainty of the scenario around the truth. The random
 * number of an estimate comes from its own stream per period, product kind and
 * size, so asking again in a period gives the same answer and moves no other
 * random stream.
 */
export function marketResearch(input: MarketResearchInput): MarketResearchReport {
  const { knobs, day } = input;
  const periodDays = Math.max(1, knobs.researchPeriodDays);
  const period = Math.floor(day / periodDays);
  const u = (kind: string, size: string) =>
    splitMix64(input.seed ^ fnv1a64(`market_research:${period}:${kind}:${size}`)).next();
  const awarenessParams = awarenessOf(knobs);
  const awareness = awarenessAt(day, awarenessParams, input.campaigns);
  return {
    periodStartDay: period * periodDays,
    periodDays,
    uncertaintyPermille: knobs.researchUncertaintyPermille,
    trendUncertaintyPermille: knobs.researchTrendUncertaintyPermille,
    products: input.kinds.map((kind) => {
      const demand = input.customers.reduce(
        (sum, customer) =>
          sum +
          expectedDemand({
            kind,
            day,
            priceMinor: null,
            awareness,
            awarenessParams,
            customer: { sizePermille: customer.sizePermille, priceSensitivityPermille: 1000 },
          }),
        0,
      );
      return {
        key: kind.key,
        demandPerDay: researchEstimate(
          demand,
          knobs.researchUncertaintyPermille,
          u(kind.key, 'demand'),
        ),
        priceLevelMinor: researchEstimate(
          kind.referencePriceMinor,
          knobs.researchUncertaintyPermille,
          u(kind.key, 'price'),
        ),
        pricePer: kind.pricePer,
        trendPermillePerYear: researchAbsoluteEstimate(
          kind.trendPermillePerYear,
          knobs.researchTrendUncertaintyPermille,
          u(kind.key, 'trend'),
        ),
      };
    }),
  };
}
