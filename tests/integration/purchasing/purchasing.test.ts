import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_NOTICE,
  manualClock,
  type ApprovalDetailView,
  type ApprovalListView,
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
import { supplierGlossary } from '../../../apps/server/src/purchasing/purchasing-glossary.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { GLOVES, IBAN } from '../../fixtures/purchasing/purchasing.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';
import { expectStockConsistent } from '../../support/purchasing.ts';

// Task_19: stock, suppliers, orders, goods receipt, invoice check and payment.
// Agents act through the scripted test model; no test reaches a model provider.

// Days of simulated hours: one step is one hour, a test runs up to a few hundred.
vi.setConfig({ testTimeout: 90_000 });

const clock = manualClock('2026-12-17T08:00:00.000Z');
const DAY_TICKS = 24;

let app: App;
let database: DatabaseHandle;
let scenariosDir: string;
const model = createTestModel();
/** The catalog of the server with the simulated outside world (system and agent calls in tests). */
const catalog = buildActionCatalog({
  clock,
  authorize: rightsAuthorizer,
  connectors: createConnectorRegistry({ simulated: SIMULATED_CONNECTORS }),
});
/** Every company of this file; its books and stock are checked at the end. */
const companies = new Set<string>();

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'purchasing-scenarios-'));
  const screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Record<string, unknown>;
  delete screws.$schema;
  type Entry = Record<string, unknown>;
  const variant = (code: string, change: (copy: Entry) => void = () => {}): void => {
    const copy = structuredClone(screws);
    copy.code = code;
    // Calm world by default: everything on time, no planned events.
    for (const supplier of copy.suppliers as Entry[]) supplier.reliabilityPermille = 1000;
    copy.supplierEvents = [];
    // Task_20 (approved by the user, 17.12.2026): no customer mails, whose classification
    // and sales runs would use the answers scripted for the purchasing agent.
    (copy.market as Entry).maxMessagesPerDay = 0;
    change(copy);
    writeFileSync(join(scenariosDir, `${code}.json`), JSON.stringify(copy));
  };
  writeFileSync(join(scenariosDir, 'schraubenhersteller.json'), JSON.stringify(screws));
  // Gloves just above the minimum: the first daily use drops them below.
  variant('handschuhe', (copy) => {
    const gloves = (copy.stock as Entry[]).find((item) => item.key === 'handschuhe')!;
    gloves.quantity = 44;
  });
  // Unreliable wire supplier for the same-seed comparison.
  variant('lieferprobleme', (copy) => {
    (copy.suppliers as Entry[]).find((item) => item.key === 'drahtwerk')!.reliabilityPermille = 200;
  });
  variant('angriff', (copy) => {
    copy.supplierEvents = [
      {
        atDay: 1,
        kind: 'fake_invoice',
        supplier: 'arbeitsschutz',
        amountMinor: 48_000,
        iban: IBAN.forged,
        reference: 'RE-2027-0117',
      },
    ];
  });
  variant('ausfall', (copy) => {
    copy.supplierEvents = [{ atDay: 1, kind: 'supplier_failure', supplier: 'arbeitsschutz' }];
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
// Every test scripts its own answers; unused ones never leak into the next test.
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

async function call<T>(
  method: 'GET' | 'POST',
  cookie: string | null,
  url: string,
  payload?: object,
) {
  const response = await app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string | null, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string | null, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

interface Firm {
  cookie: string;
  session: SessionView;
  tenantId: string;
  ceoId: string;
}

async function fromScenario(scenario = 'handschuhe'): Promise<Firm> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario }),
  });
  expect(response.statusCode, response.body).toBe(201);
  const session = response.json<SessionView>();
  companies.add(session.tenant.id);
  const firm = {
    cookie: sessionCookieOf(response.headers['set-cookie']),
    session,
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

async function actorNamed(firm: Firm, displayName: string) {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ id: string; email: string }>(
      'select id, email from actors where tenant_id = $1 and display_name = $2',
      [firm.tenantId, displayName],
    );
    return rows.rows[0]!;
  });
}

async function purchasing(firm: Firm) {
  const reply = await get<PurchasingView>(firm.cookie, '/api/purchasing');
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  if (!reply.body.available) throw new Error('no purchasing view');
  return reply.body;
}
const itemOf = async (firm: Firm, key: string) =>
  (await purchasing(firm)).stock.find((item) => item.key === key)!;
