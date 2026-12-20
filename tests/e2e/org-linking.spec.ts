import { expect, test, type Locator, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_40: link everywhere. A click on the open point below a position offers
// suggestions (an agent from the catalog reports there); a line from a
// position to a role gives it the role after a question; a line from a goal to
// another goal makes it a sub-goal; a module view hangs at a person and opens
// the access popup for that module.

const menu = (page: Page) => page.getByRole('menu');

async function drawLine(page: Page, from: Locator, to: Locator) {
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
  await page.mouse.up();
}

test('suggestions below a position, a role and a goal by line, a module view', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'lines with the mouse');
  await createTenantViaApi(page.request);
  const unit = await page.request.post('/api/org-units', { data: { name: 'Personal' } });
  const unitId = ((await unit.json()) as { id: string }).id;
  const created = await page.request.post('/api/actors', {
    data: {
      displayName: 'Robin Kaya',
      roleTitle: 'Teamleitung HR',
      orgUnitId: unitId,
      password: 'robin-geheim-12345',
    },
  });
  const robinId = ((await created.json()) as { actor: { id: string } }).actor.id;
  // Task_42: the template role reads "Teamleitung" now (gender-neutral): this one is HR's.
  const role = await page.request.post('/api/roles', { data: { name: 'Teamleitung HR' } });
  expect(role.status()).toBe(201);
  for (const title of ['Produkt am Markt', 'Marktforschung abgeschlossen']) {
    expect((await page.request.post('/api/goals', { data: { title } })).status()).toBe(201);
  }
  await page.goto('/organization');
  await expect(page.locator('.org-company')).toBeVisible();

  // 1. The open point below the CEO: suggestions, an agent from the catalog.
  const ceo = page.locator('.org-chart [data-node]').first();
  await ceo.locator('.org-port-out').click();
  await expect(menu(page)).toContainText('Unter');
  await expect(menu(page).getByRole('menuitem', { name: 'Neue Person' })).toBeVisible();
  await expect(menu(page).getByRole('menuitem', { name: 'Robin Kaya unterordnen' })).toHaveCount(0); // Robin already reports to the CEO.
  await menu(page)
    .getByRole('menuitem', { name: /KI-Agent: Projektleitung/ })
    .click();
  const panel = page.locator('aside.detail');
  await expect(panel.getByLabel('Name')).toBeVisible();
  await panel.getByLabel('Name').fill('Projektleitung-Agent');
  await panel.getByLabel('Bereich').selectOption(unitId);
  await panel.getByRole('button', { name: 'Einstellen' }).click();
  await expect(page).toHaveURL(/\/organization\/[0-9a-f-]{36}$/);
  const agentId = page.url().split('/').at(-1)!;
  const agent = (await (await page.request.get(`/api/actors/${agentId}`)).json()) as {
    supervisorId: string | null;
  };
  const supervisorId = agent.supervisorId;
  const ceoId = await ceo.getAttribute('data-node');
  expect(supervisorId).toBe(ceoId);

  // 2. A line from Robin to the role "Teamleitung": the question, then the role.
  const robin = page.locator(`[data-node="${robinId}"]`);
  await drawLine(
    page,
    robin.locator('.org-port-out'),
    page.locator('.org-rolecard').filter({ hasText: 'Teamleitung HR' }),
  );
  const ask = page.getByRole('dialog', { name: 'Rolle geben?' });
  await expect(ask).toContainText('Robin Kaya bekommt die Rolle Teamleitung HR');
  await ask.getByRole('button', { name: 'Rolle geben' }).click();
  await expect(ask).toHaveCount(0);
  const roles = (await (await page.request.get('/api/roles')).json()) as {
    roles: { name: string | null; memberIds: string[] }[];
  };
  expect(roles.roles.find((entry) => entry.name === 'Teamleitung HR')!.memberIds).toContain(
    robinId,
  );

  // 3. A line from one goal to another: it becomes a sub-goal.
  const research = page.locator('.org-goal').filter({ hasText: 'Marktforschung abgeschlossen' });
  const market = page.locator('.org-goal').filter({ hasText: 'Produkt am Markt' });
  await drawLine(
    page,
    page.getByRole('button', {
      name: 'Verantwortliche Stelle für Marktforschung abgeschlossen ziehen',
    }),
    market,
  );
  await expect(page.getByRole('status')).toContainText(
    'Marktforschung abgeschlossen hängt jetzt unter Produkt am Markt.',
  );
  await expect(research).toHaveAttribute('data-depth', '1');

  // 4. A module view at Robin: "Aufgaben", a click opens the access popup.
  await robin.click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Modul-Ansicht anhängen' }).click();
  await expect(menu(page)).toContainText('Robin Kaya');
  await menu(page).getByRole('menuitem', { name: 'Aufgaben' }).click();
  const view = page.locator('.org-view');
  await expect(view).toHaveCount(1);
  await expect(view).toContainText('Ansicht von Robin Kaya');
  await expect(page.locator('.org-viewlink')).toHaveCount(1);
  await view.click();
  await expect(panel).toContainText('Aufgaben');
  // The view is part of the shared arrangement; the menu of the view takes it away.
  const layout = (await (await page.request.get('/api/canvas')).json()) as {
    shared: Record<string, unknown>;
  };
  expect(Object.keys(layout.shared)).toContain(`view:${robinId}.tasks`);
  await view.click({ button: 'right' });
  await menu(page).getByRole('menuitem', { name: 'Ansicht entfernen' }).click();
  await expect(page.locator('.org-view')).toHaveCount(0);
});
