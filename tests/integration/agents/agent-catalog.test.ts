import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorPermissionsView,
  type ActorView,
  type AgentCatalogView,
  type AgentDetailView,
  type ApprovalDetailView,
  type HiringView,
  type OrgUnitView,
} from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { AGENT_TEMPLATES_DIR } from '../../../apps/server/src/agent-catalog/template-files.ts';
import type { App } from '../../../apps/server/src/app.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, sessionCookieOf, TEST_PASSWORD, type SignedUp } from '../../support/app.ts';
import { decide, firmWithTestModel, http } from '../../support/agents.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Task_15: hiring standard agents from the catalog. Every step runs through the
// normal actions with their approvals; no test reaches a model provider.

const clock = manualClock('2026-12-09T08:00:00.000Z');
let app: App;
let model: TestModel;
let database: DatabaseHandle;
let extraDir: string;
const api = http(() => app);

beforeAll(async () => {
  model = createTestModel();
  // A copy of the catalog plus one extra file: it must appear without code changes.
  extraDir = await mkdtemp(join(tmpdir(), 'agent-templates-'));
  for (const name of ['sales.json', 'consultant.json', 'market-research.json']) {
    await copyFile(join(AGENT_TEMPLATES_DIR, name), join(extraDir, name));
  }
  const sales = JSON.parse(await readFile(join(AGENT_TEMPLATES_DIR, 'sales.json'), 'utf8'));
  await writeFile(
    join(extraDir, 'quality.json'),
    JSON.stringify({ ...sales, code: 'quality', name: { de: 'Qualität', en: 'Quality' } }),
  );
  await writeFile(join(extraDir, 'broken.json'), '{ "format": 1');
  app = await createTestApp({
    clock,
    agentTemplatesDir: extraDir,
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
afterAll(async () => {
  await app.close();
  await database.close();
  await rm(extraDir, { recursive: true, force: true });
});

async function unitOf(firm: SignedUp, name: string): Promise<OrgUnitView> {
  const reply = await api.post<OrgUnitView>(firm.cookie, '/api/org-units', { name });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body;
}

async function salesTemplate(cookie: string) {
  const catalog = await api.get<AgentCatalogView>(cookie, '/api/agent-catalog');
  return catalog.body.templates.find((template) => template.code === 'sales')!;
}

async function hire(cookie: string, body: Record<string, unknown>) {
  return api.post<{ hiring: HiringView }>(cookie, '/api/agent-catalog/hire', body);
}

async function actorNamed(cookie: string, name: string): Promise<ActorView | undefined> {
  const list = await api.get<ActorView[]>(cookie, '/api/actors');
  return list.body.find((actor) => actor.displayName === name);
}

// Task_33 (changed under the user's mandate of 20.12.2026): role rights are no
// longer copied into actor_permissions; the effective rights come from the API.
async function grantsOf(cookie: string, actorId: string): Promise<string[]> {
  const view = await api.get<ActorPermissionsView>(cookie, `/api/actors/${actorId}/permissions`);
  expect(view.status, JSON.stringify(view.body)).toBe(200);
  return view.body.grants
    .map((grant) => `${grant.permission}:${grant.scope.type}`)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

async function budgetOf(tenantId: string, actorId: string): Promise<number | null> {
  return withOwnerConnection(async (client) => {
    const rows = await client.query<{ limit_micros: string }>(
      'select limit_micros from operating_budgets where tenant_id = $1 and actor_id = $2',
      [tenantId, actorId],
    );
    return rows.rows[0] ? Number(rows.rows[0].limit_micros) : null;
  });
}

describe('the agent catalog', () => {
  it('lists the template files, an added one too, and names a broken one', async () => {
    const firm = await firmWithTestModel(app, api);
    const view = await api.get<AgentCatalogView>(firm.cookie, '/api/agent-catalog');
    expect(view.status).toBe(200);
    expect(view.body.templates.map((template) => template.code).sort()).toEqual([
      'consultant',
      'market-research',
      'quality',
      'sales',
    ]);
    expect(view.body.problems).toEqual([expect.stringMatching(/^broken\.json: is not valid JSON/)]);
    expect(view.body.canHire).toBe(true);
    expect(view.body.missing).toEqual([]);
  });
});

describe('hiring from the catalog', () => {
  it('by the CEO: one step, the agent has mission, rights, tools and budget and works', async () => {
    const firm = await firmWithTestModel(app, api);
    const tenantId = firm.session.tenant.id;
    const unit = await unitOf(firm, 'Vertrieb');
    const template = await salesTemplate(firm.cookie);
    const reply = await hire(firm.cookie, {
      templateCode: 'sales',
      displayName: 'Vertrieb-Agent',
      orgUnitId: unit.id,
      mission: template.mission.de,
      tools: template.tools,
      budgetMinor: template.budget.amountMinor,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    expect(reply.body.hiring).toMatchObject({ state: 'ready', personnelApprovalId: null });
    const agent = (await actorNamed(firm.cookie, 'Vertrieb-Agent'))!;
    expect(agent).toMatchObject({ kind: 'agent', orgUnitId: unit.id, roleTitle: 'Vertrieb' });
    expect(reply.body.hiring.actorId).toBe(agent.id);

    const detail = await api.get<AgentDetailView>(firm.cookie, `/api/agents/${agent.id}`);
    expect(detail.body.mission).toBe(template.mission.de);
    expect(detail.body.tools).toEqual(template.tools);
    expect(detail.body.state.budget).toBe(true);
    expect(await budgetOf(tenantId, agent.id)).toBe(template.budget.amountMinor * 10_000);
    // Task_25 (approved by the user on 18.12.2026): the template carries the rights
    // of offers to customers.
    expect(await grantsOf(firm.cookie, agent.id)).toEqual([
      'agent_memory.write:org_unit',
      'customer_request.read:org_unit',
      'knowledge.search:org_unit',
      'message.read:org_unit',
      'message.send:tenant',
      'offer.discount:org_unit',
      'offer.read:org_unit',
      'offer.send:org_unit',
      'offer.write:org_unit',
      'task.work:org_unit',
    ]);
    // Each step is its own action in the audit trail, run by the CEO.
    const names = (await eventsOf(tenantId))
      .filter((event) => event.actor_id === firm.session.actor.id)
      .map((event) => event.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'actor.created',
        'agent_hiring.filed',
        'permission.granted',
        'agent.configured',
        'operating_budget.changed',
        'agent_hiring.advanced',
      ]),
    );

    // Arbeitsfähig: a message wakes it, it answers through the test model.
    await api.post(firm.cookie, '/api/messages', { recipientId: agent.id, body: 'Kurzer Gruß.' });
    model.script({ text: 'Danke, bin startklar.' });
    await app.agents.tick(tenantId);
    const runs = (await api.get<AgentDetailView>(firm.cookie, `/api/agents/${agent.id}`)).body.runs;
    expect(runs[0]).toMatchObject({ endReason: 'completed' });
  });

  it('below the top: a personnel request, then a budget request; nothing exists before', async () => {
    const firm = await firmWithTestModel(app, api);
    const tenantId = firm.session.tenant.id;
    const unit = await unitOf(firm, 'Vertrieb');
    const created = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Mara Vogt',
      roleTitle: 'Vertriebsleitung',
      orgUnitId: unit.id,
      roleTemplate: 'manager',
      loginName: 'mara.vogt',
      password: TEST_PASSWORD,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const manager = created.body.actor;
    // What a hiring needs beyond the manager template, given by the CEO.
    for (const [permission, scope] of [
      ['agent.configure', { scopeType: 'org_unit', scopeId: unit.id }],
      ['operating_budget.set', { scopeType: 'org_unit', scopeId: unit.id }],
      ['message.read', { scopeType: 'org_unit', scopeId: unit.id }],
      ['agent_memory.write', { scopeType: 'org_unit', scopeId: unit.id }],
      // Task_25 (approved by the user on 18.12.2026): the rights of offers that the
      // template of sales carries.
      ['customer_request.read', { scopeType: 'org_unit', scopeId: unit.id }],
      ['offer.read', { scopeType: 'org_unit', scopeId: unit.id }],
      ['offer.write', { scopeType: 'org_unit', scopeId: unit.id }],
      ['offer.send', { scopeType: 'org_unit', scopeId: unit.id }],
      ['offer.discount', { scopeType: 'org_unit', scopeId: unit.id }],
    ] as const) {
      const granted = await api.post(firm.cookie, `/api/actors/${manager.id}/permissions`, {
        permission,
        ...scope,
      });
      expect(granted.status, JSON.stringify(granted.body)).toBe(201);
    }
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: manager.email, password: TEST_PASSWORD },
    });
    const cookie = sessionCookieOf(login.headers['set-cookie']);
    const catalog = await api.get<AgentCatalogView>(cookie, '/api/agent-catalog');
    expect(catalog.body.canHire).toBe(true);

    const template = await salesTemplate(cookie);
    const reply = await hire(cookie, {
      templateCode: 'sales',
      displayName: 'Angebots-Agent',
      supervisorId: manager.id,
      orgUnitId: unit.id,
      mission: 'Bearbeitet Anfragen der Region Süd und liefert Angebotsentwürfe.',
      tools: template.tools.filter((tool) => tool !== 'knowledge.figure'),
      budgetMinor: 1500,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(202);
    expect(reply.body.hiring.state).toBe('awaiting_personnel');
    expect(await actorNamed(firm.cookie, 'Angebots-Agent')).toBeUndefined();

    const personnel = reply.body.hiring.personnelApprovalId!;
    const request = await api.get<ApprovalDetailView>(firm.cookie, `/api/approvals/${personnel}`);
    expect(request.body).toMatchObject({ actionName: 'actor.create', approvalClass: 'personnel' });
    await decide(api, firm, personnel, 'approve');

    const agent = (await actorNamed(firm.cookie, 'Angebots-Agent'))!;
    expect(agent.supervisorId).toBe(manager.id);
    let hirings = (await api.get<AgentCatalogView>(cookie, '/api/agent-catalog')).body.hirings;
    expect(hirings[0]).toMatchObject({ state: 'awaiting_budget', actorId: agent.id });
    const detail = await api.get<AgentDetailView>(firm.cookie, `/api/agents/${agent.id}`);
    expect(detail.body.mission).toContain('Region Süd');
    expect(detail.body.tools).not.toContain('knowledge.figure');
    expect(detail.body.state.budget).toBe(false);
    expect(await budgetOf(tenantId, agent.id)).toBeNull();

    const money = hirings[0]!.budgetApprovalId!;
    const budgetRequest = await api.get<ApprovalDetailView>(firm.cookie, `/api/approvals/${money}`);
    expect(budgetRequest.body).toMatchObject({
      actionName: 'operating_budget.set',
      approvalClass: 'money',
    });
    await decide(api, firm, money, 'approve');
    hirings = (await api.get<AgentCatalogView>(cookie, '/api/agent-catalog')).body.hirings;
    expect(hirings[0]!.state).toBe('ready');
    expect(await budgetOf(tenantId, agent.id)).toBe(1500 * 10_000);
  });

  it('a rejected personnel request leaves no agent behind', async () => {
    const firm = await firmWithTestModel(app, api);
    const unit = await unitOf(firm, 'Vertrieb');
    const created = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Ole Brand',
      roleTitle: 'Vertriebsleitung',
      orgUnitId: unit.id,
      roleTemplate: 'manager',
      loginName: 'ole.brand',
      password: TEST_PASSWORD,
    });
    const manager = created.body.actor;
    for (const permission of [
      'agent.configure',
      'operating_budget.set',
      'message.read',
      'agent_memory.write',
      // Task_25 (approved by the user on 18.12.2026): the rights of offers that the
      // template of sales carries.
      'customer_request.read',
      'offer.read',
      'offer.write',
      'offer.send',
      'offer.discount',
    ]) {
      await api.post(firm.cookie, `/api/actors/${manager.id}/permissions`, {
        permission,
        scopeType: 'org_unit',
        scopeId: unit.id,
      });
    }
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: manager.email, password: TEST_PASSWORD },
    });
    const cookie = sessionCookieOf(login.headers['set-cookie']);
    const template = await salesTemplate(cookie);
    const reply = await hire(cookie, {
      templateCode: 'sales',
      displayName: 'Abgelehnt-Agent',
      orgUnitId: unit.id,
      supervisorId: manager.id,
      mission: template.mission.de,
      tools: template.tools,
      budgetMinor: 100,
    });
    expect(reply.status).toBe(202);
    await decide(api, firm, reply.body.hiring.personnelApprovalId!, 'reject', 'Kein Bedarf.');
    expect(await actorNamed(firm.cookie, 'Abgelehnt-Agent')).toBeUndefined();
    const hirings = (await api.get<AgentCatalogView>(cookie, '/api/agent-catalog')).body.hirings;
    expect(hirings[0]!.state).toBe('rejected');
  });

  it('is refused without the rights a hiring needs, and nothing is filed', async () => {
    const firm = await firmWithTestModel(app, api);
    const unit = await unitOf(firm, 'Fertigung');
    const created = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName: 'Jonas Krüger',
      roleTitle: 'Meister',
      orgUnitId: unit.id,
      roleTemplate: 'foreman',
      loginName: 'jonas.krueger',
      password: TEST_PASSWORD,
    });
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: created.body.actor.email, password: TEST_PASSWORD },
    });
    const cookie = sessionCookieOf(login.headers['set-cookie']);
    const view = await api.get<AgentCatalogView>(cookie, '/api/agent-catalog');
    expect(view.body.canHire).toBe(false);
    expect(view.body.missing).toEqual(
      expect.arrayContaining(['agent.configure', 'operating_budget.set']),
    );
    const template = await salesTemplate(cookie);
    const reply = await hire(cookie, {
      templateCode: 'sales',
      displayName: 'Nie-Agent',
      orgUnitId: unit.id,
      mission: template.mission.de,
      tools: template.tools,
      budgetMinor: 100,
    });
    expect(reply.status).toBe(403);
    const approvals = await withOwnerConnection(async (client) =>
      client.query('select id from approvals where tenant_id = $1', [firm.session.tenant.id]),
    );
    expect(approvals.rows).toHaveLength(0);
  });

  it('refuses an unknown template and tools outside the selectable ones', async () => {
    const firm = await firmWithTestModel(app, api);
    const base = { displayName: 'X', mission: 'Etwas.', tools: ['task.view'], budgetMinor: 1 };
    const unknown = await hire(firm.cookie, { ...base, templateCode: 'broken' });
    expect(unknown.status).toBe(422);
    const tools = await hire(firm.cookie, {
      ...base,
      templateCode: 'consultant',
      tools: ['agent.configure'],
    });
    expect(tools.status).toBe(422);
    expect(await actorNamed(firm.cookie, 'X')).toBeUndefined();
  });
});

