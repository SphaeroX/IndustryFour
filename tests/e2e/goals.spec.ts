import { expect, test, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_37: goals as nodes. The CEO creates the goal "Umsatz 2027" in the goal
// column, the sub-goal "Neukunden Nord" below it, and links the team lead as
// responsible by a line (on the phone by the side panel of the goal).

/** Lane nodes may lie under the open inspector on the desktop: reach them by keyboard. */
async function press(page: Page, locator: ReturnType<Page['locator']>) {
  await locator.focus();
  await page.keyboard.press('Enter');
}

const goalNode = (page: Page, title: string) =>
  page.locator('.org-goal').filter({ has: page.locator('.org-goal-title', { hasText: title }) });

test('creates "Umsatz 2027" with the sub-goal "Neukunden Nord" and links the team lead', async ({
  page,
}, testInfo) => {
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Vertrieb' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  const created = await page.request.post('/api/actors', {
    data: {
      displayName: 'Tim Becker',
      roleTitle: 'Teamleiter Vertrieb',
      orgUnitId: unitId,
      password: 'tim-geheim-12345',
      roleTemplate: 'teamLead',
    },
  });
  expect(created.status()).toBe(201);
  const timId = ((await created.json()) as { actor: { id: string } }).actor.id;

  await page.goto('/organization');
  const lane = page.locator('.org-goallane-head');
  await expect(lane).toContainText('Ziele');
  await press(page, page.getByRole('button', { name: 'Ziel anlegen', exact: true }));
  const panel = page.locator('aside.detail');
  await expect(panel.getByRole('heading', { name: 'Ziel anlegen', level: 2 })).toBeVisible();
  await panel.getByLabel('Ziel', { exact: true }).fill('Umsatz 2027');
  await panel.getByRole('button', { name: 'Anlegen' }).click();
  await expect(goalNode(page, 'Umsatz 2027')).toBeVisible();

  // The sub-goal hangs below, one step indented.
  await press(page, page.getByRole('button', { name: 'Unterziel zu Umsatz 2027 anlegen' }));
  await expect(
    panel.getByRole('heading', { name: 'Unterziel zu Umsatz 2027', level: 2 }),
  ).toBeVisible();
  await panel.getByLabel('Ziel', { exact: true }).fill('Neukunden Nord');
  await panel.getByRole('button', { name: 'Anlegen' }).click();
  await expect(goalNode(page, 'Neukunden Nord')).toHaveAttribute('data-depth', '1');

  const goals = (await (await page.request.get('/api/goals')).json()) as {
    goals: { id: string; title: string }[];
  };
  const nord = goals.goals.find((goal) => goal.title === 'Neukunden Nord')!.id;

  if (testInfo.project.name === 'desktop') {
    const port = page.getByRole('button', {
      name: 'Verantwortliche Stelle für Neukunden Nord ziehen',
    });
    await port.scrollIntoViewIfNeeded();
    const from = (await port.boundingBox())!;
    const to = (await page.locator(`[data-node="${timId}"]`).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + 20, { steps: 8 });
    await page.mouse.up();
  } else {
    await press(page, goalNode(page, 'Neukunden Nord'));
    await panel.getByLabel('Stelle verknüpfen').selectOption({ label: 'Tim Becker' });
    await panel.getByRole('button', { name: 'Verknüpfen' }).click();
  }

  // The line from the goal to the team lead; the side panel lists him.
  await expect(page.locator(`path.org-goalline[data-line="${nord}>${timId}"]`)).toHaveCount(1);
  await expect(panel.getByRole('heading', { name: 'Neukunden Nord', level: 2 })).toBeVisible();
  await expect(panel.locator('.org-goal-owners')).toContainText('Tim Becker');
  await expect(panel).toContainText('Unterziel von Umsatz 2027');

  // The side panel of the position names the goal under "Verantwortlich für".
  await press(page, page.locator(`[data-node="${timId}"]`).getByRole('link').first());
  await expect(panel.getByRole('heading', { name: 'Tim Becker', level: 2 })).toBeVisible();
  await expect(panel.locator('.org-goal-duties')).toContainText('Neukunden Nord');
});
