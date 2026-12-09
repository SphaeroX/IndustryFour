import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type ApprovalDetailView,
  type ApprovalListView,
  type ApprovalSummaryView,
  type OrgUnitView,
} from '@industryfour/core';
import { createActionCatalog } from '../../../apps/server/src/actions/catalog.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { createActorAction } from '../../../apps/server/src/actors/actions/create-actor.ts';
import { sweepApprovalDeadlines } from '../../../apps/server/src/approvals/approval-sweep.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Approvals (Task_08) through the real interfaces: the request with frozen
// values, the decider from the line, the three outcomes, exactly-once
// execution, escalation, and every way around that must fail.

const clock = manualClock('2026-12-08T08:00:00.000Z');
let app: App;
let database: DatabaseHandle;
beforeAll(async () => {
  app = await createTestApp({ clock });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });

interface Reply<T> {
  status: number;
  body: T;
}
async function call<T>(
  method: 'GET' | 'POST',
  cookie: string | null,
  url: string,
  payload?: object,
): Promise<Reply<T>> {
  const response = await app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string | null, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string | null, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

async function login(email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookieOf(response.headers['set-cookie']);
}

interface Member {
  actor: ActorView;
  cookie: string;
}
type Pending = { approval: ApprovalDetailView };
type Detail = ApprovalDetailView & { fields?: Record<string, string> };

/**
 * Company of the tests:
 *   CEO (top)
 *   ├─ Hans Hallenleiter (Halle, manager: decides approvals in Halle)
 *   │  ├─ Max Meister (Halle, foreman: creates positions there)
 *   │  └─ Bea Buchhaltung (Halle, accounting: test purchases)
 *   └─ Kai Kollege (Halle, manager: decides in Halle, but not on Hans' line)
 */
async function company() {
  clock.set('2026-12-08T08:00:00.000Z');
  const firm = await signUp(app);
  const ceo: Member = { actor: { ...firm.session.actor, email: firm.email }, cookie: firm.cookie };
  const halle = (await post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Halle' })).body;
  const person = async (
    displayName: string,
    supervisor: ActorView,
    roleTemplate: string,
  ): Promise<Member> => {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle: 'Rolle',
      supervisorId: supervisor.id,
      orgUnitId: halle.id,
      password: TEST_PASSWORD,
      roleTemplate,
    });
    // The top creates directly: its own request counts as decided.
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  };
  const hans = await person('Hans Hallenleiter', ceo.actor, 'manager');
  const max = await person('Max Meister', hans.actor, 'foreman');
  const bea = await person('Bea Buchhaltung', hans.actor, 'accounting');
  const kai = await person('Kai Kollege', ceo.actor, 'manager');
  const newPosition = (extra: object = {}) => ({
    displayName: 'Nina Neu',
    roleTitle: 'Werkerin',
    supervisorId: max.actor.id,
    orgUnitId: halle.id,
    password: TEST_PASSWORD,
    ...extra,
  });
  return { firm, ceo, halle, hans, max, bea, kai, newPosition };
}

const detail = (member: Member, id: string) =>
  get<ApprovalDetailView>(member.cookie, `/api/approvals/${id}`);
const decide = (member: Member, id: string, step: string, payload: object) =>
  post<Detail>(member.cookie, `/api/approvals/${id}/${step}`, payload);

async function actorNamed(tenantId: string, name: string) {
  return withOwnerConnection(async (client) => {
    const result = await client.query<{ id: string }>(
      'select id from actors where tenant_id = $1 and display_name = $2',
      [tenantId, name],
    );
    return result.rows;
  });
}
const eventNames = async (tenantId: string) => (await eventsOf(tenantId)).map((e) => e.name);

