import { expect, test, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_38: free arrangement of the canvas. The CEO drags a position and a goal
// (the shared arrangement, kept after a reload); a person without the right
// sees that arrangement and arranges her own view, which "Gemeinsame
// Anordnung" forgets again. On the phone a node moves with Alt+arrow.

const PASSWORD = 'anna-geheim-12345';

async function firm(page: Page) {
  await createTenantViaApi(page.request);
  const created = await page.request.post('/api/actors', {
    data: {
      displayName: 'Anna Krüger',
      roleTitle: 'Sachbearbeitung',
      password: PASSWORD,
      roleTemplate: 'employee',
    },
  });
  expect(created.status()).toBe(201);
  const anna = ((await created.json()) as { actor: { id: string; email: string } }).actor;
  await page.request.post('/api/goals', { data: { title: 'Umsatz 2027' } });
  return anna;
}

const leftTop = async (page: Page, selector: string) =>
  page.locator(selector).evaluate((element: HTMLElement) => ({
    left: parseFloat(element.style.left),
    top: parseFloat(element.style.top),
  }));

async function dragBy(page: Page, selector: string, dx: number, dy: number) {
  const box = (await page.locator(selector).boundingBox())!;
  const x = box.x + 30;
  const y = box.y + 14;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 10 });
  await page.mouse.up();
}

test('the CEO arranges the shared canvas; others see it and keep their own view', async ({
  page,
  browser,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'mouse dragging on the desktop');
  const anna = await firm(page);
  await page.goto('/organization');
  const annaNode = `[data-node="${anna.id}"]`;
  await expect(page.locator(annaNode)).toBeVisible();
  const before = await leftTop(page, annaNode);

  // Drag the position by its card: a move, not a click (no navigation).
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/canvas') && response.request().method() === 'POST',
  );
  await dragBy(page, annaNode, 160, 96);
  expect((await saved).status()).toBe(200);
  await expect(page).toHaveURL(/\/organization$/);
  const after = await leftTop(page, annaNode);
  expect(after.left).toBeGreaterThan(before.left + 100);
  expect(after.left % 8).toBe(0);
  expect(after.top % 8).toBe(0);

  // A goal moves freely as well.
  const goal = '.org-goal';
  const goalBefore = await leftTop(page, goal);
  const goalSaved = page.waitForResponse(
    (response) => response.url().endsWith('/api/canvas') && response.request().method() === 'POST',
  );
  await dragBy(page, goal, 0, 200);
  await goalSaved;
  expect((await leftTop(page, goal)).top).toBeGreaterThan(goalBefore.top + 150);

  // After a reload both stand where they were put.
  await page.reload();
  await expect(page.locator(annaNode)).toBeVisible();
  expect(await leftTop(page, annaNode)).toEqual(after);
  // The CEO may arrange everything anew.
  await expect(page.getByRole('button', { name: 'Anordnen', exact: true })).toBeVisible();

  // Anna sees the shared arrangement and moves her own view only.
  const context = await browser.newContext();
  const own = await context.newPage();
  const login = await own.request.post('/api/session', {
    data: { email: anna.email, password: PASSWORD },
  });
  expect(login.status()).toBe(200);
  await own.goto('/organization');
  await expect(own.locator(annaNode)).toBeVisible();
  expect(await leftTop(own, annaNode)).toEqual(after);
  await expect(own.getByRole('button', { name: 'Anordnen', exact: true })).toHaveCount(0);
  let posted = false;
  own.on('request', (request) => {
    if (request.url().endsWith('/api/canvas') && request.method() === 'POST') posted = true;
  });
  await dragBy(own, annaNode, 240, 0);
  const mine = await leftTop(own, annaNode);
  expect(mine.left).toBeGreaterThan(after.left + 180);
  expect(posted).toBe(false);
  await own.reload();
  await expect(own.locator(annaNode)).toBeVisible();
  expect(await leftTop(own, annaNode)).toEqual(mine);
  // The CEO still sees the shared place.
  await page.reload();
  await expect(page.locator(annaNode)).toBeVisible();
  expect(await leftTop(page, annaNode)).toEqual(after);
  // Back to the shared arrangement.
  await own.getByRole('button', { name: 'Gemeinsame Anordnung' }).click();
  expect(await leftTop(own, annaNode)).toEqual(after);
  await context.close();

  // "Anordnen" asks first, then forgets the shared positions.
  await page.getByRole('button', { name: 'Anordnen', exact: true }).click();
  await page.getByRole('button', { name: 'Neu anordnen' }).click();
  await expect(page.getByRole('button', { name: 'Anordnen', exact: true })).toHaveCount(0);
  expect(await leftTop(page, annaNode)).toEqual(before);
});

test('on the phone a node moves with Alt and the arrow keys', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'mobile', 'the keyboard way on the phone');
  const anna = await firm(page);
  await page.goto('/organization');
  const annaNode = `[data-node="${anna.id}"]`;
  await expect(page.locator(annaNode)).toBeVisible();
  const before = await leftTop(page, annaNode);
  await page.locator(annaNode).getByRole('link').first().focus();
  const saved = page.waitForResponse(
    (response) => response.url().endsWith('/api/canvas') && response.request().method() === 'POST',
  );
  await page.keyboard.press('Alt+ArrowDown');
  expect((await saved).status()).toBe(200);
  // One step down, on the grid.
  const expected = Math.round((before.top + 16) / 8) * 8;
  await expect.poll(async () => (await leftTop(page, annaNode)).top).toBe(expected);
  await page.reload();
  await expect(page.locator(annaNode)).toBeVisible();
  expect((await leftTop(page, annaNode)).top).toBe(expected);
});
