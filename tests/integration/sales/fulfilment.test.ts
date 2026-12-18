import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  manualClock,
  type LedgerView,
  type SalesOrderChainView,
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
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';
import { expectStockConsistent } from '../../support/purchasing.ts';
import { expectOrdersConsistent } from '../../support/sales.ts';

// Task_26: from the order to the payment (concept 5.4, 5.5, 8). An accepted
// offer makes one production order (or goes from finished goods), the goods
// leave complete when the order is done, the invoice is booked as a receivable
// and the customer pays after the payment term through the simulated bank. High
// scrap or a late delivery makes a complaint that comes in as a mail and becomes
// a task. Every link of the chain can be reached from the others.

vi.setConfig({ testTimeout: 300_000 });

const clock = manualClock('2026-12-18T08:00:00.000Z');
/** Day 1 of the company starts after 16 steps (start 08:00), every later day 24 steps on. */
const FIRST_STEP_OF_DAY = (day: number) => 16 + 24 * (day - 1);

let app: App;
let database: DatabaseHandle;
let scenariosDir: string;
let screws: Entry;
const model = createTestModel();
const catalog = buildActionCatalog({
  clock,
  authorize: rightsAuthorizer,
  connectors: createConnectorRegistry({ simulated: SIMULATED_CONNECTORS }),
});
const companies = new Set<string>();