describe('requesting: filling a position needs a human decision', () => {
  it('files a request with the frozen values instead of creating the actor', async () => {
    const c = await company();
    const reply = await post<Pending>(c.max.cookie, '/api/actors', c.newPosition());
    expect(reply.status, JSON.stringify(reply.body)).toBe(202);
    const approval = reply.body.approval;
    expect(approval.state).toBe('pending');
    expect(approval.actionName).toBe('actor.create');
    expect(approval.approvalClass).toBe('personnel');
    expect(approval.requester.id).toBe(c.max.actor.id);
    // The next human above the requester with the right to decide.
    expect(approval.decider.id).toBe(c.hans.actor.id);
    expect(approval.deadline).toBe('2026-12-10T08:00:00.000Z');
    expect(approval.input).toMatchObject({ displayName: 'Nina Neu', roleTitle: 'Werkerin' });
    // The password is never frozen in plain text, nor shown.
    expect(JSON.stringify(approval)).not.toContain(TEST_PASSWORD);
    expect(await actorNamed(c.firm.session.tenant.id, 'Nina Neu')).toEqual([]);
    const events = await eventsOf(c.firm.session.tenant.id);
    const requested = events.find((event) => event.name === 'approval.requested')!;
    expect(requested.payload).toMatchObject({
      actionName: 'actor.create',
      approvalClass: 'personnel',
      deciderId: c.hans.actor.id,
      checksum: approval.checksum,
    });
    expect(JSON.stringify(events)).not.toContain(TEST_PASSWORD);
    expect(
      await withOwnerConnection(async (client) =>
        JSON.stringify((await client.query('select * from approvals')).rows),
      ),
    ).not.toContain(TEST_PASSWORD);
  });

  it('checks the request like the action: invalid input is refused at once', async () => {
    const c = await company();
    const reply = await post<{ fields: Record<string, string> }>(
      c.max.cookie,
      '/api/actors',
      c.newPosition({ loginName: c.max.actor.email.split('@')[0] }),
    );
    expect(reply.status).toBe(422);
    expect(reply.body.fields.loginName).toBe('taken');
    expect(await eventNames(c.firm.session.tenant.id)).not.toContain('approval.requested');
  });

  it('the top of the company decides its own request: only recorded', async () => {
    const c = await company();
    const reply = await post<{ actor: ActorView }>(c.ceo.cookie, '/api/actors', c.newPosition());
    expect(reply.status).toBe(201);
    const created = (await eventsOf(c.firm.session.tenant.id)).filter(
      (event) => event.name === 'actor.created' && event.subject_id === reply.body.actor.id,
    );
    expect(created[0]!.payload).toMatchObject({ approval: 'top' });
    const rows = await withOwnerConnection(
      async (client) =>
        (
          await client.query('select id from approvals where tenant_id = $1', [
            c.firm.session.tenant.id,
          ])
        ).rows,
    );
    expect(rows).toEqual([]);
  });

  it('a request of an actor with agents above lands at the next human, at worst the CEO', async () => {
    const c = await company();
    const tenantId = c.firm.session.tenant.id;
    const agent = async (displayName: string, supervisorId: string, roleTemplate?: string) => {
      const reply = await post<{ actor: ActorView }>(c.ceo.cookie, '/api/actors', {
        kind: 'agent',
        displayName,
        roleTitle: 'Agent',
        supervisorId,
        orgUnitId: c.halle.id,
        ...(roleTemplate ? { roleTemplate } : {}),
      });
      expect(reply.status, JSON.stringify(reply.body)).toBe(201);
      return reply.body.actor;
    };
    // A line of agents only: CEO <- agent boss <- agent worker (foreman).
    const boss = await agent('Agent Chef', c.ceo.actor.id, 'manager');
    const worker = await agent('Agent Werker', boss.id, 'foreman');
    const outcome = await catalog.run(
      database.db,
      tenantId,
      { actor: { kind: 'agent', id: worker.id } },
      'actor.create',
      {
        displayName: 'Agent Neu',
        roleTitle: 'Agent',
        kind: 'agent',
        orgUnitId: c.halle.id,
        supervisorId: worker.id,
      },
    );
    expect(outcome.status).toBe('pending_approval');
    const ceoView = await get<ApprovalListView>(c.ceo.cookie, '/api/approvals');
    expect(ceoView.body.toDecide.map((item) => item.requester.id)).toContain(worker.id);
    // The agent manager holds no approval.decide (reserved for humans).
    const grants = await withOwnerConnection(
      async (client) =>
        (
          await client.query(
            "select permission from actor_permissions where actor_id = $1 and permission = 'approval.decide'",
            [boss.id],
          )
        ).rows,
    );
    expect(grants).toEqual([]);
    // A human below an agent: Hans is the next human with the right to decide.
    const lead = await agent('Agent Vorarbeiter', c.hans.actor.id);
    const helper = await post<{ actor: ActorView }>(c.ceo.cookie, '/api/actors', {
      displayName: 'Helga Helfer',
      roleTitle: 'Rolle',
      supervisorId: lead.id,
      orgUnitId: c.halle.id,
      password: TEST_PASSWORD,
      roleTemplate: 'foreman',
    });
    const helga: Member = {
      actor: helper.body.actor,
      cookie: await login(helper.body.actor.email),
    };
    const request = await post<Pending>(helga.cookie, '/api/actors', c.newPosition());
    expect(request.status).toBe(202);
    expect(request.body.approval.decider.id).toBe(c.hans.actor.id);
  });
});

