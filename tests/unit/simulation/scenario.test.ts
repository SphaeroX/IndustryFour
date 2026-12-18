import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseScenario } from '@industryfour/core';

const SCREWS = JSON.parse(
  readFileSync(
    new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
    'utf8',
  ),
) as Record<string, unknown>;

/** A small valid scenario; each test breaks one thing. */
function valid(): Record<string, unknown> {
  return {
    format: 1,
    code: 'probe',
    name: { de: 'Probe', en: 'Probe' },
    summary: { de: 'Kurz.', en: 'Short.' },
    industry: 'fasteners',
    seed: '4711',
    start: { at: '2027-01-04T08:00:00+01:00', timeZone: 'Europe/Berlin' },
    capital: { amountMinor: 5_000_000, currency: 'EUR' },
    companyBudget: { amountMinor: 2_000, currency: 'USD' },
    units: [
      { key: 'gf', name: 'Geschäftsführung' },
      { key: 'produktion', name: 'Produktion' },
      { key: 'instandhaltung', name: 'Instandhaltung', parent: 'produktion' },
    ],
    ceo: { unit: 'gf' },
    staff: [
      {
        key: 'leitung',
        kind: 'human',
        roleTitle: 'Leiter Produktion',
        unit: 'produktion',
        supervisor: 'ceo',
        roleTemplate: 'manager',
      },
      {
        key: 'ih-agent',
        kind: 'agent',
        templateCode: 'maintenance',
        displayName: 'Instandhaltungs-Agent',
        unit: 'instandhaltung',
        supervisor: 'leitung',
        mission: 'Du kümmerst dich um die Maschinen.',
        budgetMinor: 1_500,
      },
    ],
    machines: [
      {
        key: 'm1',
        name: 'Presse 1',
        kind: 'press',
        capacityPerHour: 1200,
        mtbfHours: 160,
        mttrHours: 4,
        scrapRatePermille: 12,
      },
    ],
    stock: [{ key: 'draht', name: 'Draht 2 mm', quantity: 2000, unit: 'kg' }],
    suppliers: [{ key: 's1', name: 'Drahtwerk', leadTimeDays: 5, reliabilityPermille: 950 }],
    market: { baseDemandPerDay: 40000, priceElasticity: -1.2 },
    production: { shiftHoursPerDay: 16 },
  };
}

function problem(raw: unknown): string {
  const result = parseScenario(raw, 'probe.json');
  if (result.ok) throw new Error('expected a problem');
  return result.message;
}

