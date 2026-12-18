import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  manualClock,
  type KnowledgeConversationView,
  type ReportFigure,
  type SessionView,
  type VentureDetailView,
  type VenturesPageView,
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

// Task_22: a product idea through market analysis, decision and project start
// (concept 8.1). The market research agent runs on the test model; humans act
// through the routes or the catalog in their own name.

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
  scenariosDir = mkdtempSync(join(tmpdir(), 'venture-scenarios-'));
  const screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Entry;
  delete screws.$schema;
  // Calm world: no customer mails, suppliers on time, machines that do not fail.
  const copy = structuredClone(screws);
  copy.code = 'vorhaben';
  for (const supplier of copy.suppliers as Entry[]) supplier.reliabilityPermille = 1000;
  copy.supplierEvents = [];
  (copy.market as Entry).maxMessagesPerDay = 0;
  for (const machine of copy.machines as Entry[]) machine.mtbfHours = 1_000_000;
  writeFileSync(join(scenariosDir, 'vorhaben.json'), JSON.stringify(copy));
  writeFileSync(join(scenariosDir, 'schraubenhersteller.json'), JSON.stringify(screws));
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

async function company(): Promise<Firm> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario: 'vorhaben' }),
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
  // The first step sets up the market with its product kinds.
  await step(firm);
  return firm;
}

const step = async (firm: Firm, times = 1) => {
  for (let i = 0; i < times; i++) {
    expect((await app.simulation.step(firm.tenantId)).status).toBe('stepped');
  }
};

async function actorId(firm: Firm, where: string, value: string): Promise<string> {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ id: string }>(
      `select id from actors where tenant_id = $1 and ${where} = $2`,
      [firm.tenantId, value],
    );
    expect(rows.rows, `${where} = ${value}`).toHaveLength(1);
    return rows.rows[0]!.id;
  });
}
const researcher = (firm: Firm) => actorId(firm, 'display_name', 'Marktforschungs-Agent');
const projectAgent = (firm: Firm) => actorId(firm, 'display_name', 'Projekt-Agent');

type Actor = { kind: 'human' | 'agent'; id: string };
const human = (id: string): Actor => ({ kind: 'human', id });
const agent = (id: string): Actor => ({ kind: 'agent', id });

/** One action through the catalog in the name of an actor. */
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

async function idea(firm: Firm, title = 'Edelstahlschrauben für Außenanlagen') {
  const reply = await post<{ venture: { ventureId: string; taskId: string } }>(
    firm.cookie,
    '/api/ventures',
    {
      title,
      description: 'Rostfreie Schrauben für Zäune, Terrassen und Fassaden.',
      productKind: 'normschrauben',
    },
  );
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body.venture;
}

async function detail(firm: Firm, ventureId: string) {
  const reply = await get<VentureDetailView>(firm.cookie, `/api/ventures/${ventureId}`);
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return reply.body;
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
async function projectsOf(firm: Firm) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{ id: string; name: string; lead_id: string; created_by: string }>(
          `select id, name, lead_id, created_by from projects where tenant_id = $1`,
          [firm.tenantId],
        )
      ).rows,
  );
}

const SECTIONS = {
  keyPoints: 'Stabile Nachfrage. Preisniveau hält. Wenig Wettbewerb im Segment.',
  demand: 'Die Nachfrage ist stabil.',
  priceLevel: 'Das Preisniveau liegt im Rahmen des Marktes.',
  trend: 'Der Trend ist leicht positiv.',
  risks: 'Rohstoffpreise für Edelstahl schwanken.',
  recommendation: 'go',
  recommendationText: 'Weiterverfolgen.',
};

/**
 * The market research agent takes its task, reads the market and writes and
 * submits its report, all in one run on the test model.
 */