describe('deciding: approve runs exactly the frozen values once', () => {
  it('approving creates the actor once; a second approval runs nothing', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const shown = (await detail(c.hans, approval.id)).body;
    expect(shown.actions.decide).toBe(true);
    const approved = await decide(c.hans, approval.id, 'approve', { checksum: shown.checksum });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body.state).toBe('approved');
    expect(approved.body.executedAt).not.toBeNull();
    const tenantId = c.firm.session.tenant.id;
    expect(await actorNamed(tenantId, 'Nina Neu')).toHaveLength(1);
    const again = await decide(c.hans, approval.id, 'approve', { checksum: shown.checksum });
    expect(again.status).toBe(403);
    expect(await actorNamed(tenantId, 'Nina Neu')).toHaveLength(1);
    // The new actor logs in with the sealed password.
    const nina = (await actorNamed(tenantId, 'Nina Neu'))[0]!;
    const view = await get<ActorView>(c.ceo.cookie, `/api/actors/${nina.id}`);
    await login(view.body.email);
    const events = await eventsOf(tenantId);
    const approvedEvent = events.find((event) => event.name === 'approval.approved')!;
    const created = events.find(
      (event) => event.name === 'actor.created' && event.subject_id === nina.id,
    )!;
    expect(created.payload).toMatchObject({ approval: 'single', approvalId: approval.id });
    expect(created.actor_id).toBe(c.max.actor.id);
    expect(created.caused_by).toBe(approvedEvent.id);
  });

  it('two decisions at the same time: the action runs exactly once', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const results = await Promise.all([
      decide(c.hans, approval.id, 'approve', { checksum: approval.checksum }),
      decide(c.hans, approval.id, 'approve', { checksum: approval.checksum }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 403]);
    expect(await actorNamed(c.firm.session.tenant.id, 'Nina Neu')).toHaveLength(1);
  });

  it('an approval with a check value that does not match the shown values runs nothing', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const wrong = 'a'.repeat(64);
    const reply = await decide(c.hans, approval.id, 'approve', { checksum: wrong });
    expect(reply.status).toBe(422);
    expect(reply.body.fields).toEqual({ checksum: 'stale' });
    expect((await detail(c.hans, approval.id)).body.state).toBe('pending');
  });

  it('frozen values changed behind the back (database) are never run', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    await withOwnerConnection((client) =>
      client.query(
        `update approvals set input = jsonb_set(input, '{displayName}', '"Mallory"') where id = $1`,
        [approval.id],
      ),
    );
    const reply = await decide(c.hans, approval.id, 'approve', { checksum: approval.checksum });
    expect(reply.status).toBe(403);
    const tenantId = c.firm.session.tenant.id;
    expect(await actorNamed(tenantId, 'Mallory')).toEqual([]);
    expect(await actorNamed(tenantId, 'Nina Neu')).toEqual([]);
  });

  it('the decider comes from the session: a decider in the request changes nothing', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const forged = {
      checksum: approval.checksum,
      deciderId: c.hans.actor.id,
      decidedBy: c.hans.actor.id,
      actorId: c.hans.actor.id,
    };
    // The requester himself, and another manager with the right but not the decider.
    expect((await decide(c.max, approval.id, 'approve', forged)).status).toBe(403);
    expect((await decide(c.kai, approval.id, 'approve', forged)).status).toBe(403);
    expect((await decide(c.bea, approval.id, 'approve', forged)).status).toBe(403);
    const tenantId = c.firm.session.tenant.id;
    expect(await eventNames(tenantId)).not.toContain('approval.approved');
    expect(await actorNamed(tenantId, 'Nina Neu')).toEqual([]);
  });

  it('a request cannot be run past the decision through the action catalog', async () => {
    const c = await company();
    const tenantId = c.firm.session.tenant.id;
    const input = c.newPosition();
    const max = { actor: { kind: 'human' as const, id: c.max.actor.id } };
    // Directly through the catalog: a request again, never the action.
    const direct = await catalog.run(database.db, tenantId, max, 'actor.create', input);
    expect(direct.status).toBe('pending_approval');
    // A catalog without an approval desk refuses it.
    const bare = createActionCatalog({ clock, authorize: rightsAuthorizer });
    bare.register(createActorAction);
    expect((await bare.run(database.db, tenantId, max, 'actor.create', input)).status).toBe(
      'approval_required',
    );
    // Pretending the request was approved: the desk knows better.
    const approvalId = direct.status === 'pending_approval' ? direct.approvalId : '';
    const claimed = await catalog.run(
      database.db,
      tenantId,
      { ...max, approvalId },
      'actor.create',
      {},
    );
    expect(claimed).toEqual({ status: 'denied', reason: 'not_approved' });
    // Another action under the id of this request.
    const other = await catalog.run(
      database.db,
      tenantId,
      { ...max, approvalId },
      'org_unit.create',
      { name: 'Schwarz' },
    );
    expect(other.status).toBe('denied');
    // The system is no way around either: system actors hold no actor.create.
    const system = await catalog.run(
      database.db,
      tenantId,
      { actor: { kind: 'system' } },
      'actor.create',
      input,
    );
    expect(system.status).toBe('denied');
    expect(await actorNamed(tenantId, 'Nina Neu')).toEqual([]);
  });

  it('nobody decides his own request, not even past the database', async () => {
    const c = await company();
    // Hans' request goes to the CEO; Hans cannot decide it.
    const own = await post<Pending>(c.hans.cookie, '/api/actors', c.newPosition());
    expect(own.body.approval.decider.id).toBe(c.ceo.actor.id);
    const reply = await decide(c.hans, own.body.approval.id, 'approve', {
      checksum: own.body.approval.checksum,
    });
    expect(reply.status).toBe(403);
    await expect(
      withOwnerConnection((client) =>
        client.query('update approvals set decider_id = requester_id where id = $1', [
          own.body.approval.id,
        ]),
      ),
    ).rejects.toThrow(/check/);
  });

  it('an agent can never be a decider: the database refuses it', async () => {
    const c = await company();
    const agentReply = await post<{ actor: ActorView }>(c.ceo.cookie, '/api/actors', {
      kind: 'agent',
      displayName: 'Agent Ada',
      roleTitle: 'Agent',
      orgUnitId: c.halle.id,
    });
    const agentId = agentReply.body.actor.id;
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    await expect(
      withOwnerConnection((client) =>
        client.query('update approvals set decider_id = $2 where id = $1', [approval.id, agentId]),
      ),
    ).rejects.toThrow(/foreign key/);
    await expect(
      withOwnerConnection((client) =>
        client.query(
          `insert into actor_permissions (id, tenant_id, actor_id, permission, scope_type, granted_at)
           values (gen_random_uuid(), $1, $2, 'approval.decide', 'tenant', now())`,
          [c.firm.session.tenant.id, agentId],
        ),
      ),
    ).rejects.toThrow(/reserved for humans/);
    // Through the interface: granting the permission to an agent is refused.
    const grant = await post<{ fields: Record<string, string> }>(
      c.ceo.cookie,
      `/api/actors/${agentId}/permissions`,
      { permission: 'approval.decide', scopeType: 'tenant' },
    );
    expect(grant.status).toBe(422);
    expect(grant.body.fields.permission).toBe('not_selectable');
  });
});