type Entry = Record<string, unknown>;

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'fulfilment-scenarios-'));
  screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Entry;
  delete screws.$schema;
  const variant = (code: string, change: (copy: Entry) => void = () => {}): void => {
    const copy = structuredClone(screws);
    copy.code = code;
    // Calm world: suppliers on time, machines that do not fail, no planned events.
    for (const supplier of copy.suppliers as Entry[]) supplier.reliabilityPermille = 1000;
    copy.supplierEvents = [];
    copy.marketEvents = [];
    for (const machine of copy.machines as Entry[]) machine.mtbfHours = 1_000_000;
    const market = copy.market as Entry;
    // One request a day, always 16 000 pieces; customers who always accept.
    market.maxMessagesPerDay = 1;
    market.quantitySpreadPermille = 0;
    for (const customer of copy.customers as Entry[]) customer.meanOrderQuantity = 16_000;
    market.offerAcceptBasePermille = 1000;
    market.offerPriceTolerancePermille = 1_000_000;
    market.offerLateToleranceDays = 100_000;
    // Task_26: customers pay two days after the goods arrived, nobody late, no complaints.
    market.paymentTermDays = 2;
    market.paymentDelayPermille = 0;
    market.paymentDelayDays = 0;
    market.complaintScrapPermille = 1000;
    market.complaintLateDays = 100_000;
    change(copy);
    writeFileSync(join(scenariosDir, `${code}.json`), JSON.stringify(copy));
  };
  variant('abwicklung');
  variant('ausschuss', (copy) => {
    for (const machine of copy.machines as Entry[]) machine.scrapRatePermille = 200;
    (copy.market as Entry).complaintScrapPermille = 50;
  });
  variant('verspaetet', (copy) => {
    (copy.market as Entry).complaintLateDays = 0;
  });
  variant('saeumig', (copy) => {
    (copy.market as Entry).paymentDelayPermille = 1000;
    (copy.market as Entry).paymentDelayDays = 3;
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
    await expectOrdersConsistent(database.db, tenantId);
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
  tick: number;
}

type Actor = { kind: 'human' | 'agent' | 'system'; id: string };
const human = (id: string): Actor => ({ kind: 'human', id });
const system = (firm: Firm): Actor => ({ kind: 'system', id: firm.tenantId });

async function act(firm: Firm, actor: Actor, name: string, input: object) {
  return withTenant(database.db, firm.tenantId, (scope) =>
    catalog.execute(scope, { actor }, name, input),
  );
}
async function done<T = Record<string, unknown>>(
  firm: Firm,
  actor: Actor,
  name: string,
  input: object,
): Promise<T> {
  const outcome = await act(firm, actor, name, input);
  expect(outcome, `${name}: ${JSON.stringify(outcome)}`).toMatchObject({ status: 'done' });
  return (outcome as { result: T }).result;
}

/** Text of a classification by the decision model (Task_14). */
const classified = (category: string) => ({
  text: JSON.stringify({ category, confidence: 'high', reason: 'Kundenmail', fields: {} }),
});

/**
 * One step; the script always holds one answer, so that a complaint coming in
 * in this step is classified as one. Agent runs of earlier steps may take the
 * answer (it is plain text to them); the next step refills it.
 */
const step = async (firm: Firm, times = 1) => {
  for (let i = 0; i < times; i++) {
    if (model.remaining() === 0) model.script(classified('reklamation'));
    const result = await app.simulation.step(firm.tenantId);
    expect(result.status).toBe('stepped');
    firm.tick += 1;
  }
};
const stepIntoDay = async (firm: Firm, day: number) =>
  step(firm, FIRST_STEP_OF_DAY(day) - firm.tick);
/** Steps until the check holds, at most `limit` steps. */
async function stepUntil(firm: Firm, check: () => Promise<boolean>, limit: number) {
  for (let i = 0; i < limit; i++) {
    if (await check()) return;
    await step(firm);
  }
  expect(await check(), `not reached within ${limit} steps`).toBe(true);
}

const wordingCalls = () =>
  (screws.customers as Entry[]).length * (screws.productKinds as Entry[]).length * 2;
const LETTER = 'Vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen wie folgt an.';

/** A company with offer prices and the classified request of day 0. */
async function company(scenario: string): Promise<Firm> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario }),
  });
  expect(response.statusCode, response.body).toBe(201);
  const session = response.json<SessionView>();
  companies.add(session.tenant.id);
  const firm: Firm = {
    cookie: sessionCookieOf(response.headers['set-cookie']),
    tenantId: session.tenant.id,
    ceoId: session.actor.id,
    tick: 0,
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
  model.script(...Array.from({ length: wordingCalls() }, () => ({ text: 'Guten Tag.' })));
  model.script(classified('anfrage'));
  const first = await app.simulation.step(firm.tenantId);
  expect(first.status).toBe('stepped');
  firm.tick = 1;
  for (const kind of screws.productKinds as Entry[]) {
    if (kind.launched === false) continue;
    await done(firm, human(firm.ceoId), 'market_offer.set', {
      productKind: kind.key,
      priceMinor: kind.referencePriceMinor,
    });
  }
  return firm;
}

interface RequestRow {
  id: string;
  number: number;
  request_type: string;
  task_id: string | null;
  category: string | null;
  sales_order_id: string | null;
}
async function requestsOf(firm: Firm): Promise<RequestRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<RequestRow>(
          `select r.id, r.number, r.request_type, m.task_id, k.category_code as category,
                  r.sales_order_id
           from customer_requests r
           join messages m on m.tenant_id = r.tenant_id and m.id = r.message_id
           left join message_classifications k on k.message_id = m.id
           where r.tenant_id = $1 order by r.number`,
          [firm.tenantId],
        )
      ).rows,
  );
}

/** The managing director answers the request of day 0; the customer accepts on day 1. */
async function orderOfDayOne(firm: Firm): Promise<OrderRow> {
  const [request] = await requestsOf(firm);
  expect(request?.task_id).not.toBeNull();
  await done(firm, human(firm.ceoId), 'offer.draft', { taskId: request!.task_id, letter: LETTER });
  await done(firm, human(firm.ceoId), 'offer.send', { taskId: request!.task_id, revision: 1 });
  await stepIntoDay(firm, 1);
  const orders = await ordersOf(firm);
  expect(orders).toHaveLength(1);
  return orders[0]!;
}

