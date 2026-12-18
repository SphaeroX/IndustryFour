import { describe, expect, it } from 'vitest';
import {
  awarenessAt,
  billOfMaterialsRows,
  campaignEffectPermille,
  expandCampaign,
  unitCosts,
} from '@industryfour/core';

// Task_24: the costs per price unit are the system's, never the model's. The
// oracle is a calculation by hand (per 1,000 pieces, whole cent per row).

const BOM = {
  per: 1000,
  items: [
    // 5 kg wire per 1,000 pieces at 1.80 €/kg: 5 · 180 = 900 ct
    { article: 'draht-2mm', quantity: { value: 5, unit: 'kg' }, unitPrice: { amountMinor: 180 } },
    // 1 box per 1,000 pieces at 0.45 €: 45 ct
    {
      article: 'verpackung-1000',
      quantity: { value: 1, unit: 'Stk.' },
      unitPrice: { amountMinor: 45 },
    },
  ],
};
const ROUTING = {
  steps: [
    // 2 s a piece at 48 €/h: 2 · 4,800 / 3,600 · 1,000 = 2,666.67 → 2,667 ct
    { step: 1, operation: 'Kopf pressen', machine: 'presse-1', cycleTime: { value: 2, unit: 's' } },
    // 2.4 s a piece at 42 €/h (own rate): 2.4 · 4,200 / 3,600 · 1,000 = 2,800 ct
    {
      step: 2,
      operation: 'Gewinde rollen',
      machine: 'rollmaschine-2',
      cycleTime: { value: 0.04, unit: 'min' },
    },
  ],
};
const RATES = {
  overheadPermille: 150,
  machineRateMinor: 4800,
  machineRates: { 'rollmaschine-2': 4200 },
};

describe('costs per price unit', () => {
  it('match the calculation by hand, row by row', () => {
    const costs = unitCosts({ pricePer: 1000, bom: BOM, routing: ROUTING, rates: RATES });
    expect(costs.rows).toEqual([
      { item: 'draht-2mm', kind: 'material', amountMinor: 900 },
      { item: 'verpackung-1000', kind: 'material', amountMinor: 45 },
      { item: '1 Kopf pressen (presse-1)', kind: 'machine', amountMinor: 2667 },
      { item: '2 Gewinde rollen (rollmaschine-2)', kind: 'machine', amountMinor: 2800 },
      // 15 % of 900 + 45 + 2,667 + 2,800 = 6,412 → 961.8 → 962 ct
      { item: 'Gemeinkosten 15 %', kind: 'overhead', amountMinor: 962 },
    ]);
    expect(costs.totalMinor).toBe(7374);
  });

  it('scales quantities given per another number of pieces', () => {
    const costs = unitCosts({
      pricePer: 1000,
      bom: { per: 10000, items: [BOM.items[0]!] },
      routing: { steps: [] },
      rates: { ...RATES, overheadPermille: 0 },
    });
    // 5 kg per 10,000 pieces: 90 ct per 1,000
    expect(costs.rows).toEqual([{ item: 'draht-2mm', kind: 'material', amountMinor: 90 }]);
    expect(costs.totalMinor).toBe(90);
  });

  it('writes a bill of materials in whole numbers for the factory', () => {
    expect(
      billOfMaterialsRows({
        per: 1000,
        items: [
          { article: 'draht-2mm', quantity: { value: 4.5, unit: 'kg' } },
          { article: 'verpackung-1000', quantity: { value: 1, unit: 'Stk.' } },
        ],
      }),
    ).toEqual([
      { item: 'draht-2mm', quantity: 45, per: 10000 },
      { item: 'verpackung-1000', quantity: 1, per: 1000 },
    ]);
  });
});

describe('effect of a campaign', () => {
  it('turns the budget into awareness by the knob of the market, spread over its days', () => {
    // 50 ‰ per 1,000 €: 5,000 € give 250 ‰
    expect(campaignEffectPermille(500_000, 50)).toBe(250);
    expect(campaignEffectPermille(99_999, 1)).toBe(0);
    const days = expandCampaign({ startDay: 10, days: 3, effectPermille: 250 });
    expect(days).toEqual([
      { day: 10, effectPermille: 84 },
      { day: 11, effectPermille: 83 },
      { day: 12, effectPermille: 83 },
    ]);
    const params = { startPermille: 300, basePermille: 500, decayPermillePerDay: 20 };
    expect(awarenessAt(12, params, days)).toBeGreaterThan(awarenessAt(12, params));
    expect(awarenessAt(9, params, days)).toBe(awarenessAt(9, params));
  });
});