async function researchRun(firm: Firm, ventureId: string, sections: Entry = SECTIONS) {
  const [task] = (await tasksOfType(firm, 'marktanalyse')).filter(
    (row) => row.state === 'assigned',
  );
  expect(task, 'an assigned market analysis').toBeDefined();
  model.script(
    {
      toolCalls: [
        { name: 'task.accept', input: { taskId: task!.id } },
        { name: 'market_data.read', input: {} },
      ],
    },
    { toolCalls: [{ name: 'venture.write_report', input: { ventureId, ...sections } }] },
    { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
    { text: 'Marktbericht vorgelegt.' },
  );
  await step(firm);
  const steps = await withOwnerConnection(
    async (client) =>
      (
        await client.query<{ tool_name: string | null; outcome: string | null }>(
          `select s.tool_name, s.outcome, r.end_reason, r.end_detail from agent_run_steps s join agent_runs r on r.tenant_id = s.tenant_id and r.id = s.run_id where s.tenant_id = $1 order by s.created_at, s.seq`,
          [firm.tenantId],
        )
      ).rows,
  );
  expect(model.remaining(), JSON.stringify(steps)).toBe(0);
}

async function decide(firm: Firm, ventureId: string, decision: string, extra: Entry = {}) {
  const view = await detail(firm, ventureId);
  return post<{ decision: { status: string; taskId: string | null } }>(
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

describe('a venture from the idea to the project start', () => {
  it('runs idea, market report, approval and project start: project, room, lead and charter', async () => {
    const firm = await company();
    const researcherId = await researcher(firm);
    const venture = await idea(firm);

    const [analysis] = await tasksOfType(firm, 'marktanalyse');
    expect(analysis).toMatchObject({ assignee_id: researcherId, state: 'assigned' });
    expect(analysis!.description).toContain(venture.ventureId);
    expect((await detail(firm, venture.ventureId)).nextStep).toBeDefined();

    await researchRun(firm, venture.ventureId);
    const view = await detail(firm, venture.ventureId);
    expect(view).toMatchObject({
      stageKey: 'market-analysis',
      status: 'awaiting_decision',
      position: 2,
      total: 10,
      decisionOptions: ['approve', 'reject', 'revise'],
      may: { decide: true },
    });
    expect(view.report?.author).toMatchObject({ id: researcherId, kind: 'agent' });

    // The figures are the tool's output, linked to the call they come from.
    const figures = view.report!.fields.figures as unknown as ReportFigure[];
    const { data: reading } = await done<{
      data: { products: Entry[]; uncertaintyPermille: number };
    }>(firm, agent(researcherId), 'market_data.read', {});
    const product = reading.products.find((entry) => entry.key === 'normschrauben')!;
    expect(Object.fromEntries(figures.map((figure) => [figure.metric, figure.value]))).toEqual({
      demand_per_day: product.demandPerDay,
      price_level: product.priceLevelMinor,
      trend: product.trendPermillePerYear,
      uncertainty: reading.uncertaintyPermille,
      trend_uncertainty: expect.any(Number),
    });
    const source = figures[0]!.source;
    expect(figures.every((figure) => figure.source === source)).toBe(true);
    const [runId, seq] = source.split(':');
    const linked = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ tool_name: string; outcome: string }>(
            `select tool_name, outcome from agent_run_steps where tenant_id = $1 and run_id = $2 and seq = $3`,
            [firm.tenantId, runId, Number(seq)],
          )
        ).rows,
    );
    expect(linked).toEqual([{ tool_name: 'market_data.read', outcome: 'done' }]);
    expect(view.report!.deviations).toEqual([]);

    // A player run leaves the human positions vacant: the CEO leads the project.
    const leadId = firm.ceoId;
    const approved = await decide(firm, venture.ventureId, 'approve', { leadId });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.decision.status).toBe('awaiting_lead');
    // The lead is assigned, not yet in charge: no project before the acceptance.
    expect(await projectsOf(firm)).toEqual([]);
    const [leadTask] = await tasksOfType(firm, 'projektleitung');
    expect(leadTask).toMatchObject({ assignee_id: leadId, state: 'assigned' });

    await done(firm, human(leadId), 'task.accept', { taskId: leadTask!.id });
    const [project] = await projectsOf(firm);
    expect(project).toMatchObject({
      name: 'Edelstahlschrauben für Außenanlagen',
      lead_id: leadId,
      created_by: firm.ceoId,
    });
    const documents = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{
            type_code: string;
            approved_version: number | null;
            fields: Entry;
          }>(
            `select d.type_code, d.approved_version, v.fields from documents d
             join document_versions v on v.tenant_id = d.tenant_id and v.document_id = d.id and v.version = 1
             where d.tenant_id = $1 and d.project_id = $2 order by d.type_code`,
            [firm.tenantId, project!.id],
          )
        ).rows,
    );
    expect(documents.map((row) => [row.type_code, row.approved_version])).toEqual([
      ['market-report', 1],
      ['project-charter', null],
    ]);
    const charter = documents[1]!.fields;
    expect(charter).toMatchObject({
      product: 'Edelstahlschrauben für Außenanlagen',
      targetMarket: 'normschrauben',
    });
    const low = (charter.priceLow as { amountMinor: number }).amountMinor;
    const high = (charter.priceHigh as { amountMinor: number }).amountMinor;
    expect(low).toBeLessThanOrEqual(product.priceLevelMinor as number);
    expect(high).toBeGreaterThanOrEqual(product.priceLevelMinor as number);

    // The room: lead, decider and the author of the report take part.
    const participants = await withOwnerConnection(async (client) =>
      (
        await client.query<{ actor_id: string }>(
          `select actor_id from project_participants where tenant_id = $1 and project_id = $2 and removed_at is null`,
          [firm.tenantId, project!.id],
        )
      ).rows.map((row) => row.actor_id),
    );
    expect(participants.sort()).toEqual([firm.ceoId, researcherId].sort());

    const after = await detail(firm, venture.ventureId);
    expect(after).toMatchObject({ projectId: project!.id, stageKey: 'construction' });
    expect(after.stages.slice(0, 3).map((stage) => stage.state)).toEqual(['done', 'done', 'done']);
    const shown = await get<{ venture: { id: string; position: number } }>(
      firm.cookie,
      `/api/projects/${project!.id}/venture`,
    );
    expect(shown.body.venture).toMatchObject({ id: venture.ventureId, position: 4 });

    // Every step stands in the audit trail with its causer.
    const trail = (await eventsOf(firm.tenantId)).filter((event) =>
      String(event.name).startsWith('venture.'),
    );
    expect(trail.map((event) => [event.name, event.actor_id])).toEqual(
      expect.arrayContaining([
        ['venture.created', firm.ceoId],
        ['venture.report_written', researcherId],
        ['venture.report_submitted', researcherId],
        ['venture.decided', firm.ceoId],
        ['venture.project_started', null],
      ]),
    );
  });

  it('marks a number in the text that matches none of the figures', async () => {
    const firm = await company();
    const venture = await idea(firm);
    await researchRun(firm, venture.ventureId, {
      ...SECTIONS,
      demand: 'Der Markt nimmt rund 123.456 Stück am Tag ab.',
    });
    const view = await detail(firm, venture.ventureId);
    expect(view.report!.deviations).toEqual([{ section: 'demand', text: '123.456' }]);
  });

  it('starts no project without the approval of a human', async () => {
    const firm = await company();
    const researcherId = await researcher(firm);
    const venture = await idea(firm);
    await researchRun(firm, venture.ventureId);
    const view = await detail(firm, venture.ventureId);
    // The agent may neither decide nor start the project itself.
    const decided = await act(firm, agent(researcherId), 'venture.decide', {
      ventureId: venture.ventureId,
      decision: 'approve',
      version: view.submitted!.version,
      contentHash: view.submitted!.contentHash,
    });
    expect(decided.status).toBe('denied');
    const [task] = await tasksOfType(firm, 'marktanalyse');
    const started = await act(firm, agent(researcherId), 'venture.start_project', {
      taskId: task!.id,
    });
    expect(started.status).toBe('denied');
    await step(firm, 2);
    expect(await projectsOf(firm)).toEqual([]);
    expect((await detail(firm, venture.ventureId)).status).toBe('awaiting_decision');
  });

  it('ends with a rejection and its reason; the venture stays findable', async () => {
    const firm = await company();
    const venture = await idea(firm);
    await researchRun(firm, venture.ventureId);
    const noReason = await decide(firm, venture.ventureId, 'reject');
    expect(noReason.status).toBe(422);
    const rejected = await decide(firm, venture.ventureId, 'reject', {
      reason: 'Edelstahl passt nicht zu unseren Maschinen.',
    });
    expect(rejected.status, JSON.stringify(rejected.body)).toBe(200);
    const list = await get<VenturesPageView>(firm.cookie, '/api/ventures');
    expect(list.body.ventures).toEqual([
      expect.objectContaining({ id: venture.ventureId, status: 'rejected', nextStep: 'rejected' }),
    ]);
    const view = await detail(firm, venture.ventureId);
    expect(view).toMatchObject({
      reason: 'Edelstahl passt nicht zu unseren Maschinen.',
      decisionOptions: [],
    });
    expect(await projectsOf(firm)).toEqual([]);
  });

  it('ends the loop of revisions with the human after two rounds', async () => {
    const firm = await company();
    const researcherId = await researcher(firm);
    const venture = await idea(firm);
    await researchRun(firm, venture.ventureId);
    for (const round of [1, 2]) {
      const revised = await decide(firm, venture.ventureId, 'revise', {
        reason: `Runde ${round}: Risiken genauer.`,
      });
      expect(revised.status, JSON.stringify(revised.body)).toBe(200);
      // The new task of the round (same simulated time: not by order, by state).
      const open = (await tasksOfType(firm, 'marktanalyse')).filter(
        (row) => row.state === 'assigned',
      );
      expect(open).toHaveLength(1);
      const task = open[0]!;
      expect(task).toMatchObject({ assignee_id: researcherId, state: 'assigned' });
      expect(task.description).toContain(`Runde ${round}: Risiken genauer.`);
      await done(firm, agent(researcherId), 'task.accept', { taskId: task.id });
      await done(firm, agent(researcherId), 'venture.write_report', {
        ventureId: venture.ventureId,
        ...SECTIONS,
        risks: `Risiken nach Runde ${round}.`,
      });
      await done(firm, agent(researcherId), 'venture.submit_report', {
        ventureId: venture.ventureId,
      });
    }
    const view = await detail(firm, venture.ventureId);
    expect(view).toMatchObject({ revisions: 2, maxRevisions: 2 });
    expect(view.decisionOptions).toEqual(['approve', 'reject']);
    const third = await decide(firm, venture.ventureId, 'revise', { reason: 'Noch einmal.' });
    expect(third.status).toBe(403);
    expect(third.body).toMatchObject({ reason: 'revisions_exhausted' });
    expect((await detail(firm, venture.ventureId)).report!.version).toBe(3);
  });

  it('decides on the frozen version only; a later change voids it', async () => {
    const firm = await company();
    const researcherId = await researcher(firm);
    const venture = await idea(firm);
    await researchRun(firm, venture.ventureId);
    const frozen = (await detail(firm, venture.ventureId)).submitted!;
    expect(frozen.version).toBe(1);
    await done(firm, agent(researcherId), 'venture.write_report', {
      ventureId: venture.ventureId,
      ...SECTIONS,
      recommendation: 'no_go',
      recommendationText: 'Doch nicht.',
    });
    const view = await detail(firm, venture.ventureId);
    expect(view).toMatchObject({ status: 'working', submitted: null, decisionOptions: [] });
    const stale = await post(firm.cookie, `/api/ventures/${venture.ventureId}/decision`, {
      decision: 'approve',
      version: frozen.version,
      contentHash: frozen.contentHash,
    });
    expect(stale.status).toBe(403);
    expect(stale.body).toMatchObject({ reason: 'report_changed' });
    expect(await projectsOf(firm)).toEqual([]);
  });

  it('passes the lead on to the next candidate when the proposed lead rejects', async () => {
    const firm = await company();
    const venture = await idea(firm);
    await researchRun(firm, venture.ventureId);
    // No lead named: the system proposes the holders of the role Projektleitung.
    const approved = await decide(firm, venture.ventureId, 'approve');
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    const agentLead = await projectAgent(firm);
    const [leadTask] = await tasksOfType(firm, 'projektleitung');
    expect(leadTask).toMatchObject({ assignee_id: agentLead, state: 'assigned' });
    await done(firm, agent(agentLead), 'task.reject', {
      taskId: leadTask!.id,
      reason: 'Ich leite schon die Kundenprojekte.',
    });
    const next = (await tasksOfType(firm, 'projektleitung'))[0]!;
    // Next is the supervisor of the agent: the nearest staffed position, the CEO.
    const nextLead = firm.ceoId;
    expect(next).toMatchObject({ assignee_id: nextLead, state: 'assigned' });
    expect(await projectsOf(firm)).toEqual([]);
    await done(firm, human(nextLead), 'task.accept', { taskId: next.id });
    expect(await projectsOf(firm)).toEqual([expect.objectContaining({ lead_id: nextLead })]);
  });

  it('refuses a step out of the set order', async () => {
    const firm = await company();
    const researcherId = await researcher(firm);
    const venture = await idea(firm);
    // Before any report: neither submit nor decide.
    const [task] = await tasksOfType(firm, 'marktanalyse');
    await done(firm, agent(researcherId), 'task.accept', { taskId: task!.id });
    const submitted = await act(firm, agent(researcherId), 'venture.submit_report', {
      ventureId: venture.ventureId,
    });
    expect(submitted).toMatchObject({ status: 'denied', reason: 'no_report' });
    const decided = await post(firm.cookie, `/api/ventures/${venture.ventureId}/decision`, {
      decision: 'approve',
      version: 1,
      contentHash: 'x',
    });
    expect(decided.status).toBe(403);
    expect(decided.body).toMatchObject({ reason: 'out_of_order' });
    // Without a reading of the market, no report.
    const written = await act(firm, agent(researcherId), 'venture.write_report', {
      ventureId: venture.ventureId,
      ...SECTIONS,
    });
    expect(written).toMatchObject({ status: 'denied', reason: 'no_market_data' });
  });
});

