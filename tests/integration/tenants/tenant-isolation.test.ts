import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';
import { withAppConnection } from '../../support/database.ts';

let app: App;
let firmA: SignedUp;
let firmB: SignedUp;

beforeAll(async () => {
  app = await createTestApp();
  firmA = await signUp(app, { tenantName: 'Firma A' });
  firmB = await signUp(app, { tenantName: 'Firma B' });
});
afterAll(async () => {
  await app.close();
});

describe('tenant isolation through the API', () => {
  it('lists only the actors of the own tenant', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/actors',
      headers: { cookie: firmA.cookie },
    });
    expect(response.statusCode).toBe(200);
    const ids = response.json<{ id: string }[]>().map((actor) => actor.id);
    expect(ids).toEqual([firmA.session.actor.id]);
  });

  it('does not reveal an actor of another tenant by its id', async () => {
    const own = await app.inject({
      method: 'GET',
      url: `/api/actors/${firmA.session.actor.id}`,
      headers: { cookie: firmA.cookie },
    });
    expect(own.statusCode).toBe(200);

    const foreign = await app.inject({
      method: 'GET',
      url: `/api/actors/${firmB.session.actor.id}`,
      headers: { cookie: firmA.cookie },
    });
    const missing = await app.inject({
      method: 'GET',
      url: '/api/actors/00000000-0000-4000-8000-000000000000',
      headers: { cookie: firmA.cookie },
    });
    expect(foreign.statusCode).toBe(404);
    expect(foreign.body).toBe(missing.body);
  });

  it('answers a malformed id like an unknown one', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/actors/not-a-uuid',
      headers: { cookie: firmA.cookie },
    });
    expect(response.statusCode).toBe(404);
  });

  it('shows each tenant only its own tenant data', async () => {
    const a = await app.inject({
      method: 'GET',
      url: '/api/tenant',
      headers: { cookie: firmA.cookie },
    });
    const b = await app.inject({
      method: 'GET',
      url: '/api/tenant',
      headers: { cookie: firmB.cookie },
    });
    expect(a.json().name).toBe('Firma A');
    expect(b.json().name).toBe('Firma B');
  });
});

describe('row level security in the database (second line of defence)', () => {
  async function inTenant<T>(tenantId: string | null, sql: string, params: unknown[] = []) {
    return withAppConnection(async (client) => {
      await client.query('begin');
      try {
        if (tenantId) {
          await client.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
        }
        return (await client.query<T & object>(sql, params)).rows;
      } finally {
        await client.query('rollback');
      }
    });
  }

  it('returns no rows of another tenant even when a query forgets the filter', async () => {
    const tenantA = firmA.session.tenant.id;
    for (const table of ['tenants', 'actors', 'credentials', 'sessions']) {
      const rows = await inTenant<{ tenant: string }>(
        tenantA,
        table === 'tenants'
          ? 'select id as tenant from tenants'
          : `select tenant_id as tenant from ${table}`,
      );
      expect(rows.length, table).toBeGreaterThan(0);
      expect(
        rows.every((row) => row.tenant === tenantA),
        table,
      ).toBe(true);
    }
    const byId = await inTenant(tenantA, 'select id from actors where id = $1', [
      firmB.session.actor.id,
    ]);
    expect(byId).toEqual([]);
  });

  it('returns nothing at all when no tenant is set', async () => {
    for (const table of ['tenants', 'actors', 'credentials', 'sessions']) {
      expect(await inTenant(null, `select * from ${table}`), table).toEqual([]);
    }
  });

  it('refuses to write a row into another tenant', async () => {
    const attempt = inTenant(
      firmA.session.tenant.id,
      `insert into actors (id, tenant_id, kind, display_name, email, role_title)
       values (gen_random_uuid(), $1, 'human', 'Eindringling', $2, 'CEO')`,
      [firmB.session.tenant.id, `x-${Date.now()}@b.sim`],
    );
    await expect(attempt).rejects.toThrow(/row-level security/);
  });

  it('uses a database role that cannot bypass row level security', async () => {
    const rows = await inTenant<{ rolsuper: boolean; rolbypassrls: boolean }>(
      null,
      'select rolsuper, rolbypassrls from pg_roles where rolname = current_user',
    );
    expect(rows).toEqual([{ rolsuper: false, rolbypassrls: false }]);
  });
});
