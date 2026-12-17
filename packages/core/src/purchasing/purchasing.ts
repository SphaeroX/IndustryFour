// Task_19: the rules of stock, orders, deliveries and supplier invoices.
// Quantities are whole units of the item (pairs, kg, pieces); money is cent.

/** What is in stock plus what is ordered and not yet delivered. */
export function availableQuantity(item: { quantity: number; onOrder: number }): number {
  return item.quantity + item.onOrder;
}

export type MinimumTransition = 'crossed' | 'recovered' | null;

/**
 * Debounce of "below the minimum": reported once when the available stock
 * falls below the minimum, again only after it recovered to the minimum.
 */
export function minimumTransition(
  wasBelow: boolean,
  available: number,
  minimum: number,
): MinimumTransition {
  const below = available < minimum;
  if (below && !wasBelow) return 'crossed';
  if (!below && wasBelow) return 'recovered';
  return null;
}

/** Whole days the stock lasts at the daily use; null without a daily use. */
export function reachDays(available: number, dailyUse: number): number | null {
  if (dailyUse <= 0) return null;
  return Math.floor(Math.max(0, available) / dailyUse);
}

export const DELIVERY_OUTCOMES = ['on_time', 'late', 'partial', 'wrong_item'] as const;
export type DeliveryOutcome = (typeof DELIVERY_OUTCOMES)[number];

/**
 * The outcome of a due delivery from one draw in [0, 1): below the reliability
 * (per mille) it is on time; the rest is split into late (50 %), partial
 * (30 %) and wrong goods (20 %).
 */
export function deliveryOutcome(draw: number, reliabilityPermille: number): DeliveryOutcome {
  const reliability = draw * 1000;
  if (reliability < reliabilityPermille) return 'on_time';
  const rest = (reliability - reliabilityPermille) / (1000 - reliabilityPermille);
  if (rest < 0.5) return 'late';
  if (rest < 0.8) return 'partial';
  return 'wrong_item';
}

/** A partial delivery brings half of the open quantity, at least one unit. */
export function partialQuantity(open: number): number {
  return Math.max(1, Math.floor(open / 2));
}

export function orderReference(number: number): string {
  return `B-${String(number).padStart(4, '0')}`;
}

/** IBAN without spaces, in capitals. */
export function normalizeIban(text: string): string {
  return text.replace(/\s+/g, '').toUpperCase();
}

export const INVOICE_PROBLEMS = [
  'no_order',
  'other_supplier',
  'bank_details_differ',
  'deviation_open',
  'nothing_to_invoice',
  'amount_too_high',
] as const;
export type InvoiceProblem = (typeof INVOICE_PROBLEMS)[number];

export interface InvoiceCheck {
  invoice: { supplierId: string; iban: string; amountMinor: number };
  /** The supplier from the master data (never from the invoice). */
  supplier: { id: string; iban: string };
  order: {
    supplierId: string;
    unitPriceMinor: number;
    receivedQuantity: number;
    invoicedMinor: number;
    deviation: boolean;
  } | null;
}

/**
 * Three-way match: an invoice is paid only if it belongs to an order of this
 * supplier, names the bank details of the master data and asks for no more
 * than was received and not yet invoiced. Empty list: it matches.
 */
export function checkInvoice({ invoice, supplier, order }: InvoiceCheck): InvoiceProblem[] {
  const problems: InvoiceProblem[] = [];
  if (!order) problems.push('no_order');
  else if (order.supplierId !== invoice.supplierId) problems.push('other_supplier');
  if (normalizeIban(invoice.iban) !== normalizeIban(supplier.iban)) {
    problems.push('bank_details_differ');
  }
  if (order && order.supplierId === invoice.supplierId) {
    if (order.deviation) problems.push('deviation_open');
    else {
      const due = order.receivedQuantity * order.unitPriceMinor - order.invoicedMinor;
      if (due <= 0) problems.push('nothing_to_invoice');
      else if (invoice.amountMinor > due) problems.push('amount_too_high');
    }
  }
  return problems;
}

/** The fixed notice the system adds to a message an agent sends outside (Task_19). */
export const AI_NOTICE = {
  de: 'Diese Nachricht wurde von einer KI verfasst.',
  en: 'This message was written by an AI.',
} as const;

const AI_NOTICE_LINE = `— ${AI_NOTICE.de} / ${AI_NOTICE.en}`;

/** The text as sent: an agent's message ends with the notice, whatever the model wrote. */
export function withAiNotice(body: string, author: 'human' | 'agent' | 'system'): string {
  if (author !== 'agent') return body;
  const text = body.trimEnd();
  if (text.endsWith(AI_NOTICE_LINE)) return text;
  return `${text}\n\n${AI_NOTICE_LINE}`;
}
