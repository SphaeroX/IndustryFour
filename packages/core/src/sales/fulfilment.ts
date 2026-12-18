/**
 * From the order to the payment (Task_26): the rules of the simulated customers
 * after an order, pure functions. Deliveries are complete, never in parts;
 * customers pay after the payment term, a few of them late; nobody defaults.
 */

/** Knobs of the order handling in `scenario.market` (optional, defaults below). */
export const FULFILMENT_KNOBS = [
  'paymentTermDays',
  'paymentDelayPermille',
  'paymentDelayDays',
  'complaintScrapPermille',
  'complaintLateDays',
] as const;
export type FulfilmentKnob = (typeof FULFILMENT_KNOBS)[number];
export type FulfilmentKnobs = Record<FulfilmentKnob, number>;

/** Without knobs: payment after 14 days, nobody late, no complaints. */
export const FULFILMENT_DEFAULTS: FulfilmentKnobs = {
  paymentTermDays: 14,
  paymentDelayPermille: 0,
  paymentDelayDays: 0,
  complaintScrapPermille: 1000,
  complaintLateDays: 100_000,
};

export function fulfilmentKnobsOf(market: Readonly<Record<string, number>>): FulfilmentKnobs {
  const knobs = { ...FULFILMENT_DEFAULTS };
  for (const knob of FULFILMENT_KNOBS) {
    const value = market[knob];
    if (typeof value === 'number' && Number.isInteger(value) && value >= 0) knobs[knob] = value;
  }
  return knobs;
}

/** The day the customer pays: arrival plus payment term, a late payer later. */
export function paymentDay(input: {
  arrivalDay: number;
  termDays: number;
  delayed: boolean;
  delayDays: number;
}): number {
  return input.arrivalDay + input.termDays + (input.delayed ? input.delayDays : 0);
}

/** One draw u in [0, 1) of the company's stream: below the rate the customer pays late. */
export function isPaymentDelayed(u: number, delayPermille: number): boolean {
  return u * 1000 < delayPermille;
}

/** Scrap in per mille of the produced pieces, rounded half up. */
export function scrapPermilleOf(produced: number, scrap: number): number {
  return produced > 0 ? Math.round((scrap * 1000) / produced) : 0;
}

export type ComplaintReason = 'scrap' | 'late';

/**
 * A customer complains when the scrap of the production order was above the
 * threshold (quality, goes first) or the goods came later than the tolerance.
 */
export function complaintReason(input: {
  lateDays: number;
  scrapPermille: number;
  knobs: Pick<FulfilmentKnobs, 'complaintScrapPermille' | 'complaintLateDays'>;
}): ComplaintReason | null {
  if (input.scrapPermille > input.knobs.complaintScrapPermille) return 'scrap';
  if (input.lateDays > input.knobs.complaintLateDays) return 'late';
  return null;
}

/** Enough finished goods for the whole quantity: they leave today. */
export function stockDelivery(input: {
  day: number;
  finishedStock: number;
  quantity: number;
  shippingDays: number;
}): { deliveryDay: number } | null {
  if (input.finishedStock < input.quantity) return null;
  return { deliveryDay: input.day + input.shippingDays };
}

/** Checksum: the invoices to customers equal what they paid plus what is still open. */
export function receivablesReconcile(input: {
  invoicedMinor: number;
  paidMinor: number;
  openMinor: number;
}): boolean {
  return input.invoicedMinor === input.paidMinor + input.openMinor;
}