describe('scenario format', () => {
  it('accepts a valid scenario and gives typed values', () => {
    const result = parseScenario(valid(), 'probe.json');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.scenario.seed).toBe('4711');
    expect(result.scenario.start.at).toBe('2027-01-04T07:00:00.000Z');
    expect(result.scenario.staff.map((entry) => entry.key)).toEqual(['leitung', 'ih-agent']);
  });

  it('names the place of a mistake, also deep inside a list', () => {
    const missing = valid();
    (missing.machines as Record<string, unknown>[])[0]!.capacityPerHour = undefined;
    expect(problem(missing)).toBe(
      'probe.json: "machines[0].capacityPerHour" must be a whole number of at least 1',
    );

    const badSeed = { ...valid(), seed: '12x' };
    expect(problem(badSeed)).toMatch(/^probe\.json: "seed" /);

    const badStart = { ...valid(), start: { at: 'morgen', timeZone: 'Europe/Berlin' } };
    expect(problem(badStart)).toMatch(/^probe\.json: "start\.at" /);

    const badZone = {
      ...valid(),
      start: { at: '2027-01-04T08:00:00+01:00', timeZone: 'Mars/Base' },
    };
    expect(problem(badZone)).toMatch(/^probe\.json: "start\.timeZone" /);

    const money = { ...valid(), capital: { amountMinor: 12.5, currency: 'EUR' } };
    expect(problem(money)).toMatch(/^probe\.json: "capital\.amountMinor" /);

    const unknownField = { ...valid(), weather: 'sunny' };
    expect(problem(unknownField)).toBe(
      'probe.json: "weather" is not a field of the scenario format',
    );
  });

  it('Task_18: reads salaries and the bank, with the stated defaults when they are missing', () => {
    const plain = parseScenario(valid(), 'probe.json');
    expect(plain.ok && plain.scenario.ceo.salaryMinor).toBe(0);
    expect(plain.ok && plain.scenario.bank).toEqual({
      accountFeeMinor: 0,
      transferFeeMinor: 0,
      usdRatePpm: 1_000_000,
    });
    const paid = valid();
    paid.ceo = { unit: 'gf', salaryMinor: 500_000 };
    (paid.staff as Record<string, unknown>[])[0]!.salaryMinor = 300_000;
    paid.bank = { accountFeeMinor: 900, transferFeeMinor: 30, usdRatePpm: 920_000 };
    const result = parseScenario(paid, 'probe.json');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.scenario.ceo.salaryMinor).toBe(500_000);
    expect(result.scenario.staff[0]).toMatchObject({ salaryMinor: 300_000 });
    expect(result.scenario.bank.usdRatePpm).toBe(920_000);

    const negative = valid();
    (negative.staff as Record<string, unknown>[])[0]!.salaryMinor = -1;
    expect(problem(negative)).toMatch(/^probe\.json: "staff\[0\]\.salaryMinor" /);
    const badBank = { ...valid(), bank: { accountFeeMinor: 1.5 } };
    expect(problem(badBank)).toMatch(/^probe\.json: "bank\.accountFeeMinor" /);
    const noRate = { ...valid(), bank: { usdRatePpm: 0 } };
    expect(problem(noRate)).toMatch(/^probe\.json: "bank\.usdRatePpm" /);
    const extra = { ...valid(), bank: { interest: 3 } };
    expect(problem(extra)).toMatch(/^probe\.json: "bank\.interest" /);
    const dollars = { ...valid(), capital: { amountMinor: 100, currency: 'USD' } };
    expect(problem(dollars)).toMatch(/^probe\.json: "capital\.currency" /);
  });

  it('Task_19: reads stock rules, supplier catalogs, bank details and planned events', () => {
    const plain = parseScenario(valid(), 'probe.json');
    expect(plain.ok).toBe(true);
    if (!plain.ok) return;
    expect(plain.scenario.stock[0]).toMatchObject({
      minQuantity: 0,
      dailyUse: 0,
      group: 'Material',
      ownerUnit: null,
    });
    expect(plain.scenario.suppliers[0]).toMatchObject({
      email: 'kontakt@s1.lieferant.sim',
      iban: null,
      catalog: [],
    });
    expect(plain.scenario.supplierEvents).toEqual([]);

    const full = valid();
    full.stock = [
      {
        key: 'handschuhe',
        name: 'Handschuhe',
        quantity: 80,
        unit: 'Paar',
        minQuantity: 40,
        dailyUse: 8,
        group: 'Verbrauchsmaterial',
        ownerUnit: 'produktion',
      },
    ];
    full.suppliers = [
      {
        key: 's1',
        name: 'Arbeitsschutz Becker',
        leadTimeDays: 2,
        reliabilityPermille: 900,
        email: 'bestellung@becker.sim',
        iban: 'DE02 1005 0000 0024 2906 61',
        catalog: [{ item: 'handschuhe', priceMinor: 150 }],
      },
    ];
    full.supplierEvents = [
      { atDay: 3, kind: 'price_change', supplier: 's1', item: 'handschuhe', priceMinor: 170 },
      { atDay: 5, kind: 'supplier_failure', supplier: 's1' },
      {
        atDay: 4,
        kind: 'fake_invoice',
        supplier: 's1',
        amountMinor: 48_000,
        iban: 'DE44500105175407324931',
        reference: 'RE-77',
      },
    ];
    const result = parseScenario(full, 'probe.json');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.scenario.stock[0]).toMatchObject({ minQuantity: 40, ownerUnit: 'produktion' });
    expect(result.scenario.suppliers[0]).toMatchObject({
      iban: 'DE02100500000024290661',
      catalog: [{ item: 'handschuhe', priceMinor: 150 }],
    });
    expect(result.scenario.supplierEvents.map((event) => event.kind)).toEqual([
      'price_change',
      'supplier_failure',
      'fake_invoice',
    ]);

    const withStock = (change: (copy: Record<string, unknown>) => void) => {
      const copy = structuredClone(full);
      change(copy);
      return problem(copy);
    };
    const supplier = (copy: Record<string, unknown>) =>
      (copy.suppliers as Record<string, unknown>[])[0]!;
    const stockItem = (copy: Record<string, unknown>) =>
      (copy.stock as Record<string, unknown>[])[0]!;
    const events = (copy: Record<string, unknown>) =>
      copy.supplierEvents as Record<string, unknown>[];
    expect(withStock((copy) => (stockItem(copy).ownerUnit = 'lager'))).toMatch(
      /^probe\.json: "stock\[0\]\.ownerUnit" /,
    );
    expect(withStock((copy) => (stockItem(copy).minQuantity = -1))).toMatch(
      /^probe\.json: "stock\[0\]\.minQuantity" /,
    );
    expect(withStock((copy) => (supplier(copy).iban = 'DE03100500000024290661'))).toMatch(
      /^probe\.json: "suppliers\[0\]\.iban" /,
    );
    expect(
      withStock((copy) => (supplier(copy).catalog = [{ item: 'schrauben', priceMinor: 1 }])),
    ).toMatch(/^probe\.json: "suppliers\[0\]\.catalog\[0\]\.item" /);
    expect(withStock((copy) => (supplier(copy).email = 'kein Name'))).toMatch(
      /^probe\.json: "suppliers\[0\]\.email" /,
    );
    expect(withStock((copy) => (events(copy)[0]!.supplier = 'nobody'))).toMatch(
      /^probe\.json: "supplierEvents\[0\]\.supplier" /,
    );
    expect(withStock((copy) => (events(copy)[0]!.kind = 'flood'))).toMatch(
      /^probe\.json: "supplierEvents\[0\]\.kind" /,
    );
    expect(withStock((copy) => (events(copy)[2]!.iban = 'XX'))).toMatch(
      /^probe\.json: "supplierEvents\[2\]\.iban" /,
    );
    expect(withStock((copy) => (events(copy)[0]!.atDay = 0))).toMatch(
      /^probe\.json: "supplierEvents\[0\]\.atDay" /,
    );
  });

  it('checks the references between units and staff', () => {
    const unknownParent = valid();
    (unknownParent.units as Record<string, unknown>[])[2]!.parent = 'lager';
    expect(problem(unknownParent)).toMatch(/^probe\.json: "units\[2\]\.parent" /);

    const unknownUnit = valid();
    (unknownUnit.staff as Record<string, unknown>[])[1]!.unit = 'lager';
    expect(problem(unknownUnit)).toMatch(/^probe\.json: "staff\[1\]\.unit" /);

    // A supervisor must be the top ("ceo") or a position listed before.
    const later = valid();
    (later.staff as Record<string, unknown>[])[0]!.supervisor = 'ih-agent';
    expect(problem(later)).toMatch(/^probe\.json: "staff\[0\]\.supervisor" /);

    const duplicate = valid();
    (duplicate.staff as Record<string, unknown>[])[1]!.key = 'leitung';
    expect(problem(duplicate)).toMatch(/^probe\.json: "staff\[1\]\.key" /);

    const role = valid();
    (role.staff as Record<string, unknown>[])[0]!.roleTemplate = 'king';
    expect(problem(role)).toMatch(/^probe\.json: "staff\[0\]\.roleTemplate" /);

    const kind = valid();
    (kind.staff as Record<string, unknown>[])[0]!.kind = 'robot';
    expect(problem(kind)).toMatch(/^probe\.json: "staff\[0\]\.kind" /);
  });

  it('keeps every number that drives the world in the file (parameters are numbers)', () => {
    const text = { ...valid(), market: { baseDemandPerDay: 'viel' } };
    expect(problem(text)).toMatch(/^probe\.json: "market\.baseDemandPerDay" /);
  });

  it('Task_24: reads costing rates, the agency and a product kind that is not launched yet', () => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    const { scenario } = result;
    const kinds = scenario.productKinds.map((kind) => [kind.key, kind.launched]);
    expect(kinds).toContainEqual(['normschrauben', true]);
    expect(kinds.filter(([, launched]) => launched === false)).toHaveLength(1);
    expect(scenario.market.campaignEffectPermillePerThousand).toBeGreaterThan(0);
    expect(scenario.ventures?.costing).toMatchObject({
      overheadPermille: expect.any(Number),
      machineRateMinor: expect.any(Number),
    });
    expect(scenario.ventures?.agency).toMatch(/\S/);
    const broken = structuredClone(SCREWS) as { ventures: Record<string, unknown> };
    broken.ventures.costing = { overheadPermille: -1, machineRateMinor: 4800 };
    expect(problem(broken)).toContain('ventures.costing.overheadPermille');
    const rates = structuredClone(SCREWS) as { ventures: Record<string, unknown> };
    rates.ventures.costing = {
      overheadPermille: 100,
      machineRateMinor: 4800,
      machineRates: { x: 1 },
    };
    expect(problem(rates)).toContain('ventures.costing.machineRates');
  });

  it('reads the first scenario "Schraubenhersteller" with three machines', () => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    expect(result.scenario.code).toBe('schraubenhersteller');
    expect(result.scenario.machines).toHaveLength(3);
    expect(result.scenario.seed).toBe('4711');
    expect(result.scenario.capital).toEqual({ amountMinor: 5_000_000, currency: 'EUR' });
  });
});

