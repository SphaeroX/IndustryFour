import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_34: modules as nodes. The role "Mitarbeitende" (until Task_42 "Mitarbeiter") gets access to the machines
// by a line, one person a special right on the stock; both show at the module
// and are taken again.

const PERSON_PASSWORD = 'jonas-geheim-12345';

async function createActor(
  request: APIRequestContext,
  input: Record<string, string>,
): Promise<string> {
  const response = await request.post('/api/actors', { data: input });
  expect(response.status()).toBe(201);
  return ((await response.json()) as { actor: { id: string } }).actor.id;
}

function moduleNode(page: Page, name: string) {
  return page.locator('.org-module').filter({ hasText: name });
}

/** Lane nodes lie under the open inspector on the desktop: reach them by keyboard. */
async function press(page: Page, locator: ReturnType<Page['locator']>) {
  await locator.focus();
  await page.keyboard.press('Enter');
}

test('a role gets access to the machines by a line, a person a special right on the stock', async ({
  page,
}, testInfo) => {
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Fertigung' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  await createActor(page.request, {
    displayName: 'Mia Wolf',
    roleTitle: 'Mitarbeiterin',
    orgUnitId: unitId,
    password: PERSON_PASSWORD,
    roleTemplate: 'employee',
  });
  await page.goto('/organization');

  await expect(page.getByText('Module und Daten')).toBeVisible();
  await expect(moduleNode(page, 'Maschinen')).toContainText('Zustand, Störungen');

  // The line from the role "Mitarbeitende" to the machines.
  const port = page.getByRole('button', { name: 'Zugriff von Mitarbeitende verknüpfen' });
  if (testInfo.project.name === 'desktop') {
    const from = (await port.boundingBox())!;
    const to = (await moduleNode(page, 'Maschinen').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
  } else {
    await press(page, port);
    await page.getByLabel('Modul').selectOption({ label: 'Maschinen' });
  }
  const form = page.locator('aside.detail');
  await expect(form.getByRole('heading', { name: 'Zugriff auf Maschinen' })).toBeVisible();
  // Task_42: role names are gender-neutral now (the user's order).
  await expect(form).toContainText('für die Rolle Mitarbeitende · gilt für 1 Stelle');
  await form.getByLabel('Ansehen').check();
  await form.getByLabel('Gültig für').selectOption({ label: 'Eigener Bereich der Stelle' });
  await expect(form.locator('.org-details summary')).toHaveText('Einzelrechte (1)');
  await expect(form).toContainText('Du kannst nur geben, was du selbst hast.');
  await form.getByRole('button', { name: 'Zugriff geben' }).click();

  // The module shows who has access: the CEO fixed, the role with its level.
  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: 'Maschinen', level: 2 })).toBeVisible();
  const roles = detail.locator('.org-access-list').first();
  await expect(roles.locator('.list-item').filter({ hasText: 'CEO' })).toContainText(
    'Alle Rechte, fest',
  );
  await expect(roles.locator('.list-item').filter({ hasText: 'Mitarbeitende' })).toContainText(
    'Ansehen · Eigener Bereich der Stelle',
  );
  const roleList = (await (await page.request.get('/api/roles')).json()) as {
    roles: { id: string; code: string | null }[];
  };
  const employeeId = roleList.roles.find((role) => role.code === 'employee')!.id;
  await expect(page.locator(`path.org-access[data-line="${employeeId}>machines"]`)).toHaveCount(1);

  // A special right of Mia Wolf on the stock.
  await press(page, moduleNode(page, 'Lager'));
  await expect(detail.getByRole('heading', { name: 'Lager', level: 2 })).toBeVisible();
  await expect(detail).toContainText('Niemand hat hier ein Sonderrecht.');
  await detail.getByLabel('Sonderrecht für').selectOption({ label: 'Mia Wolf' });
  await detail.getByRole('button', { name: 'Weiter' }).click();
  await expect(form.getByRole('heading', { name: 'Zugriff auf Lager' })).toBeVisible();
  await expect(form).toContainText('Sonderrecht für Mia Wolf');
  await form.getByLabel('Gültig für').selectOption({ label: 'Bereich Fertigung' });
  await form.getByLabel('Grund (freiwillig)').fill('Vertretung im Lager');
  await form.getByRole('button', { name: 'Zugriff geben' }).click();
  const special = detail.locator('.list-item.is-special').filter({ hasText: 'Mia Wolf' });
  await expect(special).toContainText('Ansehen · Bereich Fertigung');
  await expect(page.locator('path.org-special')).toHaveCount(1);
  await expect(
    page
      .locator('.org-chart a.position')
      .filter({ hasText: 'Mia Wolf' })
      .locator('.org-node-specials'),
  ).toContainText('+1');

  // Both are taken again.
  await detail.getByRole('button', { name: 'Zugriff von Mia Wolf auf Lager nehmen' }).click();
  await expect(detail).toContainText('Niemand hat hier ein Sonderrecht.');
  await press(page, moduleNode(page, 'Maschinen'));
  await detail
    .getByRole('button', { name: 'Zugriff von Mitarbeitende auf Maschinen nehmen' })
    .click();
  await expect(detail.locator('.list-item').filter({ hasText: 'Mitarbeitende' })).toHaveCount(0);
  // The CEO keeps everything; its line cannot be taken.
  await expect(
    detail.getByRole('button', { name: 'Zugriff von CEO auf Maschinen nehmen' }),
  ).toHaveCount(0);
});

test('without the right to manage roles nobody draws an access line', async ({ page }) => {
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
  await expect(moduleNode(page, 'Maschinen')).toBeVisible();
  await expect(page.locator('.org-port-access')).toHaveCount(0);
  await press(page, moduleNode(page, 'Personal'));
  const detail = page.locator('aside.detail');
  // The foreman's role fills and moves positions in its unit: "Bearbeiten".
  await expect(detail.locator('.list-item').filter({ hasText: 'Fertigungsleitung' })).toContainText(
    'Bearbeiten · Eigener Bereich der Stelle',
  );
  await expect(detail.getByRole('button', { name: /^Zugriff von Meister/ })).toHaveCount(0);
});