describe('rejecting and asking for a revision', () => {
  it('rejecting needs a reason and runs nothing', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const without = await decide(c.hans, approval.id, 'reject', { checksum: approval.checksum });
    expect(without.status).toBe(422);
    expect(without.body.fields).toEqual({ reason: 'required' });
    const rejected = await decide(c.hans, approval.id, 'reject', {
      checksum: approval.checksum,
      reason: 'Keine Planstelle frei.',
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.state).toBe('rejected');
    expect(rejected.body.history.at(-1)).toMatchObject({
      name: 'approval.rejected',
      reason: 'Keine Planstelle frei.',
    });
    expect(
      (await decide(c.hans, approval.id, 'approve', { checksum: approval.checksum })).status,
    ).toBe(403);
    expect(await actorNamed(c.firm.session.tenant.id, 'Nina Neu')).toEqual([]);
    // The reason is free text: in the details, never in the hashed payload.
    const event = (await eventsOf(c.firm.session.tenant.id)).find(
      (e) => e.name === 'approval.rejected',
    )!;
    expect(event.details).toMatchObject({ reason: 'Keine Planstelle frei.' });
    expect(JSON.stringify(event.payload)).not.toContain('Planstelle');
  });

  it('a revision returns the request with a reason; resubmitted, it keeps its history', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const back = await decide(c.hans, approval.id, 'request-revision', {
      checksum: approval.checksum,
      reason: 'Bitte als Schichtleiterin.',
    });
    expect(back.status).toBe(200);
    expect(back.body.state).toBe('revision_requested');
    expect((await detail(c.max, approval.id)).body.actions.resubmit).toBe(true);
    // Only the requester resubmits.
    const foreign = await post(c.hans.cookie, `/api/approvals/${approval.id}/resubmit`, {
      ...c.newPosition({ roleTitle: 'Schichtleiterin' }),
    });
    expect(foreign.status).toBe(403);
    const again = await post<Pending>(c.max.cookie, `/api/approvals/${approval.id}/resubmit`, {
      ...c.newPosition({ roleTitle: 'Schichtleiterin' }),
    });
    expect(again.status, JSON.stringify(again.body)).toBe(202);
    const resubmitted = again.body.approval;
    expect(resubmitted.id).toBe(approval.id);
    expect(resubmitted.state).toBe('pending');
    expect(resubmitted.revision).toBe(2);
    expect(resubmitted.checksum).not.toBe(approval.checksum);
    expect(resubmitted.history.map((entry) => entry.name)).toEqual([
      'approval.requested',
      'approval.revision_requested',
      'approval.resubmitted',
    ]);
    // The old check value no longer fits.
    expect(
      (await decide(c.hans, approval.id, 'approve', { checksum: approval.checksum })).status,
    ).toBe(422);
    const done = await decide(c.hans, approval.id, 'approve', { checksum: resubmitted.checksum });
    expect(done.status).toBe(200);
    const tenantId = c.firm.session.tenant.id;
    const nina = (await actorNamed(tenantId, 'Nina Neu'))[0]!;
    const view = await get<ActorView>(c.ceo.cookie, `/api/actors/${nina.id}`);
    expect(view.body.roleTitle).toBe('Schichtleiterin');
  });

  it('secrets are only stored sealed: a resubmission asks for them again', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    expect(approval.input).not.toHaveProperty('password');
    expect(approval.secretFields).toEqual(['password']);
    await decide(c.hans, approval.id, 'request-revision', {
      checksum: approval.checksum,
      reason: 'Bitte als Schichtleiterin.',
    });
    const withoutSecret: Record<string, unknown> = c.newPosition({ roleTitle: 'Schichtleiterin' });
    delete withoutSecret.password;
    const missing = await post(
      c.max.cookie,
      `/api/approvals/${approval.id}/resubmit`,
      withoutSecret,
    );
    expect(missing.status).toBe(422);
    expect(missing.body).toMatchObject({ fields: { password: 'required' } });
  });
});

