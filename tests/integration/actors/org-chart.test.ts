import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type EventPage,
  type OrgChartNodeView,
  type OrgChartView,
  type OrgUnitView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import {
  createTestApp,
  sessionCookieOf,
  signUp,
  TEST_PASSWORD,
  type SignedUp,
} from '../../support/app.ts';
import { eventsOf } from '../../support/events.ts';

const clock = manualClock('2026-12-08T08:00:00.000Z');
let app: App;
beforeAll(async () => {
  app = await createTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});

interface Reply<T> {
  status: number;
  body: T;
}

async function get<T>(cookie: string, url: string): Promise<Reply<T>> {
  const response = await app.inject({ method: 'GET', url, headers: { cookie } });
  return { status: response.statusCode, body: response.json<T>() };
}

async function post<T>(cookie: string, url: string, payload: object = {}): Promise<Reply<T>> {
  const response = await app.inject({ method: 'POST', url, headers: { cookie }, payload });
  return { status: response.statusCode, body: response.json<T>() };
}

async function create(firm: SignedUp, input: Record<string, unknown>): Promise<ActorView> {
  const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', input);
  if (reply.status !== 201) throw new Error(`create failed: ${JSON.stringify(reply)}`);
  return reply.body.actor;
}

function human(displayName: string, extra: Record<string, unknown> = {}) {
  return { kind: 'human', displayName, roleTitle: 'Meister', password: TEST_PASSWORD, ...extra };
}

function agent(displayName: string, extra: Record<string, unknown> = {}) {
  return { kind: 'agent', displayName, roleTitle: 'Einkauf', ...extra };
}

async function chart(cookie: string, query = ''): Promise<OrgChartView> {
  const reply = await get<OrgChartView>(cookie, `/api/org-chart${query}`);
  expect(reply.status).toBe(200);
  return reply.body;
}

function idsOf(nodes: OrgChartNodeView[] | null | undefined): string[] {
  return (nodes ?? []).map((node) => node.id);
}

function find(node: OrgChartNodeView | null, id: string): OrgChartNodeView | undefined {
  if (!node) return undefined;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return undefined;
}

async function login(email: string, password = TEST_PASSWORD) {
  return app.inject({ method: 'POST', url: '/api/session', payload: { email, password } });
}

/**
 * Petra Lang (CEO, master user)
 * ├─ Jonas Krüger (human)
 * │  └─ Instandhalter-Agent (agent)
 * │     └─ Helfer-Agent (agent)
 * └─ Einkauf-Agent (agent)
 */
async function company() {
  const firm = await signUp(app);
  const top = firm.session.actor.id;
  const jonas = await create(firm, human('Jonas Krüger'));
  const instandhalter = await create(
    firm,
    agent('Instandhalter-Agent', { supervisorId: jonas.id }),
  );
  const helfer = await create(firm, agent('Helfer-Agent', { supervisorId: instandhalter.id }));
  const einkauf = await create(firm, agent('Einkauf-Agent'));
  return { firm, top, jonas, instandhalter, helfer, einkauf };
}

