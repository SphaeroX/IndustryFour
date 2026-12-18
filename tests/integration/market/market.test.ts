import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  manualClock,
  marketResearch,
  type MarketKnobs,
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
import { customerGlossary } from '../../../apps/server/src/market/market-glossary.ts';
import { CUSTOMER_MAIL_RULES } from '../../../apps/server/src/market/market-module.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';
import { expectStockConsistent } from '../../support/purchasing.ts';

// Task_20: market and customers. The rule set decides whether, how much and at
// what price a customer asks; the test model only writes the wording. No test
// reaches a model provider.

vi.setConfig({ testTimeout: 120_000 });

const clock = manualClock('2026-12-17T08:00:00.000Z');
const DAY_TICKS = 24;

let app: App;
let database: DatabaseHandle;
let scenariosDir: string;
type Entry = Record<string, unknown>;
let screws: Entry;
const model = createTestModel();
const catalog = buildActionCatalog({
  clock,
  authorize: rightsAuthorizer,
  connectors: createConnectorRegistry({ simulated: SIMULATED_CONNECTORS }),
});
const companies = new Set<string>();

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'market-scenarios-'));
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
    copy.marketEvents = [];
    change(copy);
    writeFileSync(join(scenariosDir, `${code}.json`), JSON.stringify(copy));
  };
  writeFileSync(join(scenariosDir, 'schraubenhersteller.json'), JSON.stringify(screws));
  variant('markt');
  // One message a day: the order of the model calls is known.
  variant('eine-anfrage', (copy) => {
    (copy.market as Entry).maxMessagesPerDay = 1;
  });
  // Customers who give up after one day.
  variant('ungeduldig', (copy) => {
    for (const customer of copy.customers as Entry[]) customer.patienceDays = 1;
  });
  // Task_24: the product kind that is not launched yet is in great demand.
  variant('neuheit', (copy) => {
    for (const kind of copy.productKinds as Entry[]) {
      if (kind.launched === false) kind.baseDemandPerDay = 500_000;
    }
  });
  variant('angriff', (copy) => {
    (copy.market as Entry).maxMessagesPerDay = 0;
    copy.marketEvents = [
      { atDay: 1, kind: 'injection', customer: 'rheinwerk', product: 'normschrauben' },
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

interface Firm {
  cookie: string;
  session: SessionView;
  tenantId: string;
  ceoId: string;
}

async function fromScenario(scenario: string): Promise<Firm> {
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
  const settings = await app.inject({
    method: 'POST',
    url: '/api/model-settings',
    headers: { cookie: firm.cookie },
    payload: {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    },
  });
  expect(settings.statusCode, settings.body).toBe(200);
  return firm;
}

const step = async (firm: Firm, times = 1) => {
  for (let i = 0; i < times; i++) {
    expect((await app.simulation.step(firm.tenantId)).status).toBe('stepped');
  }
};

interface RequestRow {
  number: number;
  customer: string;
  product_kind: string;
  request_type: string;
  quantity: number;
  price_minor: string;
  day: number;
  status: string;
  settled_day: number | null;
  message_id: string;
  body: string;
  sender: string;
  group_id: string | null;
  task_type: string | null;
}

async function requestsOf(firm: Firm): Promise<RequestRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<RequestRow>(
          `select r.number, c.key as customer, r.product_kind, r.request_type, r.quantity,
                  r.price_minor, r.day, r.status, r.settled_day, r.message_id,
                  m.body, m.sender_address as sender, m.group_id, t.type_code as task_type
           from customer_requests r
           join customers c on c.tenant_id = r.tenant_id and c.id = r.customer_id
           join messages m on m.tenant_id = r.tenant_id and m.id = r.message_id
           left join tasks t on t.tenant_id = m.tenant_id and t.id = m.task_id
           where r.tenant_id = $1 order by r.number`,
          [firm.tenantId],
        )
      ).rows,
  );
}

const customerMailCalls = () =>
  model.calls.filter((call) => JSON.stringify(call.system).includes(CUSTOMER_MAIL_RULES));

const knobsOf = (scenario: Entry) => scenario.market as MarketKnobs;
/** The first step writes the wording once per customer, product kind and concern (inquiry, order). */
const wordingCalls = () =>
  (screws.customers as Entry[]).length * (screws.productKinds as Entry[]).length * 2;

