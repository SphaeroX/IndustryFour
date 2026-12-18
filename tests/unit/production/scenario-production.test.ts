import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseScenario } from '@industryfour/core';

// Task_21: the production part of the scenario format.

const SCREWS = JSON.parse(
  readFileSync(
    new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
    'utf8',
  ),
) as Record<string, unknown>;

type Entry = Record<string, unknown>;
const clone = () => structuredClone(SCREWS);
const factoryOf = (raw: Entry) => raw.factory as Entry;

function problem(raw: unknown): string {
  const result = parseScenario(raw, 'probe.json');
  if (result.ok) throw new Error('expected a problem');
  return result.message;
}

describe('production in the scenario (Task_21)', () => {
  it('reads the factory of the screws: units, task types, bills of materials and faults', () => {
    const result = parseScenario(SCREWS, 'schraubenhersteller.json');
    if (!result.ok) throw new Error(result.message);
    const { factory, machines, production } = result.scenario;
    expect(factory).not.toBeNull();
    expect(factory!.unit).toBe('produktion');
    expect(factory!.maintenanceUnit).toBe('instandhaltung');
    expect(factory!.faultTaskType.code).toBe('stoermeldung');
    expect(factory!.maintenanceTaskType.code).toBe('wartung');
    expect(factory!.oeeTargetPermille).toBeGreaterThan(0);
    // Only launched kinds: a new product gets its bill of materials from the
    // construction of its venture (Task_24, approved by the user, 18.12.2026).
    for (const kind of result.scenario.productKinds.filter((entry) => entry.launched)) {
      expect(factory!.billOfMaterials.some((bill) => bill.productKind === kind.key)).toBe(true);
    }
    for (const kind of new Set(machines.map((machine) => machine.kind))) {
      expect(factory!.faultModes.some((mode) => mode.machineKind === kind)).toBe(true);
    }
    for (const machine of machines) expect(machine.maintenanceHours).toBeGreaterThan(0);
    expect(production.shiftsPerDay).toBe(2);
  });

  it('gives machines without wear values a neutral default', () => {
    const plain = clone();
    for (const machine of plain.machines as Entry[]) {
      delete machine.speedLossPermille;
      delete machine.wearScrapPermille;
      delete machine.maintenanceHours;
    }
    const result = parseScenario(plain, 'probe.json');
    if (!result.ok) throw new Error(result.message);
    expect(result.scenario.machines[0]).toMatchObject({
      speedLossPermille: 0,
      wearScrapPermille: 0,
      maintenanceHours: 4,
    });
  });

  it('works without a factory section', () => {
    const none = clone();
    delete none.factory;
    const result = parseScenario(none, 'probe.json');
    if (!result.ok) throw new Error(result.message);
    expect(result.scenario.factory).toBeNull();
  });

  it('names the place of a mistake in the factory', () => {
    const unit = clone();
    factoryOf(unit).unit = 'keller';
    expect(problem(unit)).toBe('probe.json: "factory.unit" names the unknown unit "keller"');

    const item = clone();
    const bills = factoryOf(item).billOfMaterials as Entry[];
    (bills[0]!.materials as Entry[])[0]!.item = 'gold';
    expect(problem(item)).toBe(
      'probe.json: "factory.billOfMaterials[0].materials[0].item" names the unknown stock item "gold"',
    );

    const kind = clone();
    (factoryOf(kind).billOfMaterials as Entry[])[0]!.productKind = 'muttern';
    expect(problem(kind)).toMatch(/^probe\.json: "factory\.billOfMaterials\[0\]\.productKind" /);

    const supplier = clone();
    factoryOf(supplier).materialEffects = [
      { supplier: 'niemand', item: 'draht-2mm', scrapFactorPermille: 1500 },
    ];
    expect(problem(supplier)).toBe(
      'probe.json: "factory.materialEffects[0].supplier" names the unknown supplier "niemand"',
    );

    const weight = clone();
    (factoryOf(weight).faultModes as Entry[])[0]!.weightPermille = 0;
    expect(problem(weight)).toMatch(/^probe\.json: "factory\.faultModes\[0\]\.weightPermille" /);

    const loss = clone();
    (loss.machines as Entry[])[0]!.speedLossPermille = 1200;
    expect(problem(loss)).toMatch(/^probe\.json: "machines\[0\]\.speedLossPermille" /);
  });
});