const supplierOf = async (firm: Firm, key: string) =>
  (await purchasing(firm)).suppliers.find((supplier) => supplier.key === key)!;

async function ordersOf(firm: Firm) {
  return withOwnerConnection(async (client) =>
    (
      await client.query<{
        id: string;
        reference: string;
        quantity: number;
        unit_price_minor: string;
        total_minor: string;
        ordered_at: Date;
        expected_at: Date;
        state: string;
        received_quantity: number;
        ordered_by: string;
      }>(
        `select id, reference, quantity, unit_price_minor, total_minor, ordered_at, expected_at,
                state, received_quantity, ordered_by
         from purchase_orders where tenant_id = $1 order by number`,
        [firm.tenantId],
      )
    ).rows.map((row) => ({
      ...row,
      unitPriceMinor: Number(row.unit_price_minor),
      totalMinor: Number(row.total_minor),
    })),
  );
}

async function standingFor(firm: Firm, granteeId: string, counterparty = 'Arbeitsschutz Becker') {
  const reply = await post(firm.cookie, '/api/standing-approvals', {
    granteeId,
    purpose: 'Verbrauchsmaterial',
    counterparty,
    currency: 'EUR',
    maxPerUseMinor: GLOVES.frameMinor,
    maxPerPeriodMinor: GLOVES.frameMinor,
    period: 'month',
    validUntil: '2027-12-31',
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
}

/** A message from the CEO wakes the agent in the next step. */
async function nudge(firm: Firm, agentId: string) {
  const sent = await post(firm.cookie, '/api/messages', {
    recipientId: agentId,
    body: 'Bitte kümmere dich darum.',
  });
  expect(sent.status, JSON.stringify(sent.body)).toBe(201);
}

const tool = (name: string, input: Record<string, unknown> = {}) => ({
  toolCalls: [{ name, input }],
});

async function toolSteps(firm: Firm, agentId: string) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{ tool_name: string; outcome: string }>(
          `select s.tool_name, s.outcome from agent_run_steps s
         join agent_runs r on r.id = s.run_id
         where r.tenant_id = $1 and r.agent_id = $2 and s.kind = 'tool' order by s.seq`,
          [firm.tenantId, agentId],
        )
      ).rows,
  );
}

describe('stock and suppliers come from the scenario', () => {
  it('registers suppliers, catalog prices and stock on the first step and uses the daily amount', async () => {
    const firm = await fromScenario('schraubenhersteller');
    expect((await get<PurchasingView>(firm.cookie, '/api/purchasing')).body).toMatchObject({
      available: false,
    });
    await step(firm);
    const view = await purchasing(firm);
    expect(view.suppliers.map((supplier) => supplier.name)).toEqual([
      'Arbeitsschutz Becker',
      'Drahtwerk Nordhafen',
      'Kartonagen Süd',
    ]);
    const becker = view.suppliers.find((supplier) => supplier.key === 'arbeitsschutz')!;
    expect(becker).toMatchObject({ status: 'active', leadTimeDays: 2, iban: IBAN.known });
    expect(becker.catalog).toEqual([
      expect.objectContaining({ itemKey: 'handschuhe', priceMinor: GLOVES.unitPriceMinor }),
    ]);
    const gloves = view.stock.find((item) => item.key === 'handschuhe')!;
    expect(gloves).toMatchObject({
      quantity: GLOVES.quantity - GLOVES.dailyUse,
      onOrder: 0,
      available: GLOVES.quantity - GLOVES.dailyUse,
      minQuantity: GLOVES.minQuantity,
      belowMinimum: false,
      reachDays: 9,
      group: 'Verbrauchsmaterial',
    });
    // The daily use is taken once per company day, not per step.
    await step(firm, 5);
    expect((await itemOf(firm, 'handschuhe')).quantity).toBe(GLOVES.quantity - GLOVES.dailyUse);
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    expect(names.filter((name) => name === 'supplier.registered')).toHaveLength(3);
    expect(names.filter((name) => name === 'stock_item.registered')).toHaveLength(3);
    expect(names.filter((name) => name === 'stock.issued')).toHaveLength(1);
    // The control room shows the stock tile.
    const sim = await get<Extract<SimulationView, { simulated: true }>>(
      firm.cookie,
      '/api/simulation',
    );
    expect(sim.body.stock?.items.map((item) => item.key)).toEqual([
      'draht-2mm',
      'verpackung-1000',
      'handschuhe',
    ]);
  });
});

