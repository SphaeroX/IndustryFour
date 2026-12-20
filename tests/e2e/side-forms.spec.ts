import { expect, test, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Nacharbeiten zum Agentenkern (B4): hiring from the catalog in a new company
// failed silently (422 for the unit, the message far above the button). Forms in
// the side column now jump to the first field with an error; a template that
// needs a unit says so at the top with a way to create one, and the entries
// survive that detour; a new unit is confirmed.

async function openHire(page: Page, template: string) {
  await page.goto('/organization');
  await page.locator('.empty').getByRole('button', { name: 'Agenten-Katalog ansehen' }).click();
  // Task_43: the name exactly ("Vertrieb" is also part of "Vertriebsleitung").
  await page
    .locator('.catalog-item')
    .filter({ has: page.locator('.position-name', { hasText: new RegExp(`^${template}$`) }) })
    .click();
  await expect(page.getByRole('heading', { name: `${template} einstellen` })).toBeVisible();
}

test('a template that needs a unit says so first and keeps the entries across creating one', async ({
  page,
}) => {
  await createTenantViaApi(page.request);
  await openHire(page, 'Buchhaltung');

  // No unit yet: the form says it at the top and offers no "Kein Bereich".
  const needsUnit = page.getByRole('status').filter({ hasText: 'braucht einen Bereich' });
  await expect(needsUnit).toBeVisible();
  await expect(page.locator('#hire-unit option', { hasText: 'Kein Bereich' })).toHaveCount(0);
  await page.getByLabel('Name', { exact: true }).fill('Konto-Agent');
  // exact: since Task_36 the ports "Beauftragungsweg von … ziehen" also contain "Auftrag".
  await page.getByLabel('Auftrag', { exact: true }).fill('Prüft Rechnungen der Firma.');

  // Detour: create the unit, then back to the hiring with everything kept.
  await needsUnit.getByRole('button', { name: 'Bereich anlegen' }).click();
  await page.locator('#org-unit-name').fill('Finanzen');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Buchhaltung einstellen' })).toBeVisible();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Konto-Agent');
  await expect(page.getByLabel('Auftrag', { exact: true })).toHaveValue(
    'Prüft Rechnungen der Firma.',
  );
  await expect(page.locator('#hire-unit option:checked')).toHaveText('Finanzen');
  await expect(
    page.getByRole('status').filter({ hasText: 'Bereich „Finanzen“ angelegt' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Einstellen', exact: true }).click();
  await expect(page.locator('.position', { hasText: 'Konto-Agent' })).toBeVisible();
});

test('a new unit without positions is confirmed', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/organization');
  await page.getByRole('button', { name: 'Bereich anlegen' }).first().click();
  await page.locator('#org-unit-name').fill('Vertrieb');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Bereich „Vertrieb“ angelegt' }),
  ).toBeVisible();
});

test('a side form with errors brings the first faulty field into view and focus', async ({
  page,
}) => {
  await createTenantViaApi(page.request);
  await openHire(page, 'Vertrieb');
  // Empty name: the server names the field; the form jumps there.
  await page.getByRole('button', { name: 'Einstellen', exact: true }).click();
  const name = page.getByLabel('Name', { exact: true });
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toBeFocused();
  await expect(name).toBeInViewport();

  // The same in the form for a new position.
  await page.goto('/organization');
  await page.locator('.empty').getByRole('button', { name: 'Stelle besetzen' }).click();
  await page.locator('form').getByRole('button', { name: 'Anlegen', exact: true }).click();
  const displayName = page.locator('#org-name');
  await expect(displayName).toHaveAttribute('aria-invalid', 'true');
  await expect(displayName).toBeFocused();
  await expect(displayName).toBeInViewport();
});
