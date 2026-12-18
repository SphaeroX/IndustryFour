import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  manualClock,
  materialUse,
  SELECTABLE_AGENT_TOOLS,
  type ActorView,
  type MachinesPageView,
  type MachineView,
  type PurchasingView,
  type SessionView,
  type SimulationView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { SIMULATED_CONNECTORS } from '../../../apps/server/src/connectors/simulated.ts';
import { createConnectorRegistry } from '../../../apps/server/src/connectors/connector-registry.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { createPostgresKnowledgeSearch } from '../../../apps/server/src/knowledge/knowledge-search.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { PRODUCTION_ACTIONS } from '../../../apps/server/src/production/actions/production-actions.ts';
import { createTestApp, sessionCookieOf, tenantInput, TEST_PASSWORD } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';
import { expectStockConsistent } from '../../support/purchasing.ts';

// Task_21: machines, production orders, faults, maintenance and the overall
// equipment effectiveness (docs/research/Task_21-produktion-kennzahlen.md).
// Agents act here through the catalog in their own name; no model is asked.

vi.setConfig({ testTimeout: 120_000 });

const clock = manualClock('2026-12-17T08:00:00.000Z');

let app: App;
let database: DatabaseHandle;
let scenariosDir: string;
const model = createTestModel();
const catalog = buildActionCatalog({
  clock,
  authorize: rightsAuthorizer,
  connectors: createConnectorRegistry({ simulated: SIMULATED_CONNECTORS }),
});
const companies = new Set<string>();

type Entry = Record<string, unknown>;

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'production-scenarios-'));
  const screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Entry;
  delete screws.$schema;
  const variant = (code: string, change: (copy: Entry) => void = () => {}): void => {
    const copy = structuredClone(screws);
    copy.code = code;
    // Calm world: suppliers on time, no planned events, no customer mails.
    for (const supplier of copy.suppliers as Entry[]) supplier.reliabilityPermille = 1000;
    copy.supplierEvents = [];
    (copy.market as Entry).maxMessagesPerDay = 0;
    // Machines that do not fail unless a variant says so.
    for (const machine of copy.machines as Entry[]) machine.mtbfHours = 1_000_000;
    change(copy);
    writeFileSync(join(scenariosDir, `${code}.json`), JSON.stringify(copy));
  };
  writeFileSync(join(scenariosDir, 'schraubenhersteller.json'), JSON.stringify(screws));
  variant('fabrik');
  variant('drahtarm', (copy) => {
    (copy.stock as Entry[]).find((item) => item.key === 'draht-2mm')!.quantity = 0;
  });
  // Presses that fail often, always with the same kind of fault.
  variant('stoeranfaellig', (copy) => {
    for (const machine of copy.machines as Entry[]) {
      if (machine.kind === 'press') machine.mtbfHours = 12;
    }
    const factory = copy.factory as Entry;
    factory.faultModes = (factory.faultModes as Entry[])
      .filter((mode) => mode.machineKind !== 'press')
      .concat([
        {
          machineKind: 'press',
          key: 'werkzeugbruch',
          name: 'Werkzeugbruch',
          weightPermille: 1000,
        },
      ]);
  });
  // A second wire supplier whose wire makes five times the scrap.
  variant('lieferantenwechsel', (copy) => {
    (copy.suppliers as Entry[]).push({
      key: 'drahthandel',
      name: 'Drahthandel Ost',
      leadTimeDays: 2,
      reliabilityPermille: 1000,
      email: 'bestellung@drahthandel-ost.sim',
      iban: 'DE89370400440532013000',
      catalog: [{ item: 'draht-2mm', priceMinor: 150 }],
    });
    (copy.factory as Entry).materialEffects = [
      { supplier: 'drahthandel', item: 'draht-2mm', scrapFactorPermille: 5000 },
    ];
  });
  app = await createTestApp({
    clock,
    scenariosDir,
    modelConnectors: {
      claude: createTestModel({
        kind: 'claude',
        status: { available: false, reason: 'missing_key' },
      }),
      local: createTestModel({
        kind: 'local',
        status: { available: false, reason: 'missing_url' },
      }),
      test: model,
    },
  });
  database = connectDatabase(testAppUrl());
});
beforeEach(() => model.reset());
afterAll(async () => {
  for (const tenantId of companies) {
    await expectBooksBalanced(database.db, tenantId);
    await expectStockConsistent(database.db, tenantId);
  }
  await app.close();
  await database.close();
  rmSync(scenariosDir, { recursive: true, force: true });
});

