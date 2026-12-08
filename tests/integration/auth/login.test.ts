import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';

let app: App;
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});

async function login(email: string, password: string) {
  return app.inject({ method: 'POST', url: '/api/session', payload: { email, password } });
}

describe('POST /api/session', () => {
  it('rejects a wrong password and an unknown address with the same answer', async () => {
    const { email } = await signUp(app);
    const wrongPassword = await login(email, 'falsches-passwort-1');
    const unknownAddress = await login(`niemand@unbekannt-${Date.now()}.sim`, TEST_PASSWORD);

    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownAddress.statusCode).toBe(401);
    expect(wrongPassword.json()).toEqual({ error: 'invalid_credentials' });
    expect(unknownAddress.body).toBe(wrongPassword.body);
    expect(wrongPassword.headers['set-cookie']).toBeUndefined();
    expect(unknownAddress.headers['set-cookie']).toBeUndefined();
  });

  it('answers missing fields with a validation error', async () => {
    const response = await login('', '');
    expect(response.statusCode).toBe(422);
    expect(response.json()).toEqual({
      error: 'validation_failed',
      fields: { email: 'required', password: 'required' },
    });
  });

  it('sets an http-only session cookie on success', async () => {
    const { email } = await signUp(app);
    const response = await login(email, TEST_PASSWORD);
    expect(response.statusCode).toBe(200);
    const header = String(response.headers['set-cookie']);
    expect(header).toMatch(/^i4_session=[A-Za-z0-9_-]{43};/);
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/SameSite=Lax/);
    expect(header).toMatch(/Path=\//);
  });
});

describe('DELETE /api/session', () => {
  it('logs out: the old session cookie no longer works', async () => {
    const { cookie } = await signUp(app);
    const logout = await app.inject({ method: 'DELETE', url: '/api/session', headers: { cookie } });
    expect(logout.statusCode).toBe(204);
    expect(String(logout.headers['set-cookie'])).toMatch(/^i4_session=;/);

    const after = await app.inject({ method: 'GET', url: '/api/session', headers: { cookie } });
    expect(after.statusCode).toBe(401);
  });

  it('keeps other sessions of the same user alive', async () => {
    const { cookie, email } = await signUp(app);
    const second = sessionCookieOf((await login(email, TEST_PASSWORD)).headers['set-cookie']);
    await app.inject({ method: 'DELETE', url: '/api/session', headers: { cookie } });
    const stillThere = await app.inject({
      method: 'GET',
      url: '/api/session',
      headers: { cookie: second },
    });
    expect(stillThere.statusCode).toBe(200);
  });
});
