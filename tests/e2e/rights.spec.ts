import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Rights in the org chart (Task_06): role template when filling a position,
// the rights panel as master user and as a restricted user, and the two
// Task_05 bugs (all field errors at once; the detail comes into view on a phone).

const PERSON_PASSWORD = 'jonas-geheim-12345';

function positionCard(page: Page, name: string) {
  return page.locator('.org-chart a.position').filter({ hasText: name });
}

async function createViaApi(request: APIRequestContext, path: string, data: object) {
  const response = await request.post(path, { data });
  expect(response.status()).toBe(201);
  return (await response.json()) as { id?: string; actor?: { id: string } };
}

async function loginAs(page: Page, email: string, password: string) {
  await page.request.delete('/api/session');
  const login = await page.request.post('/api/session', { data: { email, password } });
  expect(login.status()).toBe(200);
}

test('the master user gives and takes rights, the foreman sees only his own', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  await createViaApi(page.request, '/api/org-units', { name: 'Halle 1' });
  await page.goto('/organization');

  await page.getByRole('button', { name: 'Stelle besetzen' }).first().click();
  await page.getByLabel('Name', { exact: true }).fill('Jonas Krüger');
  await page.getByLabel('Rolle').fill('Meister Halle 1');
  await page.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Halle 1' });
  // Task_42: role names are gender-neutral now (the user's order).
  await page.getByLabel('Rechte nach Vorlage').selectOption({ label: 'Fertigungsleitung' });
  await page.getByLabel('Passwort', { exact: true }).fill(PERSON_PASSWORD);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();

  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: 'Jonas Krüger' })).toBeVisible();
  await detail.getByRole('button', { name: 'Rechte' }).click();
  await expect(detail.getByRole('heading', { name: 'Rechte von Jonas Krüger' })).toBeVisible();
  const grants = detail.locator('.list');
  // Task_08 (with consent): the template "Meister" also carries "Aufgaben bearbeiten";
  // since 09.12.2026 (with consent) also the chat, and messages across the company.
  await expect(grants.locator('.list-item')).toHaveCount(6);
  await expect(grants.locator('.list-item').filter({ hasText: 'Stellen besetzen' })).toContainText(
    'Bereich Halle 1',
  );
  await expect(
    grants.locator('.list-item').filter({ hasText: 'Aufgaben bearbeiten' }),
  ).toContainText('Bereich Halle 1');
  // Task_33 (changed under the user's mandate of 20.12.2026): rights now come from
  // the linked role, not from a copied template; the origin reads accordingly.
  // Task_42: the template is called "Fertigungsleitung" now (gender-neutral).
  await expect(grants).toContainText('Aus der Rolle Fertigungsleitung');
  await expect(
    grants.locator('.list-item').filter({ hasText: 'Interne Nachrichten senden' }),
  ).toContainText('Ganze Firma');

  await detail.getByLabel('Recht', { exact: true }).selectOption({ label: 'Prüfpfad lesen' });
  await detail.getByLabel('Gültig für').selectOption({ label: 'Bereich Halle 1' });
  await detail.getByRole('button', { name: 'Geben', exact: true }).click();
  const audit = grants.locator('.list-item').filter({ hasText: 'Prüfpfad lesen' });
  await expect(audit).toContainText('Gegeben von Petra Lang');
  await audit.getByRole('button', { name: 'Prüfpfad lesen nehmen' }).click();
  await expect(audit).toHaveCount(0);
  await expect(grants.locator('.list-item')).toHaveCount(6);

  // The foreman: fills positions, but creates no areas and sees no audit trail.
  await loginAs(page, `jonas.krueger@${domain}`, PERSON_PASSWORD);
  await page.goto('/organization');
  await expect(page.getByRole('button', { name: 'Stelle besetzen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bereich anlegen' })).toHaveCount(0);
  await positionCard(page, 'Petra Lang').click();
  await expect(detail.getByRole('button', { name: 'Rechte' })).toHaveCount(0);
  await positionCard(page, 'Jonas').click();
  await detail.getByRole('button', { name: 'Rechte' }).click();
  await expect(detail.getByRole('heading', { name: 'Deine Rechte' })).toBeVisible();
  await expect(detail).toContainText('Eigene Rechte ändert immer jemand anderes.');
  await expect(detail.getByRole('button', { name: 'Geben', exact: true })).toHaveCount(0);
  await expect(detail.getByRole('button', { name: /nehmen$/ })).toHaveCount(0);

  await page.goto('/audit-trail');
  await expect(page.getByText('Für den Prüfpfad fehlt dir das Recht')).toBeVisible();
});

test('reports every missing field of a new position at the first submit', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/organization');
  await page.getByRole('button', { name: 'Stelle besetzen' }).first().click();
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const form = page.locator('aside.detail form');
  for (const label of ['Name', 'Rolle', 'Passwort']) {
    await expect(form.getByLabel(label, { exact: true })).toHaveAttribute('aria-invalid', 'true');
  }
});

test('brings the details of a tapped position into view and focus', async ({ page }) => {
  await createTenantViaApi(page.request);
  for (const name of ['Erster', 'Zweiter', 'Dritter', 'Vierter', 'Fünfter']) {
    await createViaApi(page.request, '/api/actors', {
      kind: 'agent',
      displayName: `${name} Agent`,
      roleTitle: 'Mitarbeiter',
    });
  }
  await page.goto('/organization');
  // Since Task_42 the canvas never scrolls natively (overflow: clip): on the phone
  // the fifth position can lie outside the visible part; the focus brings it into
  // view, Enter opens it like a tap.
  await positionCard(page, 'Fünfter Agent').focus();
  await page.keyboard.press('Enter');
  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: /Fünfter Agent/ })).toBeVisible();
  await expect(detail).toBeFocused();
  await expect(detail).toBeInViewport();
});