async function call<T>(method: 'GET' | 'POST', cookie: string, url: string, payload?: object) {
  const response = await app.inject({ method, url, headers: { cookie }, payload });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

interface Firm {
  cookie: string;
  tenantId: string;
  ceoId: string;
}

async function fromScenario(scenario: string, seed?: string): Promise<Firm> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario, ...(seed ? { seed } : {}) }),
  });
  expect(response.statusCode, response.body).toBe(201);
  const session = response.json<SessionView>();
  companies.add(session.tenant.id);
  const firm = {
    cookie: sessionCookieOf(response.headers['set-cookie']),
    tenantId: session.tenant.id,
    ceoId: session.actor.id,
  };
  const settings = await post(firm.cookie, '/api/model-settings', {
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling: 'strictly_confidential',
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
  });
  expect(settings.status, JSON.stringify(settings.body)).toBe(200);
  return firm;
}

const step = async (firm: Firm, times = 1) => {
  for (let i = 0; i < times; i++) {
    expect((await app.simulation.step(firm.tenantId)).status).toBe('stepped');
  }
};

async function machines(firm: Firm) {
  const reply = await get<MachinesPageView>(firm.cookie, '/api/machines');
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body;
}
const machineOf = async (firm: Firm, key: string) =>
  (await machines(firm)).machines.find((machine) => machine.key === key)!;

async function machine(firm: Firm, id: string) {
  const reply = await get<MachineView>(firm.cookie, `/api/machines/${id}`);
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body;
}

async function order(
  firm: Firm,
  machineId: string,
  quantity: number,
  productKind = 'normschrauben',
) {
  const reply = await post<{ order: { orderId: string; number: string } }>(
    firm.cookie,
    '/api/production-orders',
    { machineId, productKind, quantity },
  );
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body.order;
}

const asAgent = (agentId: string) => ({ actor: { kind: 'agent' as const, id: agentId } });
const asHuman = (actorId: string) => ({ actor: { kind: 'human' as const, id: actorId } });

async function maintenanceAgent(firm: Firm) {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ id: string }>(
      `select a.id from actors a join org_units u on u.tenant_id = a.tenant_id and u.id = a.org_unit_id
       where a.tenant_id = $1 and a.kind = 'agent' and u.name = 'Instandhaltung'`,
      [firm.tenantId],
    );
    return rows.rows[0]!.id;
  });
}

interface TaskRow {
  id: string;
  type_code: string;
  state: string;
  assignee_id: string | null;
  description: string | null;
}
async function tasksOfType(firm: Firm, typeCode: string): Promise<TaskRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<TaskRow>(
          `select id, type_code, state, assignee_id, description from tasks
         where tenant_id = $1 and type_code = $2 order by created_at, id`,
          [firm.tenantId, typeCode],
        )
      ).rows,
  );
}

async function productionIssues(firm: Firm) {
  return withOwnerConnection(async (client) =>
    (
      await client.query<{ key: string; quantity: string }>(
        `select i.key, sum(m.quantity)::text as quantity from stock_movements m
         join stock_items i on i.tenant_id = m.tenant_id and i.id = m.item_id
         where m.tenant_id = $1 and m.idempotency_key like 'production:%' group by i.key`,
        [firm.tenantId],
      )
    ).rows.reduce<Record<string, number>>(
      (all, row) => ({ ...all, [row.key]: Number(row.quantity) }),
      {},
    ),
  );
}

/** Steps until the first fault of a machine; returns its event. */
async function stepUntilFault(firm: Firm, limit = 120) {
  for (let i = 0; i < limit; i++) {
    await step(firm);
    const fault = (await eventsOf(firm.tenantId)).find(
      (event) => event.name === 'machine_fault.raised',
    );
    if (fault) return fault;
  }
  throw new Error('no fault');
}