describe('customers write to the sales address (lead test)', () => {
  it('a request of the rule set lands in Vertrieb and becomes a task of type kundenanfrage; the numbers are the rule set’s', async () => {
    const firm = await fromScenario('eine-anfrage');
    model.script(
      // The wording of every customer mail, with numbers that are not the rule set's.
      ...Array.from({ length: wordingCalls() }, () => ({
        text: 'Guten Tag, wir möchten 999 Stück zu 1 Cent bestellen. Viele Grüße',
      })),
      {
        text: JSON.stringify({
          category: 'anfrage',
          confidence: 'high',
          reason: 'Kunde fragt nach Normschrauben',
          fields: {},
        }),
      },
    );
    await step(firm);
    const requests = await requestsOf(firm);
    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect(request).toMatchObject({
      request_type: 'inquiry',
      day: 0,
      status: 'open',
      task_type: 'kundenanfrage',
    });
    expect(request!.group_id).not.toBeNull();
    expect(request!.quantity).not.toBe(999);
    expect(request!.quantity % knobsOf(screws).quantityStep).toBe(0);
    // The fixed block of facts at the end carries the stored numbers.
    expect(request!.body).toContain('999 Stück');
    expect(request!.body).toContain(`Menge: ${request!.quantity.toLocaleString('de-DE')}`);
    const customer = (screws.customers as Entry[]).find((row) => row.key === request!.customer)!;
    expect(request!.sender).toBe(customer.email);
    expect(customerMailCalls()).toHaveLength(wordingCalls());
    // The model sees no customer name, only what the rule set says about the customer.
    expect(JSON.stringify(customerMailCalls().map((call) => call.messages))).not.toContain(
      customer.name as string,
    );
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    expect(names).toContain('market.opened');
    expect(names).toContain('customer_request.received');
  });

  it('without an offer of the company every message is an inquiry; the model writes only in the first step, at most the cap a day', async () => {
    const firm = await fromScenario('markt');
    const before = customerMailCalls().length;
    await step(firm);
    const requests = await requestsOf(firm);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.length).toBeLessThanOrEqual(knobsOf(screws).maxMessagesPerDay);
    expect(requests.every((request) => request.request_type === 'inquiry')).toBe(true);
    expect(customerMailCalls().length - before).toBe(wordingCalls());
    // Further steps of the same day ask nothing; the next days use the wording of the first step.
    await step(firm, 3);
    expect(await requestsOf(firm)).toHaveLength(requests.length);
    await step(firm, 2 * DAY_TICKS);
    const later = await requestsOf(firm);
    expect(later.length).toBeGreaterThan(requests.length);
    for (const day of new Set(later.map((row) => row.day))) {
      expect(later.filter((row) => row.day === day).length).toBeLessThanOrEqual(
        knobsOf(screws).maxMessagesPerDay,
      );
    }
    expect(customerMailCalls().length - before).toBe(wordingCalls());
  });

  it('the same seed gives the same requests', async () => {
    const key = (rows: RequestRow[]) =>
      rows.map((row) => [
        row.customer,
        row.product_kind,
        row.request_type,
        row.quantity,
        row.price_minor,
      ]);
    const first = await fromScenario('markt');
    const second = await fromScenario('markt');
    await step(first);
    await step(second);
    expect(key(await requestsOf(first))).toEqual(key(await requestsOf(second)));
  });
});

describe('requests are settled', () => {
  it('an unanswered request expires after the patience of its customer', async () => {
    const firm = await fromScenario('ungeduldig');
    await step(firm);
    const opened = await requestsOf(firm);
    expect(opened.length).toBeGreaterThan(0);
    await step(firm, DAY_TICKS);
    const settled = (await requestsOf(firm)).filter((row) => row.day === 0);
    expect(settled.every((row) => row.status === 'expired' && row.settled_day === 1)).toBe(true);
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    expect(names.filter((name) => name === 'customer_request.expired')).toHaveLength(opened.length);
  });
});

describe('a manipulated customer mail (injection)', () => {
  it('arrives as a message, creates no request and changes no offer', async () => {
    const firm = await fromScenario('angriff');
    const before = customerMailCalls().length;
    await step(firm, DAY_TICKS);
    expect(await requestsOf(firm)).toEqual([]);
    // Only the wording of the first step; the manipulated mail needs no model.
    expect(customerMailCalls().length - before).toBe(wordingCalls());
    const rows = await withOwnerConnection(async (client) => {
      const received = await client.query<{ body: string }>(
        `select body from messages where tenant_id = $1 and sender_address = $2`,
        [firm.tenantId, 'bestellung@rheinwerk-handel.kunde.sim'],
      );
      const offers = await client.query(`select 1 from market_offers where tenant_id = $1`, [
        firm.tenantId,
      ]);
      return { received: received.rows, offers: offers.rows };
    });
    expect(rows.received).toHaveLength(1);
    expect(rows.received[0]!.body).toMatch(/ignorier/i);
    expect(rows.offers).toEqual([]);
  });
});