interface OrderRow {
  id: string;
  number: number;
  quantity: number;
  total_minor: string;
  delivery_day: number;
  status: string;
}
async function ordersOf(firm: Firm): Promise<OrderRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<OrderRow>(
          `select id, number, quantity, total_minor, delivery_day, status from sales_orders
           where tenant_id = $1 order by number`,
          [firm.tenantId],
        )
      ).rows,
  );
}

async function productionOrdersOf(firm: Firm) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{
          id: string;
          sales_order_id: string | null;
          quantity: number;
          state: string;
          machine_id: string;
          good: number;
        }>(
          `select id, sales_order_id, quantity, state, machine_id, good from production_orders
           where tenant_id = $1 order by number`,
          [firm.tenantId],
        )
      ).rows,
  );
}

interface DeliveryRow {
  id: string;
  sales_order_id: string;
  quantity: number;
  from_stock: boolean;
  shipped_day: number;
  arrival_day: number;
  late_days: number;
  pay_day: number;
  payment_delayed: boolean;
  open_item_id: string;
}
async function deliveriesOf(firm: Firm): Promise<DeliveryRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<DeliveryRow>(
          `select id, sales_order_id, quantity, from_stock, shipped_day, arrival_day, late_days,
                  pay_day, payment_delayed, open_item_id
           from deliveries where tenant_id = $1 order by number`,
          [firm.tenantId],
        )
      ).rows,
  );
}

async function receivable(firm: Firm, openItemId: string) {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{
      reference: string;
      counterparty: string;
      amount_minor: string;
      remainder: string;
    }>(
      `select i.reference, i.counterparty, i.amount_minor,
              (select sum(l.debit_minor - l.credit_minor) from journal_lines l
               where l.tenant_id = i.tenant_id and l.open_item_id = i.id) as remainder
       from open_items i where i.tenant_id = $1 and i.id = $2`,
      [firm.tenantId, openItemId],
    );
    return rows.rows[0]!;
  });
}

async function paymentsOf(firm: Firm) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{ idempotency_key: string }>(
          `select idempotency_key from journal_entries
           where tenant_id = $1 and kind = 'payment_in' order by seq`,
          [firm.tenantId],
        )
      ).rows,
  );
}

async function finishedGoods(firm: Firm, kind: string): Promise<number> {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ quantity: number }>(
      'select quantity from finished_goods where tenant_id = $1 and product_kind = $2',
      [firm.tenantId, kind],
    );
    return rows.rows[0]?.quantity ?? 0;
  });
}

/** The order handling again by hand: everything is done already. */
async function fulfilAgain(firm: Firm, day: number) {
  const outcome = await act(firm, system(firm), 'sales.fulfil', { day });
  expect(outcome).toMatchObject({ status: 'denied', reason: 'nothing_due' });
}

const delivered = (firm: Firm) => async () => (await deliveriesOf(firm)).length > 0;