describe('production orders and material', () => {
  it('an order takes material by the bill of materials; the tiles show machines and the figure', async () => {
    const firm = await fromScenario('fabrik');
    await step(firm);
    const press = await machineOf(firm, 'presse-1');
    const placed = await order(firm, press.id, 5000);
    expect(placed.number).toMatch(/^F-\d{4}$/);
    await step(firm, 2);

    const view = await machine(firm, press.id);
    const produced = view.hours.reduce((sum, hour) => sum + hour.produced, 0);
    expect(produced).toBeGreaterThan(0);
    expect(view.orders[0]).toMatchObject({ produced, state: 'open' });
    // Material in whole units of the cumulative pieces (research, section 3.4).
    expect(await productionIssues(firm)).toEqual({
      'draht-2mm': -materialUse(produced, 45, 10_000),
      'verpackung-1000': -materialUse(produced, 1, 1000),
    });

    const simulation = await get<SimulationView>(firm.cookie, '/api/simulation');
    if (!simulation.body.simulated) throw new Error('not simulated');
    expect(simulation.body.machines?.machines.map((row) => row.key)).toEqual([
      'presse-1',
      'rollmaschine-2',
      'presse-3',
    ]);
    expect(simulation.body.machines?.machines[0]).toMatchObject({ state: 'running' });
    expect(simulation.body.oee).toMatchObject({ targetPermille: 750 });
    expect(simulation.body.oee!.oee).toBeGreaterThan(0);
    expect(simulation.body.oee!.availability).toBe(1);
  });

  it('refuses an order without a bill of materials', async () => {
    const firm = await fromScenario('fabrik');
    await step(firm);
    const press = await machineOf(firm, 'presse-1');
    const refused = await post(firm.cookie, '/api/production-orders', {
      machineId: press.id,
      productKind: 'gold',
      quantity: 10,
    });
    expect(refused.status).toBe(422);
  });

  it('without material the machine stands and the standstill lowers availability', async () => {
    const firm = await fromScenario('drahtarm');
    await step(firm);
    const press = await machineOf(firm, 'presse-1');
    await order(firm, press.id, 1000);
    await step(firm, 2);
    const view = await machine(firm, press.id);
    expect(view.state).toBe('no_material');
    const loaded = view.hours.filter((hour) => hour.plannedMinutes > 0);
    expect(loaded.length).toBeGreaterThan(0);
    expect(loaded.every((hour) => hour.unplannedDownMinutes === 60 && hour.produced === 0)).toBe(
      true,
    );
    expect(view.today.availability).toBe(0);
    expect(view.today.oee).toBe(0);
    expect(await productionIssues(firm)).toEqual({});
  });
});