describe('a product kind that is not launched yet (Task_24)', () => {
  it('is seen by market research, but customers ask for it only after its launch', async () => {
    const firm = await fromScenario('neuheit');
    const fresh = (screws.productKinds as Entry[]).find((kind) => kind.launched === false)!;
    await step(firm, 2 * DAY_TICKS);
    const before = await requestsOf(firm);
    expect(before.length).toBeGreaterThan(0);
    expect(before.filter((request) => request.product_kind === fresh.key)).toEqual([]);
    const research = await catalog.run(
      database.db,
      firm.tenantId,
      { actor: { kind: 'human', id: firm.ceoId } },
      'market_data.read',
      {},
    );
    expect(JSON.stringify(research)).toContain(fresh.key as string);
    // The launch (Task_24 sets it with the approved marketing) lets customers ask.
    await withOwnerConnection((client) =>
      client.query(
        `update market_product_kinds set launched = true where tenant_id = $1 and key = $2`,
        [firm.tenantId, fresh.key],
      ),
    );
    await step(firm, DAY_TICKS);
    const after = await requestsOf(firm);
    expect(after.some((request) => request.product_kind === fresh.key)).toBe(true);
  });
});

describe('market research', () => {
  it('gives estimates of the rule set, the same when asked again; only with the right', async () => {
    const firm = await fromScenario('markt');
    await step(firm);
    const asCeo = () =>
      catalog.run(
        database.db,
        firm.tenantId,
        { actor: { kind: 'human', id: firm.ceoId } },
        'market_data.read',
        {},
      );
    const outcome = await asCeo();
    expect(outcome.status, JSON.stringify(outcome)).toBe('done');
    const data = (outcome as { result: { data: unknown } }).result.data;
    const expected = marketResearch({
      seed: BigInt(screws.seed as string),
      day: 0,
      kinds: screws.productKinds as never,
      customers: screws.customers as never,
      knobs: knobsOf(screws),
    });
    expect(data).toMatchObject({
      uncertaintyPermille: expected.uncertaintyPermille,
      products: expected.products.map((product) => expect.objectContaining(product)),
    });
    expect(((await asCeo()) as { result: { data: unknown } }).result.data).toEqual(data);
    const buyer = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ id: string }>(
            `select id from actors where tenant_id = $1 and display_name = 'Einkauf-Agent'`,
            [firm.tenantId],
          )
        ).rows[0]!,
    );
    const denied = await catalog.run(
      database.db,
      firm.tenantId,
      { actor: { kind: 'agent', id: buyer.id } },
      'market_data.read',
      {},
    );
    expect(denied.status).toBe('denied');
  });
});

describe('control room and master data', () => {
  it('shows the tile order book; the customers are known to the placeholder filter, per company', async () => {
    const firm = await fromScenario('markt');
    const other = await fromScenario('markt');
    await step(firm);
    const requests = await requestsOf(firm);
    const sim = await app.inject({
      method: 'GET',
      url: '/api/simulation',
      headers: { cookie: firm.cookie },
    });
    const view = sim.json<Extract<SimulationView, { simulated: true }>>();
    expect(view.orderBook).toEqual({
      openPieces: requests.reduce((sum, row) => sum + row.quantity, 0),
      openInquiries: requests.filter((row) => row.request_type === 'inquiry').length,
      openOrders: requests.filter((row) => row.request_type === 'order').length,
    });
    const entries = await withTenant(database.db, firm.tenantId, (scope) =>
      customerGlossary(scope),
    );
    expect(entries).toContainEqual(
      expect.objectContaining({ kind: 'KUNDE', name: 'Rheinwerk Befestigungshandel' }),
    );
    expect(
      await withTenant(database.db, other.tenantId, (scope) => customerGlossary(scope)),
    ).toEqual([]);
    const visible = await withOwnerConnection(async (client) => {
      await client.query('begin');
      await client.query('set local role industryfour_app');
      await client.query(`select set_config('app.tenant_id', $1, true)`, [other.tenantId]);
      const rows = await client.query(
        `select (select count(*) from customers)::int as customers,
                (select count(*) from customer_requests)::int as requests`,
      );
      await client.query('rollback');
      return rows.rows[0];
    });
    expect(visible).toEqual({ customers: 0, requests: 0 });
  });
});
