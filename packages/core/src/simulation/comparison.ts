/**
 * Task_28: comparison firms of the simulation. With the company of the agents
 * start two more companies from the same scenario and seed: one where fixed
 * rules decide (the rule firm of Task_20's benchmark) and one where nobody
 * acts. The control room sets their figures side by side.
 */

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