describe('market research proposes products itself', () => {
  it('a proposal runs through the same stages, at most one in 30 days', async () => {
    const firm = await company();
    const researcherId = await researcher(firm);
    const proposed = await done<{ ventureId: string }>(
      firm,
      agent(researcherId),
      'venture.propose',
      {
        title: 'Holzschrauben im Großgebinde',
        description: 'Für Zimmereien, 5.000 Stück je Gebinde.',
        productKind: 'normschrauben',
      },
    );
    const view = await detail(firm, proposed.ventureId);
    expect(view).toMatchObject({ origin: 'agent', stageKey: 'market-analysis', status: 'working' });
    expect((await tasksOfType(firm, 'marktanalyse'))[0]).toMatchObject({
      assignee_id: researcherId,
    });
    const again = await act(firm, agent(researcherId), 'venture.propose', {
      title: 'Noch eine Idee',
      description: 'Zu viel Initiative.',
      productKind: 'normschrauben',
    });
    expect(again).toMatchObject({ status: 'denied', reason: 'proposal_limit' });
  });
});

describe('a venture from the central chat', () => {
  it('shows a draft first; the venture exists only after the human confirmed it', async () => {
    const firm = await company();
    model.script(
      {
        toolCalls: [
          {
            name: 'venture.create',
            input: {
              title: 'Schrauben mit Farbkopf',
              description: 'Farbige Köpfe für sichtbare Verschraubungen im Möbelbau.',
              productKind: 'normschrauben',
            },
          },
        ],
      },
      { text: 'Ich schlage dieses Vorhaben vor.' },
    );
    const asked = await post<KnowledgeConversationView>(firm.cookie, '/api/chat/knowledge', {
      question: 'Lege ein Vorhaben an: Schrauben mit Farbkopf für den Möbelbau.',
    });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    const answer = asked.body.entries.at(-1)!;
    expect(answer.proposal).toMatchObject({
      action: 'venture.create',
      title: 'Schrauben mit Farbkopf',
      productKind: 'normschrauben',
      state: 'open',
      ventureId: null,
    });
    const before = await get<VenturesPageView>(firm.cookie, '/api/ventures');
    expect(before.body.ventures).toEqual([]);

    const confirmed = await post<KnowledgeConversationView>(
      firm.cookie,
      `/api/chat/proposals/${answer.id}/confirm`,
    );
    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    const after = await get<VenturesPageView>(firm.cookie, '/api/ventures');
    expect(after.body.ventures).toEqual([
      expect.objectContaining({ title: 'Schrauben mit Farbkopf', origin: 'human' }),
    ]);
    const entry = confirmed.body.entries.find((item) => item.id === answer.id)!;
    expect(entry.proposal).toMatchObject({
      state: 'confirmed',
      ventureId: after.body.ventures[0]!.id,
    });
    const created = (await eventsOf(firm.tenantId)).find(
      (event) => event.name === 'venture.created',
    );
    expect(created?.actor_id).toBe(firm.ceoId);
  });
});