describe('permission level "only with approval" and company rules', () => {
  it('creating an org unit with a permission held only with approval waits for a human', async () => {
    const c = await company();
    const grant = await post(c.ceo.cookie, `/api/actors/${c.max.actor.id}/permissions`, {
      permission: 'org_unit.create',
      scopeType: 'tenant',
      level: 'with_approval',
    });
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    const reply = await post<Pending>(c.max.cookie, '/api/org-units', { name: 'Lager' });
    expect(reply.status).toBe(202);
    expect(reply.body.approval.reason).toBe('permission_level');
    expect(reply.body.approval.approvalClass).toBe('restricted_permission');
    const units = async () =>
      (await get<{ units: OrgUnitView[] }>(c.ceo.cookie, '/api/org-chart')).body.units.map(
        (unit) => unit.name,
      );
    expect(await units()).not.toContain('Lager');
    const approved = await decide(c.hans, reply.body.approval.id, 'approve', {
      checksum: reply.body.approval.checksum,
    });
    expect(approved.status).toBe(200);
    expect(await units()).toContain('Lager');
  });

  it('a level "only with approval" cannot be given for deciding approvals', async () => {
    const c = await company();
    const grant = await post<{ fields: Record<string, string> }>(
      c.ceo.cookie,
      `/api/actors/${c.max.actor.id}/permissions`,
      { permission: 'approval.decide', scopeType: 'tenant', level: 'with_approval' },
    );
    expect(grant.status).toBe(422);
    expect(grant.body.fields.level).toBe('not_selectable');
  });

  it('a rule of the company makes an action need an approval', async () => {
    const c = await company();
    const rule = await post(c.ceo.cookie, '/api/approval-rules', {
      actionName: 'org_unit.create',
      approvalClass: 'production_release',
    });
    expect(rule.status, JSON.stringify(rule.body)).toBe(201);
    const reply = await post<Pending>(c.hans.cookie, '/api/org-units', {
      name: 'Werkstatt',
      parentId: c.halle.id,
    });
    expect(reply.status).toBe(202);
    expect(reply.body.approval).toMatchObject({
      reason: 'tenant_rule',
      approvalClass: 'production_release',
    });
    expect(reply.body.approval.decider.id).toBe(c.ceo.actor.id);
    // Deciding itself cannot be made to need an approval.
    const loop = await post<{ fields: Record<string, string> }>(
      c.ceo.cookie,
      '/api/approval-rules',
      { actionName: 'approval.approve', approvalClass: 'money' },
    );
    expect(loop.status).toBe(422);
    expect(loop.body.fields.actionName).toBe('not_selectable');
  });

  it('agents ask before deactivating, humans with the full permission act directly', async () => {
    const c = await company();
    const tenantId = c.firm.session.tenant.id;
    const agentReply = await post<{ actor: ActorView }>(c.ceo.cookie, '/api/actors', {
      kind: 'agent',
      displayName: 'Agent Personal',
      roleTitle: 'Agent',
      orgUnitId: c.halle.id,
      supervisorId: c.hans.actor.id,
      roleTemplate: 'manager',
    });
    const outcome = await catalog.run(
      database.db,
      tenantId,
      { actor: { kind: 'agent', id: agentReply.body.actor.id } },
      'actor.deactivate',
      { actorId: c.bea.actor.id },
    );
    expect(outcome.status).toBe('pending_approval');
    const direct = await post(c.hans.cookie, `/api/actors/${c.bea.actor.id}/deactivate`);
    expect(direct.status).toBe(200);
  });
});

