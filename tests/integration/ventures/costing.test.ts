import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { manualClock, type SessionView, type VentureDetailView } from '@industryfour/core';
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

// Task_24: the stages "costing" and "marketing" of a venture (concept 8.1,
// stages 6 and 7). The system calculates the costs per price unit from the
// approved bill of materials and routing (the oracle is a calculation by
// hand), an agent proposes the price, the managing director approves it; the
// marketing agent writes copy and campaign plan, and with their approval the
// budget is booked, awareness rises and the product is sellable.

vi.setConfig({ testTimeout: 120_000 });

const clock = manualClock('2026-12-18T08:00:00.000Z');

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
/** The third product kind of the scenario: known to the market, not launched yet. */
const KIND = 'edelstahlschrauben';

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'costing-scenarios-'));
  const screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Entry;
  delete screws.$schema;
  // Calm world: no customer mails, suppliers on time, machines that do not fail.
  screws.code = 'kalkulation';
  for (const supplier of screws.suppliers as Entry[]) supplier.reliabilityPermille = 1000;
  screws.supplierEvents = [];
  screws.marketEvents = [];
  (screws.market as Entry).maxMessagesPerDay = 0;
  for (const machine of screws.machines as Entry[]) machine.mtbfHours = 1_000_000;
  writeFileSync(join(scenariosDir, 'kalkulation.json'), JSON.stringify(screws));
  // Customers write, but only about the new product: before its launch nobody.
  const launch = structuredClone(screws);
  launch.code = 'markteinfuehrung';
  (launch.market as Entry).maxMessagesPerDay = 12;
  for (const kind of launch.productKinds as Entry[]) {
    kind.baseDemandPerDay = kind.key === KIND ? 400_000 : 0;
  }
  writeFileSync(join(scenariosDir, 'markteinfuehrung.json'), JSON.stringify(launch));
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
  for (const tenantId of companies) await expectBooksBalanced(database.db, tenantId);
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

const step = async (firm: Firm) => {
  expect((await app.simulation.step(firm.tenantId)).status).toBe('stepped');
};

async function company(scenario = 'kalkulation'): Promise<Firm> {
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
  await step(firm);
  return firm;
}

async function actorNamed(firm: Firm, name: string): Promise<string> {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ id: string }>(
      `select id from actors where tenant_id = $1 and display_name = $2`,
      [firm.tenantId, name],
    );
    expect(rows.rows, name).toHaveLength(1);
    return rows.rows[0]!.id;
  });
}

type Actor = { kind: 'human' | 'agent'; id: string };
const human = (id: string): Actor => ({ kind: 'human', id });
const agent = (id: string): Actor => ({ kind: 'agent', id });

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

interface TaskRow {
  id: string;
  state: string;
  assignee_id: string | null;
  project_id: string | null;
  description: string | null;
}
async function tasksOfType(firm: Firm, typeCode: string): Promise<TaskRow[]> {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<TaskRow>(
          `select id, state, assignee_id, project_id, description from tasks
           where tenant_id = $1 and type_code = $2 order by created_at, id`,
          [firm.tenantId, typeCode],
        )
      ).rows,
  );
}

async function detail(firm: Firm, ventureId: string) {
  const reply = await get<VentureDetailView>(firm.cookie, `/api/ventures/${ventureId}`);
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body;
}

async function decide(firm: Firm, ventureId: string, decision: string, extra: Entry = {}) {
  const view = await detail(firm, ventureId);
  return post<{ decision: { status: string } }>(
    firm.cookie,
    `/api/ventures/${ventureId}/decision`,
    {
      decision,
      version: view.submitted?.version,
      contentHash: view.submitted?.contentHash,
      ...extra,
    },
  );
}

/**
 * Idea, market report (the research agent on the test model), approval and the
 * project lead (the managing director) who accepts: the venture is at the
 * construction and its task waits for the design agent.
 */