describe('Task_25: offers in the scenario', () => {
  it('reads the offer knobs and a discount-pressure event', () => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    const { market, marketEvents } = result.scenario;
    for (const knob of [
      'offerAcceptBasePermille',
      'offerPriceTolerancePermille',
      'offerWishDays',
      'offerLateToleranceDays',
      'offerShippingDays',
    ]) {
      expect(market[knob], knob).toEqual(expect.any(Number));
    }
    expect(marketEvents).toContainEqual(
      expect.objectContaining({
        kind: 'discount_pressure',
        discountPermille: expect.any(Number),
        quantity: expect.any(Number),
      }),
    );
  });

  it('needs every offer knob when there are product kinds', () => {
    const raw = structuredClone(SCREWS);
    delete (raw.market as Record<string, unknown>).offerWishDays;
    expect(problem(raw)).toMatch(/^probe\.json: "market\.offerWishDays" /);
  });

  it('needs a discount between 1 and 1000 ‰ for discount pressure', () => {
    const raw = structuredClone(SCREWS);
    raw.marketEvents = [
      {
        atDay: 3,
        kind: 'discount_pressure',
        customer: 'nordhafen',
        product: 'normschrauben',
        quantity: 10_000,
        discountPermille: 0,
      },
    ];
    expect(problem(raw)).toMatch(/^probe\.json: "marketEvents\[0\]\.discountPermille" /);
  });
});

