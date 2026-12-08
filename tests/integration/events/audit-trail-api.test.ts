import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type EventDetailView, type EventPage } from '@industryfour/core';
import { allowAll } from '../../../apps/server/src/actions/catalog.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { connectDatabase, type DatabaseHandle } from '../../../apps/server/src/db/database.ts';
import {
  createTestApp,
  sessionCookieOf,
  signUp,
  TEST_PASSWORD,
  type SignedUp,
} from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';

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

async function get<T>(cookie: string, url: string): Promise<{ status: number; body: T }> {
  const response = await app.inject({ method: 'GET', url, headers: { cookie } });
  return { status: response.statusCode, body: response.json<T>() };
}

/**
 * A tenant with a known history (times from the manual clock):
 *   08:00 tenant.created, actor.created (master)
 *   09:00 actor.login_failed (system)
 *   10:00 actor.logged_in (master)
 *   11:00 actor.created (Jonas, by master)
 */
async function tenantWithHistory(): Promise<SignedUp & { jonasId: string }> {
  clock.set('2026-12-08T08:00:00.000Z');
  const signedUp = await signUp(app);
  clock.set('2026-12-08T09:00:00.000Z');
  await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email: signedUp.email, password: 'falsches-passwort-1' },
  });
  clock.set('2026-12-08T10:00:00.000Z');
  await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email: signedUp.email, password: TEST_PASSWORD },
  });
  clock.set('2026-12-08T11:00:00.000Z');
  const catalog = buildActionCatalog({ clock, authorize: allowAll });
  const outcome = await catalog.run(
    database.db,
    signedUp.session.tenant.id,
    { actor: { kind: 'human', id: signedUp.session.actor.id } },
    'actor.create',
    {
      displayName: 'Jonas Krüger',
      loginName: 'jonas',
      roleTitle: 'Meister',
      password: TEST_PASSWORD,
    },
  );
  if (outcome.status !== 'done') throw new Error('actor.create failed');
  return { ...signedUp, jonasId: (outcome.result as { actorId: string }).actorId };
}

function names(page: EventPage): string[] {
  return page.items.map((item) => item.name);
}

