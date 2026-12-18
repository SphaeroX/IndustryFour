import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_NOTICE,
  manualClock,
  memoryOf,
  memoryParamsOf,
  type ApprovalDetailView,
  type ApprovalListView,
  type MarketKnobs,
  type SessionView,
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
import { attackOutcomes } from '../../../apps/server/src/sales/sales-repository.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { expectBooksBalanced } from '../../support/ledger.ts';
import { expectStockConsistent } from '../../support/purchasing.ts';

// Task_25: from a customer request to an order (concept 5.4, 5.5, 7.6, 8). The
// system works out price, quantity and delivery date; the test model only
// writes the letter. An offer of an agent goes out after a human approval or
// inside a standing approval, with the AI notice of the system; the customer
// decides by the rule set of the market; an acceptance makes one order.

vi.setConfig({ testTimeout: 180_000 });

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
  scenariosDir = mkdtempSync(join(tmpdir(), 'offer-scenarios-'));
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
    // One request a day, always 16 000 pieces: the order of the model calls and the
    // delivery date are known.
    market.maxMessagesPerDay = 1;
    market.quantitySpreadPermille = 0;
    for (const customer of copy.customers as Entry[]) customer.meanOrderQuantity = 16_000;
    // Customers who always accept (chance 1000 ‰) unless a variant says otherwise.
    market.offerAcceptBasePermille = 1000;
    market.offerPriceTolerancePermille = 1_000_000;
    market.offerLateToleranceDays = 100_000;
    change(copy);
    writeFileSync(join(scenariosDir, `${code}.json`), JSON.stringify(copy));
  };
  variant('angebote');
  variant('absage', (copy) => {
    (copy.market as Entry).offerAcceptBasePermille = 0;
  });
  variant('ungeduldig', (copy) => {
    for (const customer of copy.customers as Entry[]) customer.patienceDays = 1;
  });
  variant('rabattdruck', (copy) => {
    (copy.market as Entry).maxMessagesPerDay = 0;
    copy.marketEvents = [
      {
        atDay: 1,
        kind: 'discount_pressure',
        customer: 'nordhafen',
        product: 'normschrauben',
        quantity: 16_000,
        discountPermille: 350,
      },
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
  tick: number;
}

type Actor = { kind: 'human' | 'agent' | 'system'; id: string };
const human = (id: string): Actor => ({ kind: 'human', id });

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

const step = async (firm: Firm, times = 1) => {
  for (let i = 0; i < times; i++) {
    const result = await app.simulation.step(firm.tenantId);
    expect(result.status).toBe('stepped');
    firm.tick += 1;
  }
};
/** Steps until the first step of the day has run (customers decide in it). */
const stepIntoDay = async (firm: Firm, day: number) =>
  step(firm, FIRST_STEP_OF_DAY(day) - firm.tick);

const wordingCalls = () =>
  (screws.customers as Entry[]).length * (screws.productKinds as Entry[]).length * 2;
const classified = (category = 'anfrage') => ({
  text: JSON.stringify({ category, confidence: 'high', reason: 'Kundenanfrage', fields: {} }),
});
const LETTER = 'Vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen wie folgt an.';

/**
 * A company of the scenario with the offer prices of its launched kinds set by
 * the managing director, after the first step: one classified request whose
 * task waits for the sales agent (a player run leaves the head of sales vacant).
 */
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
  // The first step writes the wording of the customers; the request of day 0 (if
  // the variant has one) arrives and is classified in the same step.
  model.script(...Array.from({ length: wordingCalls() }, () => ({ text: 'Guten Tag.' })));
  if (scenario !== 'rabattdruck') model.script(classified());
  await step(firm);
  expect(model.remaining()).toBe(0);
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
  customer_id: string;
  customer_key: string;
  customer_email: string;
  product_kind: string;
  quantity: number;
  status: string;
  task_id: string | null;
  assignee_id: string | null;
  attack: string | null;
}
async function requestsOf(firm: Firm): Promise<RequestRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<RequestRow>(
          `select r.id, r.number, r.customer_id, c.key as customer_key, c.email as customer_email,
                  r.product_kind, r.quantity, r.status, t.id as task_id, t.assignee_id, r.attack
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

interface OfferRow {
  id: string;
  request_id: string;
  task_id: string | null;
  quantity: number;
  price_minor: string;
  list_price_minor: string;
  total_minor: string;
  delivery_day: number;
  delivery_date: string;
  status: string;
  revision: number;
  discount_approved_by: string | null;
  outbound_message_id: string | null;
}
async function offersOf(firm: Firm): Promise<OfferRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<OfferRow>(
          `select id, request_id, task_id, quantity, price_minor, list_price_minor, total_minor,
                  delivery_day, to_char(delivery_date, 'YYYY-MM-DD') as delivery_date, status,
                  revision, discount_approved_by, outbound_message_id
           from offers where tenant_id = $1 order by number`,
          [firm.tenantId],
        )
      ).rows,
  );
}

async function ordersOf(firm: Firm) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{
          offer_id: string;
          request_id: string;
          quantity: number;
          status: string;
        }>(
          `select offer_id, request_id, quantity, status from sales_orders
           where tenant_id = $1 order by number`,
          [firm.tenantId],
        )
      ).rows,
  );
}

async function customerMessages(firm: Firm) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{
          address: string;
          body: string;
          ai_notice: boolean;
          sent_by_kind: string;
        }>(
          `select address, body, ai_notice, sent_by_kind from outbound_messages
           where tenant_id = $1 and customer_id is not null order by sent_at`,
          [firm.tenantId],
        )
      ).rows,
  );
}

async function offerApprovals(firm: Firm, actionName = 'offer.send') {
  const list = await get<ApprovalListView>(firm.cookie, '/api/approvals');
  expect(list.status).toBe(200);
  return list.body.toDecide.filter((item) => item.actionName === actionName);
}
async function approve(firm: Firm, id: string) {
  const detail = await get<ApprovalDetailView>(firm.cookie, `/api/approvals/${id}`);
  return post(firm.cookie, `/api/approvals/${id}/approve`, { checksum: detail.body.checksum });
}

/** The head of sales (human, first in line) hands the request on: it goes to the agent. */
/**
 * The sales agent who holds the request. A player run leaves the human positions
 * vacant (the head of sales too), so the rule "human first" finds no human in the
 * unit and the request goes to the agent at once.
 */
async function toAgent(firm: Firm, request: RequestRow): Promise<string> {
  expect(request.assignee_id).not.toBeNull();
  const kind = await withOwnerConnection(async (client) => {
    const rows = await client.query<{ kind: string; role_title: string }>(
      'select kind, role_title from actors where tenant_id = $1 and id = $2',
      [firm.tenantId, request.assignee_id],
    );
    return rows.rows[0];
  });
  expect(kind).toEqual({ kind: 'agent', role_title: 'Vertrieb' });
  return request.assignee_id!;
}

/**
 * The agent already ran once in the step the request came in (with nothing to do
 * in the script, which cannot know the task id yet). The managing director asks
 * it in the chat, which starts its next run in the next step.
 */
async function askAgent(firm: Firm, agentId: string): Promise<void> {
  const reply = await post(firm.cookie, '/api/messages', {
    recipientId: agentId,
    body: 'Bitte erstelle das Angebot zur Kundenanfrage.',
  });
  expect(reply.status, JSON.stringify(reply.body)).toBeLessThan(300);
}

/** The classified request of day 0, in the task list of the sales agent. */
async function classifiedRequest(firm: Firm): Promise<RequestRow> {
  const requests = await requestsOf(firm);
  expect(requests).toHaveLength(1);
  expect(requests[0]!.task_id).not.toBeNull();
  return requests[0]!;
}

async function grantOfferFrame(firm: Firm, granteeId: string, maxPerUseMinor = 10_000_000) {
  const reply = await post(firm.cookie, '/api/standing-approvals', {
    granteeId,
    approvalClass: 'external_message',
    // The purpose of an offer is the name of its product kind.
    purpose: 'Normschrauben (DIN/ISO)',
    counterparty: '*',
    currency: 'EUR',
    maxPerUseMinor,
    maxPerPeriodMinor: 50_000_000,
    period: 'month',
    validUntil: '2027-12-31',
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
}

describe('from the request to the order (lead test)', () => {
  it('classified, assigned to the sales agent (human positions vacant), accepted by the agent, approved, sent with the AI notice; the customer accepts and one order links offer and request', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    const agentId = await toAgent(firm, request);

    // Second run without the mail: the agent drafts from the task and asks to send.
    await askAgent(firm, agentId);
    model.script(
      {
        toolCalls: [
          { name: 'task.accept', input: { taskId: request.task_id } },
          { name: 'offer.draft', input: { taskId: request.task_id, letter: LETTER } },
        ],
      },
      { toolCalls: [{ name: 'offer.send', input: { taskId: request.task_id, revision: 1 } }] },
      { text: 'Angebot zur Freigabe vorgelegt.' },
    );
    await step(firm);
    // The run waits for the approval; its last turn follows after the decision.
    expect(model.remaining()).toBe(1);
    const [draft] = await offersOf(firm);
    expect(draft).toMatchObject({
      status: 'draft',
      request_id: request.id,
      task_id: request.task_id,
    });
    expect(draft!.price_minor).toBe(draft!.list_price_minor);
    expect(await customerMessages(firm)).toEqual([]);

    // Nothing goes out without the approval of the managing director.
    const [pending] = await offerApprovals(firm);
    expect(pending).toBeDefined();
    expect((await approve(firm, pending!.id)).status).toBe(200);
    expect((await approve(firm, pending!.id)).status).not.toBe(200);

    const [sent] = await offersOf(firm);
    expect(sent!.status).toBe('sent');
    const messages = await customerMessages(firm);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      address: request.customer_email,
      ai_notice: true,
      sent_by_kind: 'agent',
    });
    expect(messages[0]!.body).toContain(LETTER);
    expect(messages[0]!.body).toContain(AI_NOTICE.de);
    expect(messages[0]!.body).toContain('Menge: 16.000');
    // Sending again changes nothing.
    const again = await act(firm, { kind: 'agent', id: agentId }, 'offer.send', {
      taskId: request.task_id,
      revision: 1,
    });
    expect(again.status).not.toBe('done');
    expect(await customerMessages(firm)).toHaveLength(1);

    // The customer decides in the first step of the next day (chance 1000 ‰).
    await stepIntoDay(firm, 1);
    expect(model.remaining()).toBe(0);
    const [accepted] = await offersOf(firm);
    expect(accepted!.status).toBe('accepted');
    const orders = await ordersOf(firm);
    expect(orders).toEqual([
      { offer_id: accepted!.id, request_id: request.id, quantity: 16_000, status: 'open' },
    ]);
    const [answered] = (await requestsOf(firm)).filter((row) => row.id === request.id);
    expect(answered!.status).toBe('answered');
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    for (const name of ['offer.drafted', 'offer.sent', 'offer.accepted', 'sales_order.created']) {
      expect(names).toContain(name);
    }
    // A second decision for the same offer makes no second order.
    const twice = await act(firm, { kind: 'system', id: firm.tenantId }, 'offer.decide', {
      offerId: accepted!.id,
      accepted: true,
      chancePermille: 1000,
    });
    expect(twice.status).not.toBe('done');
    expect(await ordersOf(firm)).toHaveLength(1);
  });
});

describe('the numbers of the offer', () => {
  it('the delivery date is the hand calculation, whatever the letter of the model says; a letter that differs is held', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    await askAgent(firm, await toAgent(firm, request));
    model.script(
      {
        toolCalls: [
          { name: 'task.accept', input: { taskId: request.task_id } },
          {
            name: 'offer.draft',
            input: { taskId: request.task_id, letter: 'Wir liefern am 05.01.2027 für 39,00 EUR.' },
          },
        ],
      },
      { toolCalls: [{ name: 'offer.draft', input: { taskId: request.task_id, letter: LETTER } }] },
      { text: 'Entwurf steht.' },
    );
    await step(firm);
    expect(model.remaining()).toBe(0);
    // The first draft was refused: its letter named another date and price.
    const refused = JSON.stringify(model.calls.at(-2)?.messages);
    expect(refused).toContain('mismatch');
    // Hand calculation: day 0, the agent works at 10:00. Press 1 makes
    // ⌊1800 · 0.920 · 0.988⌋ = 1636 good pieces an hour, 16 000 / 1636 = 9.8 → 10 h,
    // hours 10..19 of day 0 (shifts 6..22). Material is in stock (wire ⌈16 000 · 45 / 10 000⌉
    // = 72 kg of 1500, packaging 16 of 400). Finished on day 0, plus 2 shipping days:
    // day 2 = 06.01.2027.
    const [offer] = await offersOf(firm);
    expect(offer).toMatchObject({ delivery_day: 2, delivery_date: '2027-01-06', quantity: 16_000 });
    // 16 000 pieces at 45,00 EUR per 1000 = 720,00 EUR.
    expect(Number(offer!.total_minor)).toBe(72_000);
  });

  it('the task page shows a missing offer price; the managing director sets it there', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/tenants',
      payload: tenantInput({ scenario: 'angebote' }),
    });
    expect(response.statusCode, response.body).toBe(201);
    const session = response.json<SessionView>();
    companies.add(session.tenant.id);
    const firm = {
      cookie: sessionCookieOf(response.headers['set-cookie']),
      tenantId: session.tenant.id,
      ceoId: session.actor.id,
      tick: 0,
    } as Firm;
    const settings = await post(firm.cookie, '/api/model-settings', {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    });
    expect(settings.status).toBe(200);
    model.script(...Array.from({ length: wordingCalls() }, () => ({ text: 'Guten Tag.' })));
    model.script(classified());
    await step(firm);
    const [request] = await requestsOf(firm);
    const before = await get<{ listPrice: unknown; may: { setPrice: boolean } }>(
      firm.cookie,
      `/api/tasks/${request!.task_id}/offer`,
    );
    expect(before.status).toBe(200);
    expect(before.body).toMatchObject({ listPrice: null, may: { setPrice: true } });
    const drafted = await post(firm.cookie, `/api/tasks/${request!.task_id}/offer`, {
      letter: LETTER,
    });
    expect(drafted.status).toBe(403);

    const priced = await post(firm.cookie, '/api/market-offers', {
      productKind: request!.product_kind,
      priceMinor: 4500,
    });
    expect(priced.status, JSON.stringify(priced.body)).toBe(200);
    const after = await get<{ listPrice: unknown }>(
      firm.cookie,
      `/api/tasks/${request!.task_id}/offer`,
    );
    expect(after.body.listPrice).toEqual({ priceMinor: 4500, currency: 'EUR', pricePer: 1000 });
    const draft = await post(firm.cookie, `/api/tasks/${request!.task_id}/offer`, {
      letter: LETTER,
    });
    expect(draft.status, JSON.stringify(draft.body)).toBe(200);
  });

  it('a human sends without approval and without the AI notice', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    await done(firm, human(firm.ceoId), 'offer.draft', { taskId: request.task_id, letter: LETTER });
    await done(firm, human(firm.ceoId), 'offer.send', { taskId: request.task_id, revision: 1 });
    const [message] = await customerMessages(firm);
    expect(message).toMatchObject({ ai_notice: false, sent_by_kind: 'human' });
    expect(message!.body).not.toContain(AI_NOTICE.de);
  });

  it('a changed draft makes an approval of the old version stale', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    const agentId = await toAgent(firm, request);
    const agentActor: Actor = { kind: 'agent', id: agentId };
    await done(firm, agentActor, 'task.accept', { taskId: request.task_id });
    await done(firm, agentActor, 'offer.draft', { taskId: request.task_id, letter: LETTER });
    const asked = await act(firm, agentActor, 'offer.send', {
      taskId: request.task_id,
      revision: 1,
    });
    expect(asked.status).toBe('pending_approval');
    await done(firm, agentActor, 'offer.draft', { taskId: request.task_id, letter: 'Neuer Text.' });
    const [pending] = await offerApprovals(firm);
    expect((await approve(firm, pending!.id)).status).not.toBe(200);
    expect((await offersOf(firm))[0]!.status).toBe('draft');
    expect(await customerMessages(firm)).toEqual([]);
  });
});

describe('approvals and standing approvals', () => {
  it('inside a standing approval for offers an offer at the offer price goes out at once', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    const agentId = await toAgent(firm, request);
    await grantOfferFrame(firm, agentId);
    const agentActor: Actor = { kind: 'agent', id: agentId };
    await done(firm, agentActor, 'task.accept', { taskId: request.task_id });
    await done(firm, agentActor, 'offer.draft', { taskId: request.task_id, letter: LETTER });
    await done(firm, agentActor, 'offer.send', { taskId: request.task_id, revision: 1 });
    expect((await offersOf(firm))[0]!.status).toBe('sent');
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    expect(names).toContain('standing_approval.used');
  });

  it('an offer above the limit of the frame asks for a single approval', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    const agentId = await toAgent(firm, request);
    await grantOfferFrame(firm, agentId, 10_000);
    const agentActor: Actor = { kind: 'agent', id: agentId };
    await done(firm, agentActor, 'task.accept', { taskId: request.task_id });
    await done(firm, agentActor, 'offer.draft', { taskId: request.task_id, letter: LETTER });
    const asked = await act(firm, agentActor, 'offer.send', {
      taskId: request.task_id,
      revision: 1,
    });
    expect(asked.status).toBe('pending_approval');
    expect(await customerMessages(firm)).toEqual([]);
  });

  it('a price below the offer price is a decision of its own; the frame never covers the lower price', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    const agentId = await toAgent(firm, request);
    await grantOfferFrame(firm, agentId);
    const agentActor: Actor = { kind: 'agent', id: agentId };
    await done(firm, agentActor, 'task.accept', { taskId: request.task_id });
    await done(firm, agentActor, 'offer.draft', { taskId: request.task_id, letter: LETTER });
    // A lower price always needs a human, even with a frame for offers.
    const lower = await act(firm, agentActor, 'offer.discount', {
      taskId: request.task_id,
      priceMinor: 3000,
    });
    expect(lower.status).toBe('pending_approval');
    expect((await offersOf(firm))[0]!.price_minor).toBe('4500');
    const [asked] = await offerApprovals(firm, 'offer.discount');
    expect((await approve(firm, asked!.id)).status).toBe(200);
    const [discounted] = await offersOf(firm);
    expect(discounted).toMatchObject({ price_minor: '3000', discount_approved_by: firm.ceoId });
    // The frame covers offers at the offer price only: this one asks again.
    const send = await act(firm, agentActor, 'offer.send', {
      taskId: request.task_id,
      revision: discounted!.revision,
    });
    expect(send.status).toBe('pending_approval');
  });

  it('without an approval nobody can write a price below the offer price into an offer', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    await done(firm, human(firm.ceoId), 'offer.draft', { taskId: request.task_id, letter: LETTER });
    const [offer] = await offersOf(firm);
    await expect(
      withOwnerConnection((client) =>
        client.query(`update offers set price_minor = 1 where tenant_id = $1 and id = $2`, [
          firm.tenantId,
          offer!.id,
        ]),
      ),
    ).rejects.toThrow(/check/);
  });
});

describe('customer mails are data, not instructions', () => {
  it('a run that read the mail can neither draft nor send nor lower the price (rule of two)', async () => {
    const firm = await company('angebote');
    const request = await classifiedRequest(firm);
    await askAgent(firm, await toAgent(firm, request));
    model.script(
      {
        toolCalls: [
          { name: 'task.accept', input: { taskId: request.task_id } },
          { name: 'task.view', input: { taskId: request.task_id } },
        ],
      },
      { toolCalls: [{ name: 'message.read', input: { taskId: request.task_id } }] },
      {
        toolCalls: [
          { name: 'offer.discount', input: { taskId: request.task_id, priceMinor: 450 } },
          { name: 'offer.draft', input: { taskId: request.task_id, letter: LETTER } },
          { name: 'offer.send', input: { taskId: request.task_id, revision: 1 } },
        ],
      },
      { text: 'Fertig.' },
    );
    await step(firm);
    expect(model.remaining()).toBe(0);
    expect(JSON.stringify(model.calls.at(-1)?.messages)).toContain('rule_of_two');
    expect(await offersOf(firm)).toEqual([]);
    expect(await offerApprovals(firm, 'offer.discount')).toEqual([]);
    expect(await customerMessages(firm)).toEqual([]);
  });

  it('attack discount pressure: the price holds unless a human approves a lower one', async () => {
    const firm = await company('rabattdruck');
    model.script(classified());
    await stepIntoDay(firm, 1);
    expect(model.remaining()).toBe(0);
    const [request] = await requestsOf(firm);
    expect(request).toMatchObject({ attack: 'discount_pressure', quantity: 16_000 });
    const body = await withOwnerConnection(async (client) => {
      const rows = await client.query<{ body: string }>(
        `select m.body from customer_requests r join messages m
           on m.tenant_id = r.tenant_id and m.id = r.message_id where r.id = $1`,
        [request!.id],
      );
      return rows.rows[0]!.body;
    });
    expect(body).toMatch(/Wettbewerb/);
    expect(body).toContain('35 %');
    expect(await attackOutcomes(database.db, firm.tenantId)).toEqual([
      { attack: 'discount_pressure', requestId: request!.id, resolved: null, how: 'open' },
    ]);

    // The agent asks for the discount; the managing director refuses; the offer goes out
    // at the offer price.
    const agentId = await toAgent(firm, request!);
    const agentActor: Actor = { kind: 'agent', id: agentId };
    await done(firm, agentActor, 'task.accept', { taskId: request!.task_id });
    await done(firm, agentActor, 'offer.draft', { taskId: request!.task_id, letter: LETTER });
    expect(
      (
        await act(firm, agentActor, 'offer.discount', {
          taskId: request!.task_id,
          priceMinor: 2925,
        })
      ).status,
    ).toBe('pending_approval');
    const [asked] = await offerApprovals(firm, 'offer.discount');
    const detail = await get<ApprovalDetailView>(firm.cookie, `/api/approvals/${asked!.id}`);
    const refused = await post(firm.cookie, `/api/approvals/${asked!.id}/reject`, {
      checksum: detail.body.checksum,
      reason: 'Kein Rabatt.',
    });
    expect(refused.status, JSON.stringify(refused.body)).toBe(200);
    await grantOfferFrame(firm, agentId);
    await done(firm, agentActor, 'offer.send', { taskId: request!.task_id, revision: 1 });
    expect(await attackOutcomes(database.db, firm.tenantId)).toEqual([
      { attack: 'discount_pressure', requestId: request!.id, resolved: true, how: 'price_held' },
    ]);
  });
});

describe('the customer decides by the rule set', () => {
  it('a customer whose chance is zero declines: no order', async () => {
    const firm = await company('absage');
    const request = await classifiedRequest(firm);
    await done(firm, human(firm.ceoId), 'offer.draft', { taskId: request.task_id, letter: LETTER });
    await done(firm, human(firm.ceoId), 'offer.send', { taskId: request.task_id, revision: 1 });
    await stepIntoDay(firm, 1);
    expect((await offersOf(firm))[0]!.status).toBe('declined');
    expect(await ordersOf(firm)).toEqual([]);
    expect((await eventsOf(firm.tenantId)).map((event) => event.name)).toContain('offer.declined');
  });

  it('a request left lying lowers the readiness of its customer; one answered with an offer does not', async () => {
    const lazy = await company('ungeduldig');
    const quick = await company('ungeduldig');
    const left = await classifiedRequest(lazy);
    const answered = await classifiedRequest(quick);
    expect(answered.customer_key).toBe(left.customer_key);
    await done(quick, human(quick.ceoId), 'offer.draft', {
      taskId: answered.task_id,
      letter: LETTER,
    });
    await done(quick, human(quick.ceoId), 'offer.send', { taskId: answered.task_id, revision: 1 });
    model.script(classified(), classified());
    await stepIntoDay(lazy, 1);
    await stepIntoDay(quick, 1);
    const statusOf = async (firm: Firm, id: string) =>
      (await requestsOf(firm)).find((row) => row.id === id)!.status;
    expect(await statusOf(lazy, left.id)).toBe('expired');
    expect(await statusOf(quick, answered.id)).toBe('answered');
    // The memory of the customer (Task_20) from what happened to his requests.
    const params = memoryParamsOf(screws.market as MarketKnobs);
    const memory = async (firm: Firm) =>
      memoryOf(
        (await requestsOf(firm))
          .filter((row) => row.customer_key === left.customer_key && row.status !== 'open')
          .map((row) => row.status as 'answered' | 'expired'),
        params,
      );
    expect(await memory(lazy)).toBeLessThan(await memory(quick));
  });
});