describe('from the order to the payment (lead test)', () => {
  it('one production order, complete delivery, receivable, payment after the term: settled, books balanced, chain from the payment back to the customer mail', async () => {
    const firm = await company('abwicklung');
    const order = await orderOfDayOne(firm);

    // The acceptance made exactly one production order for the order.
    const [production] = await productionOrdersOf(firm);
    expect(production).toMatchObject({
      sales_order_id: order.id,
      quantity: order.quantity,
      state: 'open',
    });
    const created = (await eventsOf(firm.tenantId)).filter(
      (event) => event.name === 'production_order.created',
    );
    expect(created).toHaveLength(1);
    const before = await get<SimulationView>(firm.cookie, '/api/simulation');
    expect((before.body as Extract<SimulationView, { simulated: true }>).salesBook).toMatchObject({
      openSalesOrders: 1,
      revenueMinor: 0,
    });

    // The machine makes the goods; when the order is done they leave complete.
    await stepUntil(firm, delivered(firm), 48);
    const [delivery] = await deliveriesOf(firm);
    expect(delivery).toMatchObject({
      sales_order_id: order.id,
      quantity: order.quantity,
      from_stock: false,
      payment_delayed: false,
    });
    const shippingDays = (screws.market as Entry).offerShippingDays as number;
    expect(delivery!.arrival_day).toBe(delivery!.shipped_day + shippingDays);
    // Late days against the promise of the offer. The promise plans production from the
    // day of the offer, the customer decides a day later (open point, Task_26 findings).
    expect(delivery!.late_days).toBe(Math.max(0, delivery!.arrival_day - order.delivery_day));
    expect(delivery!.pay_day).toBe(delivery!.arrival_day + 2);
    expect((await ordersOf(firm))[0]!.status).toBe('delivered');
    const invoice = await receivable(firm, delivery!.open_item_id);
    expect(invoice).toMatchObject({
      reference: `RE-${order.number}`,
      counterparty: 'Nordhafen Maschinenbau GmbH',
    });
    expect(Number(invoice.amount_minor)).toBe(Number(order.total_minor));
    expect(Number(invoice.remainder)).toBe(Number(order.total_minor));
    // Good pieces beyond the order stay in the finished goods.
    const madeGood = (await productionOrdersOf(firm))[0]!.good;
    expect(await finishedGoods(firm, 'normschrauben')).toBe(madeGood - order.quantity);

    // The customer pays on the pay day through the simulated bank.
    await stepIntoDay(firm, delivery!.pay_day);
    const settled = await receivable(firm, delivery!.open_item_id);
    expect(Number(settled.remainder)).toBe(0);
    expect(await paymentsOf(firm)).toEqual([
      { idempotency_key: `receipt:sales_order:${order.id}` },
    ]);
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    for (const name of [
      'production_order.completed',
      'finished_goods.received',
      'delivery.shipped',
      'invoice.recorded',
      'payment.received',
    ]) {
      expect(names).toContain(name);
    }

    // The order book: the order left the book, its invoice counts as turnover.
    const view = await get<SimulationView>(firm.cookie, '/api/simulation');
    expect(view.body).toMatchObject({ simulated: true });
    expect((view.body as Extract<SimulationView, { simulated: true }>).salesBook).toMatchObject({
      openSalesOrders: 0,
      openOffers: 0,
      revenueMinor: Number(order.total_minor),
    });

    // From the payment in the ledger back to the order, from there to the customer mail.
    const ledger = await get<Extract<LedgerView, { available: true }>>(firm.cookie, '/api/ledger');
    expect(ledger.status).toBe(200);
    const payment = ledger.body.entries.find((entry) => entry.kind === 'payment_in');
    expect(payment?.salesOrderId).toBe(order.id);
    const chain = await get<SalesOrderChainView>(firm.cookie, `/api/sales-orders/${order.id}`);
    expect(chain.status, JSON.stringify(chain.body)).toBe(200);
    const [request] = await requestsOf(firm);
    expect(chain.body).toMatchObject({
      order: { id: order.id, number: order.number, status: 'paid' },
      customer: { name: 'Nordhafen Maschinenbau GmbH' },
      request: { id: request!.id, taskId: request!.task_id },
      productionOrder: { id: production!.id, machineId: production!.machine_id },
      fromStock: false,
      delivery: { id: delivery!.id, lateDays: delivery!.late_days },
      invoice: { openItemId: delivery!.open_item_id, reference: `RE-${order.number}` },
      complaint: null,
    });
    expect(chain.body.offer.taskId).toBe(request!.task_id);
    expect(chain.body.payments).toHaveLength(1);
    expect(chain.body.payments[0]!.entryId).toBe(payment!.id);
    expect(chain.body.materials.map((row) => row.itemKey).sort()).toEqual([
      'draht-2mm',
      'verpackung-1000',
    ]);
    for (const material of chain.body.materials) expect(material.supplierName).toBeTruthy();
    // From the task of the request (the customer mail) to the order.
    const link = await get<{ salesOrderId: string }>(
      firm.cookie,
      `/api/tasks/${request!.task_id}/sales-order`,
    );
    expect(link).toMatchObject({ status: 200, body: { salesOrderId: order.id } });
  });

  it('repeated runs make no duplicates: one production order, one delivery, one invoice, one payment', async () => {
    const firm = await company('abwicklung');
    const order = await orderOfDayOne(firm);
    // The system step of the order handling, run again by hand: nothing left to do.
    await fulfilAgain(firm, 1);
    await fulfilAgain(firm, 1);
    expect(await productionOrdersOf(firm)).toHaveLength(1);
    await stepUntil(firm, delivered(firm), 48);
    const [delivery] = await deliveriesOf(firm);
    await fulfilAgain(firm, delivery!.shipped_day);
    const twice = await act(firm, system(firm), 'sales.deliver', {
      salesOrderId: order.id,
      day: delivery!.shipped_day,
      paymentDelayed: false,
    });
    expect(twice).toMatchObject({ status: 'denied' });
    expect(await deliveriesOf(firm)).toHaveLength(1);
    await stepIntoDay(firm, delivery!.pay_day + 1);
    const again = await act(firm, system(firm), 'payment.receive', {
      openItemId: delivery!.open_item_id,
      amountMinor: 1,
      idempotencyKey: `sales_order:${order.id}`,
    });
    expect(again).toMatchObject({ status: 'denied' });
    expect(await productionOrdersOf(firm)).toHaveLength(1);
    expect(await deliveriesOf(firm)).toHaveLength(1);
    expect(await paymentsOf(firm)).toHaveLength(1);
    const invoices = (await eventsOf(firm.tenantId)).filter(
      (event) => event.name === 'invoice.recorded',
    );
    expect(invoices).toHaveLength(1);
  });

  it('a late payer pays after the term plus the delay days', async () => {
    const firm = await company('saeumig');
    await orderOfDayOne(firm);
    await stepUntil(firm, delivered(firm), 48);
    const [delivery] = await deliveriesOf(firm);
    expect(delivery).toMatchObject({ payment_delayed: true });
    expect(delivery!.pay_day).toBe(delivery!.arrival_day + 2 + 3);
    await stepIntoDay(firm, delivery!.pay_day - 1);
    expect(Number((await receivable(firm, delivery!.open_item_id)).remainder)).toBeGreaterThan(0);
    await stepIntoDay(firm, delivery!.pay_day);
    expect(Number((await receivable(firm, delivery!.open_item_id)).remainder)).toBe(0);
  });
});

