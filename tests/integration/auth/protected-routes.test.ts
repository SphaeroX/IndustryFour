import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp } from '../../support/app.ts';

let app: App;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});

const PUBLIC_ROUTES = ['GET /api/health', 'POST /api/session', 'POST /api/tenants'];

describe('protected routes', () => {
  it('declares exactly the expected routes as public', () => {
    const declared = app.routeCatalog
      .filter((route) => route.public)
      .map((route) => `${route.method} ${route.url}`)
      .sort();
    expect(declared).toEqual([...PUBLIC_ROUTES].sort());
  });

  it('rejects every other route without a session, also with a forged cookie', async () => {
    const protectedRoutes = app.routeCatalog.filter((route) => !route.public);
    expect(protectedRoutes.length).toBeGreaterThan(3);
    for (const route of protectedRoutes) {
      const url = route.url.replace(/:[A-Za-z]+/g, '00000000-0000-4000-8000-000000000000');
      for (const cookie of [undefined, 'i4_session=forged-token-value']) {
        const response = await app.inject({
          method: route.method,
          url,
          headers: cookie ? { cookie } : {},
          payload: route.method === 'GET' || route.method === 'DELETE' ? undefined : {},
        });
        expect(response.statusCode, `${route.method} ${route.url}`).toBe(401);
        expect(response.json()).toEqual({ error: 'unauthenticated' });
      }
    }
  });
});
