import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  benchmarkYear,
  generateDayRequests,
  parseScenario,
  splitMix64,
  type MarketKnobs,
  type Scenario,
} from '@industryfour/core';

// Task_20: the parameters of the first scenario, tuned with the simple benchmark
// strategy (docs/research/Task_20-markt-nachfrage.md, section 4).

const parsed = parseScenario(
  JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ),
  'schraubenhersteller.json',
);
if (!parsed.ok) throw new Error(parsed.message);
// Only the launched product kinds are sold from the first day; a new one waits
// for its venture (Task_24, approved by the user, 18.12.2026).
const scenario: Scenario = {
  ...parsed.scenario,
  productKinds: parsed.scenario.productKinds.filter((kind) => kind.launched),
};
const knobs = scenario.market as MarketKnobs;

/** Markup of the benchmark strategy: price = unit cost · 1.25. */
const MARKUP_PERMILLE = 1250;
/** Bounds of the check value R (research section 4). */
const EXPECTED = { min: 1.0, max: 1.4 };
const PER_SEED = { min: 0.95, max: 1.45 };

const fixedCostsPerYearMinor =
  12 *
  (scenario.ceo.salaryMinor +
    scenario.staff.reduce(
      (sum, position) => sum + (position.kind === 'human' ? position.salaryMinor : 0),
      0,
    ) +
    scenario.bank.accountFeeMinor);

const offers = Object.fromEntries(
  scenario.productKinds.map((kind) => [
    kind.key,
    Math.round((kind.unitCostMinor * MARKUP_PERMILLE) / 1000),
  ]),
);

describe('tuning with the benchmark strategy (Task_20)', () => {
  it('neither fails surely nor gets rich surely in a year (expected values)', () => {
    const { ratio } = benchmarkYear({
      kinds: scenario.productKinds,
      knobs,
      markupPermille: MARKUP_PERMILLE,
      fixedCostsPerYearMinor,
    });
    expect(ratio).toBeGreaterThanOrEqual(EXPECTED.min);
    expect(ratio).toBeLessThanOrEqual(EXPECTED.max);
  });

  it('stays within the bounds with the drawn requests of five seeds', () => {
    const margin = new Map(
      scenario.productKinds.map((kind) => [
        kind.key,
        (offers[kind.key]! - kind.unitCostMinor) / kind.pricePer,
      ]),
    );
    for (const seed of [4711n, 1n, 2n, 3n, 4n]) {
      let total = 0;
      let messages = 0;
      for (let day = 0; day < 365; day++) {
        const { requests } = generateDayRequests({
          day,
          kinds: scenario.productKinds,
          customers: scenario.customers,
          offers,
          memories: {},
          knobs,
          random: splitMix64(seed * 1000n + BigInt(day)),
        });
        messages += requests.length;
        for (const request of requests) {
          total += request.quantity * margin.get(request.productKind)!;
        }
      }
      const ratio = total / fixedCostsPerYearMinor;
      expect(ratio, `seed ${seed}`).toBeGreaterThanOrEqual(PER_SEED.min);
      expect(ratio, `seed ${seed}`).toBeLessThanOrEqual(PER_SEED.max);
      // The wording costs a model call per message: well below the cap on average.
      expect(messages / 365).toBeLessThan(knobs.maxMessagesPerDay / 2);
    }
  });
});
