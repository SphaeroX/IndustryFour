import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_33: roles as nodes and special rights. A role is created on the canvas,
// two positions get it, a right of the role changes for both, one person gets
// a special right on top.

const PERSON_PASSWORD = 'jonas-geheim-12345';

async function createActor(
  request: APIRequestContext,
  input: Record<string, string>,
): Promise<string> {
  const response = await request.post('/api/actors', { data: input });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { actor: { id: string } }).actor.id;
}

function node(page: Page, name: string) {
  return page.locator('.org-chart a.position').filter({ hasText: name });
}

function roleNode(page: Page, name: string) {
  return page.locator('.org-rolecard').filter({ hasText: name });
}

test('create a role, give it to two positions, change its rights, add a special right', async ({
  page,
}) => {
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Montage' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  for (const name of ['Tim Becker', 'Lea Hoffmann']) {
    await createActor(page.request, {
      displayName: name,
      roleTitle: 'Teamleiter',
      orgUnitId: unitId,
      password: PERSON_PASSWORD,
    });
  }
  await page.goto('/organization');

  // The lane of roles: the CEO role is fixed and holds the top.
  await expect(page.locator('.org-rolelane-title')).toHaveText('Rollen');
  await expect(roleNode(page, 'CEO')).toContainText('1');
  await expect(roleNode(page, 'CEO').locator('.org-rolecard-lock')).toBeVisible();
  // Since Task_42 the canvas never scrolls natively (overflow: clip): on the phone
  // the lane can lie outside the visible part; the keyboard brings it into view.
  await roleNode(page, 'CEO').focus();
  await page.keyboard.press('Enter');
  const inspector = page.locator('.org-inspector aside.detail');
  await expect(inspector).toContainText('Alle Rechte, fest');

  // A new role.
  await page.getByRole('button', { name: 'Rolle anlegen' }).click();
  await page.getByLabel('Name der Rolle').fill('Teamleitung Montage');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(inspector.getByRole('heading', { name: 'Teamleitung Montage' })).toBeVisible();
  await expect(inspector).toContainText('Diese Rolle gibt noch keine Rechte.');

  // Task_42: the taller canvas shows the whole lane of roles beside the inspector, which
  // pans the chart to the left: "Einpassen" brings both team leads back into view.
  await page.getByRole('button', { name: 'Einpassen' }).click();
  // Both team leads get it in the rights panel of their position.
  for (const name of ['Tim Becker', 'Lea Hoffmann']) {
    await node(page, name).click();
    await page.locator('aside.detail').getByRole('button', { name: 'Rechte' }).click();
    const rights = page.locator('aside.detail');
    await expect(rights).toContainText('Rolle: Ohne Rolle');
    await rights.getByLabel('Andere Rolle geben').selectOption({ label: 'Teamleitung Montage' });
    await rights.getByRole('button', { name: 'Rolle geben' }).click();
    await expect(rights).toContainText('Rolle: Teamleitung Montage');
  }
  await expect(node(page, 'Tim Becker')).toContainText('Teamleitung Montage');
  await expect(roleNode(page, 'Teamleitung Montage')).toContainText('2');

  // A right of the role: holds for both at once. On the desktop the lane lies
  // under the open inspector; reached with the keyboard it pans into view.
  await roleNode(page, 'Teamleitung Montage').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.org-roleline')).toHaveCount(2);
  await expect(inspector).toContainText('Jede Änderung gilt sofort für 2 Stellen.');
  await inspector.getByLabel('Recht', { exact: true }).selectOption({ label: 'Prüfpfad lesen' });
  await inspector.getByLabel('Gilt für').selectOption({ label: 'Eigener Bereich der Stelle' });
  await inspector.getByRole('button', { name: 'Hinzufügen' }).click();
  await expect(inspector.locator('.org-role-rights .list-item')).toHaveCount(1);
  await expect(inspector.locator('.org-role-rights')).toContainText('Prüfpfad lesen');

  // A special right for Lea only, with a reason; the star shows on her node.
  await node(page, 'Lea Hoffmann').click();
  await page.locator('aside.detail').getByRole('button', { name: 'Rechte' }).click();
  const rights = page.locator('aside.detail');
  await expect(rights.locator('.list-item').filter({ hasText: 'Prüfpfad lesen' })).toContainText(
    'Aus der Rolle Teamleitung Montage',
  );
  await rights
    .getByLabel('Recht', { exact: true })
    .selectOption({ label: 'Aufgaben anderer ansehen' });
  await rights.getByLabel('Gültig für').selectOption({ label: 'Bereich Montage' });
  await rights.getByLabel('Grund (freiwillig)').fill('Vertretung im Urlaub');
  await rights.getByRole('button', { name: 'Geben', exact: true }).click();
  const special = rights
    .locator('.list-item.is-special')
    .filter({ hasText: 'Aufgaben anderer ansehen' });
  await expect(special).toContainText('Sonderrecht · Gegeben von');
  await expect(special).toContainText('Vertretung im Urlaub');
  // A right of the role is not taken here.
  await expect(
    rights
      .locator('.list-item')
      .filter({ hasText: 'Prüfpfad lesen' })
      .getByRole('button', { name: /nehmen$/ }),
  ).toHaveCount(0);
  await expect(node(page, 'Lea Hoffmann').locator('.org-node-specials')).toContainText('+1');
  await expect(node(page, 'Tim Becker').locator('.org-node-specials')).toHaveCount(0);
});