describe('creating actors', () => {
  it('puts humans and agents at the right place in the tree, below the master user', async () => {
    const { firm, top, jonas, instandhalter, helfer, einkauf } = await company();
    const view = await chart(firm.cookie, '?depth=10');
    expect(view.root?.id).toBe(top);
    expect(view.root?.supervisorId).toBeNull();
    expect(idsOf(view.root?.children)).toEqual([jonas.id, einkauf.id]);
    expect(idsOf(find(view.root, jonas.id)?.children)).toEqual([instandhalter.id]);
    expect(idsOf(find(view.root, instandhalter.id)?.children)).toEqual([helfer.id]);
    expect(find(view.root, einkauf.id)).toMatchObject({
      kind: 'agent',
      displayName: 'Einkauf-Agent',
      roleTitle: 'Einkauf',
      status: 'active',
      supervisorId: top,
    });
  });

  it('loads three levels by default and the rest of a branch on demand', async () => {
    const { firm, instandhalter, helfer } = await company();
    const view = await chart(firm.cookie);
    const collapsed = find(view.root, instandhalter.id);
    expect(collapsed?.childCount).toBe(1);
    expect(collapsed?.children).toBeNull();
    const branch = await chart(firm.cookie, `?root=${instandhalter.id}`);
    expect(idsOf(branch.root?.children)).toEqual([helfer.id]);
  });

  it('assigns org units, which form their own tree', async () => {
    const firm = await signUp(app);
    const fertigung = await post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Fertigung' });
    expect(fertigung.status).toBe(201);
    const halle = await post<OrgUnitView>(firm.cookie, '/api/org-units', {
      name: 'Halle 2',
      parentId: fertigung.body.id,
    });
    expect(halle.body).toMatchObject({ name: 'Halle 2', parentId: fertigung.body.id });
    const jonas = await create(firm, human('Jonas Krüger', { orgUnitId: halle.body.id }));
    expect(jonas.orgUnitId).toBe(halle.body.id);
    expect((await chart(firm.cookie)).units).toEqual([
      { id: fertigung.body.id, name: 'Fertigung', parentId: null },
      { id: halle.body.id, name: 'Halle 2', parentId: fertigung.body.id },
    ]);

    const twice = await post(firm.cookie, '/api/org-units', { name: 'fertigung' });
    expect(twice).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { name: 'taken' } },
    });
  });

  it('rejects unknown supervisors and org units field by field', async () => {
    const firm = await signUp(app);
    const unknown = '00000000-0000-4000-8000-000000000000';
    const reply = await post(firm.cookie, '/api/actors', agent('Geist', { supervisorId: unknown }));
    expect(reply).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { supervisorId: 'not_found' } },
    });
    const unit = await post(firm.cookie, '/api/actors', agent('Geist', { orgUnitId: unknown }));
    expect(unit.body).toEqual({ error: 'validation_failed', fields: { orgUnitId: 'not_found' } });
    expect((await chart(firm.cookie)).root?.childCount).toBe(0);
  });

  it('requires a password for humans and refuses one for agents', async () => {
    const firm = await signUp(app);
    const noPassword = await post(firm.cookie, '/api/actors', {
      kind: 'human',
      displayName: 'Ohne Passwort',
      roleTitle: 'Mitarbeiter',
    });
    expect(noPassword.body).toEqual({
      error: 'validation_failed',
      fields: { password: 'required' },
    });
    const agentPassword = await post(
      firm.cookie,
      '/api/actors',
      agent('Mit Passwort', { password: TEST_PASSWORD }),
    );
    expect(agentPassword.body).toEqual({
      error: 'validation_failed',
      fields: { password: 'not_selectable' },
    });
  });
});

describe('moving actors', () => {
  it('moves an actor with its branch to another supervisor and org unit', async () => {
    const { firm, instandhalter, helfer, einkauf } = await company();
    const unit = await post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Einkauf' });
    const reply = await post<{ actor: ActorView }>(
      firm.cookie,
      `/api/actors/${instandhalter.id}/move`,
      { supervisorId: einkauf.id, orgUnitId: unit.body.id },
    );
    expect(reply.status).toBe(200);
    expect(reply.body.actor).toMatchObject({ supervisorId: einkauf.id, orgUnitId: unit.body.id });
    const view = await chart(firm.cookie, '?depth=10');
    expect(idsOf(find(view.root, einkauf.id)?.children)).toEqual([instandhalter.id]);
    expect(idsOf(find(view.root, instandhalter.id)?.children)).toEqual([helfer.id]);
  });

  it('rejects moving an actor below one of its own subordinates', async () => {
    const { firm, jonas, helfer } = await company();
    const reply = await post(firm.cookie, `/api/actors/${jonas.id}/move`, {
      supervisorId: helfer.id,
    });
    expect(reply).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { supervisorId: 'creates_cycle' } },
    });
    const self = await post(firm.cookie, `/api/actors/${jonas.id}/move`, {
      supervisorId: jonas.id,
    });
    expect(self.body).toEqual({
      error: 'validation_failed',
      fields: { supervisorId: 'creates_cycle' },
    });
  });
});

describe('the human top', () => {
  it('can be neither deactivated nor put below an agent', async () => {
    const { firm, top, einkauf } = await company();
    const deactivate = await post(firm.cookie, `/api/actors/${top}/deactivate`);
    expect(deactivate).toEqual({
      status: 422,
      body: { error: 'validation_failed', fields: { actorId: 'top_fixed' } },
    });
    const below = await post(firm.cookie, `/api/actors/${top}/move`, { supervisorId: einkauf.id });
    expect(below.body).toEqual({ error: 'validation_failed', fields: { actorId: 'top_fixed' } });
    const view = await chart(firm.cookie);
    expect(view.root).toMatchObject({ id: top, kind: 'human', status: 'active' });
  });

  it('keeps its org unit changeable', async () => {
    const firm = await signUp(app);
    const unit = await post<OrgUnitView>(firm.cookie, '/api/org-units', {
      name: 'Geschäftsführung',
    });
    const reply = await post<{ actor: ActorView }>(
      firm.cookie,
      `/api/actors/${firm.session.actor.id}/move`,
      { orgUnitId: unit.body.id },
    );
    expect(reply.status).toBe(200);
    expect(reply.body.actor).toMatchObject({ supervisorId: null, orgUnitId: unit.body.id });
  });
});

