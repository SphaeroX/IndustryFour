/**
 * Task_28: comparison firms of the simulation. With the company of the agents
 * start two more companies from the same scenario and seed: one where fixed
 * rules decide (the rule firm of Task_20's benchmark) and one where nobody
 * acts. The control room sets their figures side by side.
 */

import type { Scenario } from './scenario.ts';

/** Kinds of firm, in the order of the comparison table. */
export const FIRM_KINDS = ['agents', 'rules', 'idle'] as const;
export type FirmKind = (typeof FIRM_KINDS)[number];

/** Offer price of the rule firm: unit cost times this factor (‰), as in Task_20. */
export const RULE_MARKUP_PERMILLE = 1250;

/** Offer price of a product kind in the rule firm (cent per price unit). */
export function rulePrice(unitCostMinor: number): number {
  return Math.round((unitCostMinor * RULE_MARKUP_PERMILLE) / 1000);
}

/** Quantity the rule firm reorders below the minimum: up to twice the minimum, at least it. */
export function reorderQuantity(quantity: number, minQuantity: number): number {
  return Math.max(2 * minQuantity - quantity, minQuantity);
}

/**
 * Amount of an item the factory can use up within the lead time: all machines
 * at full rate over the planned hours of a day, times the largest share of the
 * item in a bill of materials, plus its daily use without production.
 */
export function leadTimeCover(scenario: Scenario, itemKey: string, leadTimeDays: number): number {
  const { shiftsPerDay, shiftHours } = scenario.production;
  const hours =
    shiftsPerDay === undefined || shiftHours === undefined
      ? 24
      : Math.min(24, shiftsPerDay * shiftHours);
  const perDay =
    scenario.machines.reduce((sum, machine) => sum + machine.capacityPerHour, 0) * hours;
  let worst = 0;
  for (const bill of scenario.factory?.billOfMaterials ?? []) {
    for (const material of bill.materials) {
      if (material.item === itemKey) {
        worst = Math.max(worst, (perDay * material.quantity) / material.per);
      }
    }
  }
  const dailyUse = scenario.stock.find((item) => item.key === itemKey)?.dailyUse ?? 0;
  return Math.ceil((worst + dailyUse) * leadTimeDays);
}

/** Stock position of an item for the reorder rule of the rule firm. */
export interface RuleReorderInput {
  quantity: number;
  /** Still to come from open orders without a deviation. */
  onOrder: number;
  minQuantity: number;
  /** Use within the lead time (`leadTimeCover`). */
  cover: number;
}

/**
 * Reorder rule of the rule firm: order when stock plus open orders fall below
 * the minimum plus the lead-time cover, up to twice the minimum plus the cover,
 * at least the minimum; null when nothing is to order.
 */
export function ruleReorder({
  quantity,
  onOrder,
  minQuantity,
  cover,
}: RuleReorderInput): number | null {
  const position = quantity + onOrder;
  if (position >= minQuantity + cover) return null;
  return Math.max(2 * minQuantity + cover - position, minQuantity);
}

/** Delivery reliability: on-time deliveries per thousand; null without deliveries. */
export function onTimePermille(deliveries: number, onTime: number): number | null {
  return deliveries === 0 ? null : Math.round((onTime * 1000) / deliveries);
}

/** One firm of the tile "Vergleichsfirma". */
export interface ComparisonFirmView {
  kind: FirmKind;
  /** Balance of the simulated bank (play money). */
  bankMinor: number;
  /** Turnover: invoiced deliveries since the start. */
  revenueMinor: number;
  /** OEE of all machines since the start (‰); null before any planned busy time. */
  oeePermille: number | null;
  /** On-time deliveries per thousand; null without deliveries. */
  onTimePermille: number | null;
}

/** The tile "Vergleichsfirma": the three firms on the same day of the same world. */
export interface ComparisonView {
  /** Day of the comparison ("Tag k"). */
  day: number;
  seed: string;
  currency: string;
  firms: ComparisonFirmView[];
}