describe('faults', () => {
  it('the same seed gives the same faults and the same scrap', async () => {
    const run = async () => {
      const firm = await fromScenario('stoeranfaellig', '4711');
      await step(firm);
      for (const key of ['presse-1', 'presse-3', 'rollmaschine-2']) {
        await order(firm, (await machineOf(firm, key)).id, 1_000_000);
      }
      await step(firm, 30);
      const events = await eventsOf(firm.tenantId);
      return {
        firm,
        faults: events
          .filter((event) => event.name === 'machine_fault.raised')
          .map((event) => [
            event.payload.machineKey,
            event.simulated_at?.toISOString(),
            event.payload.modeKey,
            event.payload.repairHours,
          ]),
        data: events
          .filter((event) => event.name === 'machine.data_recorded')
          .map((event) => [event.payload.machineKey, event.payload.tick, event.payload.scrap]),
      };
    };
    const first = await run();
    const second = await run();
    expect(first.faults.length).toBeGreaterThan(0);
    expect(second.faults).toEqual(first.faults);
    expect(second.data).toEqual(first.data);

    // At most one record of machine data per machine and step.
    const seen = new Set<string>();
    for (const [key, tick] of first.data) {
      const id = `${String(key)}:${String(tick)}`;
      expect(seen.has(id), id).toBe(false);
      seen.add(id);
    }
  });

  it('a fault is one task by rule; after a rejection it goes on; no completion without the log', async () => {
    const firm = await fromScenario('stoeranfaellig');
    await step(firm);
    const press = await machineOf(firm, 'presse-1');
    await order(firm, press.id, 1_000_000);
    const fault = await stepUntilFault(firm);
    const agentId = await maintenanceAgent(firm);

    const faults = (await eventsOf(firm.tenantId)).filter(
      (event) => event.name === 'machine_fault.raised',
    );
    const tasks = await tasksOfType(firm, 'stoermeldung');
    expect(tasks).toHaveLength(faults.length);
    const task = tasks.find((item) => item.id === fault.payload.taskId)!;
    expect(task).toMatchObject({ state: 'assigned', assignee_id: agentId });
    expect(task.description).toContain('Werkzeugbruch');
    expect(task.description).toContain('Frühere Störungen dieser Art: keine.');

    // Rejected by the agent within its time to accept, it goes to the next candidate (up the line).
    const rejected = await catalog.run(
      database.db,
      firm.tenantId,
      asAgent(agentId),
      'task.reject',
      {
        taskId: task.id,
        reason: 'Keine Ersatzwerkzeuge da.',
      },
    );
    expect(rejected.status, JSON.stringify(rejected)).toBe('done');
    const [moved] = (await tasksOfType(firm, 'stoermeldung')).filter((item) => item.id === task.id);
    expect(moved!.state).toBe('assigned');
    expect(moved!.assignee_id).not.toBe(agentId);
    expect(moved!.assignee_id).not.toBeNull();

    // The machine stays down while the fault is open: no second fault for it.
    const faultedId = String(fault.payload.machineId);
    await step(firm, 3);
    const again = (await eventsOf(firm.tenantId)).filter(
      (event) => event.name === 'machine_fault.raised' && event.payload.machineId === faultedId,
    );
    expect(again).toHaveLength(1);
    expect((await machine(firm, faultedId)).state).toBe('fault');

    // The new assignee (a human) accepts; completing without a log entry is refused.
    const human = asHuman(moved!.assignee_id!);
    for (const name of ['task.accept', 'task.start']) {
      expect(
        (await catalog.run(database.db, firm.tenantId, human, name, { taskId: task.id })).status,
      ).toBe('done');
    }
    const early = await catalog.run(database.db, firm.tenantId, human, 'task.complete', {
      taskId: task.id,
    });
    expect(early.status).not.toBe('done');
    expect(
      (
        await catalog.run(database.db, firm.tenantId, human, 'task.document', {
          taskId: task.id,
          documentation: 'Ursache: Stempel gebrochen. Maßnahme: Stempel getauscht, Probelauf gut.',
        })
      ).status,
    ).toBe('done');
    const view = await machine(firm, faultedId);
    expect(view.faults[0]).toMatchObject({ state: 'open' });

    // After the repair time the machine runs again, with the log entry of a person.
    await step(firm, Number(fault.payload.repairHours) + 1);
    const repaired = await machine(firm, faultedId);
    expect(repaired.faults.find((item) => item.id === fault.payload.faultId)).toMatchObject({
      state: 'resolved',
    });
    expect(repaired.logbook[0]).toMatchObject({ kind: 'fault', authorKind: 'human' });
    expect(repaired.logbook[0]!.text).toContain('Stempel getauscht');
  });

  it('the log entry of an agent is found by the search with its origin; a new fault shows the earlier one', async () => {
    const firm = await fromScenario('stoeranfaellig', '99');
    await step(firm);
    const press = await machineOf(firm, 'presse-1');
    await order(firm, press.id, 1_000_000);
    const fault = await stepUntilFault(firm);
    const agentId = await maintenanceAgent(firm);
    const taskId = String(fault.payload.taskId);
    const agent = asAgent(agentId);

    // The agent may read the machine and its history; nothing of its tools changes a machine.
    const history = await catalog.run(database.db, firm.tenantId, agent, 'machine_fault.history', {
      machineId: fault.payload.machineId,
    });
    expect(history.status).toBe('done');
    for (const name of ['task.accept', 'task.start']) {
      expect((await catalog.run(database.db, firm.tenantId, agent, name, { taskId })).status).toBe(
        'done',
      );
    }
    await catalog.run(database.db, firm.tenantId, agent, 'task.document', {
      taskId,
      documentation:
        'Ursache: Bruch am Matrizenhalter durch Ermüdung. Maßnahme: Halter ersetzt, Schrauben nachgezogen.',
    });
    await catalog.run(database.db, firm.tenantId, agent, 'task.complete', { taskId });
    await step(firm, Number(fault.payload.repairHours) + 1);

    const search = createPostgresKnowledgeSearch();
    const hits = await withTenant(database.db, firm.tenantId, (scope) =>
      search.search(scope, firm.ceoId, 'Matrizenhalter Ermüdung'),
    );
    const hit = hits.find((item) => item.kind === 'machine_log');
    expect(hit, JSON.stringify(hits)).toBeDefined();
    expect(hit!.text).toContain(
      String(fault.payload.machineKey) === 'presse-1' ? 'Kaltumformpresse 1' : 'Kaltumformpresse 3',
    );
    expect(hit!.text).toContain('(Agent)');

    // The next fault of this machine and kind names the earlier one with its log.
    const machineId = String(fault.payload.machineId);
    let next;
    for (let i = 0; i < 200 && !next; i++) {
      await step(firm);
      next = (await eventsOf(firm.tenantId)).find(
        (event) =>
          event.name === 'machine_fault.raised' &&
          event.payload.machineId === machineId &&
          event.payload.faultId !== fault.payload.faultId,
      );
    }
    expect(next).toBeDefined();
    const [task] = (await tasksOfType(firm, 'stoermeldung')).filter(
      (item) => item.id === next!.payload.taskId,
    );
    expect(task!.description).toContain('Frühere Störungen dieser Art (neueste zuerst):');
    expect(task!.description).toContain('Matrizenhalter');
  });

  it('a person reports a fault by hand; the machine stops until the repair', async () => {
    const firm = await fromScenario('fabrik');
    await step(firm);
    const roller = await machineOf(firm, 'rollmaschine-2');
    const reported = await post<{ fault: { faultId: string; taskId: string } }>(
      firm.cookie,
      '/api/machine-faults',
      { machineId: roller.id, description: 'Lautes Klopfen am Antrieb, Maschine angehalten.' },
    );
    expect(reported.status, JSON.stringify(reported.body)).toBe(201);
    const twice = await post<{ reason: string }>(firm.cookie, '/api/machine-faults', {
      machineId: roller.id,
      description: 'Noch einmal dieselbe Störung gemeldet.',
    });
    expect(twice.status).toBe(403);
    expect(twice.body.reason, JSON.stringify(twice.body)).toBe('already_faulted');
    expect((await machine(firm, roller.id)).state).toBe('fault');
    const [task] = await tasksOfType(firm, 'stoermeldung');
    expect(task!.description).toContain('Lautes Klopfen');
    expect(task!.assignee_id).toBe(await maintenanceAgent(firm));
  });
});