describe('deactivating actors', () => {
  it('hands the subordinates to the next supervisor up', async () => {
    const { firm, top, jonas, instandhalter, helfer } = await company();
    const reply = await post<{ actor: ActorView }>(
      firm.cookie,
      `/api/actors/${instandhalter.id}/deactivate`,
    );
    expect(reply.status).toBe(200);
    expect(reply.body.actor.status).toBe('deactivated');
    const view = await chart(firm.cookie, '?depth=10');
    expect(idsOf(find(view.root, jonas.id)?.children)).toEqual([helfer.id]);
    expect(find(view.root, instandhalter.id)).toBeUndefined();

    await post(firm.cookie, `/api/actors/${jonas.id}/deactivate`);
    const after = await chart(firm.cookie, '?depth=10');
    expect(find(after.root, helfer.id)?.supervisorId).toBe(top);
  });

  it('keeps the deactivated actor visible in its old events', async () => {
    const { firm, instandhalter } = await company();
    await post(firm.cookie, `/api/actors/${instandhalter.id}/deactivate`);
    const page = await get<EventPage>(
      firm.cookie,
      `/api/events?subjectType=actor&subjectId=${instandhalter.id}`,
    );
    expect(page.body.items.map((item) => item.name)).toEqual([
      'actor.deactivated',
      'actor.created',
    ]);
    for (const item of page.body.items) expect(item.subject.label).toBe('Instandhalter-Agent');
    const actor = await get<ActorView>(firm.cookie, `/api/actors/${instandhalter.id}`);
    expect(actor.body).toMatchObject({ displayName: 'Instandhalter-Agent', status: 'deactivated' });
  });
});

describe('addresses', () => {
  it('gives two actors with the same name different addresses', async () => {
    const firm = await signUp(app);
    const domain = firm.session.tenant.mailDomain;
    const first = await create(firm, human('Jonas Krüger'));
    const second = await create(firm, agent('Jonas Krüger'));
    expect(first.email).toBe(`jonas.krueger@${domain}`);
    expect(second.email).toBe(`jonas.krueger.2@${domain}`);
  });

  it('turns umlauts and special characters into a valid address', async () => {
    const firm = await signUp(app);
    const actor = await create(firm, agent('Größe-Österle (Qualität)'));
    expect(actor.email).toBe(`groesse-oesterle.qualitaet@${firm.session.tenant.mailDomain}`);
  });

  it('never hands an address out again, not even after deactivation', async () => {
    const firm = await signUp(app);
    const domain = firm.session.tenant.mailDomain;
    const old = await create(firm, human('Anna Berg'));
    await post(firm.cookie, `/api/actors/${old.id}/deactivate`);
    const successor = await create(firm, human('Anna Berg'));
    expect(successor.email).toBe(`anna.berg.2@${domain}`);
    const chosen = await post(
      firm.cookie,
      '/api/actors',
      human('Andere Anna', { loginName: 'anna.berg' }),
    );
    expect(chosen.body).toEqual({ error: 'validation_failed', fields: { loginName: 'taken' } });
  });
});

describe('login', () => {
  it('is open to active humans only: not to agents, not to deactivated humans', async () => {
    const { firm, jonas, einkauf } = await company();
    expect((await login(jonas.email)).statusCode).toBe(200);
    expect((await login(einkauf.email)).statusCode).toBe(401);
    expect((await login(einkauf.email, '')).statusCode).toBe(422);

    const session = await login(jonas.email);
    const cookie = sessionCookieOf(session.headers['set-cookie']);
    await post(firm.cookie, `/api/actors/${jonas.id}/deactivate`);
    expect((await login(jonas.email)).statusCode).toBe(401);
    // A running session ends with the deactivation.
    expect((await get(cookie, '/api/session')).status).toBe(401);
  });
});

