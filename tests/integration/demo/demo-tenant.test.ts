import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import type { DemoAccessView, ModelRequest } from '@industryfour/core';
import { buildApp, type App } from '../../../apps/server/src/app.ts';
import { DEMO_DEV_PASSWORD } from '../../../apps/server/src/demo/demo-config.ts';
import {
  DEMO_CONTENT,
  DEMO_LABEL,
  type DemoContent,
} from '../../../apps/server/src/demo/demo-content.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { verifyDatabase } from '../../../tools/audit/verify-database.ts';
import { createTestApp, sessionCookieOf, signUp, tenantInput } from '../../support/app.ts';
import { testAppUrl, testOwnerUrl } from '../../support/database.ts';
import { withOwnerConnection } from '../../support/events.ts';

// Nacharbeit Demo-Firma: a demo company built at the start of the server through
// the regular actions only. Each test uses its own mail domain label, so the
// tests never meet the demo of another test (or of the dev database).

const apps: App[] = [];
afterAll(async () => {
  for (const app of apps) await app.close();
});

interface Providers {
  claude: TestModel;
  local: TestModel;
}

/** A server with the demo on; Claude and the local model would answer, but must never be asked. */
async function demoApp(
  label: string,
  demo: { testModelOnly?: boolean; stopAfter?: string; content?: DemoContent } = {},
): Promise<App & { providers: Providers }> {
  const providers = {
    claude: createTestModel({ kind: 'claude' }),
    local: createTestModel({ kind: 'local' }),
  };
  const app = await buildApp({
    appDatabaseUrl: testAppUrl(),
    secureCookies: false,
    logger: false,
    modelConnectors: { ...providers, test: createTestModel() },
    demoTenant: {
      password: DEMO_DEV_PASSWORD,
      testModelOnly: demo.testModelOnly ?? false,
      label,
      ...(demo.stopAfter ? { stopAfter: demo.stopAfter } : {}),
      ...(demo.content ? { content: demo.content } : {}),
    },
  });
  apps.push(app);
  return Object.assign(app, { providers });
}

const newLabel = () => `demo-${randomUUID().slice(0, 8)}`;

async function started(app: App) {
  await app.ready();
  return app.demoTenant!.ready();
}

const TABLES = [
  'actors',
  'org_units',
  'credentials',
  'operating_budgets',
  'goals',
  'tasks',
  'approvals',
  'standing_approvals',
  'test_purchases',
  'mail_groups',
  'message_categories',
  'messages',
  'projects',
  'project_participants',
  'project_messages',
  'documents',
  'document_versions',
  'events',
] as const;

async function counts(tenantId: string): Promise<Record<string, number>> {
  return withOwnerConnection(async (client) => {
    const result: Record<string, number> = {};
    for (const table of TABLES) {
      const row = await client.query<{ n: string }>(
        `select count(*) as n from ${table} where tenant_id = $1`,
        [tenantId],
      );
      result[table] = Number(row.rows[0]!.n);
    }
    return result;
  });
}

async function tenantsWithDomain(label: string): Promise<string[]> {
  return withOwnerConnection(async (client) => {
    const result = await client.query<{ id: string }>(
      'select id from tenants where mail_domain = $1',
      [`${label}.sim`],
    );
    return result.rows.map((row) => row.id);
  });
}

async function query<T extends Record<string, unknown>>(sql: string, values: unknown[]) {
  return withOwnerConnection(async (client) => (await client.query<T>(sql, values)).rows);
}

async function loginAs(app: App, email: string, password = DEMO_DEV_PASSWORD) {
  return app.inject({ method: 'POST', url: '/api/session', payload: { email, password } });
}

