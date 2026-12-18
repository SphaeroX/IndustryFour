import type { MarketingCampaign } from '../market/market.ts';

/**
 * Costing and marketing of a venture (Task_24, concept 8.1 stages 6 and 7).
 * The system calculates, never the model: costs per price unit of the product
 * kind (`pricePer`, screws 1,000 pieces) so that cent stay whole. Material is
 * quantity times catalogue price, the machine time per piece times the hourly
 * rate, overhead one surcharge of the scenario on both; every row is rounded
 * to whole cent and the total is the sum of the rows.
 */

export interface CostRates {
  /** Surcharge for overhead in ‰ of material and machine costs. */
  overheadPermille: number;
  /** Hourly rate of a machine in cent, unless `machineRates` names its own. */
  machineRateMinor: number;
  /** Hourly rate per machine key in cent. */
  machineRates: Readonly<Record<string, number>>;
}

export type CostKind = 'material' | 'machine' | 'overhead';

export interface CostRow {
  item: string;
  kind: CostKind;
  amountMinor: number;
}

interface Quantity {
  value: number;
  unit: string;
}

export interface CostingBom {
  /** Pieces the quantities refer to; missing: one piece. */
  per?: number | null;
  items: readonly { article: string; quantity: Quantity; unitPrice?: { amountMinor: number } }[];
}

export interface CostingRouting {
  steps: readonly { step: number; operation: string; machine?: string; cycleTime: Quantity }[];
}

const SECONDS: Record<string, number> = { s: 1, min: 60, h: 3600 };

/** A time as seconds (units s, min, h). */
export function secondsOf(quantity: Quantity): number {
  const factor = SECONDS[quantity.unit];
  if (factor === undefined) throw new Error(`unknown unit of time: ${quantity.unit}`);
  return quantity.value * factor;
}

/** The costs per `pricePer` pieces, row by row, and their sum. */
export function unitCosts(input: {
  pricePer: number;
  bom: CostingBom;
  routing: CostingRouting;
  rates: CostRates;
}): { rows: CostRow[]; totalMinor: number } {
  const { pricePer, rates } = input;
  const per = input.bom.per && input.bom.per > 0 ? input.bom.per : 1;
  const rows: CostRow[] = [];
  for (const item of input.bom.items) {
    const price = item.unitPrice?.amountMinor ?? 0;
    rows.push({
      item: item.article,
      kind: 'material',
      amountMinor: Math.round((item.quantity.value * price * pricePer) / per),
    });
  }
  for (const step of input.routing.steps) {
    const machine = step.machine ?? '';
    const rate = rates.machineRates[machine] ?? rates.machineRateMinor;
    rows.push({
      item: `${step.step} ${step.operation} (${machine})`,
      kind: 'machine',
      amountMinor: Math.round((secondsOf(step.cycleTime) * rate * pricePer) / 3600),
    });
  }
  const direct = rows.reduce((sum, row) => sum + row.amountMinor, 0);
  if (rates.overheadPermille > 0) {
    rows.push({
      item: `Gemeinkosten ${(rates.overheadPermille / 10).toLocaleString('de-DE')} %`,
      kind: 'overhead',
      amountMinor: Math.round((direct * rates.overheadPermille) / 1000),
    });
  }
  return { rows, totalMinor: rows.reduce((sum, row) => sum + row.amountMinor, 0) };
}

/**
 * The approved bill of materials for the factory (Task_21 table
 * `bill_of_materials`): whole quantities per a number of pieces, scaled by
 * tens until a decimal quantity is whole.
 */
export function billOfMaterialsRows(bom: {
  per?: number | null;
  items: readonly { article: string; quantity: Quantity }[];
}): { item: string; quantity: number; per: number }[] {
  const per = bom.per && bom.per > 0 ? bom.per : 1;
  return bom.items.map((item) => {
    let quantity = item.quantity.value;
    let scale = 1;
    while (!Number.isInteger(Math.round(quantity * 1e6) / 1e6) && scale < 1e6) {
      quantity *= 10;
      scale *= 10;
    }
    return { item: item.article, quantity: Math.max(1, Math.round(quantity)), per: per * scale };
  });
}

/** Awareness a budget buys: `perThousandPermille` ‰ per 1,000 units of the currency. */
export function campaignEffectPermille(budgetMinor: number, perThousandPermille: number): number {
  return Math.floor((budgetMinor * perThousandPermille) / 100_000);
}

/** A campaign over `days` days as daily contributions for the market model. */
export function expandCampaign(campaign: {
  startDay: number;
  days: number;
  effectPermille: number;
}): MarketingCampaign[] {
  const days = Math.max(1, campaign.days);
  const base = Math.floor(campaign.effectPermille / days);
  const rest = campaign.effectPermille - base * days;
  return Array.from({ length: days }, (_, index) => ({
    day: campaign.startDay + index,
    effectPermille: base + (index < rest ? 1 : 0),
  }));
}

/** The simplification the view of a campaign plan names (Task_24). */
export const CAMPAIGN_NOTICE = {
  de:
    'Vereinfachung der Simulation: Auf die Nachfrage wirken nur Budget und Zeitraum der ' +
    'Kampagne über das Marktmodell, nicht die Qualität der Texte.',
  en:
    'Simplification of the simulation: only budget and period of the campaign act on demand, ' +
    'through the market model, not the quality of the copy.',
} as const;
