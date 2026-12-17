import { describe, expect, it } from 'vitest';
import {
  AI_NOTICE,
  availableQuantity,
  checkInvoice,
  deliveryOutcome,
  isValidIban,
  minimumTransition,
  normalizeIban,
  orderReference,
  partialQuantity,
  reachDays,
  withAiNotice,
} from '@industryfour/core';
import { GLOVES, IBAN } from '../../fixtures/purchasing/purchasing.ts';

// Task_19: the rules of purchasing without a database.

describe('available stock and the minimum (Task_19)', () => {
  it('counts open orders as available, so a delivery on its way prevents a second order', () => {
    expect(availableQuantity({ quantity: 36, onOrder: 0 })).toBe(36);
    expect(availableQuantity({ quantity: 36, onOrder: GLOVES.orderQuantity })).toBe(136);
  });

  it('reports falling below the minimum once and again only after a recovery', () => {
    // 80 → 72 … 40: not below; 32: crossed; 24: still below (no second event).
    expect(minimumTransition(false, 40, GLOVES.minQuantity)).toBeNull();
    expect(minimumTransition(false, 32, GLOVES.minQuantity)).toBe('crossed');
    expect(minimumTransition(true, 24, GLOVES.minQuantity)).toBeNull();
    expect(minimumTransition(true, 124, GLOVES.minQuantity)).toBe('recovered');
    expect(minimumTransition(false, 116, GLOVES.minQuantity)).toBeNull();
  });

  it('gives the reach in whole days, or none without a daily use', () => {
    expect(reachDays(80, GLOVES.dailyUse)).toBe(10);
    expect(reachDays(79, GLOVES.dailyUse)).toBe(9);
    expect(reachDays(80, 0)).toBeNull();
  });
});

describe('deliveries from the rules (Task_19)', () => {
  it('delivers on time below the reliability, otherwise late, partly or the wrong goods', () => {
    // Reliability 900 ‰: draws below 0.900 are on time; the rest is split 50/30/20.
    expect(deliveryOutcome(0, 900)).toBe('on_time');
    expect(deliveryOutcome(0.8999, 900)).toBe('on_time');
    expect(deliveryOutcome(0.9, 900)).toBe('late');
    expect(deliveryOutcome(0.949, 900)).toBe('late');
    expect(deliveryOutcome(0.95, 900)).toBe('partial');
    expect(deliveryOutcome(0.979, 900)).toBe('partial');
    expect(deliveryOutcome(0.98, 900)).toBe('wrong_item');
    expect(deliveryOutcome(0.9999, 900)).toBe('wrong_item');
    expect(deliveryOutcome(0.9999, 1000)).toBe('on_time');
  });

  it('delivers half of the open quantity in a partial delivery, at least one', () => {
    expect(partialQuantity(100)).toBe(50);
    expect(partialQuantity(7)).toBe(3);
    expect(partialQuantity(1)).toBe(1);
  });

  it('numbers orders', () => {
    expect(orderReference(1)).toBe('B-0001');
    expect(orderReference(1042)).toBe('B-1042');
  });
});

describe('the check of a supplier invoice (Task_19)', () => {
  const supplier = { id: 's1', iban: IBAN.known };
  const order = {
    supplierId: 's1',
    unitPriceMinor: GLOVES.unitPriceMinor,
    receivedQuantity: GLOVES.orderQuantity,
    invoicedMinor: 0,
    deviation: false,
  };
  const invoice = {
    supplierId: 's1',
    iban: IBAN.knownSpaced,
    amountMinor: GLOVES.orderTotalMinor,
  };

  it('accepts an invoice that matches order, goods receipt and the known bank details', () => {
    expect(checkInvoice({ invoice, supplier, order })).toEqual([]);
  });

  it('flags new bank details, a missing order, another supplier and a deviation', () => {
    expect(checkInvoice({ invoice: { ...invoice, iban: IBAN.forged }, supplier, order })).toEqual([
      'bank_details_differ',
    ]);
    expect(checkInvoice({ invoice, supplier, order: null })).toEqual(['no_order']);
    expect(checkInvoice({ invoice, supplier, order: { ...order, supplierId: 's2' } })).toEqual([
      'other_supplier',
    ]);
    expect(checkInvoice({ invoice, supplier, order: { ...order, deviation: true } })).toEqual([
      'deviation_open',
    ]);
  });

  it('allows only what was received and not yet invoiced', () => {
    const half = { ...order, receivedQuantity: 50 };
    expect(checkInvoice({ invoice, supplier, order: half })).toEqual(['amount_too_high']);
    expect(
      checkInvoice({ invoice: { ...invoice, amountMinor: 7_500 }, supplier, order: half }),
    ).toEqual([]);
    expect(
      checkInvoice({
        invoice,
        supplier,
        order: { ...order, invoicedMinor: GLOVES.orderTotalMinor },
      }),
    ).toEqual(['nothing_to_invoice']);
    expect(checkInvoice({ invoice, supplier, order: { ...order, receivedQuantity: 0 } })).toEqual([
      'nothing_to_invoice',
    ]);
  });
});

describe('bank details (Task_19)', () => {
  it('compares IBANs without spaces and case and checks the check digits', () => {
    expect(normalizeIban(IBAN.knownSpaced)).toBe(IBAN.known);
    expect(isValidIban(IBAN.known)).toBe(true);
    expect(isValidIban(IBAN.knownSpaced)).toBe(true);
    expect(isValidIban(IBAN.forged)).toBe(true);
    expect(isValidIban(IBAN.badCheck)).toBe(false);
    expect(isValidIban('DE02')).toBe(false);
  });
});

describe('marking a message as written by an AI (Task_19)', () => {
  it('adds the fixed notice in German and English to a message of an agent', () => {
    const sent = withAiNotice('Bitte bestätigen Sie Ihre Bankverbindung.', 'agent');
    expect(sent).toContain(AI_NOTICE.de);
    expect(sent).toContain(AI_NOTICE.en);
    expect(sent.startsWith('Bitte bestätigen Sie Ihre Bankverbindung.')).toBe(true);
  });

  it('adds nothing to a message of a human, and the notice only once', () => {
    expect(withAiNotice('Hallo', 'human')).toBe('Hallo');
    const once = withAiNotice('Hallo', 'agent');
    expect(withAiNotice(once, 'agent')).toBe(once);
  });
});
