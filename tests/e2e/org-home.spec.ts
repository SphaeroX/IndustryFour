import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi, loginThroughUi, PASSWORD } from './support/tenants.ts';

// Task_42: the org chart is the main page. After logging in the app shows it;
// the navigation has only the org chart, project rooms and the control room;
// tasks, approvals (with counter), chat, inbox and the overview open in a
// popup over the canvas, which stays behind it. Deciding an approval in the
// popup stays a decision of a human with the right.

const PERSON_PASSWORD = 'jonas-geheim-12345';

async function created<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await request.post(path, { data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as T;
}

async function loginAs(request: APIRequestContext, email: string, password: string) {
  await request.delete('/api/session');
  const login = await request.post('/api/session', { data: { email, password } });
  expect(login.status()).toBe(200);
}

const work = (page: Page) => page.getByRole('toolbar', { name: 'Arbeit' });
const popup = (page: Page, name: string) => page.getByRole('dialog', { name });

test('after logging in the app shows the org chart; the navigation is short', async ({
  page,
}, testInfo) => {
  const email = await createTenantViaApi(page.request);
  await page.request.delete('/api/session');
  await page.goto('/login');
  await loginThroughUi(page, email, PASSWORD);
  await expect(page).toHaveURL(/\/organization$/);
  await expect(page.locator('.org-company')).toBeVisible();

  const nav =
    testInfo.project.name === 'desktop'
      ? page.getByRole('navigation', { name: 'Hauptnavigation', exact: true })
      : page.getByRole('navigation', { name: 'Hauptnavigation (Smartphone)' });
  await expect(nav.getByRole('link')).toHaveText(['Organigramm', 'Projekträume', 'Leitstand']);

  // Everything else is on the canvas: the bar "Arbeit".
  await expect(work(page).getByRole('button')).toHaveText([
    'Übersicht',
    'Aufgaben',
    'Freigaben',
    'Chat',
    'Postfach',
  ]);
  await work(page).getByRole('button', { name: 'Übersicht' }).click();
  await expect(popup(page, 'Übersicht').getByRole('heading', { level: 1 })).toContainText(
    'Willkommen bei',
  );
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/organization$/);
  await expect(popup(page, 'Übersicht')).toHaveCount(0);
});

