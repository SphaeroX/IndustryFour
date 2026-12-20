import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Tasks in the inbox (Task_07): create a task, the assignee accepts or rejects
// it with a reason, documents and completes it; the audit trail shows it. And
// the two fixes of Task_06 in the org chart (actions and templates by scope).

const PERSON_PASSWORD = 'anna-geheim-12345';

async function created<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await request.post(path, { data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as T;
}

async function loginAs(page: Page, email: string) {
  await page.request.delete('/api/session');
  const login = await page.request.post('/api/session', {
    data: { email, password: email.startsWith('petra') ? 'richtig-geheim-123' : PERSON_PASSWORD },
  });
  expect(login.status()).toBe(200);
}

/** Company with sales: Anna and Ben (template sales, may work on tasks), a goal. */
async function salesCompany(page: Page) {
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  const unit = await created<{ id: string }>(page.request, '/api/org-units', { name: 'Vertrieb' });
  const person = (displayName: string) =>
    created<{ actor: { id: string; email: string } }>(page.request, '/api/actors', {
      displayName,
      roleTitle: 'Vertrieb',
      orgUnitId: unit.id,
      roleTemplate: 'sales',
      password: PERSON_PASSWORD,
    });
  const anna = (await person('Anna Acker')).actor;
  const ben = (await person('Ben Berg')).actor;
  return { email, domain, unit, anna, ben };
}

const isDesktop = () => test.info().project.name === 'desktop';

test('create, accept, document, complete, and find it in the audit trail', async ({ page }) => {
  const { email, anna } = await salesCompany(page);
  await page.goto('/tasks');
  await expect(page.getByText('Keine offenen Aufgaben')).toBeVisible();

  // The CEO creates the goal and the task, directly for Anna.
  await page.getByRole('button', { name: 'Aufgabe anlegen' }).click();
  await page.getByLabel('Neues Unternehmensziel').fill('Umsatz halten');
  await page.getByRole('button', { name: 'Ziel anlegen' }).click();
  await expect(page.getByLabel('Unternehmensziel', { exact: true })).toHaveValue(/.+/);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  await expect(page.getByText('Bitte ausfüllen.')).toBeVisible();
  await page.getByLabel('Titel').fill('Angebot Hartmann Rahmenbau');
  await page.getByLabel('Beschreibung').fill('20.000 Schrauben, Lieferung in vier Wochen.');
  await page.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Vertrieb' });
  await page.getByLabel('Zuweisen an').selectOption({ label: 'Anna Acker' });
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();
  const card = page.locator('article.decision');
  await expect(card.getByRole('heading', { name: 'Angebot Hartmann Rahmenbau' })).toBeVisible();
  const taskUrl = new URL(page.url()).pathname;
  await expect(card.locator('.facts')).toContainText('Anna Acker');

  // Anna: counter, accept, start, document, complete.
  await loginAs(page, anna.email);
  // Task_42: the counter moved from the side navigation to the bar "Arbeit" on the org chart.
  if (isDesktop()) {
    await page.goto('/organization');
    await expect(
      page.getByRole('toolbar', { name: 'Arbeit' }).getByRole('button', { name: /Aufgaben/ }),
    ).toContainText('1');
  }
  await page.goto('/tasks');
  await page.locator('.list-item', { hasText: 'Angebot Hartmann Rahmenbau' }).click();
  await expect(card.getByText('Wenn du ablehnst')).toBeVisible();
  await card.getByRole('button', { name: 'Annehmen' }).click();
  await card.getByRole('button', { name: 'Beginnen' }).click();
  await card.getByLabel('Dokumentation').fill('kurz');
  await card.getByRole('button', { name: 'Dokumentation speichern' }).click();
  await expect(card.getByText(/Zu kurz für eine Dokumentation/)).toBeVisible();
  await card
    .getByLabel('Dokumentation')
    .fill('Angebot über 20.000 Stück verschickt, Rückmeldung bis Freitag.');
  await card.getByRole('button', { name: 'Dokumentation speichern' }).click();
  await card.getByRole('button', { name: 'Als erledigt melden' }).click();
  await expect(card.locator('.badge').first()).toContainText('Erledigt');
  await expect(card.locator('.stream')).toContainText('Anna Acker hat die Aufgabe erledigt');
  if (isDesktop()) {
    // The list beside the completed task says that nothing is open, not just "0".
    await expect(page.locator('.inbox-list')).toContainText('Keine offenen Aufgaben');
  }
  if (isDesktop()) {
    await expect(
      page.locator('.sidenav a.nav-item', { hasText: 'Aufgaben' }).locator('.count'),
    ).toHaveCount(0);
  }

  // The CEO follows the link into the audit trail.
  // Completed tasks leave the inbox; the CEO opens it by its address.
  await loginAs(page, email);
  await page.goto('/tasks');
  await expect(page.locator('.list-item', { hasText: 'Angebot Hartmann Rahmenbau' })).toHaveCount(
    0,
  );
  await page.goto(taskUrl);
  await card.getByRole('link', { name: 'Im Prüfpfad ansehen' }).click();
  await expect(page).toHaveURL(/audit-trail\?subjectType=task/);
  await expect(page.getByText('hat die Aufgabe Angebot Hartmann Rahmenbau erledigt')).toBeVisible();
  await expect(page.getByText('hat die Aufgabe Angebot Hartmann Rahmenbau angelegt')).toBeVisible();
});

test('reject with a reason: the task goes to the next candidate', async ({ page }) => {
  const { email, unit, anna, ben } = await salesCompany(page);
  const goal = await created<{ id: string }>(page.request, '/api/goals', { title: 'Umsatz' });
  await created(page.request, '/api/tasks', {
    title: 'Kundenanfrage Meier',
    goalId: goal.id,
    orgUnitId: unit.id,
  });

  await loginAs(page, anna.email);
  await page.goto('/tasks');
  await page.locator('.list-item', { hasText: 'Kundenanfrage Meier' }).click();
  const card = page.locator('article.decision');
  await expect(card.locator('.facts')).toContainText('geht die Aufgabe an Ben Berg');
  await card.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(card.getByText('Bitte begründen, warum du ablehnst.')).toBeVisible();
  await card.getByLabel('Begründung').fill('Kein Kontakt zu Meier');
  await card.getByRole('button', { name: 'Ablehnen' }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByText('Keine offenen Aufgaben')).toBeVisible();

  await loginAs(page, ben.email);
  await page.goto('/tasks');
  await page.locator('.list-item', { hasText: 'Kundenanfrage Meier' }).click();
  await expect(card.locator('.stream')).toContainText('„Kein Kontakt zu Meier“');
  await expect(card.locator('.stream')).toContainText('Anna Acker hat die Aufgabe abgelehnt');
  // Ben is the last candidate: after him the CEO (the creator) would get it.
  await expect(card.locator('.facts')).toContainText('Petra Lang');
  expect(email).toContain('petra');
});

test('org chart: actions and templates only within the own scope', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  const halle1 = await created<{ id: string }>(page.request, '/api/org-units', { name: 'Halle 1' });
  const halle2 = await created<{ id: string }>(page.request, '/api/org-units', { name: 'Halle 2' });
  const person = (displayName: string, orgUnitId: string, roleTemplate?: string) =>
    created<{ actor: { id: string; email: string } }>(page.request, '/api/actors', {
      displayName,
      roleTitle: 'Meister',
      orgUnitId,
      password: PERSON_PASSWORD,
      ...(roleTemplate ? { roleTemplate } : {}),
    });
  const meister = (await person('Jonas Krüger', halle1.id, 'foreman')).actor;
  const inHalle1 = (await person('Lea Linie', halle1.id)).actor;
  const inHalle2 = (await person('Sven Süd', halle2.id)).actor;
  expect(email).toBeTruthy();

  await loginAs(page, meister.email);
  await page.goto(`/organization/${inHalle1.id}`);
  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('button', { name: 'Verschieben' })).toBeVisible();
  await page.goto(`/organization/${inHalle2.id}`);
  await expect(detail.getByRole('heading', { name: 'Sven Süd' })).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Verschieben' })).toHaveCount(0);
  await expect(detail.getByText('Nur ansehen')).toBeVisible();

  await page.goto('/organization');
  await page.getByRole('button', { name: 'Stelle besetzen' }).first().click();
  const templates = page.getByLabel('Rechte nach Vorlage').locator('option');
  // Task_08 (with consent): "Mitarbeiter" carries "Aufgaben bearbeiten" for the own place;
  // without an area that is the whole company, beyond the foreman's scope.
  await expect(templates).toHaveText(['Keine Rechte']);
  await page.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Halle 1' });
  // Holding "Aufgaben bearbeiten" himself, the foreman may hand on every template made of it.
  // Task_25 (approved by the user, 18.12.2026): "Vertrieb" carries the offer rights the
  // foreman does not hold, so he no longer hands it on.
  // Task_42: role names are gender-neutral now (the user's order).
  await expect(templates).toHaveText([
    'Keine Rechte',
    'Fertigungsleitung',
    'Instandhaltung',
    'Mitarbeitende',
    'Marketing',
    'Verfahrensentwicklung',
  ]);
  await page.getByLabel('Rechte nach Vorlage').selectOption({ label: 'Fertigungsleitung' });
  await page.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Halle 2' });
  await expect(page.getByLabel('Rechte nach Vorlage')).toHaveValue('');
});
