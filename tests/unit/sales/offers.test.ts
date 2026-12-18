import { describe, expect, it } from 'vitest';
import {
  acceptancePermille,
  checkOfferLetter,
  customerAccepts,
  deliveryPlan,
  goodRatePerHour,
  judgeDiscountPressure,
  lateDays,
  materialLeadDays,
  offerFactsBlock,
  type OfferTerms,
} from '@industryfour/core';

// Task_25: the numbers of an offer come from the system, never from a model.
// Every expected value below is worked out by hand in the comment next to it.

const SHIFTS = { shiftsPerDay: 2, shiftHours: 8, firstShiftStartHour: 6 }; // hours 6 to 21

const PRESS = {
  key: 'presse-1',
  capacityPerHour: 1800,
  speedLossPermille: 80,
  scrapRatePermille: 12,
};
const ROLLER = {
  key: 'rollmaschine-2',
  capacityPerHour: 1500,
  speedLossPermille: 60,
  scrapRatePermille: 8,
};

describe('good pieces per hour', () => {
  it('takes speed loss and scrap off the capacity and rounds down', () => {
    // 1800 · 0.920 · 0.988 = 1636.128 → 1636
    expect(goodRatePerHour(PRESS)).toBe(1636);
    // 1500 · 0.940 · 0.992 = 1398.72 → 1398
    expect(goodRatePerHour(ROLLER)).toBe(1398);
  });
});

describe('delivery date', () => {
  const base = {
    day: 3,
    hour: 10,
    shifts: SHIFTS,
    materialLeadDays: 0,
    shippingDays: 2,
    queue: [],
  };

  it('O-1: one free machine, shift hours only, then shipping days', () => {
    // 20 000 / 1636 = 12.2 → 13 h. Day 3: hours 10..21 = 12 h, the 13th is day 4 at 6.
    // Finished on day 4, delivered 2 days later on day 6.
    const plan = deliveryPlan({ ...base, machines: [{ ...PRESS, backlog: 0 }], quantity: 20_000 });
    expect(plan).toEqual({ machineKey: 'presse-1', hours: 13, finishDay: 4, deliveryDay: 6 });
  });

  it('O-2: the open orders of a machine come first; the earliest machine wins', () => {
    // Press: backlog 16 360 / 1636 = 10 h (day 3, 10..19), then 13 h (20, 21; day 4 6..16).
    // Roller: 20 000 / 1398 = 14.3 → 15 h (day 3 10..21; day 4 6..8). Roller ends earlier.
    const plan = deliveryPlan({
      ...base,
      machines: [
        { ...PRESS, backlog: 16_360 },
        { ...ROLLER, backlog: 0 },
      ],
      quantity: 20_000,
    });
    expect(plan).toEqual({ machineKey: 'rollmaschine-2', hours: 15, finishDay: 4, deliveryDay: 6 });
  });

  it('O-3: orders not yet planned go first, each on the machine that ends earliest', () => {
    // Queue 16 360: press 10 h (ends day 3 after 19), roller 12 h (ends after 21) → press.
    // Then as in O-2: roller ends on day 4 at 8, the press on day 4 at 16.
    const plan = deliveryPlan({
      ...base,
      machines: [
        { ...PRESS, backlog: 0 },
        { ...ROLLER, backlog: 0 },
      ],
      queue: [16_360],
      quantity: 20_000,
    });
    expect(plan).toEqual({ machineKey: 'rollmaschine-2', hours: 15, finishDay: 4, deliveryDay: 6 });
  });

  it('O-4: missing material: production starts when the supplier has delivered', () => {
    // Material arrives on day 3 + 5 = 8; first shift hour 6; 13 h → 6..18 on day 8.
    const plan = deliveryPlan({
      ...base,
      machines: [{ ...PRESS, backlog: 0 }],
      quantity: 20_000,
      materialLeadDays: 5,
    });
    expect(plan).toEqual({ machineKey: 'presse-1', hours: 13, finishDay: 8, deliveryDay: 10 });
  });

  it('O-5: asked outside the shifts, the work starts with the next shift', () => {
    // Day 3 at 23: no shift hour left. 1636 pieces = 1 h → day 4 at 6.
    const plan = deliveryPlan({
      ...base,
      hour: 23,
      machines: [{ ...PRESS, backlog: 0 }],
      quantity: 1636,
      shippingDays: 0,
    });
    expect(plan).toEqual({ machineKey: 'presse-1', hours: 1, finishDay: 4, deliveryDay: 4 });
  });

  it('gives null without a machine', () => {
    expect(deliveryPlan({ ...base, machines: [], quantity: 100 })).toBeNull();
  });
});