test('Escape closes the popup from the moment it appears', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/organization');
  await expect(page.locator('.org-company')).toBeVisible();

  // Escape in the very moment the popup is in the page, as fast as it gets.
  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.org-settings-dialog')) return;
      observer.disconnect();
      document.documentElement.dataset.escapePressed = 'yes';
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await work(page).getByRole('button', { name: 'Übersicht' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-escape-pressed', 'yes');
  await expect(popup(page, 'Übersicht')).toHaveCount(0);
  await expect(page).toHaveURL(/\/organization$/);
});

test('accept a task, decide an approval and ask the chat over the canvas', async ({ page }) => {
  const petra = await createTenantViaApi(page.request);
  const unit = await created<{ id: string }>(page.request, '/api/org-units', { name: 'Vertrieb' });
  const jonas = (
    await created<{ actor: { id: string; email: string } }>(page.request, '/api/actors', {
      displayName: 'Jonas Krüger',
      roleTitle: 'Teamleitung Vertrieb',
      orgUnitId: unit.id,
      roleTemplate: 'teamLead',
      password: PERSON_PASSWORD,
    })
  ).actor;
  const petraId = (
    (await (await page.request.get('/api/session')).json()) as {
      actor: { id: string };
    }
  ).actor.id;
  const goal = await created<{ id: string }>(page.request, '/api/goals', {
    title: 'Umsatz halten',
  });

  // Jonas asks Petra to do something and requests a position (an approval for Petra).
  await loginAs(page.request, jonas.email, PERSON_PASSWORD);
  await created(page.request, '/api/tasks', {
    title: 'Preisliste prüfen',
    goalId: goal.id,
    orgUnitId: unit.id,
    assigneeId: petraId,
  });
  const request = await page.request.post('/api/actors', {
    data: {
      displayName: 'Lena Vogel',
      roleTitle: 'Vertrieb',
      orgUnitId: unit.id,
      supervisorId: jonas.id,
      loginName: 'lena.vogel',
      password: PERSON_PASSWORD,
    },
  });
  expect(request.status(), await request.text()).toBe(202);
  await loginAs(page.request, petra, PASSWORD);

  await page.goto('/organization');
  // Counters on the bar.
  await expect(work(page).getByRole('button', { name: /Aufgaben/ })).toContainText('1');
  await expect(work(page).getByRole('button', { name: /Freigaben/ })).toContainText('1');

  // The task: accept it in the popup; the canvas stays behind.
  await work(page)
    .getByRole('button', { name: /Aufgaben/ })
    .click();
  const tasks = popup(page, 'Aufgaben');
  await tasks.locator('.list-item', { hasText: 'Preisliste prüfen' }).click();
  await tasks.getByRole('button', { name: 'Annehmen' }).click();
  await expect(tasks.getByRole('button', { name: 'Beginnen' })).toBeVisible();
  await expect(page.locator('.org-company')).toBeAttached();
  await tasks.getByRole('button', { name: 'Schließen' }).click();
  await expect(page).toHaveURL(/\/organization$/);

  // The approval: decided by Petra in the popup.
  await work(page)
    .getByRole('button', { name: /Freigaben/ })
    .click();
  const approvals = popup(page, 'Freigaben');
  await approvals.locator('.list-item', { hasText: 'Lena Vogel' }).click();
  const card = approvals.locator('article.decision');
  await card.getByRole('button', { name: 'Genehmigen' }).click();
  await expect(card.locator('.decision-head .badge')).toHaveText('Genehmigt');
  await page.keyboard.press('Escape');
  await expect(
    work(page)
      .getByRole('button', { name: /Freigaben/ })
      .locator('.count'),
  ).toHaveCount(0);
  // The new position is on the canvas.
  await expect(page.locator('.org-chart a.position', { hasText: 'Lena Vogel' })).toBeVisible();

  // The chat in the popup.
  await work(page).getByRole('button', { name: 'Chat' }).click();
  const chat = popup(page, 'Chat');
  await chat.getByLabel('Nachricht').fill('Wer arbeitet hier?');
  await chat.getByRole('button', { name: 'Senden' }).click();
  await expect(chat.locator('.msg-human')).toContainText('Wer arbeitet hier?');
  await expect(page.locator('.org-company')).toBeAttached();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/organization$/);

  // The postbox too.
  await work(page).getByRole('button', { name: 'Postfach' }).click();
  await expect(popup(page, 'Postfach').getByRole('heading', { level: 1 })).toHaveText('Postfach');
});

test('the canvas never scrolls natively, it only pans', async ({ page }) => {
  // The canvas pans by transform only; a focused node or form must not scroll its
  // content natively (which shifted everything against lines and the drawn layout).
  await createTenantViaApi(page.request);
  await page.goto('/organization');
  await expect(page.locator('.org-company')).toBeVisible();
  // Zoomed in, the world sticks out of the canvas: there is something to scroll.
  for (let step = 0; step < 6; step += 1) {
    await page.getByRole('button', { name: 'Vergrößern' }).click();
  }
  await page.locator('.org-canvas').evaluate((canvas) => {
    canvas.scrollTop = 80;
    canvas.scrollLeft = 80;
    canvas.querySelector<HTMLElement>('.org-rolecard:last-of-type')?.scrollIntoView();
  });
  const scrolled = await page
    .locator('.org-canvas')
    .evaluate((canvas) => [canvas.scrollTop, canvas.scrollLeft]);
  expect(scrolled).toEqual([0, 0]);
});
