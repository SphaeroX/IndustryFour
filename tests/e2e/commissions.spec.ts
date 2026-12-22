import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_36: commission paths (design knoten.html#beauftragen). The CEO links the
// path Teamleiter → HR by a line (on the phone by the form of the role), gives
// HR a task and sees it under "Zuletzt" in the side panel.

const PERSON_PASSWORD = 'tim-geheim-12345';

async function createActor(
  request: APIRequestContext,
  input: Record<string, string>,
): Promise<string> {
  const response = await request.post('/api/actors', { data: input });
  expect(response.status(), await response.text()).toBe(201);
  return ((await response.json()) as { actor: { id: string } }).actor.id;
}

/** Lane nodes may lie under the open inspector on the desktop: reach them by keyboard. */
async function press(page: Page, locator: ReturnType<Page['locator']>) {
  await locator.focus();
  await page.keyboard.press('Enter');
}

const roleCard = (page: Page, name: string) =>
  page
    .locator('.org-rolecard')
    .filter({ has: page.locator('.org-rolecard-name', { hasText: name }) });

test('links Teamleiter → HR, gives HR a task and sees it under "Zuletzt"', async ({
  page,
}, testInfo) => {
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Entwicklung' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  await createActor(page.request, {
    displayName: 'Tim Becker',
    roleTitle: 'Teamleiter Entwicklung',
    orgUnitId: unitId,
    password: PERSON_PASSWORD,
    roleTemplate: 'teamLead',
  });
  await createActor(page.request, {
    kind: 'agent',
    displayName: 'HR-Agent',
    roleTitle: 'Personal',
    orgUnitId: unitId,
    roleTemplate: 'hr',
  });
  const goal = await page.request.post('/api/goals', { data: { title: 'Team ausbauen' } });
  expect(goal.status()).toBe(201);
  const roles = (await (await page.request.get('/api/roles')).json()) as {
    roles: { id: string; code: string | null }[];
  };
  const teamLead = roles.roles.find((role) => role.code === 'teamLead')!.id;
  const hr = roles.roles.find((role) => role.code === 'hr')!.id;

  await page.goto('/organization');
  // Task_42: role names are gender-neutral now (the user's order).
  await expect(roleCard(page, 'Teamleitung')).toBeVisible();

  const port = page.getByRole('button', { name: 'Beauftragungsweg von Teamleitung ziehen' });
  if (testInfo.project.name === 'desktop') {
    const from = (await port.boundingBox())!;
    const to = (await roleCard(page, 'HR und Personalplanung').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 60, to.y + to.height / 2, { steps: 8 });
    await page.mouse.up();
  } else {
    await press(page, roleCard(page, 'Teamleitung'));
    const panel = page.locator('aside.detail');
    await panel.getByLabel('Weg zur Rolle').selectOption({ label: 'HR und Personalplanung' });
    await panel.getByRole('button', { name: 'Weg verknüpfen' }).click();
  }

  // The purple arrow from Teamleiter to HR; the side panel lists the path.
  await expect(page.locator(`path.org-commission[data-line="${teamLead}>${hr}"]`)).toHaveCount(1);
  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: 'Teamleitung', level: 2 })).toBeVisible();
  const paths = detail.locator('.org-commission-list');
  await expect(paths).toContainText('HR und Personalplanung');
  await expect(paths).toContainText('HR-Agent · Aufgaben, Nachrichten');

  // The CEO gives HR a task in the side panel of the role HR.
  await press(page, roleCard(page, 'HR und Personalplanung'));
  await expect(
    detail.getByRole('heading', { name: 'HR und Personalplanung', level: 2 }),
  ).toBeVisible();
  await detail.getByLabel('Aufgabe', { exact: true }).fill('Stellenprofil Konstrukteur entwerfen');
  await detail.getByRole('button', { name: 'Aufgabe geben' }).click();
  await expect(detail.getByRole('status')).toContainText('Aufgabe gegeben');
  const recent = detail.locator('.org-commission-recent');
  await expect(recent).toContainText('Stellenprofil Konstrukteur entwerfen');
  await expect(recent).toContainText('→ HR-Agent');
  await expect(recent.locator('.badge')).toHaveText('Angeboten');
  await expect(detail).toContainText('Personal entscheidet immer ein Mensch');
});

test('"Aufgabe geben" waits for the goals instead of sending without one', async ({ page }) => {
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Entwicklung' } });
  await createActor(page.request, {
    kind: 'agent',
    displayName: 'HR-Agent',
    roleTitle: 'Personal',
    orgUnitId: ((await unit.json()) as { id: string }).id,
    roleTemplate: 'hr',
  });
  const goal = await page.request.post('/api/goals', { data: { title: 'Team ausbauen' } });
  expect(goal.status()).toBe(201);

  // The goals of the form arrive late, as on a busy server.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/tasks/setup', async (route) => {
    await held;
    await route.continue();
  });

  await page.goto('/organization');
  await press(page, roleCard(page, 'HR und Personalplanung'));
  const detail = page.locator('aside.detail');
  await detail.getByLabel('Aufgabe', { exact: true }).fill('Stellenprofil entwerfen');
  const give = detail.getByRole('button', { name: 'Aufgabe geben' });
  await expect(give).toBeDisabled();

  release();
  await give.click();
  await expect(detail.getByRole('status')).toContainText('Aufgabe gegeben');
});
