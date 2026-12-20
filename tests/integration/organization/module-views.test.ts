import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorPermissionsView,
  type ActorView,
  type CanvasLayoutView,
  type RolesView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { http } from '../../support/agents.ts';
import { eventsOf } from '../../support/events.ts';

// Task_40: module views attached to a person are nodes of the shared
// arrangement (`view:<person>.<module>`): placed, moved and removed as events,
// several per person, each exactly one module. A view gives no right; access
// comes from the line to it (a special right of that person) only.

const clock = manualClock('2026-12-20T08:00:00.000Z');
let app: App;
const api = http(() => app);
beforeAll(async () => {
  app = await createTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});

async function company() {
  const firm = await signUp(app);
  const reply = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
    displayName: 'Anna Krüger',
    roleTitle: 'Sachbearbeitung',
    roleTemplate: 'employee',
    password: TEST_PASSWORD,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  const permissions = async () =>
    (
      await api.get<ActorPermissionsView>(
        firm.cookie,
        `/api/actors/${reply.body.actor.id}/permissions`,
      )
    ).body;
  return { firm, anna: reply.body.actor, permissions };
}

describe('module views at a person', () => {
  it('two views at one person; removing one is an event; the views give no right', async () => {
    const c = await company();
    const before = await c.permissions();
    const tasks = `view:${c.anna.id}.tasks`;
    const stock = `view:${c.anna.id}.stock`;
    for (const [key, y] of [
      [tasks, 160],
      [stock, 216],
    ] as const) {
      const placed = await api.post(c.firm.cookie, '/api/canvas', { key, x: 480, y });
      expect(placed.status, JSON.stringify(placed.body)).toBe(200);
    }
    const layout = (await api.get<CanvasLayoutView>(c.firm.cookie, '/api/canvas')).body;
    expect(Object.keys(layout.shared).sort()).toEqual([stock, tasks].sort());
    expect(await c.permissions()).toEqual(before);

    const removed = await api.post<CanvasLayoutView>(c.firm.cookie, '/api/canvas', {
      key: stock,
      remove: true,
    });
    expect(removed.status).toBe(200);
    expect(Object.keys(removed.body.shared)).toEqual([tasks]);
    const events = (await eventsOf(c.firm.session.tenant.id)).filter(
      (event) => event.name === 'canvas.arranged',
    );
    expect(events.at(-1)!.payload).toMatchObject({ key: stock, remove: true });
  });

  it('the line to a view gives a special right of exactly that person', async () => {
    const c = await company();
    await api.post(c.firm.cookie, '/api/canvas', {
      key: `view:${c.anna.id}.tasks`,
      x: 480,
      y: 160,
    });
    const reply = await api.post<RolesView>(c.firm.cookie, `/api/actors/${c.anna.id}/access`, {
      module: 'tasks',
      level: 'edit',
      scopeType: 'tenant',
      reason: 'Aufgaben der Firma pflegen',
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(200);
    expect(reply.body.specialGrants[c.anna.id]!.length).toBeGreaterThan(0);
  });

  it('a view of an unknown module is refused; views stay in their company', async () => {
    const a = await company();
    const b = await company();
    const refused = await api.post(a.firm.cookie, '/api/canvas', {
      key: `view:${a.anna.id}.Printer`,
      x: 0,
      y: 0,
    });
    expect(refused.status).toBe(422);
    await api.post(a.firm.cookie, '/api/canvas', { key: `view:${a.anna.id}.tasks`, x: 8, y: 8 });
    expect((await api.get<CanvasLayoutView>(b.firm.cookie, '/api/canvas')).body.shared).toEqual({});
  });
});