describe('escalation', () => {
  it('a request not decided in time goes one level up, step by step', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const sweep = () => sweepApprovalDeadlines(database.db, catalog, clock);
    clock.advance(47 * 60 * 60 * 1000);
    expect(await sweep()).toBe(0);
    clock.advance(2 * 60 * 60 * 1000);
    expect(await sweep()).toBeGreaterThanOrEqual(1);
    const ceo = { ...c.ceo, cookie: await login(c.ceo.actor.email) };
    const hans = { ...c.hans, cookie: await login(c.hans.actor.email) };
    const view = (await detail(ceo, approval.id)).body;
    expect(view.decider.id).toBe(c.ceo.actor.id);
    expect(view.history.map((entry) => entry.name)).toEqual([
      'approval.requested',
      'approval.escalated',
    ]);
    // Running it again changes nothing; Hans no longer decides.
    await sweep();
    expect((await detail(ceo, approval.id)).body.history).toHaveLength(2);
    expect(
      (await decide(hans, approval.id, 'approve', { checksum: approval.checksum })).status,
    ).toBe(403);
    expect(
      (await decide(ceo, approval.id, 'approve', { checksum: approval.checksum })).status,
    ).toBe(200);
  });

  it('a deactivated decider hands his requests on', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    expect((await post(c.ceo.cookie, `/api/actors/${c.hans.actor.id}/deactivate`)).status).toBe(
      200,
    );
    expect(await sweepApprovalDeadlines(database.db, catalog, clock)).toBeGreaterThanOrEqual(1);
    expect((await detail(c.ceo, approval.id)).body.decider.id).toBe(c.ceo.actor.id);
  });
});

