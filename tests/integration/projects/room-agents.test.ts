import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  manualClock,
  SELECTABLE_AGENT_TOOLS,
  type ActorView,
  type AnomalyListView,
  type CostOverviewView,
  type ProjectMessageView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, type SignedUp } from '../../support/app.ts';
import { createAgent, firmWithTestModel, http } from '../../support/agents.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { addParticipant, projectCompany } from '../../support/projects.ts';

// Unter der Last der Gesamt-Suite brauchen diese Abläufe länger als die üblichen 5 Sekunden.
vi.setConfig({ testTimeout: 30_000 });

// Agents in a project room (Task_16): woken only when named, given a task or a
// submitted document; never by every message. Agents that keep answering each
// other stop at the limit of the project, and the lead hears of it (Task_14).
// Only the test model answers; no real model is called.

const clock = manualClock('2026-12-09T08:00:00.000Z');
let app: App;
let model: TestModel;
let claude: TestModel;
let local: TestModel;
const api = http(() => app);
beforeAll(async () => {
  model = createTestModel();
  claude = createTestModel({ kind: 'claude' });
  local = createTestModel({ kind: 'local' });
  app = await createTestApp({ clock, modelConnectors: { claude, local, test: model } });
});
afterAll(async () => {
  await app.close();
});

const ROOM_TOOLS = [
  'project.view',
  'project.post',
  'document.read',
  'document.create',
  'document.submit',
];
const tool = (name: string, input: Record<string, unknown> = {}) => ({
  toolCalls: [{ name, input }],
});

async function roomAgent(firm: SignedUp, name: string, supervisorId?: string): Promise<ActorView> {
  const agent = await createAgent(api, firm, {
    name,
    permissions: ['task.work', 'knowledge.search'],
    ...(supervisorId ? { supervisorId } : {}),
  });
  const profile = await api.post(firm.cookie, `/api/agents/${agent.id}/profile`, {
    mission: 'Arbeitet im Projektraum mit.',
    tools: [...ROOM_TOOLS, 'knowledge.search'],
  });
  expect(profile.status, JSON.stringify(profile.body)).toBe(200);
  return agent;
}

async function settle(tenantId: string, rounds = 10) {
  for (let round = 0; round < rounds; round += 1) await app.agents.tick(tenantId);
}

async function messagesOf(cookie: string, projectId: string) {
  return (await api.get<ProjectMessageView[]>(cookie, `/api/projects/${projectId}/messages`)).body;
}

async function setup() {
  const firm = await firmWithTestModel(app, api);
  const company = await projectCompany(app, api, firm);
  const konstrukteur = await roomAgent(firm, 'Konstrukteur');
  const kalkulator = await roomAgent(firm, 'Kalkulator');
  await addParticipant(api, company.lena.cookie, company.projectId, konstrukteur.id);
  await addParticipant(api, company.lena.cookie, company.projectId, kalkulator.id);
  return { firm, tenantId: firm.session.tenant.id, konstrukteur, kalkulator, ...company };
}

describe('the room tools of agents', () => {
  it('are selectable and belong to the catalog templates that work in projects', async () => {
    for (const name of ROOM_TOOLS.concat('document.write_version'))
      expect(SELECTABLE_AGENT_TOOLS).toContain(name);
    const firm = await firmWithTestModel(app, api);
    const catalog = await api.get<{ templates: { code: string; tools: string[] }[] }>(
      firm.cookie,
      '/api/agent-catalog',
    );
    const lead = catalog.body.templates.find((template) => template.code === 'project-lead')!;
    expect(lead.tools).toEqual(expect.arrayContaining(['project.post', 'document.submit']));
  });
});