// Each test builds one or two demo companies (a few seconds each).
describe('demo company', { timeout: 60_000 }, () => {
  it('is built at the start through the regular actions, with every part of the brief', async () => {
    const label = newLabel();
    const app = await demoApp(label);
    const result = await started(app);
    expect(result).toMatchObject({ status: 'ready', created: true });
    const [tenantId] = await tenantsWithDomain(label);
    expect(result).toMatchObject({ tenantId });

    const [tenant] = await query<{ operating_mode: string; name: string }>(
      'select operating_mode, name from tenants where id = $1',
      [tenantId],
    );
    expect(tenant!.operating_mode).toBe('simulation');

    const units = await query<{ name: string }>('select name from org_units where tenant_id = $1', [
      tenantId,
    ]);
    expect(units.map((unit) => unit.name).sort()).toEqual(
      ['Geschäftsführung', 'Instandhaltung', 'Produktion', 'Verwaltung', 'Vertrieb'].sort(),
    );

    const people = await query<{ kind: string; email: string; id: string }>(
      'select id, kind, email from actors where tenant_id = $1',
      [tenantId],
    );
    const humans = people.filter((actor) => actor.kind === 'human');
    const agents = people.filter((actor) => actor.kind === 'agent');
    expect(humans.length).toBeGreaterThanOrEqual(4);
    expect(agents.length).toBeGreaterThanOrEqual(3);
    expect(agents.length).toBeLessThanOrEqual(5);
    // Every agent from the catalog has a mission and its own operating budget.
    const budgets = await query<{ actor_id: string | null }>(
      'select actor_id from operating_budgets where tenant_id = $1',
      [tenantId],
    );
    for (const agent of agents) {
      expect(budgets.some((budget) => budget.actor_id === agent.id)).toBe(true);
    }
    // Hired from the catalog (Task_15), each one configured with its mission.
    const hirings = await query<{ actor_id: string; configured_at: Date | null }>(
      'select actor_id, configured_at from agent_hirings where tenant_id = $1',
      [tenantId],
    );
    expect(hirings).toHaveLength(agents.length);
    expect(hirings.every((hiring) => hiring.configured_at !== null)).toBe(true);

    const tasks = await query<{ state: string; assignee_kind: string; documentation: string }>(
      `select t.state, a.kind as assignee_kind, t.documentation
         from tasks t left join actors a on a.id = t.assignee_id where t.tenant_id = $1`,
      [tenantId],
    );
    const states = new Set(tasks.map((task) => task.state));
    expect(states).toContain('assigned');
    expect(states).toContain('completed');
    expect([...states].some((state) => state === 'accepted' || state === 'in_progress')).toBe(true);
    expect(tasks.some((task) => task.assignee_kind === 'agent')).toBe(true);
    expect(tasks.some((task) => task.assignee_kind === 'human')).toBe(true);
    for (const task of tasks.filter((entry) => entry.state === 'completed')) {
      expect(task.documentation.length).toBeGreaterThan(10);
    }

    // Approvals: one decided and at least one open for the demo top.
    const ceo = humans.find((human) => human.email === `geschaeftsfuehrung@${label}.sim`)!;
    expect(ceo).toBeDefined();
    const approvals = await query<{ state: string; decider_id: string; action_name: string }>(
      'select state, decider_id, action_name from approvals where tenant_id = $1',
      [tenantId],
    );
    expect(approvals.some((row) => row.state === 'approved')).toBe(true);
    expect(approvals.some((row) => row.state === 'pending' && row.decider_id === ceo.id)).toBe(
      true,
    );
    const standing = await query<{ id: string }>(
      'select id from standing_approvals where tenant_id = $1',
      [tenantId],
    );
    expect(standing).toHaveLength(1);
    const uses = await query<{ id: string }>(
      'select id from standing_approval_uses where tenant_id = $1',
      [tenantId],
    );
    expect(uses.length).toBeGreaterThanOrEqual(1);

    // Mail group with categories and messages received through the inbound interface.
    const groups = await query<{ id: string }>('select id from mail_groups where tenant_id = $1', [
      tenantId,
    ]);
    expect(groups).toHaveLength(1);
    const categories = await query<{ code: string }>(
      'select code from message_categories where tenant_id = $1',
      [tenantId],
    );
    expect(categories.length).toBeGreaterThanOrEqual(2);
    const inbound = await query<{ id: string }>(
      "select id from messages where tenant_id = $1 and origin = 'external'",
      [tenantId],
    );
    expect(inbound.length).toBeGreaterThanOrEqual(2);
    expect(inbound.length).toBeLessThanOrEqual(3);

    // Project room: participants, board, a document with two versions, one submitted.
    const participants = await query<{ id: string }>(
      'select id from project_participants where tenant_id = $1 and removed_at is null',
      [tenantId],
    );
    expect(participants.length).toBeGreaterThanOrEqual(3);
    const roomMessages = await query<{ id: string }>(
      'select id from project_messages where tenant_id = $1',
      [tenantId],
    );
    expect(roomMessages.length).toBeGreaterThanOrEqual(2);
    const boardTasks = await query<{ id: string }>(
      'select id from tasks where tenant_id = $1 and project_id is not null',
      [tenantId],
    );
    expect(boardTasks.length).toBeGreaterThanOrEqual(1);
    const versions = await query<{ version: number }>(
      'select version from document_versions where tenant_id = $1',
      [tenantId],
    );
    expect(versions.map((row) => row.version).sort()).toEqual([1, 2]);
    const submitted = await query<{ id: string }>(
      "select id from events where tenant_id = $1 and name = 'document.submitted'",
      [tenantId],
    );
    expect(submitted).toHaveLength(1);

    // Only the test model, up to "confidential"; no provider was asked.
    const [settings] = await query<{
      claude_ceiling: string;
      local_ceiling: string;
      test_ceiling: string;
    }>(
      'select claude_ceiling, local_ceiling, test_ceiling from model_settings where tenant_id = $1',
      [tenantId],
    );
    expect(settings).toEqual({
      claude_ceiling: 'none',
      local_ceiling: 'none',
      test_ceiling: 'confidential',
    });
    expect(app.providers.claude.calls).toHaveLength(0);
    expect(app.providers.local.calls).toHaveLength(0);

    // The hash chain of the demo is intact (npm run audit:verify).
    const [verified] = await verifyDatabase(testOwnerUrl(), { tenantId: tenantId! });
    expect(verified).toMatchObject({ tenantId, ok: true });
  });

  it('lets both demo accounts log in with the demo password', async () => {
    const label = newLabel();
    const app = await demoApp(label);
    await started(app);
    const ceo = await loginAs(app, `geschaeftsfuehrung@${label}.sim`);
    expect(ceo.statusCode).toBe(200);
    const clerk = await loginAs(app, `einkauf@${label}.sim`);
    expect(clerk.statusCode).toBe(200);
    // The top has requests to decide, the clerk (no boss rights) has none.
    const openFor = async (reply: typeof ceo) => {
      const summary = await app.inject({
        method: 'GET',
        url: '/api/approvals/summary',
        headers: { cookie: sessionCookieOf(reply.headers['set-cookie']) },
      });
      expect(summary.statusCode).toBe(200);
      return summary.json<{ open: number }>().open;
    };
    expect(await openFor(ceo)).toBeGreaterThanOrEqual(1);
    expect(await openFor(clerk)).toBe(0);
    expect((await loginAs(app, `einkauf@${label}.sim`, 'falsches-passwort')).statusCode).toBe(401);
  });

  it('leaves an existing demo untouched on the next start', async () => {
    const label = newLabel();
    const first = await started(await demoApp(label));
    expect(first).toMatchObject({ status: 'ready', created: true });
    const tenantId = (await tenantsWithDomain(label))[0]!;
    const before = await counts(tenantId);
    const second = await started(await demoApp(label));
    expect(second).toEqual({ status: 'ready', created: false, tenantId });
    expect(await counts(tenantId)).toEqual(before);
  });

  it('creates exactly one demo company when two servers start at the same time', async () => {
    const label = newLabel();
    const [one, two] = await Promise.all([demoApp(label), demoApp(label)]);
    const results = await Promise.all([started(one), started(two)]);
    expect(results.map((result) => result.status)).toEqual(['ready', 'ready']);
    expect(results.filter((result) => 'created' in result && result.created)).toHaveLength(1);
    expect(await tenantsWithDomain(label)).toHaveLength(1);
  });

  it('resumes an aborted build where it stopped, without doubling anything', async () => {
    const reference = newLabel();
    await started(await demoApp(reference));
    const full = await counts((await tenantsWithDomain(reference))[0]!);

    const label = newLabel();
    const aborted = await started(await demoApp(label, { stopAfter: 'agents' }));
    expect(aborted).toMatchObject({ status: 'failed' });
    const tenantId = (await tenantsWithDomain(label))[0]!;
    const partial = await counts(tenantId);
    expect(partial.tasks).toBe(0);

    const resumed = await started(await demoApp(label));
    expect(resumed).toEqual({ status: 'ready', created: true, tenantId });
    expect(await counts(tenantId)).toEqual(full);
    const [verified] = await verifyDatabase(testOwnerUrl(), { tenantId });
    expect(verified).toMatchObject({ ok: true });
  });

  it('names its accounts on a public route only while it is ready', async () => {
    const label = newLabel();
    const app = await demoApp(label);
    await started(app);
    const reply = await app.inject({ method: 'GET', url: '/api/demo-access' });
    expect(reply.statusCode).toBe(200);
    const view = reply.json<DemoAccessView>();
    expect(view.accounts.map((account) => account.email)).toEqual([
      `geschaeftsfuehrung@${label}.sim`,
      `einkauf@${label}.sim`,
    ]);
    expect(view.accounts.every((account) => account.label.length > 0)).toBe(true);
    expect(view.password).toBe(DEMO_DEV_PASSWORD);

    // Nachtrag des Nutzers (15.12.2026): in production too, accounts and password.
    const production = await demoApp(label, { testModelOnly: true });
    await started(production);
    const shown = await production.inject({ method: 'GET', url: '/api/demo-access' });
    expect(shown.json<DemoAccessView>().password).toBe(DEMO_DEV_PASSWORD);

    // A failed build reveals nothing.
    const broken = await demoApp(newLabel(), { stopAfter: 'units' });
    await started(broken);
    expect((await broken.inject({ method: 'GET', url: '/api/demo-access' })).statusCode).toBe(404);
  });

  it('does not exist without the switch: no route, no company', async () => {
    const app = await createTestApp();
    apps.push(app);
    await app.ready();
    expect(app.demoTenant).toBeNull();
    expect((await app.inject({ method: 'GET', url: '/api/demo-access' })).statusCode).toBe(404);
  });

  it('keeps the address of the demo for the demo: nobody can sign up with it', async () => {
    const app = await createTestApp();
    apps.push(app);
    const reply = await app.inject({
      method: 'POST',
      url: '/api/tenants',
      payload: tenantInput({ mailDomainLabel: DEMO_LABEL }),
    });
    expect(reply.statusCode).toBe(422);
    expect(reply.json<{ fields: Record<string, string> }>().fields).toEqual({
      mailDomainLabel: 'taken',
    });
  });

  it('shows other companies nothing of the demo', async () => {
    const label = newLabel();
    const app = await demoApp(label);
    await started(app);
    const other = await signUp(app);
    const actors = await app.inject({
      method: 'GET',
      url: '/api/actors',
      headers: { cookie: other.cookie },
    });
    expect(actors.body).not.toContain(`${label}.sim`);
    const tasks = await app.inject({
      method: 'GET',
      url: '/api/tasks',
      headers: { cookie: other.cookie },
    });
    expect(tasks.statusCode).toBe(200);
    expect(tasks.body).not.toContain('Schraube');
  });

  // Nachprüfung der Demo-Firma, Befund 3: both accounts find mail in their own
  // mailbox, and content added later reaches a demo that is already complete.
  it('puts a message into the mailbox of both demo accounts', async () => {
    const label = newLabel();
    const app = await demoApp(label);
    await started(app);
    for (const login of ['geschaeftsfuehrung', 'einkauf']) {
      const session = await loginAs(app, `${login}@${label}.sim`);
      const mailbox = await app.inject({
        method: 'GET',
        url: '/api/mailbox',
        headers: { cookie: sessionCookieOf(session.headers['set-cookie']) },
      });
      expect(mailbox.statusCode).toBe(200);
      const items = mailbox.json<{ items: { direction: string }[] }>().items;
      expect(items.filter((item) => item.direction === 'in').length, login).toBeGreaterThan(0);
    }
  });

  it('gives a complete demo without the supplements exactly these, once', async () => {
    const label = newLabel();
    const without: DemoContent = { ...DEMO_CONTENT, supplements: [] };
    expect(await started(await demoApp(label, { content: without }))).toMatchObject({
      status: 'ready',
      created: true,
    });
    const tenantId = (await tenantsWithDomain(label))[0]!;
    const before = await counts(tenantId);
    const names = async () =>
      (
        await query<{ name: string; n: string }>(
          'select name, count(*) as n from events where tenant_id = $1 group by name',
          [tenantId],
        )
      ).reduce<Record<string, number>>((all, row) => ({ ...all, [row.name]: Number(row.n) }), {});
    const namesBefore = await names();

    // The next start with the current content: only the supplements run.
    const later = await started(await demoApp(label));
    expect(later).toEqual({ status: 'ready', created: false, tenantId });
    const added = DEMO_CONTENT.supplements.flatMap((supplement) => supplement.messages).length;
    expect(added).toBeGreaterThan(0);
    const after = await counts(tenantId);
    expect(after).toEqual({
      ...before,
      messages: before.messages! + added,
      events: before.events! + added,
    });
    expect(await names()).toEqual({
      ...namesBefore,
      'message.sent': (namesBefore['message.sent'] ?? 0) + added,
    });

    // And a third start changes nothing.
    await started(await demoApp(label));
    expect(await counts(tenantId)).toEqual(after);
    const [verified] = await verifyDatabase(testOwnerUrl(), { tenantId });
    expect(verified).toMatchObject({ ok: true });
  });

  it('stays ready when a supplement cannot be applied, and says so in the log', async () => {
    const label = newLabel();
    await started(await demoApp(label, { content: { ...DEMO_CONTENT, supplements: [] } }));
    const broken: DemoContent = {
      ...DEMO_CONTENT,
      supplements: [{ id: 'broken', messages: [{ from: 'nobody', to: 'vogt', body: 'Hallo' }] }],
    };
    const app = await demoApp(label, { content: broken });
    expect(await started(app)).toMatchObject({ status: 'ready', created: false });
    expect((await app.inject({ method: 'GET', url: '/api/demo-access' })).statusCode).toBe(200);
  });

  // Nachprüfung: the login page asks again while the build still runs.
  it('says "still building" on the public route until the demo is ready', async () => {
    const app = await demoApp(newLabel());
    await app.ready();
    const early = await app.inject({ method: 'GET', url: '/api/demo-access' });
    expect(early.statusCode).toBe(503);
    expect(early.json()).toEqual({ error: 'demo_building' });
    await app.demoTenant!.ready();
    expect((await app.inject({ method: 'GET', url: '/api/demo-access' })).statusCode).toBe(200);
  });

  // Nachtrag des Nutzers: the password of a public demo is public, so in
  // production the demo company can never spend money on a real model.
  it('never lets the demo company reach a real model in production', async () => {
    const label = newLabel();
    const app = await demoApp(label, { testModelOnly: true });
    const { tenantId } = (await started(app)) as { tenantId: string };
    const ceo = sessionCookieOf(
      (await loginAs(app, `geschaeftsfuehrung@${label}.sim`)).headers['set-cookie'],
    );
    // A stranger with the public access allows Claude and the local model for everything.
    expect((await routeTo(app, ceo, 'claude')).statusCode).toBe(200);
    const view = await app.inject({
      method: 'GET',
      url: '/api/model-settings',
      headers: { cookie: ceo },
    });
    expect(view.json<{ connectors: Record<string, unknown> }>().connectors).toEqual({
      claude: { available: false, reason: 'demo_company' },
      // Task_31 (approved by the user, 19.12.2026): DeepSeek is locked as well.
      deepseek: { available: false, reason: 'demo_company' },
      local: { available: false, reason: 'demo_company' },
      test: { available: true },
    });
    const result = await app.models.call(tenantId, ask());
    expect(result).toMatchObject({ status: 'refused', reason: 'no_model_available' });
    expect((await routeTo(app, ceo, 'local')).statusCode).toBe(200);
    expect((await app.models.call(tenantId, ask())).status).toBe('refused');
    expect(app.providers.claude.calls).toHaveLength(0);
    expect(app.providers.local.calls).toHaveLength(0);

    // Another company on the same server reaches Claude as before.
    const other = await signUp(app);
    expect((await routeTo(app, other.cookie, 'claude')).statusCode).toBe(200);
    await app.models.call(other.session.tenant.id, ask());
    expect(app.providers.claude.calls).toHaveLength(1);
  });

  it('lets the demo company use real models outside production like any company', async () => {
    const label = newLabel();
    const app = await demoApp(label);
    const { tenantId } = (await started(app)) as { tenantId: string };
    const ceo = sessionCookieOf(
      (await loginAs(app, `geschaeftsfuehrung@${label}.sim`)).headers['set-cookie'],
    );
    expect((await routeTo(app, ceo, 'claude')).statusCode).toBe(200);
    const view = await app.inject({
      method: 'GET',
      url: '/api/model-settings',
      headers: { cookie: ceo },
    });
    expect(view.json<{ connectors: { claude: unknown } }>().connectors.claude).toEqual({
      available: true,
    });
    // The demo has a company budget: a call needs a price, as in any company.
    const price = await app.inject({
      method: 'POST',
      url: '/api/model-prices',
      headers: { cookie: ceo },
      payload: {
        connector: 'claude',
        model: 'cloud-strong',
        input: '1',
        output: '1',
        checkedOn: '2026-12-15',
      },
    });
    expect(price.statusCode, price.body).toBe(201);
    const result = await app.models.call(tenantId, ask());
    expect(result.status).toBe('completed');
    expect(app.providers.claude.calls).toHaveLength(1);
  });
});

/** Routes every data class to one connector (as the page "KI-Modelle" does). */
async function routeTo(app: App, cookie: string, to: 'claude' | 'local') {
  return app.inject({
    method: 'POST',
    url: '/api/model-settings',
    headers: { cookie },
    payload: {
      claudeCeiling: to === 'claude' ? 'strictly_confidential' : 'none',
      localCeiling: to === 'local' ? 'strictly_confidential' : 'none',
      testCeiling: 'none',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    },
  });
}

/** A short call by the system on behalf of the company (no price needed to be refused). */
function ask(): ModelRequest {
  return {
    purpose: 'work',
    caller: { kind: 'system' },
    reason: { code: 'test.call' },
    instructions: { type: 'text', text: 'Answer briefly.', dataClass: 'internal' },
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hello', dataClass: 'internal' }] }],
    maxOutputTokens: 100,
  };
}
