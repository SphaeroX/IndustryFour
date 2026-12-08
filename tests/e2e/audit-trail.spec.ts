import { expect, test } from '@playwright/test';
import { createTenantViaApi, PASSWORD } from './support/tenants.ts';

// Audit trail (Task_04): list with filters, details, paging. The tenant is
// created through the API; the sign-up response logs the founder in.

test('shows the history of a company, filters it and opens the details of an event', async ({
  page,
}) => {
  const email = await createTenantViaApi(page.request, { tenantName: 'Prüfpfad Probe GmbH' });
  const wrong = await page.request.post('/api/session', {
    data: { email, password: 'falsches-passwort-1' },
  });
  expect(wrong.status()).toBe(401);

  await page.goto('/');
  await page.getByRole('link', { name: 'Prüfpfad' }).click();
  await expect(page).toHaveURL(/\/audit-trail$/);
  await expect(page.getByRole('heading', { name: 'Prüfpfad', level: 1 })).toBeVisible();

  const entries = page.locator('.audit-list .event');
  await expect(entries).toHaveCount(3);
  await expect(entries.nth(0)).toContainText(
    'System SYSTEM hat eine fehlgeschlagene Anmeldung für Petra Lang erfasst',
  );
  await expect(entries.nth(1)).toContainText('Petra Lang hat den eigenen Zugang angelegt');
  await expect(entries.nth(2)).toContainText('Petra Lang hat die Firma angelegt');
  await expect(page.getByText('Anfang des Protokolls')).toBeVisible();

  await page
    .getByLabel('Ereignis', { exact: true })
    .selectOption({ label: 'Anmeldung fehlgeschlagen' });
  await expect(entries).toHaveCount(1);
  await expect(page).toHaveURL(/name=actor\.login_failed/);
  await page.getByLabel('Urheber').selectOption({ label: 'Petra Lang' });
  await expect(page.getByText('Keine Ereignisse für diese Filter')).toBeVisible();
  await page.getByRole('button', { name: 'Filter zurücksetzen' }).first().click();
  await expect(entries).toHaveCount(3);

  await entries.nth(1).click();
  const detail = page.locator('.audit-detail');
  await expect(
    detail.getByRole('heading', { name: 'Petra Lang hat den eigenen Zugang angelegt' }),
  ).toBeVisible();
  await expect(detail).toContainText('actor.created');
  await expect(detail).toContainText('Vertraulich');
  await expect(detail.locator('.hash')).toHaveCount(2);
  await expect(detail.locator('.hash').nth(1)).toHaveText(/^[0-9a-f]{64}$/);
  await expect(detail).not.toContainText(PASSWORD);

  await detail.getByRole('link', { name: /Nr\. 1 · Petra Lang hat die Firma angelegt/ }).click();
  await expect(
    detail.getByRole('heading', { name: 'Petra Lang hat die Firma angelegt' }),
  ).toBeVisible();
  await expect(detail).toContainText('tenant.created');

  await detail.getByRole('button', { name: 'Nur dieses Objekt' }).click();
  await expect(entries).toHaveCount(1);
  await expect(page.getByLabel('Objekt')).toHaveValue(/^only:/);
});

test('loads older events page by page without repeating one', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  for (let i = 0; i < 50; i++) {
    await page.request.post('/api/session', { data: { email, password: 'falsches-passwort-1' } });
  }
  await page.goto('/audit-trail');
  const entries = page.locator('.audit-list .event');
  await expect(entries).toHaveCount(50);
  await page.getByRole('button', { name: 'Weitere laden' }).click();
  await expect(entries).toHaveCount(52);
  await expect(page.getByRole('button', { name: 'Weitere laden' })).toHaveCount(0);
  const numbers = await page.locator('.audit-list .event-meta span:last-child').allTextContents();
  expect(new Set(numbers).size).toBe(52);
});
