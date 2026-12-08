import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const PASSWORD = 'richtig-geheim-123';

export function uniqueLabel(): string {
  return `e2e-${randomUUID().slice(0, 8)}`;
}

/** Creates a tenant through the API (not through the UI) and returns the login address. */
export async function createTenantViaApi(
  request: APIRequestContext,
  overrides: Record<string, string> = {},
): Promise<string> {
  const input = {
    tenantName: 'Testfirma',
    mailDomainLabel: uniqueLabel(),
    operatingMode: 'simulation',
    displayName: 'Petra Lang',
    loginName: 'petra.lang',
    password: PASSWORD,
    ...overrides,
  };
  const response = await request.post('/api/tenants', { data: input });
  expect([201, 422]).toContain(response.status());
  return `${input.loginName}@${input.mailDomainLabel}.sim`;
}

/**
 * The tenant of the design examples. All screenshot tests share it; whoever
 * comes first creates it (the database is fresh for every run).
 */
export async function loginAsLindner(page: Page): Promise<void> {
  const email = await createTenantViaApi(page.request, {
    tenantName: 'Schraubenwerk Lindner GmbH',
    mailDomainLabel: 'lindner-schrauben',
  });
  const response = await page.request.post('/api/session', {
    data: { email, password: PASSWORD },
  });
  expect(response.status()).toBe(200);
}

export async function loginThroughUi(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('E-Mail-Adresse').fill(email);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden' }).click();
}