describe('maintenance', () => {
  it('stops the machine for the planned time once accepted and resets its wear', async () => {
    const firm = await fromScenario('fabrik');
    await step(firm);
    const press = await machineOf(firm, 'presse-1');
    await order(firm, press.id, 1_000_000);
    await step(firm, 3);
    expect((await machine(firm, press.id)).ageHours).toBeGreaterThan(0);

    const requested = await post<{ maintenance: { taskId: string } }>(
      firm.cookie,
      '/api/machine-maintenances',
      { machineId: press.id, note: 'Stempel prüfen' },
    );
    expect(requested.status, JSON.stringify(requested.body)).toBe(201);
    const taskId = requested.body.maintenance.taskId;
    const agent = asAgent(await maintenanceAgent(firm));
    await catalog.run(database.db, firm.tenantId, agent, 'task.accept', { taskId });
    await step(firm);
    const stopped = await machine(firm, press.id);
    expect(stopped.state).toBe('maintenance');
    expect(stopped.maintenances[0]).toMatchObject({ state: 'running', hours: 4 });

    await catalog.run(database.db, firm.tenantId, agent, 'task.start', { taskId });
    await catalog.run(database.db, firm.tenantId, agent, 'task.document', {
      taskId,
      documentation: 'Stempel und Matrize geprüft, Schmierung erneuert.',
    });
    await step(firm, 4);
    const done = await machine(firm, press.id);
    expect(done.maintenances[0]).toMatchObject({ state: 'done' });
    expect(done.logbook[0]).toMatchObject({ kind: 'maintenance', authorKind: 'agent' });
    // The planned stop counts as planned downtime, not as a loss of availability.
    const planned = done.hours.filter((hour) => hour.state === 'maintenance');
    expect(planned.length).toBeGreaterThan(0);
    expect(planned.every((hour) => hour.plannedDownMinutes === 60)).toBe(true);
    // Wear starts again after the maintenance (at most the hour since).
    expect(done.ageHours).toBeLessThanOrEqual(1);
  });
});