describe('waking agents in a room', () => {
  it('a message without a name wakes nobody; naming an agent wakes exactly that one', async () => {
    const { tenantId, projectId, tom, konstrukteur } = await setup();
    const before = model.calls.length;
    expect(
      (
        await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
          body: 'Kurzer Stand: Skizze fertig.',
        })
      ).status,
    ).toBe(201);
    await settle(tenantId);
    expect(model.calls.length).toBe(before);

    model.script(
      tool('project.post', { projectId, body: 'Flachkopf passt, ich mache die Stückliste.' }),
      { text: 'Erledigt.' },
    );
    await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
      body: '@Konstrukteur bitte Kopfform festlegen.',
    });
    await settle(tenantId);
    expect(model.calls.length).toBe(before + 2);
    expect(JSON.stringify(model.calls[before]!.messages)).toContain('bitte Kopfform festlegen');
    const messages = await messagesOf(tom.cookie, projectId);
    expect(messages.map((message) => [message.authorName, message.authorKind])).toEqual([
      ['Tom Teil', 'human'],
      ['Tom Teil', 'human'],
      ['Konstrukteur', 'agent'],
    ]);
    expect(messages[1]!.mentions).toEqual([konstrukteur.id]);
    const wakes = (await eventsOf(tenantId)).filter(
      (event) => event.name === 'agent.wake_requested',
    );
    expect(wakes.map((event) => event.payload.reason)).toContain('project_mention');
  });

  it('an agent that does not take part cannot write into the room', async () => {
    const { firm, tenantId, projectId, tom } = await setup();
    const outsider = await roomAgent(firm, 'Außenstehend');
    model.script(tool('project.post', { projectId, body: 'Ich mische mit.' }), {
      text: 'Nicht erlaubt.',
    });
    await api.post(firm.cookie, '/api/messages', {
      recipientId: outsider.id,
      body: 'Schreib in den Raum.',
    });
    await settle(tenantId);
    const outcomes = (await eventsOf(tenantId))
      .filter((event) => event.name === 'agent_run.tool_called')
      .map((event) => [event.payload.tool, event.payload.outcome]);
    expect(outcomes).toContainEqual(['project.post', 'denied:missing_permission']);
    expect((await messagesOf(tom.cookie, projectId)).map((message) => message.body)).not.toContain(
      'Ich mische mit.',
    );
  });

  it('two agents answering each other stop at the limit; the lead gets an anomaly', async () => {
    const { tenantId, projectId, tom, lena, konstrukteur, kalkulator } = await setup();
    const limit = await api.post(lena.cookie, `/api/projects/${projectId}`, { agentReplyLimit: 3 });
    expect(limit.status, JSON.stringify(limit.body)).toBe(200);
    const ping = (to: string) =>
      tool('project.post', { projectId, body: `@${to} was meinst du dazu?` });
    // Each would go on for ever; the script has more replies than the limit allows.
    model.script(
      ping('Kalkulator'),
      { text: 'gesendet' },
      ping('Konstrukteur'),
      { text: 'gesendet' },
      ping('Kalkulator'),
      { text: 'gesendet' },
      ping('Konstrukteur'),
      { text: 'gesendet' },
    );
    await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
      body: '@Konstrukteur klär bitte den Preis mit dem Kalkulator.',
    });
    await settle(tenantId, 12);
    const messages = await messagesOf(tom.cookie, projectId);
    expect(messages.filter((message) => message.authorKind === 'agent')).toHaveLength(3);
    const anomalies = await api.get<AnomalyListView>(lena.cookie, '/api/anomalies');
    const loop = anomalies.body.items.find((item) => item.kind === 'room_loop');
    expect(loop, JSON.stringify(anomalies.body.items)).toBeDefined();
    // The third reply woke nobody: the rest of the script is still there.
    expect(model.remaining()).toBe(2);
    model.reset();
    // A human message opens the room again.
    model.script(tool('project.post', { projectId, body: 'Weiter geht es.' }), { text: 'ok' });
    await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
      body: '@Kalkulator jetzt bitte du.',
    });
    await settle(tenantId);
    expect((await messagesOf(tom.cookie, projectId)).at(-1)!.body).toBe('Weiter geht es.');
    expect([konstrukteur.id, kalkulator.id]).toContain(
      (await messagesOf(tom.cookie, projectId)).at(-1)!.authorId,
    );
  });
});