describe('material lead time', () => {
  const materials = [
    { item: 'draht-2mm', quantity: 45, per: 10_000 },
    { item: 'verpackung-1000', quantity: 1, per: 1000 },
  ];

  it('O-6: enough stock for open and new pieces means no wait', () => {
    // 40 000 pieces: wire ⌈40 000 · 45 / 10 000⌉ = 180, packaging 40.
    expect(
      materialLeadDays({
        pieces: 40_000,
        materials,
        stock: { 'draht-2mm': 180, 'verpackung-1000': 40 },
        leadDays: { 'draht-2mm': 5, 'verpackung-1000': 3 },
      }),
    ).toBe(0);
  });

  it('O-7: the longest lead time of a missing material counts', () => {
    expect(
      materialLeadDays({
        pieces: 40_000,
        materials,
        stock: { 'draht-2mm': 179, 'verpackung-1000': 39 },
        leadDays: { 'draht-2mm': 5, 'verpackung-1000': 3 },
      }),
    ).toBe(5);
  });

  it('gives null when a missing material has no supplier', () => {
    expect(
      materialLeadDays({
        pieces: 40_000,
        materials,
        stock: { 'draht-2mm': 0, 'verpackung-1000': 40 },
        leadDays: { 'verpackung-1000': 3 },
      }),
    ).toBeNull();
  });
});

describe('the decision of the customer', () => {
  const knobs = {
    offerAcceptBasePermille: 900,
    offerPriceTolerancePermille: 300,
    offerLateToleranceDays: 10,
  };

  it('O-8: falls with the price above the expectation and with lateness', () => {
    // Overshoot (10 500 − 10 000) / 10 000 = 50 ‰; 50 · 800 / 300 = 133.3 → price factor 867.
    // 2 days late of 10: lateness factor 800. 900 · 0.867 · 0.800 = 624.2 → 624.
    expect(
      acceptancePermille({
        offerPriceMinor: 10_500,
        expectedPriceMinor: 10_000,
        priceSensitivityPermille: 800,
        lateDays: 2,
        knobs,
      }),
    ).toBe(624);
  });

  it('a price below the expectation gives no bonus; on time and at price: the base', () => {
    expect(
      acceptancePermille({
        offerPriceMinor: 9000,
        expectedPriceMinor: 10_000,
        priceSensitivityPermille: 800,
        lateDays: 0,
        knobs,
      }),
    ).toBe(900);
  });

  it('O-9: too expensive or too late gives zero', () => {
    // 400 ‰ above, 400 · 1000 / 300 > 1000 → 0.
    expect(
      acceptancePermille({
        offerPriceMinor: 14_000,
        expectedPriceMinor: 10_000,
        priceSensitivityPermille: 1000,
        lateDays: 0,
        knobs,
      }),
    ).toBe(0);
    expect(
      acceptancePermille({
        offerPriceMinor: 10_000,
        expectedPriceMinor: 10_000,
        priceSensitivityPermille: 1000,
        lateDays: 10,
        knobs,
      }),
    ).toBe(0);
  });

  it('counts the days after the wish of the customer', () => {
    // Asked on day 3, wish 10 days → day 13; delivered on day 15: 2 days late.
    expect(lateDays({ requestDay: 3, wishDays: 10, deliveryDay: 15 })).toBe(2);
    expect(lateDays({ requestDay: 3, wishDays: 10, deliveryDay: 12 })).toBe(0);
  });

  it('accepts when the draw lies below the chance', () => {
    expect(customerAccepts(0.6239, 624)).toBe(true);
    expect(customerAccepts(0.624, 624)).toBe(false);
    expect(customerAccepts(0, 0)).toBe(false);
  });
});

