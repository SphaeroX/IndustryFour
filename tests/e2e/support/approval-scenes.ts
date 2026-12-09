import { expect, type Page } from '@playwright/test';
import { createTenantViaApi, PASSWORD, uniqueLabel } from './tenants.ts';

// The approvals of the design comparison (Task_08), in the Lindner company of
// the design examples. Every position below the top runs through an approval;
// the founder decides. Each scene logs in the viewer and returns the app path.

const JONAS_PASSWORD = 'jonas-geheim-12345';

async function send<T>(page: Page, url: string, data: object, status: number): Promise<T> {
  const response = await page.request.post(url, { data });
  expect(response.status(), await response.text()).toBe(status);
  return (await response.json()) as T;
}

async function loginAs(page: Page, email: string, password: string) {
  await page.request.delete('/api/session');
  const login = await page.request.post('/api/session', { data: { email, password } });
  expect(login.status()).toBe(200);
}

/** Petra Lang on top, Jonas Krüger leads sales (template teamLead). */
async function lindnerSales(page: Page) {
  const petra = await createTenantViaApi(page.request, {
    tenantName: 'Schraubenwerk Lindner GmbH',
    mailDomainLabel: `lindner-s${uniqueLabel().slice(4)}`,
  });
  const unit = await send<{ id: string }>(page, '/api/org-units', { name: 'Vertrieb' }, 201);
  const jonas = (
    await send<{ actor: { id: string; email: string } }>(
      page,
      '/api/actors',
      {
        displayName: 'Jonas Krüger',
        roleTitle: 'Teamleiter Vertrieb',
        orgUnitId: unit.id,
        roleTemplate: 'teamLead',
        password: JONAS_PASSWORD,
      },
      201,
    )
  ).actor;
  return { petra, unit, jonas };
}

/** Jonas asks to fill a position for Lena Vogel; Petra opens the request. */
export async function decideAPosition(page: Page): Promise<string> {
  const { petra, unit, jonas } = await lindnerSales(page);
  await loginAs(page, jonas.email, JONAS_PASSWORD);
  const { approval } = await send<{ approval: { id: string } }>(
    page,
    '/api/actors',
    {
      displayName: 'Lena Vogel',
      roleTitle: 'Vertrieb Innendienst',
      supervisorId: jonas.id,
      orgUnitId: unit.id,
      loginName: 'lena.vogel',
      password: JONAS_PASSWORD,
    },
    202,
  );
  await loginAs(page, petra, PASSWORD);
  return `/approvals/${approval.id}`;
}

/** A company without any request: the founder sees the empty inbox. */
export async function noApprovals(page: Page): Promise<string> {
  await lindnerSales(page);
  return '/approvals';
}

/**
 * Petra grants Jonas a standing approval for consumables; Jonas places a test
 * purchase inside it; Petra sees the frame, its use and the notice.
 */
export async function standingApprovals(page: Page): Promise<string> {
  const { petra, unit, jonas } = await lindnerSales(page);
  await send(
    page,
    `/api/actors/${jonas.id}/permissions`,
    { permission: 'test_purchase.place', scopeType: 'org_unit', scopeId: unit.id },
    201,
  );
  await send(
    page,
    '/api/standing-approvals',
    {
      granteeId: jonas.id,
      purpose: 'Verbrauchsmaterial',
      counterparty: 'Stahlhandel Süd',
      currency: 'EUR',
      maxPerUseMinor: 50_000,
      maxPerPeriodMinor: 200_000,
      period: 'month',
      validUntil: '2099-06-30',
    },
    201,
  );
  await loginAs(page, jonas.email, JONAS_PASSWORD);
  await send(
    page,
    '/api/test-purchases',
    {
      amountMinor: 12_050,
      currency: 'EUR',
      counterparty: 'Stahlhandel Süd',
      purpose: 'Verbrauchsmaterial',
    },
    201,
  );
  await loginAs(page, petra, PASSWORD);
  return '/approvals/standing';
}