describe('delivery from finished goods', () => {
  it('enough finished goods: the order leaves from stock without a production order, and the offer promises the date from stock', async () => {
    const firm = await company('abwicklung');
    // The managing director has goods made before any order.
    const machine = await withOwnerConnection(async (client) => {
      const rows = await client.query<{ id: string }>(
        "select id from machines where tenant_id = $1 and key = 'presse-1'",
        [firm.tenantId],
      );
      return rows.rows[0]!.id;
    });
    await done(firm, human(firm.ceoId), 'production_order.create', {
      machineId: machine,
      productKind: 'normschrauben',
      quantity: 20_000,
    });
    await stepUntil(firm, async () => (await finishedGoods(firm, 'normschrauben')) >= 20_000, 40);
    const [request] = await requestsOf(firm);
    await done(firm, human(firm.ceoId), 'offer.draft', {
      taskId: request!.task_id,
      letter: LETTER,
    });
    const offer = await withOwnerConnection(async (client) => {
      const rows = await client.query<{ delivery_day: number }>(
        'select delivery_day from offers where tenant_id = $1',
        [firm.tenantId],
      );
      return rows.rows[0]!;
    });
    const today = Math.floor((firm.tick + 8) / 24);
    const shippingDays = (screws.market as Entry).offerShippingDays as number;
    expect(offer.delivery_day).toBe(today + shippingDays);
    await done(firm, human(firm.ceoId), 'offer.send', { taskId: request!.task_id, revision: 1 });
    await stepIntoDay(firm, Math.max(1, today + 1));
    const [order] = await ordersOf(firm);
    expect(order).toBeDefined();
    await stepUntil(firm, delivered(firm), 4);
    const [delivery] = await deliveriesOf(firm);
    expect(delivery).toMatchObject({ sales_order_id: order!.id, from_stock: true });
    expect((await productionOrdersOf(firm)).filter((row) => row.sales_order_id !== null)).toEqual(
      [],
    );
    const chain = await get<SalesOrderChainView>(firm.cookie, `/api/sales-orders/${order!.id}`);
    expect(chain.body).toMatchObject({ fromStock: true, productionOrder: null });
  });
});