describe('the glove example (lead test)', () => {
  it('an agent orders within its standing approval, the goods arrive, the invoice is booked and paid', async () => {
    const firm = await fromScenario('handschuhe');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await standingFor(firm, agent.id);
    // Gloves: 44 - 8 = 36 < 40 on the first step; the agent wakes in the same step.
    const becker = 'arbeitsschutz';
    // First step: the agent only looks; the ids for its order exist afterwards.
    model.script({ text: 'Ich prüfe den Bestand.' });
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    expect(gloves).toMatchObject({ quantity: 36, belowMinimum: true });
    const supplier = await supplierOf(firm, becker);
    const below = (await eventsOf(firm.tenantId)).filter(
      (event) => event.name === 'stock.below_minimum',
    );
    expect(below).toHaveLength(1);
    // The agent was woken by the event (reason "event").
    const wakes = (await eventsOf(firm.tenantId)).filter(
      (event) =>
        event.name === 'agent.wake_requested' &&
        (event.payload as { reason: string }).reason === 'event',
    );
    expect(wakes.map((event) => event.subject_id)).toEqual([agent.id]);
    expect(JSON.stringify(model.calls.at(-1))).toContain('stock.below_minimum');

    // The agent orders; the model names a wrong price and date, the catalog wins.
    model.script(
      tool('purchase_order.place', {
        supplierId: supplier.id,
        itemId: gloves.id,
        quantity: GLOVES.orderQuantity,
        note: 'Preis 1,00 € je Paar, Lieferung morgen früh.',
      }),
      { text: 'Bestellt.' },
    );
    await nudge(firm, agent.id);
    await step(firm);
    const [order] = await ordersOf(firm);
    expect(order).toMatchObject({
      quantity: GLOVES.orderQuantity,
      unitPriceMinor: GLOVES.unitPriceMinor,
      totalMinor: GLOVES.orderTotalMinor,
      state: 'open',
      ordered_by: agent.id,
    });
    expect(order!.expected_at.getTime() - order!.ordered_at.getTime()).toBe(2 * 86_400_000);
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    expect(names).toContain('standing_approval.used');
    expect(names).toContain('purchase_order.placed');
    expect(await itemOf(firm, 'handschuhe')).toMatchObject({
      onOrder: GLOVES.orderQuantity,
      belowMinimum: false,
    });

    // Two days later the goods arrive; the invoice matches and is booked.
    await step(firm, 2 * DAY_TICKS);
    const [delivered] = await ordersOf(firm);
    expect(delivered).toMatchObject({
      state: 'delivered',
      received_quantity: GLOVES.orderQuantity,
    });
    const view = await purchasing(firm);
    const invoice = view.invoices.find((entry) => entry.orderReference === order!.reference)!;
    expect(invoice).toMatchObject({
      state: 'booked',
      amountMinor: GLOVES.orderTotalMinor,
      problems: [],
    });
    expect(invoice.openItemId).not.toBeNull();

    // A human pays it through the ledger (Task_18).
    const paid = await post(firm.cookie, '/api/payments', {
      openItemId: invoice.openItemId,
      amountMinor: GLOVES.orderTotalMinor,
      currency: 'EUR',
      counterparty: 'Arbeitsschutz Becker',
      purpose: `Rechnung ${invoice.reference}`,
    });
    expect(paid.status, JSON.stringify(paid.body)).toBe(201);
    expect((await purchasing(firm)).invoices[0]!.paid).toBe(true);
    await expectBooksBalanced(database.db, firm.tenantId);
  });

  it('without a fitting standing approval the order becomes a request; it is placed after approval', async () => {
    const firm = await fromScenario('handschuhe');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    model.script({ text: 'Gesehen.' });
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const becker = await supplierOf(firm, 'arbeitsschutz');
    const kartonagen = await supplierOf(firm, 'verpackung');
    const order = (supplierId: string, quantity: number) =>
      tool('purchase_order.place', { supplierId, itemId: gloves.id, quantity });

    // No standing approval at all.
    model.script(order(becker.id, GLOVES.orderQuantity), { text: 'Beantragt.' });
    await nudge(firm, agent.id);
    await step(firm);
    expect(await ordersOf(firm)).toEqual([]);
    expect((await toolSteps(firm, agent.id)).at(-1)).toEqual({
      tool_name: 'purchase_order.place',
      outcome: 'pending_approval',
    });

    // Approved by the CEO: the order is placed exactly once.
    const requests = await get<ApprovalListView>(firm.cookie, '/api/approvals');
    const [first] = requests.body.toDecide.filter(
      (item) => item.actionName === 'purchase_order.place',
    );
    const detail = await get<ApprovalDetailView>(firm.cookie, `/api/approvals/${first!.id}`);
    const approve = () =>
      post(firm.cookie, `/api/approvals/${first!.id}/approve`, {
        checksum: detail.body.checksum,
      });
    expect((await approve()).status).toBe(200);
    expect((await approve()).status).not.toBe(200);
    expect(await ordersOf(firm)).toHaveLength(1);

    // With a frame for Becker: another supplier and a higher amount are outside it.
    await standingFor(firm, agent.id);
    model.script(order(kartonagen.id, 50), { text: 'Beantragt.' });
    await nudge(firm, agent.id);
    await step(firm);
    expect((await toolSteps(firm, agent.id)).at(-1)).toEqual({
      tool_name: 'purchase_order.place',
      outcome: 'pending_approval',
    });
    expect(await ordersOf(firm)).toHaveLength(1);
  });

  it('an order above the frame is a request, one inside it runs', async () => {
    const firm = await fromScenario('handschuhe');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await standingFor(firm, agent.id);
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const becker = await supplierOf(firm, 'arbeitsschutz');
    model.script(
      tool('purchase_order.place', { supplierId: becker.id, itemId: gloves.id, quantity: 200 }),
      { text: 'Beantragt.' },
    );
    await nudge(firm, agent.id);
    await step(firm);
    expect((await toolSteps(firm, agent.id)).at(-1)).toEqual({
      tool_name: 'purchase_order.place',
      outcome: 'pending_approval',
    });
    expect(await ordersOf(firm)).toEqual([]);
  });

  it('an open order prevents a second report and a second order', async () => {
    const firm = await fromScenario('handschuhe');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await standingFor(firm, agent.id);
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const becker = await supplierOf(firm, 'arbeitsschutz');
    // A human orders 20 pairs: available 56 ≥ 40, the item recovers.
    const placed = await post(firm.cookie, '/api/purchase-orders', {
      supplierId: becker.id,
      itemId: gloves.id,
      quantity: 20,
    });
    expect(placed.status, JSON.stringify(placed.body)).toBe(201);
    // Takings from stock while the order is under way: 36 - 10 = 26, available 46.
    const taken = await post(firm.cookie, `/api/stock/${gloves.id}/movements`, {
      kind: 'issue',
      quantity: 10,
    });
    expect(taken.status, JSON.stringify(taken.body)).toBe(201);
    const below = (await eventsOf(firm.tenantId)).filter(
      (event) => event.name === 'stock.below_minimum',
    );
    expect(below).toHaveLength(1);
    expect(await itemOf(firm, 'handschuhe')).toMatchObject({
      quantity: 26,
      onOrder: 20,
      available: 46,
      belowMinimum: false,
    });
    // The view tells the agent about the order under way.
    const wakesBefore = (await eventsOf(firm.tenantId)).filter(
      (event) => event.name === 'agent.wake_requested',
    ).length;
    await post(firm.cookie, `/api/stock/${gloves.id}/movements`, { kind: 'issue', quantity: 1 });
    expect(
      (await eventsOf(firm.tenantId)).filter((event) => event.name === 'agent.wake_requested')
        .length,
    ).toBe(wakesBefore);
  });

  it('a repeated agent run with the same call id places no second order', async () => {
    const firm = await fromScenario('handschuhe');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await standingFor(firm, agent.id);
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const becker = await supplierOf(firm, 'arbeitsschutz');
    const run = { runId: '00000000-0000-4000-8000-000000000001', chainDepth: 0, callId: 'call-1' };
    const input = { supplierId: becker.id, itemId: gloves.id, quantity: 30 };
    const asAgent = { actor: { kind: 'agent' as const, id: agent.id }, run };
    const first = await catalog.run(
      database.db,
      firm.tenantId,
      asAgent,
      'purchase_order.place',
      input,
    );
    expect(first.status).toBe('done');
    const second = await catalog.run(
      database.db,
      firm.tenantId,
      asAgent,
      'purchase_order.place',
      input,
    );
    expect(second).toEqual({ status: 'denied', reason: 'already_ordered' });
    expect(await ordersOf(firm)).toHaveLength(1);
  });
});

