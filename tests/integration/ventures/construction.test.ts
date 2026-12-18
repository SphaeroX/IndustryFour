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

// Task_23: the stage "construction" of a venture (concept 8.1, stage 4). The
// design agent writes requirements, bill of materials and routing; articles
// come from the supplier catalogue and machines from the scenario, never made
// up; the lead of the project (a human) decides on the three together.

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

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'construction-scenarios-'));
  const screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Entry;
  delete screws.$schema;
  // Calm world: no customer mails, suppliers on time, machines that do not fail.
  screws.code = 'konstruktion';
  for (const supplier of screws.suppliers as Entry[]) supplier.reliabilityPermille = 1000;
  screws.supplierEvents = [];
  (screws.market as Entry).maxMessagesPerDay = 0;
  for (const machine of screws.machines as Entry[]) machine.mtbfHours = 1_000_000;
  writeFileSync(join(scenariosDir, 'konstruktion.json'), JSON.stringify(screws));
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

async function company(): Promise<Firm> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario: 'konstruktion' }),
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
    productKind: 'normschrauben',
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

describe('the stage construction', () => {
  it('opens a task of the project for the design agent once the lead took over', async () => {
    const firm = await company();
    const at = await atConstruction(firm);
    const view = await detail(firm, at.ventureId);
    expect(view).toMatchObject({ stageKey: 'construction', status: 'working', position: 4 });
    expect(at.task).toMatchObject({ assignee_id: at.designer, state: 'assigned' });
    expect(at.task.project_id).toBe(view.projectId);
    expect(at.task.description).toContain('venture.write_document');
  });

  it('shows the agent what it may choose: properties, articles of the catalogue and machines', async () => {
    const firm = await company();
    const at = await atConstruction(firm);
    await done(firm, agent(at.designer), 'task.accept', { taskId: at.task.id });
    const shown = await done<{ data: { choices: Entry } }>(
      firm,
      agent(at.designer),
      'venture.view',
      { ventureId: at.ventureId },
    );
    const choices = shown.data.choices as {
      properties: { key: string; options: { key: string }[] }[];
      articles: { key: string; unit: string; priceMinor: number }[];
      machines: { key: string; secondsPerPiece: number }[];
    };
    expect(choices.properties.map((entry) => entry.key)).toEqual([
      'werkstoff',
      'abmessung',
      'beschichtung',
    ]);
    expect(choices.articles).toContainEqual(
      expect.objectContaining({ key: 'draht-2mm', unit: 'kg', priceMinor: 180 }),
    );
    expect(choices.machines).toContainEqual(
      expect.objectContaining({ key: 'presse-1', secondsPerPiece: 2 }),
    );
  });

  it('takes prices from the catalogue and times from the machines, never from the agent', async () => {
    const firm = await company();
    const at = await atConstruction(firm);
    await done(firm, agent(at.designer), 'task.accept', { taskId: at.task.id });
    await writeAll(firm, at);
    const view = await detail(firm, at.ventureId);
    const byType = Object.fromEntries(view.documents.map((doc) => [doc.typeCode, doc]));
    expect(Object.keys(byType).sort()).toEqual([
      'bill-of-materials',
      'requirements-spec',
      'routing',
    ]);
    const items = byType['bill-of-materials']!.fields.items as Entry[];
    expect(items[0]).toMatchObject({
      article: 'draht-2mm',
      unitPrice: { amountMinor: 180, currency: 'EUR' },
    });
    expect(items[1]).toMatchObject({ unitPrice: { amountMinor: 95, currency: 'EUR' } });
    const steps = byType.routing!.fields.steps as Entry[];
    expect(steps.map((entry) => entry.cycleTime)).toEqual([
      { value: 2, unit: 's' },
      { value: 2.4, unit: 's' },
    ]);
  });

  it('refuses an article outside the catalogue, a wrong unit, an unknown machine and a property out of the options', async () => {
    const firm = await company();
    const at = await atConstruction(firm);
    await done(firm, agent(at.designer), 'task.accept', { taskId: at.task.id });
    const write = (documentType: string, fields: object) =>
      act(firm, agent(at.designer), 'venture.write_document', {
        ventureId: at.ventureId,
        documentType,
        fields,
      });
    expect(
      await write('bill-of-materials', {
        ...BOM,
        items: [
          { position: 1, article: 'titan-draht', quantity: { value: 5, unit: 'kg' } },
          { position: 2, article: 'draht-2mm', quantity: { value: 5, unit: 'Stk' } },
        ],
      }),
    ).toEqual({
      status: 'invalid',
      errors: {
        'fields.items.0.article': 'not_in_catalog',
        'fields.items.1.quantity': 'not_selectable',
      },
    });
    expect(
      await write('routing', {
        ...ROUTING,
        steps: [
          { step: 1, operation: 'Fräsen', machine: 'fraese-9', cycleTime: { value: 1, unit: 's' } },
          { step: 2, operation: 'Prüfen', cycleTime: { value: 1, unit: 's' } },
        ],
      }),
    ).toEqual({
      status: 'invalid',
      errors: { 'fields.steps.0.machine': 'not_found', 'fields.steps.1.machine': 'required' },
    });
    expect(
      await write('requirements-spec', {
        ...SPEC,
        properties: [
          { property: 'werkstoff', value: 'gold' },
          { property: 'abmessung', value: 'm8' },
        ],
      }),
    ).toEqual({
      status: 'invalid',
      errors: { 'fields.properties.0.value': 'not_selectable', 'fields.properties': 'required' },
    });
    // A type the stage does not hand over, and the market report has its own action.
    expect(await write('costing', { product: 'x' })).toMatchObject({
      status: 'denied',
      reason: 'not_a_stage_document',
    });
    expect((await detail(firm, at.ventureId)).documents).toEqual([]);
  });

  it('hands in the three documents together; the human lead decides and they land in the project room', async () => {
    const firm = await company();
    const at = await atConstruction(firm);
    await done(firm, agent(at.designer), 'task.accept', { taskId: at.task.id });
    await done(firm, agent(at.designer), 'venture.write_document', {
      ventureId: at.ventureId,
      documentType: 'requirements-spec',
      fields: SPEC,
    });
    expect(
      await act(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId }),
    ).toMatchObject({ status: 'denied', reason: 'documents_missing' });
    await writeAll(firm, at);
    await done(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId });
    const view = await detail(firm, at.ventureId);
    expect(view).toMatchObject({
      status: 'awaiting_decision',
      decisionOptions: ['approve', 'reject', 'revise'],
      may: { decide: true },
    });
    // The agent cannot decide on its own work.
    expect(
      await act(firm, agent(at.designer), 'venture.decide', {
        ventureId: at.ventureId,
        decision: 'approve',
        version: view.submitted!.version,
        contentHash: view.submitted!.contentHash,
      }),
    ).toMatchObject({ status: 'denied' });
    const approved = await decide(firm, at.ventureId, 'approve');
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const after = await detail(firm, at.ventureId);
    expect(after.stageKey).toBe('regulations');
    expect(after.stages[3]!.state).toBe('done');
    const filed = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ type_code: string; approved_version: number | null }>(
            `select type_code, approved_version from documents
             where tenant_id = $1 and project_id = $2 order by type_code`,
            [firm.tenantId, after.projectId],
          )
        ).rows,
    );
    expect(filed.filter((row) => row.approved_version === 1).map((row) => row.type_code)).toEqual(
      expect.arrayContaining(['bill-of-materials', 'requirements-spec', 'routing']),
    );
    const names = (await eventsOf(firm.tenantId)).map((event) => event.name);
    expect(names).toEqual(expect.arrayContaining(['venture.document_written', 'venture.decided']));
  });

  it('a new version after submitting voids the submission', async () => {
    const firm = await company();
    const at = await atConstruction(firm);
    await done(firm, agent(at.designer), 'task.accept', { taskId: at.task.id });
    await writeAll(firm, at);
    await done(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId });
    const before = await detail(firm, at.ventureId);
    await done(firm, agent(at.designer), 'venture.write_document', {
      ventureId: at.ventureId,
      documentType: 'routing',
      fields: ROUTING,
    });
    const reply = await post(firm.cookie, `/api/ventures/${at.ventureId}/decision`, {
      decision: 'approve',
      version: before.submitted!.version,
      contentHash: before.submitted!.contentHash,
    });
    expect(reply.status).toBe(403);
    expect(reply.body).toMatchObject({ reason: 'report_changed' });
  });
});

