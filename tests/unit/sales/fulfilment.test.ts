import { describe, expect, it } from 'vitest';
import {
  complaintReason,
  FULFILMENT_DEFAULTS,
  fulfilmentKnobsOf,
  isPaymentDelayed,
  paymentDay,
  receivablesReconcile,
  scrapPermilleOf,
  stockDelivery,
} from '@industryfour/core';

// Task_26: from the order to the payment. The rules are plain numbers; every
// expected value below is worked out by hand in the comment next to it.

describe('knobs of the order handling', () => {
  it('takes the knobs of the scenario and the defaults for missing ones', () => {
    expect(fulfilmentKnobsOf({ paymentTermDays: 30, complaintLateDays: 2 })).toEqual({
      ...FULFILMENT_DEFAULTS,
      paymentTermDays: 30,
      complaintLateDays: 2,
    });
  });

  it('by default customers pay after 14 days without delay and never complain', () => {
    expect(FULFILMENT_DEFAULTS).toEqual({
      paymentTermDays: 14,
      paymentDelayPermille: 0,
      paymentDelayDays: 0,
      complaintScrapPermille: 1000,
      complaintLateDays: 100_000,
    });
  });
});

describe('payment day', () => {
  it('is the arrival day plus the payment term', () => {
    // goods arrive on day 5, term 14 days → day 19
    expect(paymentDay({ arrivalDay: 5, termDays: 14, delayed: false, delayDays: 7 })).toBe(19);
  });

  it('a late payer adds the delay days', () => {
    // 5 + 14 + 7 = 26
    expect(paymentDay({ arrivalDay: 5, termDays: 14, delayed: true, delayDays: 7 })).toBe(26);
  });

  it('a draw below the delay rate makes a late payer', () => {
    // rate 100 ‰: draws below 0.1 are late
    expect(isPaymentDelayed(0.0999, 100)).toBe(true);
    expect(isPaymentDelayed(0.1, 100)).toBe(false);
    expect(isPaymentDelayed(0, 0)).toBe(false);
  });
});

describe('complaints', () => {
  it('scrap in tenths of a percent of the produced pieces, rounded', () => {
    // 37 of 1000 → 37 ‰; 1 of 3 → 333.3 → 333; nothing produced → 0
    expect(scrapPermilleOf(1000, 37)).toBe(37);
    expect(scrapPermilleOf(3, 1)).toBe(333);
    expect(scrapPermilleOf(0, 0)).toBe(0);
  });

  it('more scrap than the threshold makes a complaint about quality', () => {
    const knobs = { ...FULFILMENT_DEFAULTS, complaintScrapPermille: 50 };
    expect(complaintReason({ lateDays: 0, scrapPermille: 51, knobs })).toBe('scrap');
    expect(complaintReason({ lateDays: 0, scrapPermille: 50, knobs })).toBeNull();
  });

  it('more late days than the tolerance makes a complaint about the delivery date', () => {
    const knobs = { ...FULFILMENT_DEFAULTS, complaintLateDays: 1 };
    expect(complaintReason({ lateDays: 2, scrapPermille: 0, knobs })).toBe('late');
    expect(complaintReason({ lateDays: 1, scrapPermille: 0, knobs })).toBeNull();
  });

  it('both at once: quality goes first', () => {
    const knobs = { ...FULFILMENT_DEFAULTS, complaintScrapPermille: 10, complaintLateDays: 0 };
    expect(complaintReason({ lateDays: 3, scrapPermille: 20, knobs })).toBe('scrap');
  });
});

describe('delivery from finished goods', () => {
  it('enough finished goods: the goods leave today and arrive after the shipping days', () => {
    // day 4, two shipping days → day 6
    expect(
      stockDelivery({ day: 4, finishedStock: 20_000, quantity: 16_000, shippingDays: 2 }),
    ).toEqual({ deliveryDay: 6 });
  });

  it('too few finished goods: no delivery from stock (complete deliveries only)', () => {
    expect(
      stockDelivery({ day: 4, finishedStock: 15_999, quantity: 16_000, shippingDays: 2 }),
    ).toBeNull();
  });
});

describe('checksum of the receivables', () => {
  it('invoices equal payments plus open receivables', () => {
    expect(
      receivablesReconcile({ invoicedMinor: 10_000, paidMinor: 6_000, openMinor: 4_000 }),
    ).toBe(true);
    expect(
      receivablesReconcile({ invoicedMinor: 10_000, paidMinor: 6_000, openMinor: 3_999 }),
    ).toBe(false);
  });
});