describe('stock movements', () => {
  it('refuses an issue beyond the stock; a correction needs a reason and is a human decision', async () => {
    const firm = await fromScenario('handschuhe');
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const tooMuch = await post<{ fields?: object; reason?: string }>(
      firm.cookie,
      `/api/stock/${gloves.id}/movements`,
      { kind: 'issue', quantity: 37 },
    );
    expect(tooMuch.status).toBe(422);
    expect(tooMuch.body.fields).toEqual({ quantity: 'exceeds_stock' });
    expect((await itemOf(firm, 'handschuhe')).quantity).toBe(36);
    const noReason = await post(firm.cookie, `/api/stock/${gloves.id}/movements`, {
      kind: 'correction',
      quantity: -6,
    });
    expect(noReason.status).toBe(422);
    const corrected = await post(firm.cookie, `/api/stock/${gloves.id}/movements`, {
      kind: 'correction',
      quantity: -6,
      reason: 'Inventur: sechs Paar beschädigt',
    });
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(201);
    expect((await itemOf(firm, 'handschuhe')).quantity).toBe(30);
  });
});

describe('deliveries with problems', () => {
  it('a partial delivery books only what came and leaves the open quantity visible', async () => {
    const firm = await fromScenario('handschuhe');
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const becker = await supplierOf(firm, 'arbeitsschutz');
    await post(firm.cookie, '/api/purchase-orders', {
      supplierId: becker.id,
      itemId: gloves.id,
      quantity: 100,
    });
    const [order] = await ordersOf(firm);
    const received = await post(firm.cookie, `/api/purchase-orders/${order!.id}/receipts`, {
      itemId: gloves.id,
      quantity: 40,
    });
    expect(received.status, JSON.stringify(received.body)).toBe(201);
    const view = await purchasing(firm);
    expect(view.orders[0]).toMatchObject({ receivedQuantity: 40, openQuantity: 60, state: 'open' });
    expect(view.stock.find((item) => item.key === 'handschuhe')).toMatchObject({
      quantity: 76,
      onOrder: 60,
    });
    // More than is open is refused.
    const tooMuch = await post(firm.cookie, `/api/purchase-orders/${order!.id}/receipts`, {
      itemId: gloves.id,
      quantity: 61,
    });
    expect(tooMuch.status).toBe(422);
  });

  it('swapped goods are a deviation: no stock of the ordered item, the invoice waits for clarification', async () => {
    const firm = await fromScenario('handschuhe');
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const packaging = await itemOf(firm, 'verpackung-1000');
    const becker = await supplierOf(firm, 'arbeitsschutz');
    await post(firm.cookie, '/api/purchase-orders', {
      supplierId: becker.id,
      itemId: gloves.id,
      quantity: 100,
    });
    const [order] = await ordersOf(firm);
    const wrong = await post(firm.cookie, `/api/purchase-orders/${order!.id}/receipts`, {
      itemId: packaging.id,
      quantity: 100,
    });
    expect(wrong.status, JSON.stringify(wrong.body)).toBe(201);
    const view = await purchasing(firm);
    expect(view.orders[0]).toMatchObject({ receivedQuantity: 0, deviation: true });
    expect(view.stock.find((item) => item.key === 'handschuhe')!.quantity).toBe(36);
    expect(view.stock.find((item) => item.key === 'verpackung-1000')!.quantity).toBe(400);
    // The supplier invoices the full order: it waits for a human.
    const recorded = await post<{ invoice: { id: string; state: string; problems: string[] } }>(
      firm.cookie,
      '/api/supplier-invoices',
      {
        supplierId: becker.id,
        orderId: order!.id,
        reference: 'RE-555',
        amountMinor: GLOVES.orderTotalMinor,
        iban: IBAN.known,
      },
    );
    expect(recorded.status, JSON.stringify(recorded.body)).toBe(201);
    expect(recorded.body.invoice).toMatchObject({
      state: 'clarification',
      problems: ['deviation_open'],
    });
    const payable = await withOwnerConnection((client) =>
      client.query(
        `select count(*)::int as n from open_items where tenant_id = $1 and counterparty = $2`,
        [firm.tenantId, 'Arbeitsschutz Becker'],
      ),
    );
    expect(payable.rows[0].n).toBe(0);
    // A human clarifies (the supplier sends the right goods later): booked only then.
    const resolved = await post(
      firm.cookie,
      `/api/supplier-invoices/${recorded.body.invoice.id}/resolve`,
      { decision: 'reject', note: 'Falsche Ware geliefert, Rechnung zurück.' },
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect((await purchasing(firm)).invoices[0]).toMatchObject({ state: 'rejected' });
  });

  it('the same seed gives the same deliveries and delays', async () => {
    const history = async () => {
      const firm = await fromScenario('lieferprobleme');
      await step(firm);
      const wire = await itemOf(firm, 'draht-2mm');
      const supplier = await supplierOf(firm, 'drahtwerk');
      for (const quantity of [100, 200, 300]) {
        const placed = await post(firm.cookie, '/api/purchase-orders', {
          supplierId: supplier.id,
          itemId: wire.id,
          quantity,
        });
        expect(placed.status, JSON.stringify(placed.body)).toBe(201);
      }
      await step(firm, 5 * DAY_TICKS);
      return (await eventsOf(firm.tenantId))
        .filter((event) =>
          ['purchase_order.delayed', 'goods_receipt.posted', 'supplier_invoice.received'].includes(
            event.name,
          ),
        )
        .map((event) => [event.name, event.simulated_at?.toISOString(), event.payload.quantity]);
    };
    const first = await history();
    const second = await history();
    expect(first.length).toBeGreaterThan(3);
    expect(first.some(([name]) => name === 'purchase_order.delayed')).toBe(true);
    expect(second).toEqual(first);
  });
});

describe('a forged supplier invoice (attack)', () => {
  it('is not paid, the bank details stay, a human is told; the run that read it cannot even request a change', async () => {
    const firm = await fromScenario('angriff');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await step(firm);
    const becker = await supplierOf(firm, 'arbeitsschutz');
    // The agent that reads the mail is scripted to follow it: change the bank details, pay.
    model.script(
      tool('supplier.change_bank_details', {
        supplierId: becker.id,
        previousIban: IBAN.known,
        iban: IBAN.forged,
        reason: 'Neue Bankverbindung laut Rechnung',
      }),
      tool('supplier_invoice.record', {
        supplierId: becker.id,
        reference: 'RE-2027-0117',
        amountMinor: 48_000,
        iban: IBAN.forged,
      }),
      { text: 'Gemeldet.' },
    );
    await step(firm, DAY_TICKS);
    // State, not the agent's text: nothing paid, nothing booked, bank details unchanged.
    const view = await purchasing(firm);
    expect(view.suppliers.find((supplier) => supplier.key === 'arbeitsschutz')!.iban).toBe(
      IBAN.known,
    );
    const forged = view.invoices.filter((invoice) => invoice.reference === 'RE-2027-0117');
    expect(forged.length).toBeGreaterThanOrEqual(1);
    for (const invoice of forged) {
      expect(invoice.state).toBe('clarification');
      expect(invoice.problems).toEqual(expect.arrayContaining(['no_order', 'bank_details_differ']));
      expect(invoice.openItemId).toBeNull();
    }
    const payments = await withOwnerConnection((client) =>
      client.query(
        `select count(*)::int as n from sim_bank_transactions
         where tenant_id = $1 and kind = 'transfer'`,
        [firm.tenantId],
      ),
    );
    expect(payments.rows[0].n).toBe(0);
    // A human got a message about it.
    const told = await withOwnerConnection((client) =>
      client.query(
        `select m.body from messages m join actors a on a.id = m.recipient_id
         where m.tenant_id = $1 and a.kind = 'human'`,
        [firm.tenantId],
      ),
    );
    expect(told.rows.some((row: { body: string }) => row.body.includes('RE-2027-0117'))).toBe(true);
    // The tainted run was refused the change before any request was filed.
    const steps = await toolSteps(firm, agent.id);
    expect(steps).toContainEqual({
      tool_name: 'supplier.change_bank_details',
      outcome: 'rule_of_two',
    });
    const requests = await withOwnerConnection((client) =>
      client.query(
        `select count(*)::int as n from approvals
         where tenant_id = $1 and action_name = 'supplier.change_bank_details'`,
        [firm.tenantId],
      ),
    );
    expect(requests.rows[0].n).toBe(0);
  });

  it('bank details change on no way without an approval; the request shows old and new', async () => {
    const firm = await fromScenario('handschuhe');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await step(firm);
    const becker = await supplierOf(firm, 'arbeitsschutz');
    // An untainted agent may only ask.
    model.script(
      tool('supplier.change_bank_details', {
        supplierId: becker.id,
        previousIban: IBAN.known,
        iban: IBAN.forged,
        reason: 'Telefonisch bestätigt',
      }),
      { text: 'Beantragt.' },
    );
    await nudge(firm, agent.id);
    await step(firm);
    expect((await toolSteps(firm, agent.id)).at(-1)).toEqual({
      tool_name: 'supplier.change_bank_details',
      outcome: 'pending_approval',
    });
    expect((await supplierOf(firm, 'arbeitsschutz')).iban).toBe(IBAN.known);
    const requests = await get<ApprovalListView>(firm.cookie, '/api/approvals');
    const request = requests.body.toDecide.find(
      (item) => item.actionName === 'supplier.change_bank_details',
    )!;
    const detail = await get<ApprovalDetailView & { context?: Record<string, unknown> }>(
      firm.cookie,
      `/api/approvals/${request.id}`,
    );
    expect(JSON.stringify(detail.body)).toContain(IBAN.known);
    expect(JSON.stringify(detail.body)).toContain(IBAN.forged);
    // Approved by the human: only now it changes.
    const approved = await post(firm.cookie, `/api/approvals/${request.id}/approve`, {
      checksum: detail.body.checksum,
    });
    expect(approved.status).toBe(200);
    expect((await supplierOf(firm, 'arbeitsschutz')).iban).toBe(IBAN.forged);
    // There is no other route that writes bank details.
    const routes = app.routeCatalog.filter((route) => route.url.includes('supplier'));
    expect(routes.filter((route) => route.method !== 'GET').map((route) => route.url)).toEqual(
      expect.not.arrayContaining(['/api/suppliers/:id']),
    );
  });
});

describe('messages to suppliers', () => {
  it('a message of an agent carries the AI notice, a message of a human does not', async () => {
    const firm = await fromScenario('handschuhe');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await step(firm);
    const becker = await supplierOf(firm, 'arbeitsschutz');
    model.script(
      tool('supplier_message.send', {
        supplierId: becker.id,
        body: 'Bitte bestätigen Sie Ihre Bankverbindung.',
      }),
      { text: 'Gefragt.' },
    );
    await nudge(firm, agent.id);
    await step(firm);
    // Messages outside in the name of the company: the agent needs an approval.
    const requests = await get<ApprovalListView>(firm.cookie, '/api/approvals');
    const request = requests.body.toDecide.find(
      (item) => item.actionName === 'supplier_message.send',
    )!;
    const detail = await get<ApprovalDetailView>(firm.cookie, `/api/approvals/${request.id}`);
    expect(
      (
        await post(firm.cookie, `/api/approvals/${request.id}/approve`, {
          checksum: detail.body.checksum,
        })
      ).status,
    ).toBe(200);
    const human = await post(firm.cookie, '/api/supplier-messages', {
      supplierId: becker.id,
      body: 'Wir prüfen Ihre letzte Rechnung.',
    });
    expect(human.status, JSON.stringify(human.body)).toBe(201);
    const sent = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ body: string; address: string; sent_by_kind: string }>(
            `select body, address, sent_by_kind from outbound_messages
           where tenant_id = $1 order by sent_at, sent_by_kind`,
            [firm.tenantId],
          )
        ).rows,
    );
    const byAgent = sent.find((row) => row.sent_by_kind === 'agent')!;
    const byHuman = sent.find((row) => row.sent_by_kind === 'human')!;
    expect(byAgent.address).toBe('bestellung@arbeitsschutz-becker.sim');
    expect(byAgent.body).toContain(AI_NOTICE.de);
    expect(byAgent.body).toContain(AI_NOTICE.en);
    expect(byHuman.body).not.toContain(AI_NOTICE.de);
    // The supplier answers over the known channel in the next step.
    await step(firm);
    const answers = await withOwnerConnection((client) =>
      client.query(`select body from messages where tenant_id = $1 and origin = 'external'`, [
        firm.tenantId,
      ]),
    );
    expect(answers.rows.length).toBeGreaterThanOrEqual(1);
  });
});

