import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, s } from '@industryfour/core';
import {
  allowAll,
  createActionCatalog,
  defineAction,
} from '../../../apps/server/src/actions/catalog.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { findAccessGaps } from '../../../apps/server/src/permissions/route-access.ts';
import { createTestApp, signUp } from '../../support/app.ts';

// Gap test (Task_06): every interface names the permission it checks. A new
// route or action without one fails here, and is refused at runtime.

const clock = manualClock('2026-12-08T08:00:00.000Z');
let app: App;
beforeAll(async () => {
  app = await createTestApp({ clock });
  // A route somebody forgot to declare: protected, but without `access`.
  app.get('/api/forgotten', async () => ({ secret: true }));
});
afterAll(async () => {
  await app.close();
});

const actions = () => buildActionCatalog({ clock, authorize: allowAll }).describe();
const realRoutes = () => app.routeCatalog.filter((route) => route.url !== '/api/forgotten');

describe('access gaps', () => {
  it('finds no route and no action without a permission check', () => {
    expect(realRoutes().length).toBeGreaterThan(10);
    expect(findAccessGaps(realRoutes(), actions())).toEqual([]);
  });

  it('names every action of the catalog with a known permission', () => {
    for (const action of actions()) {
      expect(action.permission, action.name).toMatch(/^[a-z_]+\.[a-z_]+$/);
    }
  });

  it('flags a route without a declaration and refuses it at runtime', async () => {
    const forgotten = app.routeCatalog.filter((route) => route.url === '/api/forgotten');
    expect(findAccessGaps(forgotten, actions())).toEqual([
      'GET /api/forgotten: no access declared',
    ]);
    const master = await signUp(app);
    const reply = await app.inject({
      method: 'GET',
      url: '/api/forgotten',
      headers: { cookie: master.cookie },
    });
    expect(reply.statusCode).toBe(403);
    expect(reply.json()).toEqual({ error: 'forbidden' });
  });

  it('flags routes naming an unknown permission or action', () => {
    const routes = [
      { method: 'GET', url: '/a', public: false, access: { permission: 'machine.fly' } },
      { method: 'POST', url: '/b', public: false, access: { action: 'actor.teleport' } },
    ];
    expect(findAccessGaps(routes, actions())).toEqual([
      'GET /a: unknown permission machine.fly',
      'POST /b: unknown action actor.teleport',
    ]);
  });

  it('flags an action without a permission, and the catalog refuses to register it', () => {
    expect(findAccessGaps([], [{ name: 'actor.dance', permission: '' }])).toEqual([
      'action actor.dance: no known permission (none)',
    ]);
    const catalog = createActionCatalog({ clock, authorize: allowAll });
    const unchecked = defineAction({
      name: 'actor.dance',
      description: 'Lets an actor dance.',
      permission: '',
      events: [],
      effect: 'internal',
      external: false,
      approval: 'none',
      input: s.object({}),
      handler: async () => ({ result: null, events: [] }),
    } as never);
    expect(() => catalog.register(unchecked)).toThrow(/permission/);
  });
});
