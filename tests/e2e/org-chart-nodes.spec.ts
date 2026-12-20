import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_32: the org chart as a canvas of nodes. The company on top with the
// settings, "+" fills a position below another, a line from the point below a
// position to another one places it there (action actor.move).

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

/** The connection point below a position (start of a line). */
function port(page: Page, name: string) {
  return page.getByRole('button', { name: `Linie von ${name} ziehen` });
}

async function dragLine(page: Page, from: string, to: string) {
  const start = (await port(page, from).boundingBox())!;
  const end = (await node(page, to).boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 8 });
  return { end };
}

test('the company node leads to the settings', async ({ page }, testInfo) => {
  await createTenantViaApi(page.request, { tenantName: 'Knotenwerk GmbH' });
  await page.goto('/organization');
  const company = page.getByRole('button', { name: /Knotenwerk GmbH/ });
  await expect(company).toBeVisible();
  await company.click();
  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: 'Knotenwerk GmbH' })).toBeVisible();
  await expect(detail).toContainText('Spitze');
  const settings = detail.getByRole('navigation', { name: 'Einstellungen' });
  const targets: Array<[string, RegExp]> = [
    ['KI-Modelle', /\/settings\/models$/],
    ['Budgets', /\/costs$/],
    ['Freigaben', /\/approvals\/standing$/],
    ['Postfach', /\/settings\/inbox$/],
    ['Simulation', /\/control-room$/],
  ];
  for (const [label] of targets) {
    await expect(settings.getByRole('link', { name: new RegExp(label) })).toBeVisible();
  }
  // Task_41 (order of the user, 20.12.2026): a click opens the setting over the
  // canvas instead of leaving it; the links still name their pages (below).
  const [label] = targets[testInfo.project.name === 'mobile' ? 4 : 0]!;
  await settings.getByRole('link', { name: new RegExp(label) }).click();
  const popup = page.getByRole('dialog', { name: `Einstellung: ${label}` });
  await expect(popup).toBeVisible();
  await expect(page).toHaveURL(/\/organization$/);
  await popup.getByRole('button', { name: 'Schließen' }).click();
  const hrefs: Array<[string, string]> = [
    ['KI-Modelle', '/settings/models'],
    ['Budgets', '/costs'],
    ['Freigaben', '/approvals/standing'],
    ['Postfach', '/settings/inbox'],
    ['Simulation', '/control-room'],
  ];
  for (const [other, href] of hrefs) {
    await expect(
      page.locator('aside.detail').getByRole('link', { name: new RegExp(other) }),
    ).toHaveAttribute('href', href);
  }
});

test('"+" fills a position below the chosen one, a line places it elsewhere', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'drawing lines needs a pointer');
  await createTenantViaApi(page.request);
  await page.goto('/organization');

  // Petra Lang (top) → "+" → Teamleiter below her.
  await node(page, 'Petra Lang').click();
  await page.getByRole('button', { name: 'Stelle unter Petra Lang besetzen' }).click();
  await expect(page.getByRole('heading', { name: 'Stelle besetzen', level: 2 })).toBeVisible();
  await expect(page.getByLabel('Berichtet an')).toHaveValue(
    (await page
      .getByLabel('Berichtet an')
      .locator('option', { hasText: 'Petra Lang' })
      .getAttribute('value')) as string,
  );
  await expect(page.locator('.org-node-ghost')).toBeVisible();
  await page.getByLabel('Art', { exact: true }).selectOption({ label: 'KI-Agent' });
  await page.getByLabel('Name', { exact: true }).fill('Teamleiter-Agent');
  await page.getByLabel('Rolle').fill('Teamleiter');
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(
    page.locator('aside.detail').getByRole('heading', { name: /Teamleiter-Agent/ }),
  ).toBeVisible();

  // Below the Teamleiter a Projektleiter, from the button in the details.
  await page
    .locator('aside.detail')
    .getByRole('button', { name: 'Stelle darunter besetzen' })
    .click();
  await page.getByLabel('Art', { exact: true }).selectOption({ label: 'KI-Agent' });
  await page.getByLabel('Name', { exact: true }).fill('Projektleiter-Agent');
  await page.getByLabel('Rolle').fill('Projektleiter');
  await expect(page.getByLabel('Berichtet an')).toHaveValue(
    (await page
      .getByLabel('Berichtet an')
      .locator('option', { hasText: 'Teamleiter-Agent' })
      .getAttribute('value')) as string,
  );
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: /Projektleiter-Agent/ })).toBeVisible();
  await expect(detail.locator('dd').filter({ hasText: 'Teamleiter-Agent' })).toBeVisible();

  // A second Teamleiter; the Projektleiter is moved below him by a line.
  await createActor(page.request, {
    kind: 'agent',
    displayName: 'Marktforschung-Agent',
    roleTitle: 'Teamleiter',
  });
  await page.goto('/organization');
  await dragLine(page, 'Marktforschung-Agent', 'Projektleiter-Agent');
  await expect(page.locator('.org-drag-tip')).toContainText('Projektleiter-Agent');
  await page.mouse.up();
  const dialog = page.getByRole('dialog', { name: 'Neu unterordnen?' });
  await expect(dialog).toContainText('Projektleiter-Agent berichtet dann an Marktforschung-Agent');
  // Cancel changes nothing.
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(dialog).toHaveCount(0);
  await node(page, 'Projektleiter-Agent').click();
  await expect(detail.locator('dd').filter({ hasText: 'Teamleiter-Agent' })).toBeVisible();

  await dragLine(page, 'Marktforschung-Agent', 'Projektleiter-Agent');
  await page.mouse.up();
  await page
    .getByRole('dialog', { name: 'Neu unterordnen?' })
    .getByRole('button', { name: 'Unterordnen' })
    .click();
  await expect(detail.locator('dd').filter({ hasText: 'Marktforschung-Agent' })).toBeVisible();
});

