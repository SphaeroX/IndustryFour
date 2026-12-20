import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type AgentCatalogView,
  type ApprovalListView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { connectDatabase, withTenant } from '../../../apps/server/src/db/database.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { decide, firmWithTestModel, http } from '../../support/agents.ts';
import { eventsOf } from '../../support/events.ts';

// Task_43, oracle E1 (docs/research/Task_43-idee-bis-vertrieb.md): an agent
// proposes a hiring from the catalog (template, name, budget). It always ends
// in an approval for a human; only after the yes the hiring runs, with the
// rights of the person who approved it (concept 8.5).

const clock = manualClock('2026-12-20T08:00:00.000Z');
let app: App;
let model: TestModel;
const api = http(() => app);
beforeAll(async () => {
  model = createTestModel();
  app = await createTestApp({
    clock,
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
afterAll(async () => {
  await app.close();
});

const tool = (name: string, input: Record<string, unknown> = {}) => ({
  toolCalls: [{ name, input }],
});

async function company() {
  const firm = await firmWithTestModel(app, api);
  const tenantId = firm.session.tenant.id;
  const catalog = (await api.get<AgentCatalogView>(firm.cookie, '/api/agent-catalog')).body;
  /** The CEO hires from the catalog with the template's mission and tools. */
  const hire = async (templateCode: string, displayName: string, extraTools: string[] = []) => {
    const template = catalog.templates.find((entry) => entry.code === templateCode);
    expect(template, templateCode).toBeTruthy();
    const reply = await api.post<{ hiring: { actorId: string } }>(
      firm.cookie,
      '/api/agent-catalog/hire',
      {
        templateCode,
        displayName,
        mission: template!.mission.de,
        tools: [...template!.tools, ...extraTools],
        budgetMinor: template!.budget.amountMinor,
      },
    );
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body.hiring.actorId;
  };
  const people = async () => (await api.get<ActorView[]>(firm.cookie, '/api/actors')).body;
  const toDecide = async () =>
    (await api.get<ApprovalListView>(firm.cookie, '/api/approvals')).body.toDecide;
  const outcomes = async () =>
    (await eventsOf(tenantId))
      .filter((event) => event.name === 'agent_run.tool_called')
      .map((event) => [event.payload.tool, event.payload.outcome]);
  const wake = (agentId: string) =>
    api.post(firm.cookie, '/api/messages', { recipientId: agentId, body: 'Bitte loslegen.' });
  const tick = () => app.agents.tick(tenantId);
  return { firm, tenantId, hire, people, toDecide, outcomes, wake, tick };
}

describe('an agent proposes a hiring from the catalog', () => {
  it('the proposal waits for a human; after the yes the agent exists, set up as the template says', async () => {
    const c = await company();
    const hr = await c.hire('hr-lead', 'HR-Agent');
    await c.wake(hr);
    model.scriptFor(
      c.tenantId,
      tool('agent_hiring.request', {
        templateCode: 'it',
        displayName: 'IT-Agent',
        budgetMinor: 1500,
        reason: 'Software für das neue Produkt',
      }),
      { text: 'Vorschlag eingereicht.' },
    );
    await c.tick();
    expect(await c.outcomes()).toEqual([['agent_hiring.request', 'pending_approval']]);
    // Nothing exists before the decision.
    expect((await c.people()).some((actor) => actor.displayName === 'IT-Agent')).toBe(false);
    const [request] = await c.toDecide();
    expect(request?.actionName).toBe('agent_hiring.request');
    expect(request?.approvalClass).toBe('personnel');
    expect(request?.amount).toEqual({ amountMinor: 1500, currency: 'USD' });

    await decide(api, c.firm, request!.id, 'approve');
    const it = (await c.people()).find((actor) => actor.displayName === 'IT-Agent');
    expect(it?.kind).toBe('agent');
    expect(it?.roleTitle).toBe('IT');
    expect(it?.supervisorId).toBe(hr); // reports to the agent that proposed it
    const ceo = c.firm.session.actor.id;
    const events = await eventsOf(c.tenantId);
    const about = (name: string) =>
      events.find(
        (event) =>
          event.name === name && (event.subject_id === it!.id || event.payload.actorId === it!.id),
      );
    // Every step of the hiring ran with the rights of the CEO who approved it.
    expect(about('actor.created')?.actor_id).toBe(ceo);
    expect(about('agent.configured')?.actor_id).toBe(ceo);
    expect(about('operating_budget.changed')?.actor_id).toBe(ceo);
    expect(about('operating_budget.changed')?.payload.limitMicros).toBe(1500 * 10_000);
    // No agent ever approved anything.
    const agents = new Set((await c.people()).filter((a) => a.kind === 'agent').map((a) => a.id));
    expect(
      events.filter((e) => e.name === 'approval.approved' && agents.has(e.actor_id ?? '')),
    ).toEqual([]);
  });

  it('a rejected proposal hires nobody', async () => {
    const c = await company();
    const hr = await c.hire('hr-lead', 'HR-Agent');
    await c.wake(hr);
    model.scriptFor(
      c.tenantId,
      tool('agent_hiring.request', {
        templateCode: 'manufacturing',
        displayName: 'Fertigung-Agent',
      }),
      { text: 'Eingereicht.' },
    );
    await c.tick();
    const [request] = await c.toDecide();
    await decide(api, c.firm, request!.id, 'reject', 'Noch zu früh.');
    expect((await c.people()).some((actor) => actor.displayName === 'Fertigung-Agent')).toBe(false);
    expect(
      (await eventsOf(c.tenantId)).some(
        (e) => e.name === 'agent.configured' && e.subject_id !== hr,
      ),
    ).toBe(false);
  });

  it('an unknown template is invalid; an agent without the right to hire is refused', async () => {
    const c = await company();
    const hr = await c.hire('hr-lead', 'HR-Agent');
    // The tool alone is not enough: without the right to hire the catalog refuses.
    const sales = await c.hire('it', 'IT-Agent', ['agent_hiring.request']);
    await c.wake(hr);
    model.scriptFor(
      c.tenantId,
      tool('agent_hiring.request', { templateCode: 'gibt-es-nicht', displayName: 'X' }),
      { text: 'Ende.' },
    );
    await c.tick();
    await c.wake(sales);
    model.scriptFor(
      c.tenantId,
      tool('agent_hiring.request', { templateCode: 'it', displayName: 'Y' }),
      { text: 'Ende.' },
    );
    await c.tick();
    const results = await c.outcomes();
    expect(results[0]).toEqual(['agent_hiring.request', 'invalid']);
    expect(results[1]?.[1]).toMatch(/^denied/);
    expect(await c.toDecide()).toEqual([]);
  });

  it('a human hires through the catalog: calling the proposal directly is refused', async () => {
    const c = await company();
    const database = connectDatabase(testAppUrl());
    try {
      const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });
      const outcome = await withTenant(database.db, c.tenantId, (scope) =>
        catalog.execute(
          scope,
          { actor: { kind: 'human', id: c.firm.session.actor.id } },
          'agent_hiring.request',
          { templateCode: 'it', displayName: 'IT-Agent' },
        ),
      );
      expect(outcome).toEqual({ status: 'denied', reason: 'use_catalog' });
      expect((await c.people()).some((actor) => actor.displayName === 'IT-Agent')).toBe(false);
    } finally {
      await database.close();
    }
  });
});
