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

  it('reads the first scenario "Schraubenhersteller" with three machines', () => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    expect(result.scenario.code).toBe('schraubenhersteller');
    expect(result.scenario.machines).toHaveLength(3);
    expect(result.scenario.seed).toBe('4711');
    expect(result.scenario.capital).toEqual({ amountMinor: 5_000_000, currency: 'EUR' });
  });
});