/** Construction written, handed in and approved by the lead: the venture is at the regulations. */
async function atRegulations(firm: Firm) {
  const at = await atConstruction(firm);
  await done(firm, agent(at.designer), 'task.accept', { taskId: at.task.id });
  await writeAll(firm, at);
  await done(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId });
  const approved = await decide(firm, at.ventureId, 'approve');
  expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  const tasks = await tasksOfType(firm, 'vorschriften');
  expect(tasks).toHaveLength(1);
  const task = tasks[0]!;
  expect(task.assignee_id).toBe(at.designer);
  await done(firm, agent(at.designer), 'task.accept', { taskId: task.id });
  return { ...at, task };
}

// With the properties of SPEC (Edelstahl A2, M8, without coating) two
// requirements of the catalogue may apply; the salt spray test needs a zinc
// flake coating and the insulation applies to electrical parts only.
const NOTES = {
  product: 'Edelstahlschraube M8 für Außenanlagen',
  notes: [
    {
      requirement: 'stoffe-svhc',
      relevance: 'Der Werkstoff enthält Legierungselemente; die Stoffliste ist zu prüfen.',
    },
    {
      requirement: 'edelstahl-kennzeichnung',
      relevance: 'Edelstahl A2 ist gewählt; die Kennzeichnung am Kopf ist zu prüfen.',
    },
  ],
};