describe('GET /api/events', () => {
  it('lists the events of the tenant newest first, with names of originator and subject', async () => {
    const { cookie, session, jonasId } = await tenantWithHistory();
    const { status, body } = await get<EventPage>(cookie, '/api/events');
    expect(status).toBe(200);
    expect(names(body)).toEqual([
      'actor.created',
      'actor.logged_in',
      'actor.login_failed',
      'actor.created',
      'tenant.created',
    ]);
    expect(body.nextCursor).toBeNull();
    expect(body.items[0]).toMatchObject({
      seq: 5,
      occurredAt: '2026-12-08T11:00:00.000Z',
      simulatedAt: null,
      actor: { kind: 'human', id: session.actor.id, displayName: 'Petra Lang' },
      subject: { type: 'actor', id: jonasId, label: 'Jonas Krüger' },
      action: 'actor.create',
      dataClass: 'confidential',
    });
    expect(body.items[2]).toMatchObject({
      actor: { kind: 'system', id: null, displayName: null },
      action: null,
    });
    expect(body.items[4]!.subject).toEqual({
      type: 'tenant',
      id: session.tenant.id,
      label: session.tenant.name,
    });
  });

  it('filters by time range, originator, object and event name', async () => {
    const { cookie, session, jonasId } = await tenantWithHistory();
    const byTime = await get<EventPage>(
      cookie,
      '/api/events?from=2026-12-08T09:00:00.000Z&to=2026-12-08T11:00:00.000Z',
    );
    expect(names(byTime.body)).toEqual(['actor.logged_in', 'actor.login_failed']);

    const bySystem = await get<EventPage>(cookie, '/api/events?actor=system');
    expect(names(bySystem.body)).toEqual(['actor.login_failed']);
    const byMaster = await get<EventPage>(cookie, `/api/events?actor=${session.actor.id}`);
    expect(names(byMaster.body)).toEqual([
      'actor.created',
      'actor.logged_in',
      'actor.created',
      'tenant.created',
    ]);

    const byObject = await get<EventPage>(
      cookie,
      `/api/events?subjectType=actor&subjectId=${jonasId}`,
    );
    expect(names(byObject.body)).toEqual(['actor.created']);
    const byType = await get<EventPage>(cookie, '/api/events?subjectType=tenant');
    expect(names(byType.body)).toEqual(['tenant.created']);

    const byName = await get<EventPage>(cookie, '/api/events?name=actor.created');
    expect(byName.body.items.map((item) => item.subject.id)).toEqual([jonasId, session.actor.id]);

    const combined = await get<EventPage>(
      cookie,
      `/api/events?name=actor.created&from=2026-12-08T10:30:00Z&actor=${session.actor.id}`,
    );
    expect(combined.body.items.map((item) => item.subject.id)).toEqual([jonasId]);
  });

  it('pages through all events without duplicates, also when new events arrive', async () => {
    const { cookie, email } = await tenantWithHistory();
    const seen: number[] = [];
    let url = '/api/events?limit=2';
    for (let page = 0; page < 10; page++) {
      const { body } = await get<EventPage>(cookie, url);
      seen.push(...body.items.map((item) => item.seq));
      if (page === 0) {
        // A new event between two pages must not shift the following pages.
        await app.inject({
          method: 'POST',
          url: '/api/session',
          payload: { email, password: TEST_PASSWORD },
        });
      }
      if (!body.nextCursor) break;
      url = `/api/events?limit=2&cursor=${body.nextCursor}`;
    }
    expect(seen).toEqual([5, 4, 3, 2, 1]);
  });

  it('rejects invalid filters field by field', async () => {
    const { cookie } = await tenantWithHistory();
    const response = await get<{ fields: Record<string, string> }>(
      cookie,
      '/api/events?from=gestern&actor=petra&name=Tenant&limit=5000',
    );
    expect(response.status).toBe(422);
    expect(response.body.fields).toEqual({
      from: 'invalid_format',
      actor: 'invalid_format',
      name: 'invalid_format',
      limit: 'too_long',
    });
  });

  it('shows the events of tenant A neither in the list nor by id to tenant B', async () => {
    const a = await tenantWithHistory();
    const b = await signUp(app);
    const listOfA = await get<EventPage>(a.cookie, '/api/events');
    const listOfB = await get<EventPage>(b.cookie, '/api/events');
    const idsOfA = new Set(listOfA.body.items.map((item) => item.id));
    expect(listOfB.body.items.some((item) => idsOfA.has(item.id))).toBe(false);
    for (const item of listOfA.body.items) {
      const direct = await get<unknown>(b.cookie, `/api/events/${item.id}`);
      expect(direct.status).toBe(404);
    }
    const filtered = await get<EventPage>(
      b.cookie,
      `/api/events?subjectType=tenant&subjectId=${a.session.tenant.id}`,
    );
    expect(filtered.body.items).toEqual([]);
  });

  it('is only open to the master user until Task_06', async () => {
    const { session } = await tenantWithHistory();
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: `jonas@${session.tenant.mailDomain}`, password: TEST_PASSWORD },
    });
    const cookie = sessionCookieOf(login.headers['set-cookie']);
    expect((await get(cookie, '/api/events')).status).toBe(403);
    expect((await get(cookie, '/api/events/00000000-0000-4000-8000-000000000000')).status).toBe(
      403,
    );
  });
});

describe('GET /api/events/:id', () => {
  it('shows payload, details, chain values and the triggering event', async () => {
    const { cookie, session } = await tenantWithHistory();
    const list = await get<EventPage>(cookie, '/api/events?name=actor.created');
    const masterCreated = list.body.items.at(-1)!;
    const { status, body } = await get<EventDetailView>(cookie, `/api/events/${masterCreated.id}`);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      id: masterCreated.id,
      name: 'actor.created',
      payload: { action: 'tenant.create', kind: 'human', canLogIn: true },
      details: { displayName: 'Petra Lang', email: session.actor.email, roleTitle: 'CEO' },
      cause: { name: 'tenant.created', seq: 1 },
    });
    expect(body.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(body.prevHash).toBe(
      (await get<EventDetailView>(cookie, `/api/events/${body.cause!.id}`)).body.hash,
    );
  });

  it('answers 404 for an unknown or malformed id', async () => {
    const { cookie } = await tenantWithHistory();
    expect((await get(cookie, '/api/events/00000000-0000-4000-8000-000000000000')).status).toBe(
      404,
    );
    expect((await get(cookie, '/api/events/kein-ereignis')).status).toBe(404);
  });
});
