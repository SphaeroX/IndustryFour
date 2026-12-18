/**
 * Ledger of a simulated company (Task_18, docs/research/Task_18-hauptbuch-bank.md):
 * double-entry bookkeeping with a small chart of accounts of its own. The rules
 * book, never a model: every business event has fixed journal lines. Amounts
 * are whole cent of the company's currency.
 */

export type LedgerAccountKind = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export interface LedgerAccount {
  code: string;
  kind: LedgerAccountKind;
  name: { de: string; en: string };
}

/** Chart of accounts of version 1 (own numbers, research section 2.2). */
export const LEDGER_ACCOUNTS: readonly LedgerAccount[] = [
  { code: '1000', kind: 'asset', name: { de: 'Bank', en: 'Bank' } },
  {
    code: '1100',
    kind: 'asset',
    name: { de: 'Forderungen aus Lieferungen und Leistungen', en: 'Trade receivables' },
  },
  { code: '2000', kind: 'equity', name: { de: 'Eigenkapital', en: 'Equity' } },
  {
    code: '3000',
    kind: 'liability',
    name: { de: 'Verbindlichkeiten aus Lieferungen und Leistungen', en: 'Trade payables' },
  },
  {
    code: '3100',
    kind: 'liability',
    name: { de: 'Verbindlichkeiten aus Löhnen und Gehältern', en: 'Wages payable' },
  },
  { code: '4000', kind: 'income', name: { de: 'Umsatzerlöse', en: 'Revenue' } },
  { code: '5000', kind: 'expense', name: { de: 'Materialaufwand', en: 'Cost of materials' } },
  { code: '6000', kind: 'expense', name: { de: 'Löhne und Gehälter', en: 'Wages and salaries' } },
  { code: '6300', kind: 'expense', name: { de: 'Bankgebühren', en: 'Bank charges' } },
  { code: '6400', kind: 'expense', name: { de: 'KI-Agentenkosten', en: 'AI agent costs' } },
  // Task_24: the budget of approved campaigns (simulated agency).
  { code: '6500', kind: 'expense', name: { de: 'Werbeaufwand', en: 'Advertising' } },
];

export const BANK_ACCOUNT = '1000';
export const RECEIVABLES_ACCOUNT = '1100';
export const PAYABLES_ACCOUNT = '3000';
export const WAGES_PAYABLE_ACCOUNT = '3100';
export const AGENT_COSTS_ACCOUNT = '6400';
export const ADVERTISING_ACCOUNT = '6500';

/** Business events and their accounts, debit to credit (research section 2.3). */
export const BOOKING_RULES = {
  opening: ['1000', '2000'],
  purchase_invoice: ['5000', '3000'],
  payment_out: ['3000', '1000'],
  sales_invoice: ['1100', '4000'],
  payment_in: ['1000', '1100'],
  payroll: ['6000', '3100'],
  payroll_payment: ['3100', '1000'],
  bank_fee: ['6300', '1000'],
  agent_costs: ['6400', '1000'],
  advertising: ['6500', '1000'],
} as const satisfies Record<string, readonly [string, string]>;

export type BookingKind = keyof typeof BOOKING_RULES;
export const BOOKING_KINDS = Object.keys(BOOKING_RULES) as BookingKind[];
/** Every kind of entry in the journal, the reversal included. */
export type JournalEntryKind = BookingKind | 'reversal';

export interface JournalLine {
  account: string;
  debitMinor: number;
  creditMinor: number;
}

function requireAmount(amountMinor: number): void {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error(`amount must be a positive whole number of cent: ${amountMinor}`);
  }
}

/** The journal lines of a business event (debit first). */
export function bookingLines(kind: BookingKind, amountMinor: number): JournalLine[] {
  requireAmount(amountMinor);
  const [debit, credit] = BOOKING_RULES[kind];
  return [
    { account: debit, debitMinor: amountMinor, creditMinor: 0 },
    { account: credit, debitMinor: 0, creditMinor: amountMinor },
  ];
}

/** A reversal: the same lines with the sides swapped (research section 2.5). */
export function reversalLines(lines: readonly JournalLine[]): JournalLine[] {
  return lines.map((line) => ({
    account: line.account,
    debitMinor: line.creditMinor,
    creditMinor: line.debitMinor,
  }));
}

/** Debit equals credit, each line one-sided and positive, at least two lines. */
export function isBalanced(lines: readonly JournalLine[]): boolean {
  if (lines.length < 2) return false;
  let debit = 0;
  let credit = 0;
  for (const line of lines) {
    const oneSided =
      (line.debitMinor > 0 && line.creditMinor === 0) ||
      (line.creditMinor > 0 && line.debitMinor === 0);
    if (!oneSided || !Number.isSafeInteger(line.debitMinor + line.creditMinor)) return false;
    debit += line.debitMinor;
    credit += line.creditMinor;
  }
  return debit === credit;
}

/** What is left of an open item after its settlements; more than the rest is refused. */
export function openRemainder(amountMinor: number, settlements: readonly number[]): number {
  let rest = amountMinor;
  for (const paid of settlements) {
    rest -= paid;
    if (rest < 0) throw new Error('settlement exceeds the open item');
  }
  return rest;
}

/**
 * Agent costs up to now in cent of the company's currency: cumulated micro-USD
 * times the rate (millionths of the currency per USD), rounded down. Collecting
 * the difference to the last value never drifts (research section 5).
 */
export function agentCostsMinor(totalMicros: number, ratePpm: number): number {
  return Number((BigInt(Math.trunc(totalMicros)) * BigInt(ratePpm)) / 10_000_000_000n);
}