describe('documents and agents', () => {
  it('an agent writes a document and submits it; a human decides', async () => {
    const { firm, tenantId, projectId, tom, konstrukteur } = await setup();
    model.script(
      tool('document.create', {
        projectId,
        typeCode: 'bill-of-materials',
        title: 'Stückliste Schraube',
        fields: {
          product: 'Bilderrahmen-Schraube',
          items: [{ position: 1, article: 'Draht 2 mm', quantity: { value: 0.25, unit: 'kg' } }],
        },
      }),
      { text: 'Angelegt.' },
    );
    await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
      body: '@Konstrukteur bitte Stückliste anlegen.',
    });
    await settle(tenantId);
    const docs = await api.get<{ id: string; createdByName: string }[]>(
      tom.cookie,
      `/api/projects/${projectId}/documents`,
    );
    expect(docs.body.map((doc) => doc.createdByName)).toEqual(['Konstrukteur']);
    model.script(tool('document.submit', { documentId: docs.body[0]!.id, version: 1 }), {
      text: 'Vorgelegt.',
    });
    await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
      body: '@Konstrukteur bitte vorlegen.',
    });
    await settle(tenantId);
    const outcomes = (await eventsOf(tenantId))
      .filter(
        (event) =>
          event.name === 'agent_run.tool_called' && event.payload.tool === 'document.submit',
      )
      .map((event) => event.payload.outcome);
    // Submitting is done; it files the request to approve, which waits for a human.
    expect(outcomes).toEqual(['done']);
    // The supervisor of the agent (the top) is the decider; the agent never approves.
    const approvals = await withOwnerConnection((client) =>
      client.query<{ decider_id: string; requester_id: string }>(
        `select decider_id, requester_id from approvals where tenant_id = $1 and action_name = 'document.approve'`,
        [tenantId],
      ),
    );
    expect(approvals.rows).toEqual([
      { decider_id: firm.session.actor.id, requester_id: konstrukteur.id },
    ]);
  });

  it('a document submitted to an agent wakes it with the document', async () => {
    const { tenantId, projectId, tom, kalkulator } = await setup();
    const created = await api.post<{ id: string }>(
      tom.cookie,
      `/api/projects/${projectId}/documents`,
      {
        typeCode: 'product-copy',
        title: 'Produkttexte Schraube',
        fields: {
          productName: 'Klick-Schraube',
          shortText: 'Hält ohne Werkzeug',
          longText: 'Lang.',
        },
      },
    );
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const before = model.calls.length;
    const submitted = await api.post(tom.cookie, `/api/documents/${created.body.id}/submit`, {
      version: 1,
      recipientId: kalkulator.id,
    });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(202);
    model.script({ text: 'Gesehen.' });
    await settle(tenantId);
    expect(model.calls.length).toBe(before + 1);
    expect(JSON.stringify(model.calls[before]!.messages)).toContain(created.body.id);
  });

  it('the data class of a document follows it into every model call', async () => {
    const firm = await firmWithTestModel(app, api);
    const company = await projectCompany(app, api, firm);
    const settings = await api.post(firm.cookie, '/api/model-settings', {
      claudeCeiling: 'internal',
      localCeiling: 'strictly_confidential',
      testCeiling: 'none',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    });
    expect(settings.status, JSON.stringify(settings.body)).toBe(200);
    // Prices, so that the budget of the agent can be checked before each call (Task_11).
    for (const [connector, model] of [
      ['claude', 'cloud-strong'],
      ['local', 'local-strong'],
    ]) {
      const price = await api.post(firm.cookie, '/api/model-prices', {
        connector,
        model,
        input: '1',
        output: '1',
        checkedOn: '2026-12-09',
      });
      expect(price.status, JSON.stringify(price.body)).toBe(201);
    }
    const agent = await roomAgent(firm, 'Kalkulator');
    await addParticipant(api, company.lena.cookie, company.projectId, agent.id);
    // A costing is confidential by its type.
    const costing = await api.post<{ id: string }>(
      company.tom.cookie,
      `/api/projects/${company.projectId}/documents`,
      {
        typeCode: 'costing',
        title: 'Kalkulation Schraube',
        fields: {
          product: 'Schraube',
          lotSize: { value: 10000, unit: 'Stk' },
          costs: [{ item: 'Draht', kind: 'material', amount: { amountMinor: 3, currency: 'EUR' } }],
          salesPrice: { amountMinor: 19, currency: 'EUR' },
          notes: 'Geheimer Aufschlag Zahnrad-Faktor',
        },
      },
    );
    expect(costing.status, JSON.stringify(costing.body)).toBe(201);
    const [claudeBefore, localBefore] = [claude.calls.length, local.calls.length];
    claude.script(tool('document.read', { documentId: costing.body.id }));
    local.script({ text: 'Gelesen.' });
    await api.post(company.tom.cookie, `/api/projects/${company.projectId}/messages`, {
      body: '@Kalkulator lies bitte die Kalkulation.',
    });
    await settle(firm.session.tenant.id);
    expect(claude.calls.length).toBe(claudeBefore + 1);
    expect(local.calls.length).toBe(localBefore + 1);
    expect(JSON.stringify(local.calls.slice(localBefore))).toContain('Zahnrad-Faktor');
    expect(JSON.stringify(claude.calls.slice(claudeBefore))).not.toContain('Zahnrad-Faktor');
  });
});

