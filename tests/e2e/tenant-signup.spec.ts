import { expect, test } from '@playwright/test';
import { createTenantViaApi, loginThroughUi, PASSWORD, uniqueLabel } from './support/tenants.ts';

test('creates a company, logs out and logs in again as master user', async ({ page }) => {
  const label = uniqueLabel();
  await page.goto('/signup');
  await expect(page.getByRole('heading', { name: 'Firma anlegen' })).toBeVisible();

  await page.getByLabel('Name der Firma').fill('Schraubenwerk Probe GmbH');
  await page.getByLabel('Interne Mail-Domain').fill(label);
  await expect(page.getByLabel('Betriebsart')).toHaveValue('simulation');
  await expect(page.getByRole('option', { name: /Echtbetrieb/ })).toBeDisabled();
  await page.getByLabel('Dein Name').fill('Petra Lang');
  await page.getByLabel('Deine Anmeldung').fill('petra.lang');
  await expect(page.getByText(`@${label}.sim`)).toBeVisible();
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Firma anlegen' }).click();

  // Task_42: the start page is the org chart; the company node carries the name.
  const welcome = page.locator('.org-company').filter({ hasText: 'Schraubenwerk Probe GmbH' });
  await expect(welcome).toBeVisible();
  await expect(page).toHaveURL(/\/organization$/);

  await page.getByRole('button', { name: 'Konto von Petra Lang' }).click();
  await expect(page.getByText(`petra.lang@${label}.sim`)).toBeVisible();
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.reload();
  await expect(page).toHaveURL(/\/login$/);
  await loginThroughUi(page, `petra.lang@${label}.sim`, PASSWORD);
  await expect(welcome).toBeVisible();
});

test('rejects a wrong password and an unknown address with the same message', async ({
  page,
  request,
}) => {
  const email = await createTenantViaApi(request);
  await page.goto('/login');

  await loginThroughUi(page, email, 'falsches-passwort-1');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Anmeldung fehlgeschlagen');
  const wrongPasswordText = await alert.textContent();

  await loginThroughUi(page, `niemand@${uniqueLabel()}.sim`, PASSWORD);
  await expect(alert).toHaveText(wrongPasswordText ?? '');
  await expect(page).toHaveURL(/\/login$/);
});

test('marks invalid fields when creating a company', async ({ page }) => {
  await page.goto('/signup');
  await page.getByLabel('Name der Firma').fill('Schraubenwerk Lindner GmbH');
  await page.getByLabel('Interne Mail-Domain').fill('lindner schrauben');
  await page.getByLabel('Dein Name').fill('Petra Lang');
  await page.getByLabel('Deine Anmeldung').fill('petra.lang');
  await page.getByLabel('Passwort').fill('kurz');
  await page.getByRole('button', { name: 'Firma anlegen' }).click();

  await expect(page.getByRole('alert')).toContainText('Firma nicht angelegt');
  await expect(page.getByLabel('Interne Mail-Domain')).toHaveAttribute('aria-invalid', 'true');
  await expect(
    page.getByText('Nur Kleinbuchstaben, Ziffern und Bindestrich, keine Leerzeichen.'),
  ).toBeVisible();
  await expect(page.getByText('Mindestens 12 Zeichen.')).toBeVisible();
});

test('reports a mail domain that is already taken', async ({ page, request }) => {
  const label = uniqueLabel();
  await createTenantViaApi(request, { mailDomainLabel: label });
  await page.goto('/signup');
  await page.getByLabel('Name der Firma').fill('Zweite Firma');
  await page.getByLabel('Interne Mail-Domain').fill(label);
  await page.getByLabel('Dein Name').fill('Max Muster');
  await page.getByLabel('Deine Anmeldung').fill('max');
  await page.getByLabel('Passwort').fill(PASSWORD);
  await page.getByRole('button', { name: 'Firma anlegen' }).click();
  await expect(page.getByText('Diese Mail-Domain ist schon vergeben.')).toBeVisible();
});

test('sends visitors without a session to the login', async ({ page }) => {
  await page.goto('/control-room');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Anmelden' })).toBeVisible();
});
