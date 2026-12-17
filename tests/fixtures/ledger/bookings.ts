/**
 * Testorakel of Task_18 (docs/research/Task_18-hauptbuch-bank.md, sections 2.3
 * and 10): the journal lines every business event must produce, written by
 * hand from the table, not from the implementation. Amounts in cent.
 */
export interface OracleLine {
  account: string;
  debitMinor: number;
  creditMinor: number;
}

export interface OracleBooking {
  id: string;
  kind: string;
  amountMinor: number;
  lines: OracleLine[];
}

const line = (account: string, debitMinor: number, creditMinor: number): OracleLine => ({
  account,
  debitMinor,
  creditMinor,
});

export const BOOKINGS: OracleBooking[] = [
  {
    id: 'T-01',
    kind: 'opening',
    amountMinor: 5_000_000,
    lines: [line('1000', 5_000_000, 0), line('2000', 0, 5_000_000)],
  },
  {
    id: 'T-02',
    kind: 'purchase_invoice',
    amountMinor: 120_000,
    lines: [line('5000', 120_000, 0), line('3000', 0, 120_000)],
  },
  {
    id: 'T-03a',
    kind: 'payment_out',
    amountMinor: 50_000,
    lines: [line('3000', 50_000, 0), line('1000', 0, 50_000)],
  },
  {
    id: 'T-03b',
    kind: 'bank_fee',
    amountMinor: 30,
    lines: [line('6300', 30, 0), line('1000', 0, 30)],
  },
  {
    id: 'T-04a',
    kind: 'sales_invoice',
    amountMinor: 300_000,
    lines: [line('1100', 300_000, 0), line('4000', 0, 300_000)],
  },
  {
    id: 'T-04b',
    kind: 'payment_in',
    amountMinor: 100_000,
    lines: [line('1000', 100_000, 0), line('1100', 0, 100_000)],
  },
  {
    id: 'T-05a',
    kind: 'payroll',
    amountMinor: 1_850_000,
    lines: [line('6000', 1_850_000, 0), line('3100', 0, 1_850_000)],
  },
  {
    id: 'T-05b',
    kind: 'payroll_payment',
    amountMinor: 1_850_000,
    lines: [line('3100', 1_850_000, 0), line('1000', 0, 1_850_000)],
  },
  {
    id: 'T-08',
    kind: 'agent_costs',
    amountMinor: 1_135,
    lines: [line('6400', 1_135, 0), line('1000', 0, 1_135)],
  },
];

/** T-03: what is left of the purchase T-02 after the part payment T-03a. */
export const PART_PAYMENT = { invoice: 120_000, paid: 50_000, remainder: 70_000 };
/** T-04: what is left of the sale T-04a after the receipt T-04b. */
export const PART_RECEIPT = { invoice: 300_000, paid: 100_000, remainder: 200_000 };

/** T-08: agent costs in micro-USD converted at 920 000 ppm (1 USD = 0.92 EUR). */
export const AGENT_COSTS = {
  ratePpm: 920_000,
  totalMicros: 12_345_678,
  totalMinor: 1_135,
  /** Collected in two steps: the sum of the parts equals the whole, no drift. */
  parts: [
    { cumulativeMicros: 6_000_000, collectMinor: 552 },
    { cumulativeMicros: 12_345_678, collectMinor: 583 },
  ],
};

/** Monthly salaries of the scenario "Schraubenhersteller" (sum of ceo and human positions). */
export const SCREWS_PAYROLL_MINOR = 1_850_000;
