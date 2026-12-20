import { expect, test, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_39: a right click on the canvas creates things right there: a goal, an
// AI agent from the catalog, a role (found by the search); a right click on a
// position offers its actions. Without rights to create nothing opens. On the
// phone a long press on the empty canvas opens the same menu.

const menu = (page: Page) => page.getByRole('menu');

async function emptySpot(page: Page) {
  const canvas = (await page.locator('.org-canvas').boundingBox())!;
  // Below the chart, left of the inspector: empty canvas.
  return { x: canvas.x + canvas.width * 0.35, y: canvas.y + canvas.height - 90 };
}

const leftTop = async (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element: HTMLElement) => ({
      left: parseFloat(element.style.left),
      top: parseFloat(element.style.top),
    }));

test('right click creates a goal and an agent where it was clicked', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'right click with the mouse');
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Projekte' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  await page.goto('/organization');
  await expect(page.locator('.org-company')).toBeVisible();

  // A goal at the point of the click.
  const spot = await emptySpot(page);
  await page.mouse.click(spot.x, spot.y, { button: 'right' });
  await expect(menu(page)).toBeVisible();
  await expect(menu(page)).toContainText('Hier anlegen');
  await menu(page).getByRole('menuitem', { name: 'Neues Ziel' }).click();
  const panel = page.locator('aside.detail');
  await panel.getByLabel('Ziel', { exact: true }).fill('Umsatz 2027');
  await panel.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.locator('.org-goal')).toBeVisible();
  const goalAt = await leftTop(page, '.org-goal');
  const goalBox = (await page.locator('.org-goal').boundingBox())!;
  // The goal stands where the menu was opened (within the grid).
  expect(Math.abs(goalBox.x - spot.x)).toBeLessThan(24);
  expect(Math.abs(goalBox.y - spot.y)).toBeLessThan(24);
  expect(goalAt.left % 8).toBe(0);

  // An AI agent from the catalog, also at the click.
  const zoom = parseInt((await page.locator('.org-zoom-level').textContent())!, 10) / 100;
  const second = { x: spot.x + 260, y: spot.y };
  await page.mouse.click(second.x, second.y, { button: 'right' });
  await expect(menu(page)).toContainText('Hier anlegen');
  await menu(page).getByRole('menuitem', { name: 'KI-Agent einstellen' }).click();
  await expect(panel.getByRole('heading', { name: 'Agenten-Katalog' })).toBeVisible();
  await panel.locator('.catalog-item', { hasText: 'Projektleitung' }).click();
  await panel.getByLabel('Name').fill('Projektleitung-Agent');
  await panel.getByLabel('Bereich').selectOption(unitId);
  await panel.getByRole('button', { name: 'Einstellen' }).click();
  await expect(page).toHaveURL(/\/organization\/[0-9a-f-]{36}$/);
  const agentId = page.url().split('/').at(-1)!;
  // The canvas may fit itself to the new node: compare in the world, 260
  // screen pixels right of the goal at the zoom of the click.
  const layout = (await (await page.request.get('/api/canvas')).json()) as {
    shared: Record<string, { x: number; y: number }>;
  };
  const goals = (await (await page.request.get('/api/goals')).json()) as {
    goals: { id: string }[];
  };
  const goal = layout.shared[`goal:${goals.goals[0]!.id}`]!;
  const agent = layout.shared[`actor:${agentId}`]!;
  expect(Math.abs(agent.x - goal.x - 260 / zoom)).toBeLessThanOrEqual(16);
  expect(Math.abs(agent.y - goal.y)).toBeLessThanOrEqual(16);

  // The search: type and Enter takes the first hit.
  await page.mouse.click(spot.x, spot.y - 60, { button: 'right' });
  await page.keyboard.type('rolle');
  await expect(menu(page).getByRole('menuitem')).toHaveCount(1);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Neue Rolle' })).toBeVisible();
  // Escape closes the menu without choosing.
  await page.mouse.click(spot.x, spot.y - 60, { button: 'right' });
  await expect(menu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);

  // A right click on a position offers its actions.
  await page.locator(`[data-node="${agentId}"]`).click({ button: 'right' });
  await expect(menu(page)).toContainText('Projektleitung-Agent');
  await menu(page).getByRole('menuitem', { name: 'Rechte' }).click();
  await expect(panel).toContainText('Rechte');

  // The button "Neu" opens the same menu (keyboard and touch).
  await page.getByRole('button', { name: 'Neu', exact: true }).click();
  await expect(menu(page).getByRole('menuitem', { name: 'Neuer Bereich' })).toBeVisible();
});

test('without rights to create, a right click opens nothing', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'right click with the mouse');
  await createTenantViaApi(page.request);
  const created = await page.request.post('/api/actors', {
    data: {
      displayName: 'Anna Krüger',
      roleTitle: 'Sachbearbeitung',
      password: 'anna-geheim-12345',
      roleTemplate: 'employee',
    },
  });
  const anna = ((await created.json()) as { actor: { email: string } }).actor;
  const context = await browser.newContext();
  const own = await context.newPage();
  await own.request.post('/api/session', {
    data: { email: anna.email, password: 'anna-geheim-12345' },
  });
  await own.goto('/organization');
  await expect(own.locator('.org-company')).toBeVisible();
  const spot = await emptySpot(own);
  await own.mouse.click(spot.x, spot.y, { button: 'right' });
  await expect(menu(own)).toHaveCount(0);
  await expect(own.getByRole('button', { name: 'Neu', exact: true })).toBeVisible();
  await context.close();
});

test('on the phone a long press on the empty canvas opens the menu', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'long press with a finger');
  await createTenantViaApi(page.request);
  await page.goto('/organization');
  await expect(page.locator('.org-company')).toBeVisible();
  const spot = await emptySpot(page);
  const init = {
    pointerType: 'touch',
    clientX: spot.x,
    clientY: spot.y,
    button: 0,
    isPrimary: true,
    bubbles: true,
  };
  await page.locator('.org-canvas').dispatchEvent('pointerdown', init);
  await page.waitForTimeout(700);
  await expect(menu(page)).toBeVisible();
  await page.locator('.org-canvas').dispatchEvent('pointerup', init);
  await menu(page).getByRole('menuitem', { name: 'Neues Ziel' }).click();
  await expect(
    page.locator('aside.detail').getByRole('heading', { name: 'Ziel anlegen' }),
  ).toBeVisible();
});
