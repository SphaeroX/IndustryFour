import { randomUUID } from 'node:crypto';
import type { SessionView } from '@industryfour/core';
import { buildApp, type App, type AppOptions } from '../../apps/server/src/app.ts';
import { testAppUrl } from './database.ts';

/** App against the test database; tests may pass a clock or a permission check. */
export async function createTestApp(
  options: Pick<AppOptions, 'clock' | 'authorize'> = {},
): Promise<App> {
  return buildApp({
    appDatabaseUrl: testAppUrl(),
    secureCookies: false,
    logger: false,
    ...options,
  });
}

export const TEST_PASSWORD = 'richtig-geheim-123';

/** Unique tenant input, so tests never collide and can run in any order. */
export function tenantInput(overrides: Record<string, unknown> = {}) {
  const label = `t-${randomUUID().slice(0, 8)}`;
  return {
    tenantName: `Testfirma ${label}`,
    mailDomainLabel: label,
    operatingMode: 'simulation',
    displayName: 'Petra Lang',
    loginName: 'petra.lang',
    password: TEST_PASSWORD,
    ...overrides,
  };
}

export interface SignedUp {
  cookie: string;
  session: SessionView;
  email: string;
}

/** Creates a tenant through the API and returns the session cookie of its master user. */
export async function signUp(app: App, overrides: Record<string, unknown> = {}): Promise<SignedUp> {
  const input = tenantInput(overrides);
  const response = await app.inject({ method: 'POST', url: '/api/tenants', payload: input });
  if (response.statusCode !== 201) {
    throw new Error(`signUp failed: ${response.statusCode} ${response.body}`);
  }
  return {
    cookie: sessionCookieOf(response.headers['set-cookie']),
    session: response.json<SessionView>(),
    email: `${input.loginName}@${input.mailDomainLabel}.sim`,
  };
}

export function sessionCookieOf(header: string | string[] | undefined): string {
  const cookies = Array.isArray(header) ? header : header ? [header] : [];
  const session = cookies.find((cookie) => cookie.startsWith('i4_session='));
  if (!session) throw new Error('No session cookie set');
  return session.split(';')[0]!;
}