test('without the right to manage roles the lane only shows them', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  const unit = await page.request.post('/api/org-units', { data: { name: 'Halle 1' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  await createActor(page.request, {
    displayName: 'Jonas Krüger',
    roleTitle: 'Meister',
    orgUnitId: unitId,
    password: PERSON_PASSWORD,
    roleTemplate: 'foreman',
  });
  await page.request.delete('/api/session');
  const login = await page.request.post('/api/session', {
    data: { email: `jonas.krueger@${domain}`, password: PERSON_PASSWORD },
  });
  expect(login.status()).toBe(200);
  await page.goto('/organization');
  // Task_42: role names are gender-neutral now (the user's order).
  await expect(roleNode(page, 'Fertigungsleitung')).toContainText('1');
  await expect(page.getByRole('button', { name: 'Rolle anlegen' })).toHaveCount(0);
  // Since Task_42 the canvas never scrolls natively: the keyboard brings the lane into view.
  await roleNode(page, 'Fertigungsleitung').focus();
  await page.keyboard.press('Enter');
  const inspector = page.locator('.org-inspector aside.detail');
  await expect(inspector).toContainText('Rollen ändert, wer Rollen verwalten darf.');
  await expect(inspector.getByRole('button', { name: 'Hinzufügen' })).toHaveCount(0);
});

test('a line keeps the area of the position it moves (Task_32 fix)', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'Lines are drawn with a mouse on the desktop.');
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Halle 1' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  const lead = await createActor(page.request, {
    displayName: 'Tim Becker',
    roleTitle: 'Teamleiter',
    password: PERSON_PASSWORD,
  });
  await createActor(page.request, {
    displayName: 'Mia Meister',
    roleTitle: 'Meisterin',
    orgUnitId: unitId,
    password: PERSON_PASSWORD,
    roleTemplate: 'foreman',
  });
  await page.goto('/organization');
  // A line from the point below Tim to Mia places Mia below Tim.
  const start = (await page
    .getByRole('button', { name: 'Linie von Tim Becker ziehen' })
    .boundingBox())!;
  const mia = (await node(page, 'Mia Meister').boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(mia.x + mia.width / 2, mia.y + mia.height / 2, { steps: 8 });
  await page.mouse.up();
  const dialog = page.getByRole('dialog', { name: 'Neu unterordnen?' });
  await dialog.getByRole('button', { name: 'Unterordnen' }).click();
  await expect(dialog).toHaveCount(0);
  const actors = (await (await page.request.get('/api/actors')).json()) as {
    id: string;
    displayName: string;
    supervisorId: string | null;
    orgUnitId: string | null;
  }[];
  const moved = actors.find((actor) => actor.displayName === 'Mia Meister')!;
  expect(moved.supervisorId).toBe(lead);
  expect(moved.orgUnitId).toBe(unitId);
});