describe('the stage regulations', () => {
  it('shows the requirements of the catalogue and the properties of the product', async () => {
    const firm = await company();
    const at = await atRegulations(firm);
    expect((await detail(firm, at.ventureId)).stageKey).toBe('regulations');
    const shown = await done<{ data: { choices: Entry } }>(
      firm,
      agent(at.designer),
      'venture.view',
      { ventureId: at.ventureId },
    );
    const choices = shown.data.choices as {
      productProperties: Record<string, string>;
      requirements: { key: string; source: string }[];
    };
    expect(choices.productProperties).toEqual({
      werkstoff: 'edelstahl-a2',
      abmessung: 'm8',
      beschichtung: 'ohne',
    });
    expect(choices.requirements.map((entry) => entry.key)).toEqual([
      'stoffe-svhc',
      'korrosion-salzspruehtest',
      'edelstahl-kennzeichnung',
      'elektro-isolation',
    ]);
  });

  it('names only requirements of the catalogue that may apply, and no word of a statement', async () => {
    const firm = await company();
    const at = await atRegulations(firm);
    const write = (fields: object) =>
      act(firm, agent(at.designer), 'venture.write_document', {
        ventureId: at.ventureId,
        documentType: 'regulatory-notes',
        fields,
      });
    expect(
      await write({
        product: NOTES.product,
        notes: [
          { requirement: 'din-irgendwas', relevance: 'Erfunden.' },
          { requirement: 'korrosion-salzspruehtest', relevance: 'Vorsichtshalber.' },
          { requirement: 'stoffe-svhc', relevance: 'Die Schraube ist damit konform.' },
        ],
      }),
    ).toEqual({
      status: 'invalid',
      errors: {
        'fields.notes.0.requirement': 'not_in_catalog',
        'fields.notes.1.requirement': 'not_applicable',
        'fields.notes.2.relevance': 'banned_word',
        'fields.notes': 'required',
      },
    });
    expect(await write({ ...NOTES, product: 'Zulässige Edelstahlschraube' })).toEqual({
      status: 'invalid',
      errors: { 'fields.product': 'banned_word' },
    });
    const kept = await done<{ fields: Entry }>(firm, agent(at.designer), 'venture.write_document', {
      ventureId: at.ventureId,
      documentType: 'regulatory-notes',
      fields: NOTES,
    });
    expect(kept.fields.notes).toEqual([
      expect.objectContaining({ requirement: 'stoffe-svhc', source: 'Sim-Katalog Stoffe, Nr. 1' }),
      expect.objectContaining({
        requirement: 'edelstahl-kennzeichnung',
        source: 'Sim-Katalog Kennzeichnung, Nr. 4',
      }),
    ]);
    const view = await detail(firm, at.ventureId);
    const doc = view.documents.find((entry) => entry.typeCode === 'regulatory-notes')!;
    expect(doc.body).toContain('Keine Rechtsberatung');
    expect(doc.body).not.toMatch(/erfüll|zulässig|konform/i);
  });

  it('goes on only after a human confirmed; the hints land in the project room', async () => {
    const firm = await company();
    const at = await atRegulations(firm);
    await done(firm, agent(at.designer), 'venture.write_document', {
      ventureId: at.ventureId,
      documentType: 'regulatory-notes',
      fields: NOTES,
    });
    await done(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId });
    const waiting = await detail(firm, at.ventureId);
    expect(waiting).toMatchObject({
      stageKey: 'regulations',
      status: 'awaiting_decision',
      decisionOptions: ['approve', 'reject', 'revise', 'return'],
    });
    expect(
      await act(firm, agent(at.designer), 'venture.decide', {
        ventureId: at.ventureId,
        decision: 'approve',
        version: waiting.submitted!.version,
        contentHash: waiting.submitted!.contentHash,
      }),
    ).toMatchObject({ status: 'denied' });
    expect((await detail(firm, at.ventureId)).stageKey).toBe('regulations');
    const approved = await decide(firm, at.ventureId, 'approve');
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    // Since Task_24 the costing runs: accounting works on it (approved by the user, 18.12.2026).
    expect(await detail(firm, at.ventureId)).toMatchObject({
      stageKey: 'costing',
      status: 'working',
    });
    const filed = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ type_code: string; approved_version: number | null }>(
            `select type_code, approved_version from documents
             where tenant_id = $1 and project_id = $2 and type_code = 'regulatory-notes'`,
            [firm.tenantId, waiting.projectId],
          )
        ).rows,
    );
    expect(filed).toEqual([{ type_code: 'regulatory-notes', approved_version: 1 }]);
  });

  it('sends the venture back to the construction with a reason, a limited number of times', async () => {
    const firm = await company();
    const at = await atRegulations(firm);
    await done(firm, agent(at.designer), 'venture.write_document', {
      ventureId: at.ventureId,
      documentType: 'regulatory-notes',
      fields: NOTES,
    });
    await done(firm, agent(at.designer), 'venture.submit_report', { ventureId: at.ventureId });
    const [first] = await tasksOfType(firm, 'konstruktion');
    const noReason = await decide(firm, at.ventureId, 'return');
    expect(noReason.status).toBe(422);
    const back = await decide(firm, at.ventureId, 'return', {
      reason: 'Bitte die Beschichtung mit Zinklamelle vorsehen.',
    });
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    expect(await detail(firm, at.ventureId)).toMatchObject({
      stageKey: 'construction',
      status: 'working',
      reason: 'Bitte die Beschichtung mit Zinklamelle vorsehen.',
    });
    // Tasks of the same simulated time: pick the new one by id, not by order.
    const tasks = await tasksOfType(firm, 'konstruktion');
    expect(tasks).toHaveLength(2);
    const again = tasks.find((task) => task.id !== first!.id)!;
    expect(again.description).toContain('Bitte die Beschichtung mit Zinklamelle vorsehen.');
  });
});
