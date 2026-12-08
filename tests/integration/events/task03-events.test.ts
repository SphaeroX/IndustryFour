import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock } from '@industryfour/core';
import { allowAll } from '../../../apps/server/src/actions/catalog.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import {
  createTestApp,
  sessionCookieOf,
  signUp,
  tenantInput,
  TEST_PASSWORD,
} from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, type EventRow } from '../../support/events.ts';

const clock = manualClock('2026-12-08T08:02:00.000Z');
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

async function login(email: string, password: string) {
  return app.inject({ method: 'POST', url: '/api/session', payload: { email, password } });
}

/** Everything of an event row that goes into the hash: all columns but the details. */
function hashedColumns(row: EventRow): string {
  return JSON.stringify({ ...row, details: undefined });
}

describe('events of the Task_03 operations', () => {
  it('signing up records tenant.created and actor.created, nothing else', async () => {
    const { session } = await signUp(app);
    const rows = await eventsOf(session.tenant.id);
    expect(rows.map((row) => row.name)).toEqual(['tenant.created', 'actor.created']);
    const [tenantCreated, actorCreated] = rows;
    expect(tenantCreated).toMatchObject({
      actor_kind: 'human',
      actor_id: session.actor.id,
      subject_type: 'tenant',
      subject_id: session.tenant.id,
      caused_by: null,
      payload: {
        action: 'tenant.create',
        operatingMode: 'simulation',
        masterActorId: session.actor.id,
      },
    });
    expect(actorCreated).toMatchObject({
      actor_kind: 'human',
      actor_id: session.actor.id,
      subject_type: 'actor',
      subject_id: session.actor.id,
      caused_by: tenantCreated!.id,
      payload: { action: 'tenant.create', kind: 'human' },
      details: { displayName: 'Petra Lang', email: session.actor.email, roleTitle: 'CEO' },
    });
    expect(tenantCreated!.occurred_at.toISOString()).toBe(clock.now().toISOString());
  });

  it('the start page shows who created the tenant, taken from the event', async () => {
    const { session } = await signUp(app);
    expect(session.tenant.founder).toEqual({ id: session.actor.id, displayName: 'Petra Lang' });
    expect(session.tenant.createdAt).toBe(clock.now().toISOString());
  });

  it('a failed signup leaves no event and no tenant', async () => {
    const taken = tenantInput();
    await signUp(app, taken);
    const response = await app.inject({
      method: 'POST',
      url: '/api/tenants',
      payload: tenantInput({ mailDomainLabel: taken.mailDomainLabel }),
    });
    expect(response.statusCode).toBe(422);
    // The second tenant was rolled back: one tenant with this domain, two events in total.
    const tenantId = (await login(`petra.lang@${taken.mailDomainLabel}.sim`, TEST_PASSWORD)).json()
      .tenant.id as string;
    expect((await eventsOf(tenantId)).map((row) => row.name)).toEqual([
      'tenant.created',
      'actor.created',
      'actor.logged_in',
    ]);
  });

  it('logging in records actor.logged_in without password or session', async () => {
    const { email, session } = await signUp(app);
    const response = await login(email, TEST_PASSWORD);
    const token = sessionCookieOf(response.headers['set-cookie']).split('=')[1]!;
    const rows = await eventsOf(session.tenant.id);
    const loggedIn = rows.filter((row) => row.name === 'actor.logged_in');
    expect(loggedIn).toHaveLength(1);
    expect(loggedIn[0]).toMatchObject({
      actor_kind: 'human',
      actor_id: session.actor.id,
      subject_type: 'actor',
      subject_id: session.actor.id,
    });
    const everything = JSON.stringify(rows);
    expect(everything).not.toContain(TEST_PASSWORD);
    expect(everything).not.toContain(token);
    expect(everything).not.toMatch(/password|session|token/i);
  });

  it('a wrong password records actor.login_failed by the system, without the password', async () => {
    const { email, session } = await signUp(app);
    await login(email, 'falsches-passwort-1');
    const rows = await eventsOf(session.tenant.id);
    const failed = rows.filter((row) => row.name === 'actor.login_failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({
      actor_kind: 'system',
      actor_id: null,
      subject_type: 'actor',
      subject_id: session.actor.id,
      payload: { reason: 'wrong_password' },
    });
    expect(JSON.stringify(rows)).not.toContain('falsches-passwort-1');
  });

  it('logging out records actor.logged_out', async () => {
    const { cookie, session } = await signUp(app);
    await app.inject({ method: 'DELETE', url: '/api/session', headers: { cookie } });
    const rows = await eventsOf(session.tenant.id);
    expect(rows.filter((row) => row.name === 'actor.logged_out')).toHaveLength(1);
  });

  it('the action actor.create creates a further human who can log in', async () => {
    const { session } = await signUp(app);
    const catalog = buildActionCatalog({ clock, authorize: allowAll });
    const outcome = await catalog.run(
      database.db,
      session.tenant.id,
      { actor: { kind: 'human', id: session.actor.id } },
      'actor.create',
      {
        displayName: 'Jonas Krüger',
        loginName: 'jonas.krueger',
        roleTitle: 'Instandhalter',
        password: TEST_PASSWORD,
      },
    );
    expect(outcome.status).toBe('done');
    const domain = session.tenant.mailDomain;
    const response = await login(`jonas.krueger@${domain}`, TEST_PASSWORD);
    expect(response.statusCode).toBe(200);
    const created = (await eventsOf(session.tenant.id)).find(
      (row) => row.name === 'actor.created' && row.subject_id !== session.actor.id,
    );
    expect(created).toMatchObject({
      actor_id: session.actor.id,
      payload: { action: 'actor.create', kind: 'human' },
      details: { displayName: 'Jonas Krüger', email: `jonas.krueger@${domain}` },
    });
  });

  it('keeps names and e-mail addresses out of the hashed part of every event', async () => {
    const input = tenantInput({
      tenantName: 'Schraubenwerk Lindner GmbH',
      displayName: 'Petra Lang',
    });
    const { session, email } = await signUp(app, input);
    await login(email, TEST_PASSWORD);
    await login(email, 'falsches-passwort-1');
    const rows = await eventsOf(session.tenant.id);
    expect(rows.length).toBeGreaterThanOrEqual(4);
    for (const row of rows) {
      const hashed = hashedColumns(row);
      for (const personal of ['Petra', 'Lang', 'Lindner', email, '@', input.loginName]) {
        expect(hashed, `${row.name} contains ${personal}`).not.toContain(personal);
      }
    }
  });
});