describe('searching project content', () => {
  it('finds room messages and documents only for who sees the project', async () => {
    const { firm, tenantId, projectId, tom, konstrukteur } = await setup();
    const outsider = await roomAgent(firm, 'Außenstehend');
    await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
      body: 'Codename Zahnradwerk bleibt intern.',
    });
    await api.post(tom.cookie, `/api/projects/${projectId}/documents`, {
      typeCode: 'product-copy',
      title: 'Texte Zahnradwerk',
      fields: { productName: 'Zahnradwerk', shortText: 'Kurz', longText: 'Langtext Zahnradwerk' },
    });
    // Outsider: not taking part; its search must not bring the project into the model input.
    const before = model.calls.length;
    model.script(tool('knowledge.search', { query: 'Zahnradwerk' }), { text: 'Nichts gefunden.' });
    await api.post(firm.cookie, '/api/messages', {
      recipientId: outsider.id,
      body: 'Suche nach dem Codenamen.',
    });
    await settle(tenantId);
    const outsiderInput = JSON.stringify(model.calls.slice(before).map((call) => call.messages));
    expect(outsiderInput).not.toContain('bleibt intern');
    expect(outsiderInput).not.toContain('Langtext Zahnradwerk');
    // The participant finds both.
    const mid = model.calls.length;
    model.script(tool('knowledge.search', { query: 'Zahnradwerk' }), { text: 'Gefunden.' });
    await api.post(tom.cookie, `/api/projects/${projectId}/messages`, {
      body: `@${konstrukteur.displayName} such mal.`,
    });
    await settle(tenantId);
    const insiderInput = JSON.stringify(model.calls.slice(mid).map((call) => call.messages));
    expect(insiderInput).toContain('bleibt intern');
    expect(insiderInput).toContain('Langtext Zahnradwerk');
  });
});

describe('costs of a project', () => {
  it('books model calls of a project task on the project, old bookings stay as they are', async () => {
    const { firm, tenantId, projectId, lena, konstrukteur } = await setup();
    const task = await api.post<{ id: string }>(lena.cookie, '/api/tasks', {
      title: 'Kopfform prüfen',
      projectId,
      assigneeId: konstrukteur.id,
    });
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    model.script({ text: 'Geprüft.' });
    await settle(tenantId);
    const rows = await withOwnerConnection((client) =>
      client.query<{ project_id: string | null }>(
        'select project_id from model_costs where tenant_id = $1 and task_id = $2',
        [tenantId, task.body.id],
      ),
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    expect(rows.rows.every((row) => row.project_id === projectId)).toBe(true);
    const costs = await api.get<CostOverviewView>(firm.cookie, '/api/costs');
    expect(costs.body.projects.map((entry) => [entry.projectId, entry.name, entry.calls])).toEqual([
      [projectId, 'Bilderrahmen-Schraube', rows.rows.length],
    ]);
  });
});
