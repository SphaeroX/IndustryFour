import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  manualClock,
  type ActorView,
  type AgentCatalogView,
  type ApprovalListView,
  type OrgChartView,
  type RolesView,
  type SessionView,
  type VentureDetailView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Task_43, oracle E3 (docs/research/Task_43-idee-bis-vertrieb.md): the target
// scenario of the user, from the idea to sales, through the interface of the
// server with agents on the test model. The CEO hires an HR team lead, who
// works alone at first and proposes hirings; a market research team lead with
// a special path to HR delivers the report on the idea; the CEO decides the
// product with a project lead, who has HR propose IT, Konstruktion and
// Fertigung; a sales lead organizes sales. Throughout: every new position has a
// decided approval of a human, and no agent ever approved anything.

vi.setConfig({ testTimeout: 180_000 });

const clock = manualClock('2026-12-20T08:00:00.000Z');
let app: App;
let scenariosDir: string;
const model = createTestModel();
type Entry = Record<string, unknown>;

beforeAll(async () => {
  scenariosDir = mkdtempSync(join(tmpdir(), 'idea-to-sales-'));
  const screws = JSON.parse(
    readFileSync(
      new URL('../../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
      'utf8',
    ),
  ) as Entry;
  delete screws.$schema;
  const copy = structuredClone(screws);
  copy.code = 'idee-vertrieb';
  // The company starts without market research and project lead: those positions
  // are filled in the run. A calm world: no customer mails, no events.
  copy.staff = (copy.staff as Entry[]).filter(
    (entry) => entry.key !== 'marktforschung-agent' && entry.key !== 'projekt-agent',
  );
  for (const supplier of copy.suppliers as Entry[]) supplier.reliabilityPermille = 1000;
  copy.supplierEvents = [];
  copy.marketEvents = [];
  (copy.market as Entry).maxMessagesPerDay = 0;
  for (const machine of copy.machines as Entry[]) machine.mtbfHours = 1_000_000;
  writeFileSync(join(scenariosDir, 'idee-vertrieb.json'), JSON.stringify(copy));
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
});
beforeEach(() => model.reset());
afterAll(async () => {
  await app.close();
  rmSync(scenariosDir, { recursive: true, force: true });
});

const tool = (name: string, input: Record<string, unknown> = {}) => ({
  toolCalls: [{ name, input }],
});

async function call<T>(method: 'GET' | 'POST', cookie: string, url: string, payload?: object) {
  const response = await app.inject({ method, url, headers: { cookie }, payload });
  return { status: response.statusCode, body: response.json<T>() };
}

async function company() {
  const response = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: tenantInput({ scenario: 'idee-vertrieb' }),
  });
  expect(response.statusCode, response.body).toBe(201);
  const session = response.json<SessionView>();
  const cookie = sessionCookieOf(response.headers['set-cookie']);
  const tenantId = session.tenant.id;
  const ceoId = session.actor.id;
  const get = <T>(url: string) => call<T>('GET', cookie, url);
  const post = <T>(url: string, payload: object = {}) => call<T>('POST', cookie, url, payload);
  const settings = await post('/api/model-settings', {
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling: 'strictly_confidential',
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
  });
  expect(settings.status, JSON.stringify(settings.body)).toBe(200);
  const step = async () => {
    expect((await app.simulation.step(tenantId)).status).toBe('stepped');
  };
  /**
   * A step without a script: agents woken by a decision or a message answer with
   * the fixed text of the test model, so they cannot take the script of the next run.
   */
  const quiet = async () => {
    expect(model.remaining()).toBe(0);
    await step();
  };
  await step();

  const catalog = (await get<AgentCatalogView>('/api/agent-catalog')).body;
  const units = (await get<OrgChartView>('/api/org-chart')).body.units;
  const unit = (name: string) => {
    const found = units.find((entry) => entry.name === name);
    expect(found, name).toBeTruthy();
    return found!.id;
  };
  /** The CEO hires from the catalog (at the top it runs at once, still recorded). */
  const hire = async (templateCode: string, displayName: string, extra: Entry = {}) => {
    const template = catalog.templates.find((entry) => entry.code === templateCode);
    expect(template, templateCode).toBeTruthy();
    const reply = await post<{ hiring: { actorId: string } }>('/api/agent-catalog/hire', {
      templateCode,
      displayName,
      mission: template!.mission.de,
      tools: template!.tools,
      budgetMinor: template!.budget.amountMinor,
      ...extra,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body.hiring.actorId;
  };
  const people = async () => (await get<ActorView[]>('/api/actors')).body;
  const person = async (displayName: string) =>
    (await people()).find((actor) => actor.displayName === displayName);
  /** Open requests for the CEO (the list keeps decided ones too). */
  const toDecide = async () =>
    (await get<ApprovalListView>('/api/approvals')).body.toDecide.filter(
      (entry) => entry.state === 'pending',
    );
  const decide = async (id: string, decision: 'approve' | 'reject') => {
    const detail = await get<{ checksum: string }>(`/api/approvals/${id}`);
    const reply = await post(`/api/approvals/${id}/${decision}`, {
      checksum: detail.body.checksum,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  };
  const roles = (await get<RolesView>('/api/roles')).body;
  const role = (code: string) => roles.roles.find((entry) => entry.code === code)!.id;
  const outcomesOf = async (agentId: string) =>
    (await eventsOf(tenantId))
      .filter(
        (event) => event.name === 'agent_run.tool_called' && event.payload.agentId === agentId,
      )
      .map((event) => [event.payload.tool, event.payload.outcome]);
  const wake = async (agentId: string, body: string) => {
    const reply = await post('/api/messages', { recipientId: agentId, body });
    expect(reply.status, JSON.stringify(reply.body)).toBeLessThan(300);
  };
  return {
    cookie,
    tenantId,
    ceoId,
    get,
    post,
    step,
    quiet,
    unit,
    hire,
    people,
    person,
    toDecide,
    decide,
    role,
    outcomesOf,
    wake,
  };
}

async function taskRow(tenantId: string, id: string) {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ state: string; assignee_id: string | null }>(
      'select state, assignee_id from tasks where tenant_id = $1 and id = $2',
      [tenantId, id],
    );
    return rows.rows[0];
  });
}
async function tasksOfType(tenantId: string, typeCode: string) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{ id: string; state: string; assignee_id: string | null }>(
          `select id, state, assignee_id from tasks where tenant_id = $1 and type_code = $2
           order by created_at, id`,
          [tenantId, typeCode],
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

describe('from the idea to sales (target scenario of the user)', () => {
  it('builds the company position by position; every new position needs a human yes', async () => {
    const c = await company();

    // 1. The CEO hires the HR team lead.
    const hr = await c.hire('hr-lead', 'HR-Agent');
    expect((await c.person('HR-Agent'))?.roleTitle).toBe('Teamleitung HR');

    // 2. HR works alone at first: a task of the CEO, done by the agent itself.
    const goal = (await c.post<{ id: string }>('/api/goals', { title: 'Neues Produkt' })).body.id;
    const given = await c.post<{ id: string; assigneeId: string }>('/api/commissions/tasks', {
      toRoleId: c.role('hr'),
      title: 'Stellenplan für das neue Produkt',
      goalId: goal,
    });
    expect(given.status, JSON.stringify(given.body)).toBe(201);
    expect(given.body.assigneeId).toBe(hr);
    const taskId = given.body.id;
    model.script(
      {
        toolCalls: [
          { name: 'task.accept', input: { taskId } },
          { name: 'task.start', input: { taskId } },
        ],
      },
      tool('task.document', { taskId, documentation: 'Stellenplan: Marktforschung, Projekt.' }),
      tool('task.complete', { taskId }),
      { text: 'Stellenplan fertig.' },
    );
    await c.step();
    expect(await c.outcomesOf(hr)).toEqual([
      ['task.accept', 'done'],
      ['task.start', 'done'],
      ['task.document', 'done'],
      ['task.complete', 'done'],
    ]);
    expect((await taskRow(c.tenantId, taskId))?.state).toBe('completed');

    // 3. HR proposes a hiring: the position exists only after the yes of the CEO.
    await c.wake(hr, 'Wir brauchen jemanden für die Datenauswertung.');
    model.script(
      tool('agent_hiring.request', {
        templateCode: 'it',
        displayName: 'Daten-Agent',
        reason: 'Auswertungen für die Marktforschung',
      }),
    );
    await c.step();
    expect(await c.person('Daten-Agent')).toBeUndefined();
    const [first] = await c.toDecide();
    expect(first).toMatchObject({ actionName: 'agent_hiring.request', approvalClass: 'personnel' });
    await c.decide(first!.id, 'approve');
    expect(await c.person('Daten-Agent')).toMatchObject({ kind: 'agent', supervisorId: hr });
    await c.quiet();

    // 4. The CEO hires the market research team lead, with a special path to HR.
    const research = await c.hire('market-research', 'Marktforschung-Agent', {
      roleTitle: 'Teamleitung Marktforschung',
    });
    const path = await c.post('/api/commission-paths', {
      fromActorId: research,
      toRoleId: c.role('hr'),
    });
    expect(path.status, JSON.stringify(path.body)).toBe(201);
    await c.wake(research, 'Hol dir Unterstützung über die HR, wenn du sie brauchst.');
    model.script(
      tool('message.commission', {
        toRoleId: c.role('hr'),
        body: 'Ich brauche eine Stelle für Umfragen.',
      }),
      { text: 'HR beauftragt.' },
    );
    await c.step();
    expect(await c.outcomesOf(research)).toEqual([['message.commission', 'done']]);
    await c.quiet(); // HR reads the commission

    // 5. The idea becomes a venture: the market analysis goes to the team lead of
    //    market research (whole word of the stage title), who delivers the report.
    const idea = await c.post<{ venture: { ventureId: string } }>('/api/ventures', {
      title: 'Edelstahlschrauben für Außenanlagen',
      description: 'Rostfreie Schrauben für Zäune, Terrassen und Fassaden.',
      productKind: 'normschrauben',
    });
    expect(idea.status, JSON.stringify(idea.body)).toBe(201);
    const ventureId = idea.body.venture.ventureId;
    const [analysis] = await tasksOfType(c.tenantId, 'marktanalyse');
    expect(analysis).toMatchObject({ assignee_id: research, state: 'assigned' });
    model.script(
      {
        toolCalls: [
          { name: 'task.accept', input: { taskId: analysis!.id } },
          { name: 'market_data.read', input: {} },
        ],
      },
      tool('venture.write_report', { ventureId, ...SECTIONS }),
      tool('venture.submit_report', { ventureId }),
      { text: 'Marktbericht vorgelegt.' },
    );
    await c.step();
    const report = (await c.get<VentureDetailView>(`/api/ventures/${ventureId}`)).body;
    expect(report.status).toBe('awaiting_decision');
    expect(report.report?.author).toMatchObject({ id: research, kind: 'agent' });

    // 6. The CEO decides "product" with a project lead.
    const lead = await c.hire('project-lead', 'Projektleitung-Agent', {
      orgUnitId: c.unit('Produktion'),
    });
    const decision = await c.post<{ decision: { status: string } }>(
      `/api/ventures/${ventureId}/decision`,
      {
        decision: 'approve',
        version: report.submitted?.version,
        contentHash: report.submitted?.contentHash,
        leadId: lead,
      },
    );
    expect(decision.status, JSON.stringify(decision.body)).toBe(200);
    // The lead takes the task of the project lead: then the project starts, and
    // it has HR propose IT, Konstruktion and Fertigung, each only after its own yes.
    const [leadTask] = await tasksOfType(c.tenantId, 'projektleitung');
    expect(leadTask).toMatchObject({ assignee_id: lead, state: 'assigned' });
    const route = await c.post('/api/commission-paths', {
      fromRoleId: c.role('projectManager'),
      toRoleId: c.role('hr'),
    });
    expect(route.status, JSON.stringify(route.body)).toBe(201);
    model.script(
      tool('task.accept', { taskId: leadTask!.id }),
      tool('message.commission', {
        toRoleId: c.role('hr'),
        body: 'Für das Projekt brauche ich IT, Konstruktion und Fertigung.',
      }),
      { text: 'Projekt gestartet, HR beauftragt.' },
    );
    await c.step();
    expect(await c.outcomesOf(lead)).toEqual([
      ['task.accept', 'done'],
      ['message.commission', 'done'],
    ]);
    await c.quiet(); // HR reads the commission
    const projects = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ lead_id: string }>(
            'select lead_id from projects where tenant_id = $1',
            [c.tenantId],
          )
        ).rows,
    );
    expect(projects.map((row) => row.lead_id)).toEqual([lead]);

    // 7. HR proposes the project team.
    const team = [
      ['it', 'IT-Agent'],
      ['design-engineering', 'Konstruktion-Agent'],
      ['manufacturing', 'Fertigung-Agent'],
    ] as const;
    // One proposal per run: the run waits for the decision, which wakes HR again.
    await c.wake(hr, 'Bitte kümmere dich um die Anfrage der Projektleitung.');
    for (const [templateCode, displayName] of team) {
      model.script(tool('agent_hiring.request', { templateCode, displayName, supervisorId: lead }));
      await c.step();
      expect(await c.person(displayName), displayName).toBeUndefined();
      const proposals = await c.toDecide();
      expect(proposals, displayName).toHaveLength(1);
      expect(proposals[0]?.amount?.amountMinor).toBeGreaterThan(0);
      await c.decide(proposals[0]!.id, 'approve');
      expect(await c.person(displayName), displayName).toMatchObject({
        kind: 'agent',
        supervisorId: lead,
      });
    }
    await c.quiet();

    // 8. The sales lead organizes sales in the sales unit, with the offer tools.
    const sales = await c.hire('sales-lead', 'Vertriebsleitung-Agent', {
      orgUnitId: c.unit('Vertrieb'),
    });
    const salesView = await c.person('Vertriebsleitung-Agent');
    expect(salesView).toMatchObject({ kind: 'agent', roleTitle: 'Vertriebsleitung' });
    const profile = await c.get<{ profile: { tools: string[] } }>(`/api/agents/${sales}`);
    expect(profile.status, JSON.stringify(profile.body)).toBe(200);
    expect(JSON.stringify(profile.body)).toContain('offer.draft');

    // Throughout: every position created by an agent's proposal has a decided
    // approval of a human, and no agent ever approved anything.
    const events = await eventsOf(c.tenantId);
    const agents = new Set(
      (await c.people()).filter((actor) => actor.kind === 'agent').map((actor) => actor.id),
    );
    expect(
      events.filter((event) => event.name === 'approval.approved' && agents.has(event.actor_id!)),
    ).toEqual([]);
    const approvedProposals = events.filter(
      (event) =>
        event.name === 'approval.approved' && event.payload.actionName === 'agent_hiring.request',
    );
    expect(approvedProposals).toHaveLength(4);
    expect(approvedProposals.every((event) => event.actor_id === c.ceoId)).toBe(true);
    const created = events.filter((event) => event.name === 'actor.created');
    expect(created.every((event) => !agents.has(event.actor_id!))).toBe(true);
  });
});