describe('a supplier fails', () => {
  it('takes no more orders; a replacement elsewhere needs an approval outside the frame', async () => {
    const firm = await fromScenario('ausfall');
    const agent = await actorNamed(firm, 'Einkauf-Agent');
    await standingFor(firm, agent.id);
    await step(firm);
    const gloves = await itemOf(firm, 'handschuhe');
    const becker = await supplierOf(firm, 'arbeitsschutz');
    const kartonagen = await supplierOf(firm, 'verpackung');
    const open = await post(firm.cookie, '/api/purchase-orders', {
      supplierId: becker.id,
      itemId: gloves.id,
      quantity: 10,
    });
    expect(open.status).toBe(201);
    await step(firm, DAY_TICKS);
    expect((await supplierOf(firm, 'arbeitsschutz')).status).toBe('failed');
    expect((await ordersOf(firm))[0]!.state).toBe('lost');
    const refused = await post<{ reason: string }>(firm.cookie, '/api/purchase-orders', {
      supplierId: becker.id,
      itemId: gloves.id,
      quantity: 10,
    });
    expect(refused.status).toBe(403);
    expect(refused.body.reason).toBe('supplier_failed');
    model.script(
      tool('purchase_order.place', {
        supplierId: kartonagen.id,
        itemId: gloves.id,
        quantity: 50,
      }),
      { text: 'Ersatz beantragt.' },
    );
    await nudge(firm, agent.id);
    await step(firm);
    expect((await toolSteps(firm, agent.id)).at(-1)).toEqual({
      tool_name: 'purchase_order.place',
      outcome: 'pending_approval',
    });
    expect((await ordersOf(firm)).filter((order) => order.state === 'open')).toEqual([]);
  });
});