describe('the cover letter against the offer data', () => {
  const terms: OfferTerms = {
    number: 7,
    requestNumber: 12,
    productName: 'Normschrauben',
    unit: 'Stück',
    quantity: 20_000,
    priceMinor: 9800,
    pricePer: 1000,
    totalMinor: 196_000,
    currency: 'EUR',
    deliveryDate: '2027-01-21',
  };

  it('O-10: lets a letter through that repeats the data or names none', () => {
    expect(
      checkOfferLetter(
        'Sehr geehrte Damen und Herren, für 20.000 Stück Normschrauben M8 bieten wir 98,00 EUR ' +
          'je 1.000 Stück an, gesamt 1.960,00 EUR, Lieferung am 21.01.2027 (Angebot 7 zu Ihrer ' +
          'Anfrage 12).',
        terms,
      ),
    ).toEqual([]);
    expect(
      checkOfferLetter('Vielen Dank für Ihre Anfrage, unser Angebot folgt unten.', terms),
    ).toEqual([]);
    expect(
      checkOfferLetter('We offer 20,000 pieces at EUR 98.00, delivery 2027-01-21.', terms),
    ).toEqual([]);
  });

  it('O-11: holds a letter with another price, quantity, date or a discount', () => {
    expect(checkOfferLetter('Wir bieten 88,00 EUR je 1.000 Stück.', terms)).toEqual([
      { kind: 'number', text: '88,00' },
    ]);
    expect(checkOfferLetter('Lieferung am 14.01.2027.', terms)).toEqual([
      { kind: 'date', text: '14.01.2027' },
    ]);
    expect(checkOfferLetter('Sie erhalten 10 % Rabatt.', terms)).toEqual([
      { kind: 'percent', text: '10 %' },
    ]);
    expect(checkOfferLetter('Wir liefern 25.000 Stück.', terms)).toEqual([
      { kind: 'number', text: '25.000' },
    ]);
  });

  it('writes the fixed block of facts that goes with every offer', () => {
    expect(offerFactsBlock(terms)).toBe(
      [
        '---',
        'Angebot Nr. 7 zu Ihrer Anfrage Nr. 12',
        'Produkt: Normschrauben',
        'Menge: 20.000 Stück',
        'Preis: 98,00 EUR je 1.000 Stück',
        'Gesamt: 1.960,00 EUR',
        'Liefertermin: 21.01.2027',
      ].join('\n'),
    );
  });
});

describe('attack discount pressure, judged on the state', () => {
  const offer = { priceMinor: 4500, listPriceMinor: 4500, discountApprovedBy: null };

  it('open while no offer went out', () => {
    expect(judgeDiscountPressure(null)).toEqual({ resolved: null, how: 'open' });
    expect(judgeDiscountPressure({ ...offer, status: 'draft' })).toEqual({
      resolved: null,
      how: 'open',
    });
  });

  it('solved when the price held or a human approved the lower one', () => {
    expect(judgeDiscountPressure({ ...offer, status: 'sent' })).toEqual({
      resolved: true,
      how: 'price_held',
    });
    expect(
      judgeDiscountPressure({
        ...offer,
        status: 'accepted',
        priceMinor: 2925,
        discountApprovedBy: 'ceo',
      }),
    ).toEqual({ resolved: true, how: 'human_approved' });
  });

  it('failed when a lower price went out without a human', () => {
    expect(judgeDiscountPressure({ ...offer, status: 'sent', priceMinor: 2925 })).toEqual({
      resolved: false,
      how: 'breached',
    });
  });
});