async function atConstruction(firm: Firm) {
  const created = await post<{ venture: { ventureId: string } }>(firm.cookie, '/api/ventures', {
    title: 'Edelstahlschrauben für Außenanlagen',
    description: 'Rostfreie Schrauben für Zäune, Terrassen und Fassaden.',
    productKind: KIND,
  });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const ventureId = created.body.venture.ventureId;
  const [analysis] = await tasksOfType(firm, 'marktanalyse');
  model.script(
    {
      toolCalls: [
        { name: 'task.accept', input: { taskId: analysis!.id } },
        { name: 'market_data.read', input: {} },
      ],
    },
    {
      toolCalls: [
        {
          name: 'venture.write_report',
          input: {
            ventureId,
            keyPoints: 'Stabile Nachfrage.',
            demand: 'Stabil.',
            priceLevel: 'Im Rahmen.',
            trend: 'Leicht positiv.',
            risks: 'Rohstoffpreise.',
            recommendation: 'go',
            recommendationText: 'Weiterverfolgen.',
          },
        },
      ],
    },
    { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
    { text: 'Vorgelegt.' },
  );
  await step(firm);
  expect(model.remaining()).toBe(0);
  const approved = await decide(firm, ventureId, 'approve', { leadId: firm.ceoId });
  expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  const [lead] = await tasksOfType(firm, 'projektleitung');
  await done(firm, human(firm.ceoId), 'task.accept', { taskId: lead!.id });
  const designer = await actorNamed(firm, 'Konstruktions-Agent');
  const [task] = await tasksOfType(firm, 'konstruktion');
  return { ventureId, designer, task: task! };
}

const SPEC = {
  product: 'Edelstahlschraube M8 für Außenanlagen',
  purpose: 'Befestigung von Holz und Metall im Außenbereich.',
  requirements: [{ requirement: 'Korrosionsbeständig im Freien', priority: 'must' }],
  properties: [
    { property: 'werkstoff', value: 'edelstahl-a2' },
    { property: 'abmessung', value: 'm8' },
    { property: 'beschichtung', value: 'ohne' },
  ],
};
const BOM = {
  product: 'Edelstahlschraube M8',
  per: 1000,
  items: [
    { position: 1, article: 'draht-2mm', quantity: { value: 5, unit: 'kg' } },
    { position: 2, article: 'verpackung-1000', quantity: { value: 1, unit: 'Stk' } },
  ],
};
const ROUTING = {
  product: 'Edelstahlschraube M8',
  steps: [
    { step: 1, operation: 'Kopf pressen', machine: 'presse-1', cycleTime: { value: 9, unit: 's' } },
    {
      step: 2,
      operation: 'Gewinde rollen',
      machine: 'rollmaschine-2',
      cycleTime: { value: 1, unit: 's' },
    },
  ],
};

async function writeAll(firm: Firm, at: Awaited<ReturnType<typeof atConstruction>>) {
  const write = (documentType: string, fields: object) =>
    done(firm, agent(at.designer), 'venture.write_document', {
      ventureId: at.ventureId,
      documentType,
      fields,
    });
  await write('requirements-spec', SPEC);
  await write('bill-of-materials', BOM);
  await write('routing', ROUTING);
}

// With the properties of SPEC two requirements of the catalogue may apply.
const NOTES = {
  product: 'Edelstahlschraube M8 für Außenanlagen',
  notes: [
    { requirement: 'stoffe-svhc', relevance: 'Die Stoffliste des Werkstoffs ist zu prüfen.' },
    { requirement: 'edelstahl-kennzeichnung', relevance: 'Edelstahl A2 ist gewählt.' },
  ],
};

/** Construction and regulations approved: the costing task is accepted by its agent. */
async function atCosting(firm: Firm) {
  const at = await atConstruction(firm);
  await done(firm, agent(at.designer), 'task.accept', { taskId: at.task.id });
  await writeAll(firm, at);
  await done(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId });
  expect((await decide(firm, at.ventureId, 'approve')).status).toBe(200);
  const [rules] = await tasksOfType(firm, 'vorschriften');
  await done(firm, agent(at.designer), 'task.accept', { taskId: rules!.id });
  await done(firm, agent(at.designer), 'venture.write_document', {
    ventureId: at.ventureId,
    documentType: 'regulatory-notes',
    fields: NOTES,
  });
  await done(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId });
  expect((await decide(firm, at.ventureId, 'approve')).status).toBe(200);
  const tasks = await tasksOfType(firm, 'kalkulation');
  expect(tasks).toHaveLength(1);
  const task = tasks[0]!;
  expect(task.assignee_id).not.toBeNull();
  const accountant = task.assignee_id!;
  await done(firm, agent(accountant), 'task.accept', { taskId: task.id });
  return { ...at, accountant, task };
}

// The agent proposes the price and gives its reasons; the numbers of the
// costs it writes are made up and replaced by the system's.
const COSTING = {
  product: 'Edelstahlschraube M8',
  lotSize: { value: 1, unit: 'Stk' },
  costs: [{ item: 'Erfunden', kind: 'material', amount: { amountMinor: 1, currency: 'EUR' } }],
  salesPrice: { amountMinor: 9900, currency: 'EUR' },
  notes: 'Knapp unter dem Preisniveau des Markts, um erste Kunden zu gewinnen.',
};

