import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MARKET_KNOBS, parseScenario } from '@industryfour/core';

// Task_20: the market part of the scenario format.

const SCREWS = JSON.parse(
  readFileSync(
    new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
    'utf8',
  ),
) as Record<string, unknown>;

const clone = () => structuredClone(SCREWS);

function problem(raw: unknown): string {
  const result = parseScenario(raw, 'probe.json');
  if (result.ok) throw new Error('expected a problem');
  return result.message;
}

describe('market in the scenario (Task_20)', () => {
  it('reads product kinds, customers, the sales address and market events of the screws', () => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    const { scenario } = result;
    expect(scenario.productKinds.length).toBeGreaterThanOrEqual(2);
    expect(scenario.customers.reduce((sum, c) => sum + c.sizePermille, 0)).toBe(1000);
    expect(scenario.sales?.categories.map((category) => category.request).sort()).toEqual([
      'complaint',
      'inquiry',
      'order',
    ]);
    expect(scenario.marketEvents.some((event) => event.kind === 'injection')).toBe(true);
    for (const knob of MARKET_KNOBS) expect(Number.isInteger(scenario.market[knob])).toBe(true);
  });

  it('demands every knob of the market once there are product kinds', () => {
    const missing = clone();
    delete (missing.market as Record<string, unknown>).maxMessagesPerDay;
    expect(problem(missing)).toBe(
      'probe.json: "market.maxMessagesPerDay" is needed when there are product kinds',
    );
  });

  it('names the place of a mistake in product kinds and customers', () => {
    const elastic = clone();
    (elastic.productKinds as Record<string, unknown>[])[0]!.elasticityPermille = 300;
    expect(problem(elastic)).toMatch(/^probe\.json: "productKinds\[0\]\.elasticityPermille" /);

    const shares = clone();
    (shares.customers as Record<string, unknown>[])[0]!.sizePermille = 1;
    expect(problem(shares)).toBe(
      'probe.json: "customers" sizes must add up to 1000 ‰ (now ' +
        `${(SCREWS.customers as { sizePermille: number }[]).reduce((s, c) => s + c.sizePermille, 0) - (SCREWS.customers as { sizePermille: number }[])[0]!.sizePermille + 1})`,
    );

    const unknownCustomer = clone();
    (unknownCustomer.marketEvents as Record<string, unknown>[])[0]!.customer = 'niemand';
    expect(problem(unknownCustomer)).toMatch(/^probe\.json: "marketEvents\[0\]\.customer" /);
  });

  it('needs a sales address with categories for inquiries and orders', () => {
    const none = clone();
    delete none.sales;
    expect(problem(none)).toBe('probe.json: "sales" is needed when there are product kinds');

    const noOrder = clone();
    const sales = noOrder.sales as { categories: { request: string }[] };
    sales.categories = sales.categories.filter((category) => category.request !== 'order');
    expect(problem(noOrder)).toBe('probe.json: "sales.categories" needs a category for order');
  });
});
