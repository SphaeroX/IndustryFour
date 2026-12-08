import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../../apps/server/src/app.ts';
import { withAppConnection } from '../../support/database.ts';
import {
  createTestApp,
  sessionCookieOf,
  signUp,
  tenantInput,
  TEST_PASSWORD,
} from '../../support/app.ts';

let app: App;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});

describe('POST /api/tenants', () => {
  it('creates the tenant and its master user, who is logged in right away', async () => {
    const input = tenantInput({ tenantName: 'Schraubenwerk Lindner GmbH' });
    const response = await app.inject({ method: 'POST', url: '/api/tenants', payload: input });

    expect(response.statusCode).toBe(201);
    const body = response.json();
    expect(body.tenant).toMatchObject({
      name: 'Schraubenwerk Lindner GmbH',
      mailDomain: `${input.mailDomainLabel}.sim`,
      operatingMode: 'simulation',
    });
    expect(body.actor).toMatchObject({
      kind: 'human',
      displayName: 'Petra Lang',
      email: `petra.lang@${input.mailDomainLabel}.sim`,
      roleTitle: 'CEO',
    });
    expect(body.tenant.founder).toEqual({ id: body.actor.id, displayName: 'Petra Lang' });

    const cookie = sessionCookieOf(response.headers['set-cookie']);
    const session = await app.inject({ method: 'GET', url: '/api/session', headers: { cookie } });
    expect(session.statusCode).toBe(200);
    expect(session.json().actor.id).toBe(body.actor.id);
  });

  it('lets the master user log in afterwards with e-mail address and password', async () => {
    const { email, session } = await signUp(app);
    const login = await app.inject({
      method: 'POST',
      url: '/api/session',
      payload: { email: email.toUpperCase(), password: TEST_PASSWORD },
    });
    expect(login.statusCode).toBe(200);
    expect(login.json().actor.id).toBe(session.actor.id);
    expect(login.json().tenant.id).toBe(session.tenant.id);
  });

  it('rejects invalid input field by field without creating anything', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/tenants',
      payload: tenantInput({ mailDomainLabel: 'lindner schrauben', password: 'kurz' }),
    });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({
      error: 'validation_failed',
      fields: { mailDomainLabel: 'invalid_format', password: 'too_short' },
    });
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('does not allow choosing the live operating mode', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/tenants',
      payload: tenantInput({ operatingMode: 'live' }),
    });
    expect(response.statusCode).toBe(422);
    expect(response.json().fields).toEqual({ operatingMode: 'not_selectable' });
  });

  it('rejects a mail domain that another tenant already uses', async () => {
    const first = tenantInput();
    await signUp(app, first);
    const response = await app.inject({
      method: 'POST',
      url: '/api/tenants',
      payload: tenantInput({ mailDomainLabel: first.mailDomainLabel }),
    });
    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({
      error: 'validation_failed',
      fields: { mailDomainLabel: 'taken' },
    });
  });

  it('stores the password only as an Argon2id hash', async () => {
    const { session } = await signUp(app);
    const hash = await withAppConnection(async (client) => {
      await client.query('begin');
      await client.query("select set_config('app.tenant_id', $1, true)", [session.tenant.id]);
      const result = await client.query<{ password_hash: string }>(
        'select password_hash from credentials where actor_id = $1',
        [session.actor.id],
      );
      await client.query('commit');
      return result.rows[0]?.password_hash;
    });
    expect(hash).toMatch(/^\$argon2id\$/);
    expect(hash).not.toContain(TEST_PASSWORD);
  });
});

describe('operating mode', () => {
  it('cannot be changed after the tenant was created', async () => {
    const { session } = await signUp(app);
    const attempt = withAppConnection(async (client) => {
      await client.query('begin');
      await client.query("select set_config('app.tenant_id', $1, true)", [session.tenant.id]);
      try {
        await client.query("update tenants set operating_mode = 'live' where id = $1", [
          session.tenant.id,
        ]);
      } finally {
        await client.query('rollback');
      }
    });
    await expect(attempt).rejects.toThrow(/operating_mode of a tenant cannot be changed/);
  });

  it('cannot be changed through the API either', async () => {
    const { cookie } = await signUp(app);
    for (const method of ['PATCH', 'PUT'] as const) {
      const response = await app.inject({
        method,
        url: '/api/tenant',
        headers: { cookie },
        payload: { operatingMode: 'live' },
      });
      expect(response.statusCode).toBe(404);
    }
    const tenant = await app.inject({ method: 'GET', url: '/api/tenant', headers: { cookie } });
    expect(tenant.json().operatingMode).toBe('simulation');
  });
});