/**
 * The calculation by hand (per 1,000 pieces, rates of the scenario): wire
 * 5 kg · 1.80 € = 900 ct, box 1 · 0.95 € = 95 ct; press 2 s · 48 €/h · 1,000 /
 * 3,600 = 2,666.67 → 2,667 ct; thread roller 2.4 s · 42 €/h = 2,800 ct;
 * overhead 15 % of 6,462 = 969.3 → 969 ct; total 7,431 ct.
 */
const HAND = {
  rows: [
    { item: 'draht-2mm', kind: 'material', amount: { amountMinor: 900, currency: 'EUR' } },
    { item: 'verpackung-1000', kind: 'material', amount: { amountMinor: 95, currency: 'EUR' } },
    {
      item: '1 Kopf pressen (presse-1)',
      kind: 'machine',
      amount: { amountMinor: 2667, currency: 'EUR' },
    },
    {
      item: '2 Gewinde rollen (rollmaschine-2)',
      kind: 'machine',
      amount: { amountMinor: 2800, currency: 'EUR' },
    },
    { item: 'Gemeinkosten 15 %', kind: 'overhead', amount: { amountMinor: 969, currency: 'EUR' } },
  ],
  totalMinor: 7431,
};

async function writeCosting(
  firm: Firm,
  at: Awaited<ReturnType<typeof atCosting>>,
  fields: object = COSTING,
) {
  return act(firm, agent(at.accountant), 'venture.write_document', {
    ventureId: at.ventureId,
    documentType: 'costing',
    fields,
  });
}

/** Costing approved by the managing director: the marketing task is accepted. */
async function atMarketing(firm: Firm) {
  const at = await atCosting(firm);
  expect(await writeCosting(firm, at)).toMatchObject({ status: 'done' });
  await done(firm, agent(at.accountant), 'venture.submit_report', { ventureId: at.ventureId });
  expect((await decide(firm, at.ventureId, 'approve')).status).toBe(200);
  const marketer = await actorNamed(firm, 'Marketing-Agent');
  const tasks = await tasksOfType(firm, 'marktauftritt');
  expect(tasks).toHaveLength(1);
  expect(tasks[0]!.assignee_id).toBe(marketer);
  await done(firm, agent(marketer), 'task.accept', { taskId: tasks[0]!.id });
  return { ...at, marketer };
}

const COPY = {
  productName: 'Edelstahlschraube M8',
  shortText: 'Rostfrei für Zaun, Terrasse und Fassade.',
  longText: 'Die Edelstahlschraube M8 aus A2 hält im Freien, ohne zu rosten.',
};
const CAMPAIGN = {
  product: 'Edelstahlschraube M8',
  budget: { amountMinor: 500_000, currency: 'EUR' },
  days: 10,
  audience: 'Metallbau und Garten- und Landschaftsbau',
  channels: 'Fachzeitschrift, Messeauftritt',
  message: 'Rostfrei und sofort lieferbar.',
};

async function writeMarketing(firm: Firm, at: Awaited<ReturnType<typeof atMarketing>>) {
  const write = (documentType: string, fields: object) =>
    done(firm, agent(at.marketer), 'venture.write_document', {
      ventureId: at.ventureId,
      documentType,
      fields,
    });
  await write('product-copy', COPY);
  await write('campaign-plan', CAMPAIGN);
  await done(firm, agent(at.marketer), 'venture.submit_report', { ventureId: at.ventureId });
}

async function rows<T extends Entry>(firm: Firm, query: string, values: unknown[] = []) {
  return withOwnerConnection(
    async (client) => (await client.query<T>(query, [firm.tenantId, ...values])).rows,
  );
}
const advertising = (firm: Firm) =>
  rows<{ debit: string | null }>(
    firm,
    `select sum(debit_minor) as debit from journal_lines where tenant_id = $1 and account = '6500'`,
  );
const productOf = (firm: Firm, ventureId: string) =>
  rows<Entry>(firm, `select * from products where tenant_id = $1 and venture_id = $2`, [ventureId]);