describe('the management consultant', () => {
  it('reads all reports and figures and can run no changing action', async () => {
    const firm = await firmWithTestModel(app, api);
    const tenantId = firm.session.tenant.id;
    const catalogView = await api.get<AgentCatalogView>(firm.cookie, '/api/agent-catalog');
    const template = catalogView.body.templates.find((item) => item.code === 'consultant')!;
    const reply = await hire(firm.cookie, {
      templateCode: 'consultant',
      displayName: 'Berater-Agent',
      mission: template.mission.de,
      tools: template.tools,
      budgetMinor: template.budget.amountMinor,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    const consultant = reply.body.hiring.actorId!;
    // Reports and figures of the whole company.
    expect(await grantsOf(firm.cookie, consultant)).toEqual([
      'audit.read:tenant',
      'cost.read:tenant',
      'knowledge.search:tenant',
      'message.read:tenant',
      'task.read:tenant',
    ]);

    const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });
    const actor = { kind: 'agent' as const, id: consultant };
    const allowed = await withTenant(database.db, tenantId, async (scope) => {
      const names: string[] = [];
      for (const action of catalog.describe()) {
        if (action.effect === 'read') continue;
        if ((await catalog.check(scope, { actor }, action.name)).allowed) names.push(action.name);
      }
      return names;
    });
    // Only the chat of humans names a permission he holds; it refuses agents.
    expect(allowed.sort()).toEqual(['chat.ask', 'chat_proposal.settle']);
    const asked = await catalog.run(database.db, tenantId, { actor }, 'chat.ask', {
      question: 'Wie steht die Firma da?',
    });
    expect(asked).toEqual({ status: 'denied', reason: 'humans_only' });
    const settled = await catalog.run(database.db, tenantId, { actor }, 'chat_proposal.settle', {
      entryId: '00000000-0000-4000-8000-000000000000',
      decision: 'dismissed',
    });
    expect(settled).toEqual({ status: 'denied', reason: 'humans_only' });

    // He reads figures as a tool.
    const figure = await catalog.run(database.db, tenantId, { actor }, 'knowledge.figure', {
      metric: 'active_agents',
    });
    expect(figure.status).toBe('done');
  });
});