describe('the inbox of approvals', () => {
  it('lists what I decide and what I asked for, and counts the open ones', async () => {
    const c = await company();
    await post<Pending>(c.max.cookie, '/api/actors', c.newPosition());
    const hans = await get<ApprovalListView>(c.hans.cookie, '/api/approvals');
    expect(hans.body.toDecide).toHaveLength(1);
    expect(hans.body.mine).toEqual([]);
    const max = await get<ApprovalListView>(c.max.cookie, '/api/approvals');
    expect(max.body.toDecide).toEqual([]);
    expect(max.body.mine).toHaveLength(1);
    expect((await get<ApprovalSummaryView>(c.hans.cookie, '/api/approvals/summary')).body).toEqual({
      open: 1,
    });
    expect((await get<ApprovalSummaryView>(c.max.cookie, '/api/approvals/summary')).body).toEqual({
      open: 0,
    });
  });

  it('shows a request to those who may decide in its place, without the right to decide it', async () => {
    const c = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    const kai = await detail(c.kai, approval.id);
    expect(kai.status).toBe(200);
    expect(kai.body.actions.decide).toBe(false);
    expect((await detail(c.bea, approval.id)).status).toBe(404);
  });

  it('another company sees and decides nothing', async () => {
    const c = await company();
    const other = await company();
    const { approval } = (await post<Pending>(c.max.cookie, '/api/actors', c.newPosition())).body;
    expect((await detail(other.ceo, approval.id)).status).toBe(404);
    const reply = await decide(other.ceo, approval.id, 'approve', { checksum: approval.checksum });
    expect([403, 404]).toContain(reply.status);
    expect((await get<ApprovalListView>(other.ceo.cookie, '/api/approvals')).body.toDecide).toEqual(
      [],
    );
    expect(await actorNamed(c.firm.session.tenant.id, 'Nina Neu')).toEqual([]);
  });

  it('every route of approvals needs a login', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    for (const [method, url] of [
      ['GET', '/api/approvals'],
      ['GET', '/api/approvals/summary'],
      ['GET', `/api/approvals/${id}`],
      ['POST', `/api/approvals/${id}/approve`],
      ['POST', `/api/approvals/${id}/reject`],
      ['POST', `/api/approvals/${id}/request-revision`],
      ['POST', `/api/approvals/${id}/resubmit`],
      ['POST', '/api/approval-rules'],
      ['GET', '/api/standing-approvals'],
      ['POST', '/api/standing-approvals'],
      ['POST', `/api/standing-approvals/${id}/revoke`],
      ['POST', '/api/test-purchases'],
    ] as const) {
      const reply = await call(method, null, url, method === 'POST' ? {} : undefined);
      expect(reply.status, `${method} ${url}`).toBe(401);
    }
  });
});
