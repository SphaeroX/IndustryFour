import { expect, test, type Page } from '@playwright/test';
import { createTenantViaApi, PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_41: the settings of the company open over the canvas. A click on a
// setting of the company node opens it in a large popup; the address of the
// canvas stays; closing leads back to the canvas. A setting can come to the
// canvas as a node with lines to the positions it concerns. The pages stay.

const entry = (page: Page, name: RegExp) =>
  page.getByRole('navigation', { name: 'Einstellungen' }).getByRole('link', { name });

const settings = (page: Page) => page.getByRole('dialog', { name: /Einstellung:/ });

async function openCompany(page: Page) {
  await page.goto('/organization');
  await page.locator('.org-company').click();
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible();
}

test('models and budgets open over the canvas and save there', async ({ page }) => {
  await createTenantViaApi(page.request);
  const agent = await page.request.post('/api/actors', {
    data: { kind: 'agent', displayName: 'Einkauf-Agent', roleTitle: 'Einkauf' },
  });
  expect(agent.status()).toBe(201);
  await openCompany(page);

  // KI-Modelle: the popup, the address stays, a change is saved.
  await entry(page, /KI-Modelle/).click();
  await expect(settings(page)).toBeVisible();
  await expect(settings(page).getByRole('heading', { level: 1, name: 'KI-Modelle' })).toBeVisible();
  await expect(page).toHaveURL(/\/organization$/);
  await settings(page).getByLabel('Testmodell darf sehen').selectOption('strictly_confidential');
  await settings(page).getByRole('button', { name: 'Speichern' }).click();
  await expect(
    settings(page).getByText('Ab dem nächsten Aufruf gilt die neue Zuordnung.'),
  ).toBeVisible();
  // Escape closes; the canvas is still there with the company selected.
  await page.keyboard.press('Escape');
  await expect(settings(page)).toHaveCount(0);
  await expect(page.locator('.org-company')).toBeVisible();

  // Budgets: an agent gets a monthly budget without leaving the canvas.
  await entry(page, /Budgets/).click();
  const line = settings(page)
    .getByRole('region', { name: 'Betriebsbudgets' })
    .getByRole('listitem')
    .filter({ hasText: 'Einkauf-Agent' });
  await line.getByRole('button', { name: 'Budget ändern: Einkauf-Agent' }).click();
  await line.getByLabel('Budget je Monat').fill('25,00');
  await line.getByRole('button', { name: 'Budget speichern' }).click();
  await expect(line.getByRole('meter', { name: 'Betriebsbudget' })).toContainText(
    '0,00 $ von 25,00 $',
  );
  await settings(page).getByRole('button', { name: 'Schließen' }).click();
  await expect(page).toHaveURL(/\/organization$/);
  // The card on the canvas shows the new budget (fresh data after closing).
  await expect(
    page
      .locator('.org-chart a.position')
      .filter({ hasText: 'Einkauf-Agent' })
      .getByRole('meter', { name: 'Betriebsbudget' }),
  ).toContainText('0,00 $ von 25,00 $');

  // Standing approvals and the inbox open the same way.
  await entry(page, /Freigaben/).click();
  await expect(
    settings(page).getByRole('heading', { level: 1, name: 'Dauerfreigaben' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await entry(page, /Postfach/).click();
  await expect(
    settings(page).getByRole('heading', { level: 1, name: 'Sammeladressen und Entscheidungs-KI' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // The pages stay for deep links.
  await page.goto('/settings/models');
  await expect(page.getByRole('heading', { level: 1, name: 'KI-Modelle' })).toBeVisible();
});

test('a setting comes to the canvas as a node with lines to the agents', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'right click with the mouse');
  await createTenantViaApi(page.request);
  for (const name of ['Einkauf-Agent', 'Lager-Agent']) {
    const created = await page.request.post('/api/actors', {
      data: { kind: 'agent', displayName: name, roleTitle: 'Agent' },
    });
    expect(created.status()).toBe(201);
  }
  await page.goto('/organization');
  await page.locator('.org-company').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'KI-Modelle auf die Fläche' }).click();
  const node = page.locator('.org-setting');
  await expect(node).toHaveCount(1);
  await expect(node).toContainText('KI-Modelle');
  await expect(page.locator('.org-settinglink')).toHaveCount(2);
  // The node shows at once, the server has it a moment later.
  await expect
    .poll(async () => {
      const layout = (await (await page.request.get('/api/canvas')).json()) as {
        shared: Record<string, unknown>;
      };
      return Object.keys(layout.shared);
    })
    .toContain('setting:models');
  // A click opens the setting.
  await node.click();
  await expect(settings(page).getByRole('heading', { level: 1, name: 'KI-Modelle' })).toBeVisible();
  await page.keyboard.press('Escape');
  // Already on the canvas: the menu does not offer it again; its own menu takes it away.
  await page.locator('.org-company').click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'KI-Modelle auf die Fläche' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await node.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Von der Fläche nehmen' }).click();
  await expect(page.locator('.org-setting')).toHaveCount(0);
});

test('the simulation opens over the canvas; without rights entries are missing', async ({
  page,
  browser,
}) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Probe',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller',
    },
  });
  expect(created.status()).toBe(201);
  await openCompany(page);
  await entry(page, /Simulation/).click();
  await expect(settings(page).getByRole('heading', { level: 1, name: /Leitstand/ })).toBeVisible();
  await expect(page).toHaveURL(/\/organization$/);
  await page.keyboard.press('Escape');

  // A person without rights sees no models, budgets or inbox.
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  const person = await page.request.post('/api/actors', {
    data: {
      displayName: 'Jonas Krüger',
      roleTitle: 'Meister',
      password: 'jonas-geheim-12345',
      roleTemplate: 'employee',
    },
  });
  expect(person.status()).toBe(201);
  const context = await browser.newContext();
  const own = await context.newPage();
  await own.request.post('/api/session', {
    data: { email: `jonas.krueger@${domain}`, password: 'jonas-geheim-12345' },
  });
  await own.goto('/organization');
  await own.locator('.org-company').click();
  await expect(entry(own, /Freigaben/)).toBeVisible();
  await expect(entry(own, /KI-Modelle/)).toHaveCount(0);
  await expect(entry(own, /Budgets/)).toHaveCount(0);
  await expect(entry(own, /Postfach/)).toHaveCount(0);
  await context.close();
});
