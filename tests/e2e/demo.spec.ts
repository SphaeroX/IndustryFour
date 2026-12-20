import { expect, test, type Page } from '@playwright/test';
import { DEMO_URL, DESIGN_URL } from '../../playwright.config.ts';

// Nacharbeit Demo-Firma: the login hint and the demo company, against the second
// server pair of playwright.config.ts (demo switched on, port 5176). Every other
// browser test runs without the demo.
test.use({ baseURL: DEMO_URL });

const THEMES = ['light', 'dark'] as const;
/** See tests/e2e/design-match.spec.ts: hand-traced icons differ by a few pixels. */
const TOLERANCE = { maxDiffPixels: 400 };
const CEO = 'geschaeftsfuehrung@demo.sim';
const CLERK = 'einkauf@demo.sim';

/** Logged in (start page of the demo company) as the person with this name. */
async function loggedInAs(page: Page, name: string) {
  // Task_42: the start page is the org chart; the company node carries the name.
  await expect(page).toHaveURL(/\/organization$/);
  await expect(page.locator('.org-company')).toContainText('Demo-Schraubenwerk Musterstadt GmbH');
  const session = (await (await page.request.get('/api/session')).json()) as {
    actor: { displayName: string };
  };
  expect(session.actor.displayName).toBe(name);
}

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
}

for (const theme of THEMES) {
  const file = (projectName: string) => `login-demo-${theme}-${projectName}.png`;

  test(`design reference: login with demo access ${theme}`, async ({ page }, testInfo) => {
    await page.goto(`${DESIGN_URL}/screens/anmeldung.html?theme=${theme}#demo`);
    await page.addStyleTag({
      content:
        "@font-face { font-family: 'Inter'; font-weight: 100 900; src: url('/fonts/inter/InterVariable.woff2') format('woff2'); }",
    });
    await settle(page);
    await expect(page).toHaveScreenshot(file(testInfo.project.name), { fullPage: true });
  });

  test(`app matches the design: login with demo access ${theme}`, async ({ page }, testInfo) => {
    await page.addInitScript((value) => localStorage.setItem('i4-theme', value), theme);
    await page.goto('/login');
    await expect(page.getByRole('note', { name: 'Demo-Zugang' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot(file(testInfo.project.name), {
      fullPage: true,
      ...TOLERANCE,
    });
  });
}

test('the hint fills in the top of the demo, who looks around the filled company', async ({
  page,
}) => {
  await page.goto('/login');
  const hint = page.getByRole('note', { name: 'Demo-Zugang' });
  await expect(hint).toContainText(CEO);
  await expect(hint).toContainText(CLERK);
  await hint.getByRole('button', { name: 'Geschäftsführung eintragen' }).click();
  await expect(page.getByLabel('E-Mail-Adresse')).toHaveValue(CEO);
  // The password field has the focus: Enter logs in, the person does it herself.
  await expect(page.getByLabel('Passwort')).toBeFocused();
  await expect(page.getByLabel('Passwort')).not.toHaveValue('');
  await page.keyboard.press('Enter');
  await loggedInAs(page, 'Katrin Vogt');

  const looks: [string, RegExp][] = [
    ['/organization', /Michael Brandt/],
    ['/tasks', /Wartungsplan Gewinderollmaschine 2 aktualisieren/],
    ['/approvals', /Messtechnik Birkenau GmbH/],
    ['/approvals/standing', /Verbrauchsmaterial Fertigung/],
    ['/project-rooms', /Erstbemusterung Schraube M10/],
    ['/settings/inbox', /vertrieb@demo\.sim/],
  ];
  for (const [path, text] of looks) {
    await page.goto(path);
    await expect(page.locator('main'), path).toContainText(text);
  }
});

test('the clerk without boss rights logs in by keyboard', async ({ page }) => {
  await page.goto('/login');
  const button = page.getByRole('button', { name: 'Einkauf eintragen' });
  await button.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('E-Mail-Adresse')).toHaveValue(CLERK);
  await page.keyboard.press('Enter');
  await loggedInAs(page, 'Jana Albers');
  await page.goto('/tasks');
  await expect(page.locator('main')).toContainText('Lieferantenvergleich Walzdraht erstellen');
});

test('the hint speaks English too', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('i4-language', 'en'));
  await page.goto('/login');
  const hint = page.getByRole('note', { name: 'Demo access' });
  await expect(hint).toContainText(CEO);
  await expect(hint.getByRole('button', { name: 'Fill in Geschäftsführung' })).toBeVisible();
});

/** Logged in through the API with the access the demo shows. */
async function apiLogin(page: Page, email: string) {
  const access = (await (await page.request.get('/api/demo-access')).json()) as {
    password: string;
  };
  const response = await page.request.post('/api/session', {
    data: { email, password: access.password },
  });
  expect(response.status()).toBeLessThan(300);
}

// Nachprüfung der Demo-Firma, Befund 1: a question to the company knowledge of
// the demo blanked the chat (a source of an event kind without a text), even
// after a reload, because the conversation is stored.
test('the chat of the demo answers with sources and stays usable after a reload', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(error.message));
  await apiLogin(page, CEO);
  await page.goto('/chat');
  await page.getByLabel('Nachricht').fill('Welche Aufgaben sind in der Instandhaltung offen?');
  await page.getByRole('button', { name: 'Senden' }).click();
  const answer = page.locator('.msg-agent').last();
  await expect(answer.getByText('Quellen')).toBeVisible({ timeout: 30_000 });
  expect(await answer.locator('.source').count()).toBeGreaterThan(0);

  await page.reload();
  const conversation = page.getByRole('region', { name: 'Firmenwissen KI' });
  await expect(
    conversation.getByText('Welche Aufgaben sind in der Instandhaltung offen?').last(),
  ).toBeVisible();
  await expect(page.locator('.msg-agent').last().locator('.source').first()).toBeVisible();
  await expect(page.getByLabel('Nachricht')).toBeEditable();
  await expect(page.getByText('Diese Seite ließ sich nicht anzeigen')).toHaveCount(0);
  expect(failures).toEqual([]);
});

// Nachprüfung der Demo-Firma, Befund 2: the start page of a staffed company.
test('the start page of the demo names its staff and the org chart as built', async ({ page }) => {
  await apiLogin(page, CEO);
  await page.goto('/');
  await expect(page.locator('.page-sub')).toHaveText('Hier arbeiten 6 Menschen und 4 KI-Agenten.');
  const step = page.locator('.steps .list-item').nth(1);
  await expect(step).toContainText('Organigramm aufbauen');
  await expect(step).toContainText('10 Stellen · 6 Menschen, 4 KI-Agenten');
  await expect(step).toContainText('Erledigt');
  // Step 3 (scenario, Task_17) stays as it is.
  await expect(page.locator('.steps .list-item').nth(2)).toContainText('Zum Leitstand');
});
