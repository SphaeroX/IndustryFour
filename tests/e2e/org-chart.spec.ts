import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Org chart (Task_05): fill positions with humans and AI agents, move them,
// deactivate them; read-only for everybody but the master user.

const PERSON_PASSWORD = 'jonas-geheim-12345';

async function createActorViaApi(
  request: APIRequestContext,
  input: Record<string, string>,
): Promise<string> {
  const response = await request.post('/api/actors', { data: input });
  expect(response.status()).toBe(201);
  const { actor } = (await response.json()) as { actor: { id: string } };
  return actor.id;
}

function positionCard(page: Page, name: string) {
  return page.locator('.org-chart a.position').filter({ hasText: name });
}

test('the master user builds a chart over three levels, moves and deactivates positions', async ({
  page,
}) => {
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  await page.goto('/');
  // Side navigation on the desktop, "Mehr" in the bottom bar on phones.
  await page.locator('a[href="/organization"]:visible').first().click();
  await expect(page).toHaveURL(/\/organization$/);
  await expect(page.getByRole('heading', { name: 'Organigramm', level: 1 })).toBeVisible();
  await expect(page.locator('.page-sub')).toHaveText('1 Stelle · nur du');
  await expect(page.getByText('Noch keine weiteren Stellen')).toBeVisible();

  for (const unit of ['Fertigung', 'Einkauf']) {
    await page.getByRole('button', { name: 'Bereich anlegen' }).click();
    await page.getByLabel('Name', { exact: true }).fill(unit);
    await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Bereich anlegen' })).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Bereich anlegen' }).click();
  await page.getByLabel('Name', { exact: true }).fill('fertigung');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByText('Einen Bereich mit diesem Namen gibt es schon.')).toBeVisible();
  await page.getByRole('button', { name: 'Abbrechen' }).click();

  await page.getByRole('button', { name: 'Stelle besetzen' }).first().click();
  await page.getByLabel('Name', { exact: true }).fill('Jonas Krüger');
  await page.getByLabel('Rolle').fill('Meister Fertigung');
  await page.getByLabel('Berichtet an').selectOption({ label: 'Petra Lang' });
  await page.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Fertigung' });
  await page.getByLabel('Passwort', { exact: true }).fill('zu-kurz');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByText('Mindestens 12 Zeichen.')).toBeVisible();
  await page.getByLabel('Passwort', { exact: true }).fill(PERSON_PASSWORD);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();

  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: 'Jonas Krüger' })).toBeVisible();
  await expect(detail).toContainText(`jonas.krueger@${domain}`);
  await expect(detail).toContainText('Mit Adresse und Passwort');
  await expect(page).toHaveURL(/\/organization\/[0-9a-f-]{36}$/);

  await page.getByRole('button', { name: 'Stelle besetzen' }).first().click();
  await page.getByLabel('Art', { exact: true }).selectOption({ label: 'KI-Agent' });
  await expect(page.getByLabel('Passwort', { exact: true })).toHaveCount(0);
  await page.getByLabel('Name', { exact: true }).fill('Instandhalter-Agent');
  await page.getByLabel('Rolle').fill('Instandhaltung');
  await page.getByLabel('Berichtet an').selectOption({ label: 'Jonas Krüger' });
  await page.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Fertigung' });
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(detail.getByRole('heading', { name: /Instandhalter-Agent/ })).toBeVisible();
  await expect(detail).toContainText('Keine (KI-Agent)');
  await expect(detail).toContainText(`instandhalter-agent@${domain}`);

  await expect(page.locator('.page-sub')).toHaveText('3 Stellen · 2 Menschen, 1 KI-Agent');
  const jonasBranch = page
    .locator('.org-branch')
    .filter({ has: page.locator('a.position', { hasText: 'Jonas' }) });
  await expect(jonasBranch.locator('.org-children')).toContainText('Instandhalter-Agent');

  await jonasBranch.getByRole('button', { name: 'Zweig einklappen' }).click();
  await expect(positionCard(page, 'Instandhalter-Agent')).toHaveCount(0);
  await jonasBranch.getByRole('button', { name: '1 Untergebene anzeigen' }).click();
  await expect(positionCard(page, 'Instandhalter-Agent')).toBeVisible();

  await positionCard(page, 'Jonas').click();
  await detail.getByRole('button', { name: 'Deaktivieren' }).click();
  await expect(detail.getByRole('heading', { name: 'Jonas Krüger deaktivieren?' })).toBeVisible();
  await expect(detail).toContainText('Untergebene berichten dann an Petra Lang');
  await detail.getByRole('button', { name: 'Deaktivieren' }).click();
  await expect(positionCard(page, 'Jonas')).toHaveCount(0);
  await expect(detail).toContainText('Deaktiviert');
  await expect(detail).toContainText('Keine (deaktiviert)');
  await expect(page.locator('.page-sub')).toHaveText('2 Stellen · 1 Mensch, 1 KI-Agent');
  await expect(page.locator('.org-branches > .org-branch')).toHaveCount(1);
  await expect(page.locator('.org-branches')).toContainText('Instandhalter-Agent');

  await positionCard(page, 'Instandhalter-Agent').click();
  await detail.getByRole('button', { name: 'Verschieben' }).click();
  await expect(
    detail.getByRole('heading', { name: 'Instandhalter-Agent verschieben' }),
  ).toBeVisible();
  await detail.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Einkauf' });
  await detail.getByRole('button', { name: 'Verschieben' }).click();
  await expect(positionCard(page, 'Instandhalter-Agent')).toContainText('Einkauf');
  await expect(detail).toContainText('Berichtet an');
  await expect(detail.locator('dd').filter({ hasText: 'Einkauf' })).toBeVisible();

  const relogin = await page.request.post('/api/session', {
    data: { email: `jonas.krueger@${domain}`, password: PERSON_PASSWORD },
  });
  expect(relogin.status()).toBe(401);
});