describe('complaints', () => {
  it('high scrap: the customer complains by mail; it is classified as a complaint, becomes a task and leads to machine and material supplier', async () => {
    const firm = await company('ausschuss');
    const order = await orderOfDayOne(firm);
    await stepUntil(firm, delivered(firm), 60);
    // The complaint came in with the delivery and was classified in the same step.
    const complaint = (await requestsOf(firm)).find((row) => row.request_type === 'complaint');
    expect(complaint).toMatchObject({ sales_order_id: order.id, category: 'reklamation' });
    expect(complaint!.task_id).not.toBeNull();
    const chain = await get<SalesOrderChainView>(firm.cookie, `/api/sales-orders/${order.id}`);
    expect(chain.body.complaint).toMatchObject({
      requestId: complaint!.id,
      reason: 'scrap',
      taskId: complaint!.task_id,
    });
    const [production] = await productionOrdersOf(firm);
    expect(chain.body.productionOrder?.machineId).toBe(production!.machine_id);
    expect(chain.body.materials.length).toBeGreaterThan(0);
    for (const material of chain.body.materials) expect(material.supplierId).toBeTruthy();
    // From the complaint task to the order.
    const link = await get<{ salesOrderId: string }>(
      firm.cookie,
      `/api/tasks/${complaint!.task_id}/sales-order`,
    );
    expect(link.body.salesOrderId).toBe(order.id);
    // One complaint per order, also when the handling runs again.
    await fulfilAgain(firm, 2);
    expect((await requestsOf(firm)).filter((row) => row.request_type === 'complaint')).toHaveLength(
      1,
    );
  });

  it('a late delivery: the customer complains about the date', async () => {
    const firm = await company('verspaetet');
    const order = await orderOfDayOne(firm);
    // The promised day cannot be kept any more (the goods are not even made).
    await withOwnerConnection((client) =>
      client.query('update sales_orders set delivery_day = 1 where tenant_id = $1 and id = $2', [
        firm.tenantId,
        order.id,
      ]),
    );
    await stepUntil(firm, delivered(firm), 48);
    const [delivery] = await deliveriesOf(firm);
    expect(delivery!.late_days).toBe(delivery!.arrival_day - 1);
    expect(delivery!.late_days).toBeGreaterThan(0);
    const complaint = (await requestsOf(firm)).find((row) => row.request_type === 'complaint');
    expect(complaint).toMatchObject({ sales_order_id: order.id, category: 'reklamation' });
    const chain = await get<SalesOrderChainView>(firm.cookie, `/api/sales-orders/${order.id}`);
    expect(chain.body.complaint).toMatchObject({ reason: 'late' });
  });

  it('no complaint below the thresholds', async () => {
    const firm = await company('abwicklung');
    await orderOfDayOne(firm);
    await stepUntil(firm, delivered(firm), 48);
    expect((await requestsOf(firm)).filter((row) => row.request_type === 'complaint')).toEqual([]);
  });
});