describe('material of another supplier', () => {
  it('changes the scrap by the rule of the scenario', async () => {
    const scrapWith = async (supplierKey: string) => {
      const firm = await fromScenario('lieferantenwechsel', '31');
      await step(firm);
      const purchasing = (await get<PurchasingView>(firm.cookie, '/api/purchasing')).body;
      if (!purchasing.available) throw new Error('no purchasing');
      const wire = purchasing.stock.find((item) => item.key === 'draht-2mm')!;
      const supplier = purchasing.suppliers.find((item) => item.key === supplierKey)!;
      const placed = await post<{ order: { orderId: string } }>(
        firm.cookie,
        '/api/purchase-orders',
        {
          supplierId: supplier.id,
          itemId: wire.id,
          quantity: 50,
        },
      );
      expect(placed.status, JSON.stringify(placed.body)).toBe(201);
      const orderId = await withOwnerConnection(
        async (client) =>
          (
            await client.query<{ id: string }>(
              'select id from purchase_orders where tenant_id = $1',
              [firm.tenantId],
            )
          ).rows[0]!.id,
      );
      const received = await post(firm.cookie, `/api/purchase-orders/${orderId}/receipts`, {
        itemId: wire.id,
        quantity: 50,
      });
      expect(received.status, JSON.stringify(received.body)).toBe(201);
      const press = await machineOf(firm, 'presse-1');
      await order(firm, press.id, 100_000);
      await step(firm);
      const [hour] = (await machine(firm, press.id)).hours.filter((item) => item.produced > 0);
      return hour!;
    };
    const usual = await scrapWith('drahtwerk');
    const other = await scrapWith('drahthandel');
    // 1,800 pieces: 1.2 % scrap with the usual wire, five times that with the other.
    expect(usual.produced).toBe(1800);
    expect(other.produced).toBe(1800);
    expect([21, 22]).toContain(usual.scrap);
    expect(other.scrap).toBe(108);
  });
});

describe('rights', () => {
  it('an actor with the right for machine A only sees nothing of machine B', async () => {
    const firm = await fromScenario('fabrik');
    await step(firm);
    const all = await machines(firm);
    const a = all.machines.find((item) => item.key === 'presse-1')!;
    const b = all.machines.find((item) => item.key === 'presse-3')!;
    const created = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      kind: 'human',
      displayName: 'Mara Stein',
      roleTitle: 'Bedienerin',
      password: TEST_PASSWORD,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const mara = created.body.actor;
    const granted = await post(firm.cookie, `/api/actors/${mara.id}/permissions`, {
      permission: 'machine.read',
      scopeType: 'machine',
      scopeId: a.id,
    });
    expect(granted.status, JSON.stringify(granted.body)).toBe(201);
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: mara.email, password: TEST_PASSWORD },
    });
    expect(login.statusCode, login.body).toBe(200);
    const cookie = sessionCookieOf(login.headers['set-cookie']);

    const seen = await get<MachinesPageView>(cookie, '/api/machines');
    expect(seen.body.machines.map((item) => item.key)).toEqual(['presse-1']);
    expect(seen.body.may).toEqual({ order: false, report: false, maintain: false });
    expect((await get(cookie, `/api/machines/${a.id}`)).status).toBe(200);
    expect((await get(cookie, `/api/machines/${b.id}`)).status).toBe(404);
    const simulation = await get<SimulationView>(cookie, '/api/simulation');
    if (!simulation.body.simulated) throw new Error('not simulated');
    expect(simulation.body.machines?.machines.map((item) => item.key)).toEqual(['presse-1']);
    const denied = await catalog.run(database.db, firm.tenantId, asHuman(mara.id), 'machine.view', {
      machineId: b.id,
    });
    expect(denied.status).toBe('denied');
    const report = await post(cookie, '/api/machine-faults', {
      machineId: a.id,
      description: 'Ich darf hier keine Störung melden.',
    });
    expect(report.status).toBe(403);
  });

  it('no tool of the agents changes a machine or a control', () => {
    const writing = PRODUCTION_ACTIONS.filter((action) => action.effect !== 'read').map(
      (action) => action.name,
    );
    expect(writing.length).toBeGreaterThan(0);
    for (const name of writing) {
      expect(SELECTABLE_AGENT_TOOLS as readonly string[]).not.toContain(name);
    }
    expect(SELECTABLE_AGENT_TOOLS).toContain('machine.view');
    expect(SELECTABLE_AGENT_TOOLS).toContain('machine_fault.history');
  });
});
