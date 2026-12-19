import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { leadTimeCover, parseScenario, reorderQuantity, ruleReorder } from '@industryfour/core';
import { SCENARIOS_DIR } from '../../../apps/server/src/simulation/simulation-service.ts';

// The rule firm reorders on its stock position (stock plus open orders) and
// keeps enough in hand to cover the lead time at full factory load. Before,
// it ordered only below the minimum and never with an order open: one
// delivery lasted about two days, then the factory stood without wire.

const parsed = parseScenario(
  JSON.parse(readFileSync(join(SCENARIOS_DIR, 'schraubenhersteller.json'), 'utf8')),
  'schraubenhersteller.json',
);
if (!parsed.ok) throw new Error('scenario does not parse');
const scenario = parsed.scenario;

describe('the reorder rule of the rule firm', () => {
  it('covers the lead time at full load of all machines', () => {
    // 5,100 pieces/h × 16 h × 80 kg per 10,000 pieces = 652.8 kg a day, 5 days.
    expect(leadTimeCover(scenario, 'draht-2mm', 5)).toBe(3264);
  });

  it('orders nothing while stock and open orders cover minimum and lead time', () => {
    expect(ruleReorder({ quantity: 3000, onOrder: 900, minQuantity: 600, cover: 3264 })).toBe(null);
  });

  it('fills up to twice the minimum plus the cover, at least the minimum', () => {
    expect(ruleReorder({ quantity: 1000, onOrder: 500, minQuantity: 600, cover: 3264 })).toBe(2964);
    expect(ruleReorder({ quantity: 3800, onOrder: 0, minQuantity: 600, cover: 3264 })).toBe(664);
  });

  it('gives the old quantity without cover and without open orders', () => {
    for (const quantity of [0, 39, 590]) {
      const min = quantity === 39 ? 40 : 600;
      expect(ruleReorder({ quantity, onOrder: 0, minQuantity: min, cover: 0 })).toBe(
        reorderQuantity(quantity, min),
      );
    }
  });

  it('never runs dry over a year at full load and five days lead time', () => {
    const minQuantity = 600;
    const leadTime = 5;
    const use = 653;
    const cover = leadTimeCover(scenario, 'draht-2mm', leadTime);
    // Start covered (minimum plus lead-time cover); the old rule ran dry from here.
    let stock = minQuantity + cover;
    const arrivals = new Map<number, number>();
    let lowest = stock;
    for (let day = 0; day < 365; day += 1) {
      stock += arrivals.get(day) ?? 0;
      arrivals.delete(day);
      stock = Math.max(0, stock - use);
      lowest = Math.min(lowest, stock);
      const onOrder = [...arrivals.values()].reduce((sum, q) => sum + q, 0);
      const order = ruleReorder({ quantity: stock, onOrder, minQuantity, cover });
      if (order !== null) arrivals.set(day + leadTime, (arrivals.get(day + leadTime) ?? 0) + order);
    }
    expect(lowest).toBeGreaterThan(0);
  });
});