test('loads deeper levels when a collapsed branch is opened', async ({ page }) => {
  await createTenantViaApi(page.request);
  let supervisorId: string | undefined;
  for (const name of ['Ebene Eins', 'Ebene Zwei', 'Ebene Drei', 'Ebene Vier']) {
    supervisorId = await createActorViaApi(page.request, {
      kind: 'agent',
      displayName: name,
      roleTitle: 'Mitarbeiter',
      ...(supervisorId ? { supervisorId } : {}),
    });
  }
  await page.goto('/organization');
  await expect(positionCard(page, 'Ebene Zwei')).toBeVisible();
  await expect(positionCard(page, 'Ebene Drei')).toHaveCount(0);
  await page.getByRole('button', { name: '1 Untergebene anzeigen' }).click();
  await expect(positionCard(page, 'Ebene Drei')).toBeVisible();
  await expect(positionCard(page, 'Ebene Vier')).toBeVisible();
});

test('others see the chart without editing rights', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  await createActorViaApi(page.request, {
    displayName: 'Jonas Krüger',
    roleTitle: 'Meister Fertigung',
    password: PERSON_PASSWORD,
  });
  await page.request.delete('/api/session');
  const login = await page.request.post('/api/session', {
    data: { email: `jonas.krueger@${domain}`, password: PERSON_PASSWORD },
  });
  expect(login.status()).toBe(200);

  await page.goto('/organization');
  await expect(page.getByText('Du siehst das Organigramm ohne Bearbeitungsrechte')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stelle besetzen' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Bereich anlegen' })).toHaveCount(0);
  await positionCard(page, 'Petra Lang').click();
  const detail = page.locator('aside.detail');
  await expect(detail.getByText('Nur ansehen')).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Verschieben' })).toHaveCount(0);
  await expect(detail.getByRole('button', { name: 'Deaktivieren' })).toHaveCount(0);
});

test('shows a loading state and an error with retry', async ({ page }) => {
  await createTenantViaApi(page.request);
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  let fail = false;
  await page.route('**/api/org-chart*', async (route) => {
    await held;
    if (fail) await route.abort();
    else await route.continue();
  });
  await page.goto('/organization');
  await expect(page.locator('.position[aria-busy="true"]').first()).toBeVisible();
  await expect(page.locator('.page-sub')).toHaveText('Wird geladen …');
  fail = true;
  release();
  await expect(page.getByText('Organigramm nicht geladen')).toBeVisible();
  fail = false;
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(positionCard(page, 'Petra Lang')).toBeVisible();
});