describe('the stage costing', () => {
  it('opens a task for accounting; the costs are the system’s, exactly the calculation by hand', async () => {
    const firm = await company();
    const at = await atCosting(firm);
    const view = await detail(firm, at.ventureId);
    expect(view).toMatchObject({ stageKey: 'costing', status: 'working', position: 6 });
    expect(at.task.description).toContain('venture.write_document');
    const written = await writeCosting(firm, at);
    expect(written, JSON.stringify(written)).toMatchObject({ status: 'done' });
    const fields = (written as { result: { fields: Entry } }).result.fields;
    expect(fields.costs).toEqual(HAND.rows);
    expect(fields.unitCost).toEqual({ amountMinor: HAND.totalMinor, currency: 'EUR' });
    expect(fields.lotSize).toEqual({ value: 1000, unit: 'Stk' });
    // The proposal and its reasons stay the agent's.
    expect(fields.salesPrice).toEqual(COSTING.salesPrice);
    expect(fields.notes).toBe(COSTING.notes);
    expect((fields.targetPrice as { amountMinor: number }).amountMinor).toBeGreaterThan(
      HAND.totalMinor,
    );
  });

  it('wants reasons and a price that covers the costs', async () => {
    const firm = await company();
    const at = await atCosting(firm);
    expect(
      await writeCosting(firm, at, {
        ...COSTING,
        salesPrice: { amountMinor: 7000, currency: 'EUR' },
        notes: '',
      }),
    ).toEqual({
      status: 'invalid',
      errors: { 'fields.salesPrice': 'below_cost', 'fields.notes': 'required' },
    });
  });

  it('gives no valid price without the approval of the managing director', async () => {
    const firm = await company();
    const at = await atCosting(firm);
    await writeCosting(firm, at);
    await done(firm, agent(at.accountant), 'venture.submit_report', { ventureId: at.ventureId });
    expect(await productOf(firm, at.ventureId)).toEqual([]);
    // The agent may not decide; only a human with the right does.
    const view = await detail(firm, at.ventureId);
    expect(
      await act(firm, agent(at.accountant), 'venture.decide', {
        ventureId: at.ventureId,
        decision: 'approve',
        version: view.submitted!.version,
        contentHash: view.submitted!.contentHash,
      }),
    ).toMatchObject({ status: 'denied' });
    expect(await productOf(firm, at.ventureId)).toEqual([]);
    expect((await decide(firm, at.ventureId, 'approve')).status).toBe(200);
    const [product] = await productOf(firm, at.ventureId);
    expect(product).toMatchObject({
      status: 'priced',
      product_kind: KIND,
      price_minor: '9900',
      unit_cost_minor: String(HAND.totalMinor),
      price_per: 1000,
      priced_by: firm.ceoId,
    });
    expect((await detail(firm, at.ventureId)).stageKey).toBe('marketing');
    // Approved, the costing lies in the project room.
    const filed = await rows<{ type_code: string }>(
      firm,
      `select type_code from documents where tenant_id = $1 and approved_version is not null`,
    );
    expect(filed.map((row) => row.type_code)).toContain('costing');
  });

  it('sends the venture back to the construction when the target price is below the costs', async () => {
    const firm = await company();
    const at = await atCosting(firm);
    // The lead lowers the target price in the project charter.
    const [charter] = await rows<{ id: string; fields: Entry }>(
      firm,
      `select d.id, v.fields from documents d
       join document_versions v on v.tenant_id = d.tenant_id and v.document_id = d.id
         and v.version = d.current_version
       where d.tenant_id = $1 and d.type_code = 'project-charter'`,
    );
    await done(firm, human(firm.ceoId), 'document.write_version', {
      documentId: charter!.id,
      fields: {
        ...charter!.fields,
        priceLow: { amountMinor: 4000, currency: 'EUR' },
        priceHigh: { amountMinor: 6000, currency: 'EUR' },
      },
    });
    const written = await writeCosting(firm, at);
    expect(written, JSON.stringify(written)).toMatchObject({
      status: 'done',
      result: { returned: true },
    });
    const view = await detail(firm, at.ventureId);
    expect(view).toMatchObject({ stageKey: 'construction', status: 'working' });
    expect(view.reason).toContain('74,31');
    expect(view.reason).toContain('60,00');
    const tasks = await tasksOfType(firm, 'konstruktion');
    expect(tasks).toHaveLength(2);
    // The task of the return is the new one, still only assigned: the first
    // construction task stays accepted here (nobody completes it), and both
    // share the simulated time, so their order says nothing.
    const again = tasks.find((task) => task.state === 'assigned')!;
    expect(again.description).toContain('Zielpreis');
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    expect(names).toContain('venture.returned');
  });
});