describe('events', () => {
  it('creating, moving and deactivating each record an event by the acting actor', async () => {
    const { firm, top, jonas, instandhalter, einkauf } = await company();
    await post(firm.cookie, `/api/actors/${einkauf.id}/move`, { supervisorId: jonas.id });
    await post(firm.cookie, `/api/actors/${instandhalter.id}/deactivate`);
    const rows = await eventsOf(firm.session.tenant.id);
    const own = rows.filter((row) => String(row.payload.action ?? '').startsWith('actor.'));

    const created = own.filter((row) => row.name === 'actor.created');
    expect(created).toHaveLength(4);
    expect(created.find((row) => row.subject_id === einkauf.id)).toMatchObject({
      actor_kind: 'human',
      actor_id: top,
      payload: { action: 'actor.create', kind: 'agent', canLogIn: false, supervisorId: top },
      details: { displayName: 'Einkauf-Agent', email: einkauf.email, roleTitle: 'Einkauf' },
    });

    const moved = own.filter((row) => row.payload.action === 'actor.move');
    expect(moved).toHaveLength(1);
    expect(moved[0]).toMatchObject({
      name: 'actor.moved',
      actor_id: top,
      subject_id: einkauf.id,
      payload: { fromSupervisorId: top, toSupervisorId: jonas.id, reason: 'requested' },
    });

    const deactivation = own.filter((row) => row.payload.action === 'actor.deactivate');
    expect(deactivation.map((row) => row.name)).toEqual(['actor.deactivated', 'actor.moved']);
    expect(deactivation[0]).toMatchObject({ actor_id: top, subject_id: instandhalter.id });
    expect(deactivation[1]).toMatchObject({
      actor_id: top,
      caused_by: deactivation[0]!.id,
      payload: { reason: 'supervisor_deactivated', toSupervisorId: jonas.id },
    });
  });

  it('records the creation of an org unit', async () => {
    const firm = await signUp(app);
    const unit = await post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Vertrieb' });
    const rows = await eventsOf(firm.session.tenant.id);
    expect(rows.at(-1)).toMatchObject({
      name: 'org_unit.created',
      actor_id: firm.session.actor.id,
      subject_type: 'org_unit',
      subject_id: unit.body.id,
      payload: { action: 'org_unit.create', parentId: null },
      details: { name: 'Vertrieb' },
    });
  });
});

describe('until Task_06', () => {
  it('only the master user changes the org chart; everybody else sees it read-only', async () => {
    const { firm, jonas, einkauf } = await company();
    const cookie = sessionCookieOf((await login(jonas.email)).headers['set-cookie']);
    const view = await chart(cookie);
    expect(view.root?.id).toBe(firm.session.actor.id);
    expect(view.permissions).toEqual({
      createActor: false,
      moveActor: false,
      deactivateActor: false,
      createOrgUnit: false,
    });
    expect((await chart(firm.cookie)).permissions.createActor).toBe(true);

    expect((await post(cookie, '/api/actors', agent('Neu'))).status).toBe(403);
    expect((await post(cookie, `/api/actors/${einkauf.id}/deactivate`)).status).toBe(403);
    expect(
      (await post(cookie, `/api/actors/${einkauf.id}/move`, { supervisorId: jonas.id })).status,
    ).toBe(403);
    expect((await post(cookie, '/api/org-units', { name: 'Schatten' })).status).toBe(403);
  });
});

describe('tenant isolation', () => {
  it('shows and changes the actors and org units of the own tenant only', async () => {
    const a = await company();
    const b = await signUp(app);
    const unitA = await post<OrgUnitView>(a.firm.cookie, '/api/org-units', { name: 'Lager' });

    const viewB = await chart(b.cookie, '?depth=10');
    expect(viewB.root?.id).toBe(b.session.actor.id);
    expect(viewB.root?.childCount).toBe(0);
    expect(viewB.units).toEqual([]);
    expect((await get(b.cookie, `/api/org-chart?root=${a.jonas.id}`)).status).toBe(404);

    const move = await post(b.cookie, `/api/actors/${a.einkauf.id}/move`, {
      supervisorId: b.session.actor.id,
    });
    expect(move.body).toEqual({ error: 'validation_failed', fields: { actorId: 'not_found' } });
    const deactivate = await post(b.cookie, `/api/actors/${a.einkauf.id}/deactivate`);
    expect(deactivate.body).toEqual({
      error: 'validation_failed',
      fields: { actorId: 'not_found' },
    });
    const foreignBoss = await post(
      b.cookie,
      '/api/actors',
      agent('Spion', { supervisorId: a.top }),
    );
    expect(foreignBoss.body).toEqual({
      error: 'validation_failed',
      fields: { supervisorId: 'not_found' },
    });
    const foreignUnit = await post(
      b.cookie,
      '/api/actors',
      agent('Spion', { orgUnitId: unitA.body.id }),
    );
    expect(foreignUnit.body).toEqual({
      error: 'validation_failed',
      fields: { orgUnitId: 'not_found' },
    });
    const foreignParent = await post(b.cookie, '/api/org-units', {
      name: 'Filiale',
      parentId: unitA.body.id,
    });
    expect(foreignParent.body).toEqual({
      error: 'validation_failed',
      fields: { parentId: 'not_found' },
    });

    const viewA = await chart(a.firm.cookie, '?depth=10');
    expect(find(viewA.root, a.einkauf.id)?.status).toBe('active');
  });
});