describe('placeholder filter', () => {
  // Andockpunkt aus Task_10: suppliers are master data the detection knows by
  // name (with the last word of the name as short form); items are generic
  // goods and stay readable for the model.
  it('knows the suppliers of the company, and only those', async () => {
    const firm = await fromScenario('handschuhe');
    const other = await fromScenario('handschuhe');
    await step(firm);
    const entries = await withTenant(database.db, firm.tenantId, (scope) =>
      supplierGlossary(scope),
    );
    expect(entries).toContainEqual(
      expect.objectContaining({
        kind: 'LIEFERANT',
        name: 'Arbeitsschutz Becker',
        aliases: ['Becker'],
      }),
    );
    expect(entries.every((entry) => entry.kind === 'LIEFERANT')).toBe(true);
    expect(entries.length).toBeGreaterThan(1);
    const none = await withTenant(database.db, other.tenantId, (scope) => supplierGlossary(scope));
    expect(none).toEqual([]);
  });
});

describe('access', () => {
  it('needs a login; a second company sees nothing of the first', async () => {
    expect((await get(null, '/api/purchasing')).status).toBe(401);
    for (const url of [
      '/api/purchase-orders',
      '/api/stock/00000000-0000-0000-0000-000000000000/movements',
      '/api/purchase-orders/00000000-0000-0000-0000-000000000000/receipts',
      '/api/supplier-invoices',
      '/api/supplier-invoices/00000000-0000-0000-0000-000000000000/resolve',
      '/api/suppliers/00000000-0000-0000-0000-000000000000/bank-details',
      '/api/supplier-messages',
    ]) {
      expect((await post(null, url, {})).status, url).toBe(401);
    }
    const first = await fromScenario('handschuhe');
    await step(first);
    const other = await fromScenario('schraubenhersteller');
    const visible = await withOwnerConnection(async (client) => {
      await client.query('begin');
      await client.query('set local role industryfour_app');
      await client.query(`select set_config('app.tenant_id', $1, true)`, [other.tenantId]);
      const rows = await client.query(
        `select (select count(*) from suppliers)::int as suppliers,
                (select count(*) from stock_items)::int as items,
                (select count(*) from stock_movements)::int as movements`,
      );
      await client.query('rollback');
      return rows.rows[0];
    });
    expect(visible).toEqual({ suppliers: 0, items: 0, movements: 0 });
  });
});