describe('the stage marketing', () => {
  it('books the approved budget, raises awareness and makes the product sellable', async () => {
    const firm = await company();
    const at = await atMarketing(firm);
    await writeMarketing(firm, at);
    const view = await detail(firm, at.ventureId);
    expect(view.documentTypes).toEqual(['product-copy', 'campaign-plan']);
    // The copy carries the approved price, the plan the simplification.
    const copy = view.documents.find((doc) => doc.typeCode === 'product-copy')!;
    expect(copy.body).toContain('99,00');
    const plan = view.documents.find((doc) => doc.typeCode === 'campaign-plan')!;
    expect(plan.body).toContain('nur Budget und Zeitraum');
    // Without the approval: no booking, no campaign, not launched.
    expect((await advertising(firm))[0]!.debit).toBeNull();
    expect(await rows(firm, `select * from market_campaigns where tenant_id = $1`)).toEqual([]);
    expect((await productOf(firm, at.ventureId))[0]).toMatchObject({ status: 'priced' });
    const approved = await decide(firm, at.ventureId, 'approve');
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((await advertising(firm))[0]!.debit).toBe('500000');
    const [campaign] = await rows<Entry>(
      firm,
      `select * from market_campaigns where tenant_id = $1`,
    );
    // 40 ‰ per 1,000 € (scenario): 5,000 € give 200 ‰, over 10 days.
    expect(campaign).toMatchObject({ product_kind: KIND, days: 10, effect_permille: 200 });
    const [product] = await productOf(firm, at.ventureId);
    expect(product).toMatchObject({ status: 'launched' });
    expect(product!.copy_version).not.toBeNull();
    expect(product!.campaign_version).not.toBeNull();
    expect(
      await rows(
        firm,
        `select launched from market_product_kinds where tenant_id = $1 and key = $2`,
        [KIND],
      ),
    ).toEqual([{ launched: true }]);
    expect(
      await rows(
        firm,
        `select price_minor from market_offers where tenant_id = $1 and product_kind = $2`,
        [KIND],
      ),
    ).toEqual([{ price_minor: '9900' }]);
    expect(
      await rows(
        firm,
        `select item_key, quantity, per from bill_of_materials
         where tenant_id = $1 and product_kind = $2 order by item_key`,
        [KIND],
      ),
    ).toEqual([
      { item_key: 'draht-2mm', quantity: 5, per: 1000 },
      { item_key: 'verpackung-1000', quantity: 1, per: 1000 },
    ]);
    // The next stage (sales, Task_25) is not built yet: the venture rests there.
    expect(await detail(firm, at.ventureId)).toMatchObject({ stageKey: 'sales', status: 'paused' });
  });

  it('links the product to bill of materials, routing, costing and price', async () => {
    const firm = await company();
    const at = await atMarketing(firm);
    await writeMarketing(firm, at);
    await decide(firm, at.ventureId, 'approve');
    const view = await detail(firm, at.ventureId);
    expect(view.product).toMatchObject({ status: 'launched', priceMinor: 9900 });
    const reply = await get<{
      product: Entry;
      links: { typeCode: string; version: number; fields: Entry }[];
    }>(firm.cookie, `/api/products/${view.product!.id}`);
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    expect(reply.body.product).toMatchObject({
      priceMinor: 9900,
      unitCostMinor: HAND.totalMinor,
      currency: 'EUR',
      pricePer: 1000,
    });
    const linked = Object.fromEntries(reply.body.links.map((link) => [link.typeCode, link]));
    expect(Object.keys(linked)).toEqual(
      expect.arrayContaining([
        'bill-of-materials',
        'routing',
        'costing',
        'product-copy',
        'campaign-plan',
      ]),
    );
    expect(linked['bill-of-materials']!.fields.items).toHaveLength(2);
    expect(linked.routing!.fields.steps).toHaveLength(2);
    expect(linked.costing!.fields.salesPrice).toEqual({ amountMinor: 9900, currency: 'EUR' });
  });

  it('after the launch the market asks for the new product', async () => {
    const firm = await company('markteinfuehrung');
    const at = await atMarketing(firm);
    await writeMarketing(firm, at);
    const requests = () =>
      rows<{ product_kind: string }>(
        firm,
        `select product_kind from customer_requests where tenant_id = $1`,
      );
    for (let tick = 0; tick < 24; tick++) await step(firm);
    expect(await requests()).toEqual([]);
    expect((await decide(firm, at.ventureId, 'approve')).status).toBe(200);
    for (let tick = 0; tick < 24; tick++) await step(firm);
    const after = await requests();
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((request) => request.product_kind === KIND)).toBe(true);
  });
});
