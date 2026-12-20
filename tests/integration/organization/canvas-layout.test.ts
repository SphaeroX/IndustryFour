import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type ActorView, type CanvasLayoutView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { http } from '../../support/agents.ts';
import { eventsOf } from '../../support/events.ts';

// Task_38: the shared arrangement of the canvas, changed only with the right
// `canvas.arrange` (an event with author). The own view of a person lies in the
// browser (tests/e2e/org-free-layout.spec.ts). Moving never changes the chart.

const clock = manualClock('2026-12-20T08:00:00.000Z');
let app: App;
const api = http(() => app);
beforeAll(async () => {
  app = await createTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});

async function login(email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookieOf(response.headers['set-cookie']);
}

async function company() {
  const firm = await signUp(app);
  const ceoId = firm.session.actor.id;
  const reply = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
    displayName: 'Anna Krüger',
    roleTitle: 'Sachbearbeitung',
    roleTemplate: 'employee',
    supervisorId: ceoId,
    password: TEST_PASSWORD,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  const anna = { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  const layout = async (cookie = firm.cookie) =>
    (await api.get<CanvasLayoutView>(cookie, '/api/canvas')).body;
  return { firm, ceoId, anna, layout };
}

describe('shared arrangement', () => {
  it('the CEO places a node; everybody sees it; it is an event with author', async () => {
    const c = await company();
    expect((await c.layout()).mayArrange).toBe(true);
    const key = `actor:${c.anna.actor.id}`;
    const placed = await api.post<CanvasLayoutView>(c.firm.cookie, '/api/canvas', {
      key,
      x: 640,
      y: 320,
    });
    expect(placed.status, JSON.stringify(placed.body)).toBe(200);
    expect(placed.body.shared[key]).toEqual({ x: 640, y: 320 });
    // Again to another place: the latest wins.
    await api.post(c.firm.cookie, '/api/canvas', { key, x: 800, y: 320 });
    const seen = await c.layout(c.anna.cookie);
    expect(seen.shared[key]).toEqual({ x: 800, y: 320 });
    expect(seen.mayArrange).toBe(false);

    const events = (await eventsOf(c.firm.session.tenant.id)).filter(
      (event) => event.name === 'canvas.arranged',
    );
    expect(events).toHaveLength(2);
    expect(events[0]!.actor_id).toBe(c.ceoId);
    expect(events[0]!.payload).toMatchObject({ key, x: 640, y: 320 });
  });

  it('clearing goes back to the automatic arrangement', async () => {
    const c = await company();
    await api.post(c.firm.cookie, '/api/canvas', { key: 'company', x: 80, y: 0 });
    const cleared = await api.post<CanvasLayoutView>(c.firm.cookie, '/api/canvas', {
      clear: true,
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.shared).toEqual({});
  });

  it('without the right the shared arrangement is refused', async () => {
    const c = await company();
    const refused = await api.post(c.anna.cookie, '/api/canvas', { key: 'company', x: 0, y: 0 });
    expect(refused.status).toBe(403);
    const invalid = await api.post(c.firm.cookie, '/api/canvas', { key: 'printer:1', x: 0, y: 0 });
    expect(invalid.status).toBe(422);
  });

  it('moving changes neither supervisor nor role', async () => {
    const c = await company();
    const before = (await api.get<ActorView[]>(c.firm.cookie, '/api/actors')).body.find(
      (actor) => actor.id === c.anna.actor.id,
    )!;
    await api.post(c.firm.cookie, '/api/canvas', {
      key: `actor:${c.anna.actor.id}`,
      x: 8,
      y: 8,
    });
    const after = (await api.get<ActorView[]>(c.firm.cookie, '/api/actors')).body.find(
      (actor) => actor.id === c.anna.actor.id,
    )!;
    expect(after).toEqual(before);
  });
});

describe('separation of companies', () => {
  it('positions of one company are not visible to another', async () => {
    const a = await company();
    const b = await company();
    await api.post(a.firm.cookie, '/api/canvas', { key: 'company', x: 160, y: 0 });
    const seen = await b.layout();
    expect(seen.shared).toEqual({});
  });
});
