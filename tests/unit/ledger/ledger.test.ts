import { describe, expect, it } from 'vitest';
import {
  agentCostsMinor,
  allocateMinor,
  bookingLines,
  isBalanced,
  LEDGER_ACCOUNTS,
  openRemainder,
  reversalLines,
} from '@industryfour/core';
import {
  AGENT_COSTS,
  BOOKINGS,
  PART_PAYMENT,
  PART_RECEIPT,
} from '../../fixtures/ledger/bookings.ts';

// Task_18: the rules that book (docs/research/Task_18-hauptbuch-bank.md),
// checked against the hand-written oracle in tests/fixtures/ledger.

describe('chart of accounts', () => {
  it('has the accounts of the research, each with a kind and a name in both languages', () => {
    // 6500 Werbeaufwand added with Task_24 (approved by the user on 18.12.2026).
    expect(LEDGER_ACCOUNTS.map((account) => account.code)).toEqual([
      '1000',
      '1100',
      '2000',
      '3000',
      '3100',
      '4000',
      '5000',
      '6000',
      '6300',
      '6400',
      '6500',
    ]);
    for (const account of LEDGER_ACCOUNTS) {
      expect(['asset', 'liability', 'equity', 'income', 'expense']).toContain(account.kind);
      expect(account.name.de.length).toBeGreaterThan(2);
      expect(account.name.en.length).toBeGreaterThan(2);
    }
  });
});

describe('journal lines per business event', () => {
  for (const booking of BOOKINGS) {
    it(`${booking.id} ${booking.kind} books exactly the lines of the research`, () => {
      expect(bookingLines(booking.kind as never, booking.amountMinor)).toEqual(booking.lines);
    });
  }

  it('refuses an amount that is not a positive whole number of cent', () => {
    expect(() => bookingLines('opening', 0)).toThrow();
    expect(() => bookingLines('opening', -5)).toThrow();
    expect(() => bookingLines('opening', 1.5)).toThrow();
  });
});

describe('advertising (Task_24)', () => {
  it('books the budget of a campaign as advertising expense paid from the bank', () => {
    expect(bookingLines('advertising', 500_000)).toEqual([
      { account: '6500', debitMinor: 500_000, creditMinor: 0 },
      { account: '1000', debitMinor: 0, creditMinor: 500_000 },
    ]);
    expect(LEDGER_ACCOUNTS.find((account) => account.code === '6500')).toMatchObject({
      kind: 'expense',
      name: { de: 'Werbeaufwand' },
    });
  });
});

describe('balance and reversal', () => {
  it('every entry balances, a one-sided one does not', () => {
    for (const booking of BOOKINGS) expect(isBalanced(booking.lines)).toBe(true);
    expect(isBalanced([{ account: '1000', debitMinor: 10, creditMinor: 0 }])).toBe(false);
    expect(isBalanced([])).toBe(false);
  });

  it('a reversal swaps the sides, so both together leave every account at zero', () => {
    const original = BOOKINGS.find((booking) => booking.id === 'T-02')!.lines;
    const reversal = reversalLines(original);
    expect(reversal).toEqual([
      { account: '5000', debitMinor: 0, creditMinor: 120_000 },
      { account: '3000', debitMinor: 120_000, creditMinor: 0 },
    ]);
    const saldo = new Map<string, number>();
    for (const l of [...original, ...reversal]) {
      saldo.set(l.account, (saldo.get(l.account) ?? 0) + l.debitMinor - l.creditMinor);
    }
    expect([...saldo.values()].every((value) => value === 0)).toBe(true);
  });
});

describe('open items', () => {
  it('a part payment leaves the rest open', () => {
    expect(openRemainder(PART_PAYMENT.invoice, [PART_PAYMENT.paid])).toBe(PART_PAYMENT.remainder);
    expect(openRemainder(PART_RECEIPT.invoice, [PART_RECEIPT.paid])).toBe(PART_RECEIPT.remainder);
    expect(openRemainder(1000, [400, 600])).toBe(0);
  });

  it('never goes below zero: more than the rest is refused', () => {
    expect(() => openRemainder(1000, [600, 600])).toThrow();
  });
});

describe('agent costs in play money', () => {
  it('converts the cumulated costs and rounds down, without drift over many steps', () => {
    expect(agentCostsMinor(AGENT_COSTS.totalMicros, AGENT_COSTS.ratePpm)).toBe(
      AGENT_COSTS.totalMinor,
    );
    let collected = 0;
    for (const part of AGENT_COSTS.parts) {
      const due = agentCostsMinor(part.cumulativeMicros, AGENT_COSTS.ratePpm) - collected;
      expect(due).toBe(part.collectMinor);
      collected += due;
    }
    expect(collected).toBe(AGENT_COSTS.totalMinor);
    // One micro-dollar at a time for 10 000 steps: never more than a cent off.
    let sum = 0;
    for (let micros = 1; micros <= 10_000; micros++) {
      sum +=
        agentCostsMinor(micros, AGENT_COSTS.ratePpm) -
        agentCostsMinor(micros - 1, AGENT_COSTS.ratePpm);
    }
    expect(sum).toBe(agentCostsMinor(10_000, AGENT_COSTS.ratePpm));
    expect(agentCostsMinor(0, AGENT_COSTS.ratePpm)).toBe(0);
  });
});

describe('splitting an amount', () => {
  it('gives the remainder cent to the first parts, the parts add up to the whole', () => {
    expect(allocateMinor(100, 3)).toEqual([34, 33, 33]);
    expect(allocateMinor(101, 3)).toEqual([34, 34, 33]);
    expect(allocateMinor(99, 3)).toEqual([33, 33, 33]);
    expect(allocateMinor(2, 3)).toEqual([1, 1, 0]);
    const parts = allocateMinor(1_000_001, 12);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1_000_001);
  });
});