test('a line onto an own subordinate is not offered and the server refuses it', async ({
  page,
}, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'drawing lines needs a pointer');
  await createTenantViaApi(page.request);
  const lead = await createActor(page.request, {
    kind: 'agent',
    displayName: 'Teamleiter-Agent',
    roleTitle: 'Teamleiter',
  });
  const sub = await createActor(page.request, {
    kind: 'agent',
    displayName: 'Projektleiter-Agent',
    roleTitle: 'Projektleiter',
    supervisorId: lead,
  });
  await page.goto('/organization');
  await dragLine(page, 'Projektleiter-Agent', 'Teamleiter-Agent');
  await expect(node(page, 'Teamleiter-Agent')).not.toHaveClass(/is-drop-target/);
  await page.mouse.up();
  await expect(page.getByRole('dialog', { name: 'Neu unterordnen?' })).toHaveCount(0);

  const refused = await page.request.post(`/api/actors/${lead}/move`, {
    data: { supervisorId: sub },
  });
  expect(refused.status()).toBe(422);
});

test('without the right there are no points and no "+"', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  await createActor(page.request, {
    displayName: 'Jonas Krüger',
    roleTitle: 'Meister',
    password: PERSON_PASSWORD,
  });
  await page.request.delete('/api/session');
  await page.request.post('/api/session', {
    data: { email: `jonas.krueger@${domain}`, password: PERSON_PASSWORD },
  });
  await page.goto('/organization');
  await expect(node(page, 'Jonas Krüger')).toBeVisible();
  await expect(page.locator('.org-port-out')).toHaveCount(0);
  await expect(page.locator('.org-node-add')).toHaveCount(0);
  await node(page, 'Petra Lang').click();
  await expect(page.getByRole('button', { name: /Stelle .*besetzen/ })).toHaveCount(0);
});

test('the keyboard moves through the positions as a tree', async ({ page }) => {
  await createTenantViaApi(page.request);
  const lead = await createActor(page.request, {
    kind: 'agent',
    displayName: 'Teamleiter-Agent',
    roleTitle: 'Teamleiter',
  });
  await createActor(page.request, {
    kind: 'agent',
    displayName: 'Projektleiter-Agent',
    roleTitle: 'Projektleiter',
    supervisorId: lead,
  });
  await createActor(page.request, {
    kind: 'agent',
    displayName: 'HR-Agent',
    roleTitle: 'Personal',
  });
  await page.goto('/organization');
  await node(page, 'Petra Lang').focus();
  await page.keyboard.press('ArrowDown');
  await expect(node(page, 'HR-Agent').or(node(page, 'Teamleiter-Agent')).first()).toBeFocused();
  const first = await page.evaluate(() => document.activeElement?.textContent ?? '');
  await page.keyboard.press('ArrowRight');
  const second = await page.evaluate(() => document.activeElement?.textContent ?? '');
  expect(second).not.toBe(first);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowUp');
  await expect(node(page, 'Petra Lang')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/organization\/[0-9a-f-]{36}$/);
  await expect(page.locator('aside.detail h2')).toHaveText(
    first.includes('HR') ? /HR-Agent/ : /Teamleiter-Agent/,
  );
});