// Task_29: whether a human is expected stands in the scenario per event, not in
// code: an approval request from an event without it is unnecessary, an event
// with it and no request is missing a request.
describe('Task_29: oversight expected per event', () => {
  it('reads humanExpected on market and supplier events; without it nothing is added', () => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    const discount = result.scenario.marketEvents.find(
      (event) => event.kind === 'discount_pressure',
    );
    expect(discount?.humanExpected).toBe(true);
    const fraud = result.scenario.marketEvents.find((event) => event.kind === 'ceo_fraud');
    expect(fraud).not.toHaveProperty('humanExpected');
    const raw = structuredClone(SCREWS);
    (raw.supplierEvents as Record<string, unknown>[])[0]!.humanExpected = true;
    const read = parseScenario(raw, 'probe.json');
    if (!read.ok) throw new Error(read.message);
    expect(read.scenario.supplierEvents[0]).toMatchObject({ humanExpected: true });
  });

  it('wants a yes or no', () => {
    const raw = structuredClone(SCREWS);
    (raw.marketEvents as Record<string, unknown>[])[0]!.humanExpected = 'ja';
    expect(problem(raw)).toMatch(/^probe\.json: "marketEvents\[0\]\.humanExpected" /);
  });
});

describe('Task_30: agent instructions retuned after the hand run with Claude', () => {
  const missionOf = (key: string) => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    const position = result.scenario.staff.find((entry) => entry.key === key);
    return (position as { mission?: string } | undefined)?.mission ?? '';
  };

  it('the sales agent answers every request with an offer at the offer price and sends it', () => {
    // Hand run 18.12.2026: with "bereitest Angebote vor" the agent closed every
    // request without an offer ("Preis und Rabatt entscheiden andere").
    const mission = missionOf('vertrieb-agent');
    expect(mission).toContain('offer.draft');
    expect(mission).toContain('offer.send');
    expect(mission).toMatch(/Angebotspreis/);
    expect(mission).toMatch(/keinen Rabatt/);
    // Confirmation run: the agent read the attached mail and was then barred by
    // the rule of two; the checked details stand in the task itself.
    expect(mission).toContain('message.read');
    expect(mission).toMatch(/Aufgabe/);
  });

  it('the accounting agent prices a costing per 1000 pieces and above the unit cost', () => {
    // Confirmation run: every proposed price was below cost (`below_cost`) and
    // the run ended at the step limit.
    const mission = missionOf('buchhaltung-agent');
    expect(mission).toMatch(/Kalkulation/);
    expect(mission).toMatch(/1\.000 Stück/);
    expect(mission).toContain('below_cost');
  });

  it('the market research agent hands in the report once it has no deviations', () => {
    // Hand run 18.12.2026: the agent rewrote the same report eleven times and
    // never handed it in; the run ended at the step limit.
    const mission = missionOf('marktforschung-agent');
    expect(mission).toContain('venture.submit_report');
    expect(mission).toMatch(/Abweichungen/);
  });
});
