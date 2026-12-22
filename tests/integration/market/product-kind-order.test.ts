import { afterAll, beforeAll, expect, it } from 'vitest';
import { manualClock, type MachinesPageView, type VenturesPageView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, tenantInput } from '../../support/app.ts';

// The forms take the first product kind as their choice. Without an order of
// its own the database decided which one that was, sometimes one that is not
// launched and has no bill of materials.

let app: App;
const before = process.env.PGOPTIONS;

beforeAll(async () => {
  // The way PostgreSQL reads the table once its statistics favour the index:
  // by key, so the stainless screws (not launched) come first.
  process.env.PGOPTIONS = `${before ?? ''} -c enable_seqscan=off -c enable_bitmapscan=off`.trim();
  app = await createTestApp({ clock: manualClock('2026-12-17T08:00:00.000Z') });
});
afterAll(async () => {
  await app.close();
  if (before === undefined) delete process.env.PGOPTIONS;
  else process.env.PGOPTIONS = before;
});

it('lists the launched product kinds first, however the database reads the table', async () => {
  const created = await app.inject({
    method: 'POST',
    url: '/api/tenants',
    payload: { ...tenantInput(), scenario: 'schraubenhersteller' },
  });
  expect(created.statusCode, created.body).toBe(201);
  const cookie = sessionCookieOf(created.headers['set-cookie']);
  const tenantId = created.json<{ tenant: { id: string } }>().tenant.id;
  expect((await app.simulation.step(tenantId)).status).toBe('stepped');

  const kindsOf = async <T extends MachinesPageView | VenturesPageView>(url: string) =>
    (await app.inject({ method: 'GET', url, headers: { cookie } }))
      .json<T>()
      .productKinds.map((kind) => kind.key);
  const expected = ['normschrauben', 'zeichnungsteile', 'edelstahlschrauben'];
  expect(await kindsOf<MachinesPageView>('/api/machines')).toEqual(expected);
  expect(await kindsOf<VenturesPageView>('/api/ventures')).toEqual(expected);
});
