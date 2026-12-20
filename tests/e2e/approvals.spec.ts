import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi, PASSWORD } from './support/tenants.ts';

// Approvals in the inbox (Task_08): a team lead requests a position, the top of
// the company sees the frozen values and approves, rejects or asks for a
// revision (reason required); the requester revises; a standing approval covers
// a test purchase and its approver gets the notice. Never a shortcut: every
// position below the top is created through an approval.

const PERSON_PASSWORD = 'jonas-geheim-12345';

async function created<T>(request: APIRequestContext, path: string, data: object): Promise<T> {
  const response = await request.post(path, { data });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as T;
}

async function requested(request: APIRequestContext, data: object): Promise<string> {
  const response = await request.post('/api/actors', { data });
  expect(response.status(), await response.text()).toBe(202);
  return ((await response.json()) as { approval: { id: string } }).approval.id;
}

async function loginAs(page: Page, email: string) {
  await page.request.delete('/api/session');
  const login = await page.request.post('/api/session', {
    data: { email, password: email.startsWith('petra') ? PASSWORD : PERSON_PASSWORD },
  });
  expect(login.status()).toBe(200);
}

/** Petra Lang on top (decides), Jonas Krüger leads sales (template teamLead). */
async function company(page: Page) {
  const petra = await createTenantViaApi(page.request);
  const unit = await created<{ id: string }>(page.request, '/api/org-units', { name: 'Vertrieb' });
  // The top of the company fills positions directly (its own request counts as decided).
  const jonas = (
    await created<{ actor: { id: string; email: string } }>(page.request, '/api/actors', {
      displayName: 'Jonas Krüger',
      roleTitle: 'Teamleiter Vertrieb',
      orgUnitId: unit.id,
      roleTemplate: 'teamLead',
      password: PERSON_PASSWORD,
    })
  ).actor;
  const position = (displayName: string, loginName: string) => ({
    displayName,
    roleTitle: 'Vertrieb',
    orgUnitId: unit.id,
    supervisorId: jonas.id,
    loginName,
    password: PERSON_PASSWORD,
  });
  return { petra, unit, jonas, position };
}

test('a position waits for the approval of a human, then it is filled once', async ({ page }) => {
  const c = await company(page);
  await loginAs(page, c.jonas.email);
  await page.goto('/organization');
  await page.getByRole('button', { name: 'Stelle besetzen' }).first().click();
  await page.getByLabel('Name', { exact: true }).fill('Lena Vogel');
  await page.getByLabel('Rolle').fill('Vertrieb Innendienst');
  await page.getByLabel('Berichtet an').selectOption({ label: 'Jonas Krüger' });
  await page.getByLabel('Bereich', { exact: true }).selectOption({ label: 'Vertrieb' });
  await page.getByLabel('Passwort', { exact: true }).fill(PERSON_PASSWORD);
  await page.getByRole('button', { name: 'Anlegen', exact: true }).click();

  // Not created: a request with the frozen values, decided by the top.
  await expect(page.getByText('Antrag gestellt')).toBeVisible();
  await expect(page.getByText('sobald Petra Lang genehmigt')).toBeVisible();
  await expect(page.locator('.org-chart a.position', { hasText: 'Lena Vogel' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Zur Freigabe' }).click();
  const card = page.locator('article.decision');
  await expect(
    card.getByRole('heading', { name: 'Stelle für Lena Vogel besetzen?' }),
  ).toBeVisible();
  await expect(card.getByText('Wartet auf Petra Lang')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Genehmigen' })).toHaveCount(0);

  await loginAs(page, c.petra);
  await page.goto('/');
  await expect(page.locator('.kpi', { hasText: 'Offene Freigaben' })).toContainText('1');
  // Task_42: the counter moved from the navigation to the bar "Arbeit" on the org chart.
  await page.goto('/organization');
  await expect(
    page.getByRole('toolbar', { name: 'Arbeit' }).getByRole('button', { name: /Freigaben/ }),
  ).toContainText('1');
  await page.goto('/approvals');
  await page.locator('.list-item', { hasText: 'Lena Vogel' }).click();
  const facts = card.locator('.facts');
  await expect(facts).toContainText('Stelle besetzen');
  await expect(facts).toContainText('Lena Vogel');
  await expect(facts).toContainText('Jonas Krüger');
  await expect(facts).not.toContainText(PERSON_PASSWORD);
  await expect(card.getByText('Warum eine Freigabe?')).toBeVisible();

  await card.getByRole('button', { name: 'Genehmigen' }).click();
  await expect(card.locator('.decision-head .badge')).toHaveText('Genehmigt');
  await expect(card.locator('.stream .event')).toHaveCount(2);
  await expect(card.locator('.stream')).toContainText('Petra Lang hat genehmigt');
  await expect(card.getByRole('button', { name: 'Genehmigen' })).toHaveCount(0);
  await expect(page.locator('.nav-item .count')).toHaveCount(0);

  await page.goto('/organization');
  await expect(page.locator('.org-chart a.position', { hasText: 'Lena Vogel' })).toHaveCount(1);
  await page.goto('/approvals');
  await page.locator('.list-item', { hasText: 'Lena Vogel' }).click();
  await card.getByRole('link', { name: 'Im Prüfpfad ansehen' }).click();
  await expect(page.locator('.event', { hasText: 'genehmigt' })).toHaveCount(1);
  await expect(page.locator('.event', { hasText: 'beantragt' })).toHaveCount(1);
});

test('rejecting and asking for a revision need a reason; the requester revises', async ({
  page,
}) => {
  const c = await company(page);
  await loginAs(page, c.jonas.email);
  const rejectId = await requested(page.request, c.position('Olaf Ohnezweck', 'olaf'));
  const reviseId = await requested(page.request, c.position('Rita Rohentwurf', 'rita'));

  await loginAs(page, c.petra);
  await page.goto(`/approvals/${rejectId}`);
  const card = page.locator('article.decision');
  const reject = card.getByRole('button', { name: 'Ablehnen' });
  const revise = card.getByRole('button', { name: 'Überarbeitung verlangen' });
  // Both are the quiet buttons; "Genehmigen" is the primary one.
  await expect(reject).toHaveClass(/btn-secondary/);
  await expect(revise).toHaveClass(/btn-secondary/);
  await reject.click();
  await expect(card.getByText('Bitte begründen')).toBeVisible();
  await expect(card.locator('.decision-head .badge')).toContainText('Wartet auf dich');
  await card.getByLabel('Deine Begründung').fill('Keine Planstelle frei.');
  await reject.click();
  await expect(card.locator('.decision-head .badge')).toHaveText('Abgelehnt');
  await expect(card.locator('.stream')).toContainText('Keine Planstelle frei.');

  await page.goto(`/approvals/${reviseId}`);
  await card.getByLabel('Deine Begründung').fill('Bitte als Innendienst.');
  await revise.click();
  await expect(card.locator('.decision-head .badge')).toHaveText('Überarbeitung');

  await loginAs(page, c.jonas.email);
  await page.goto(`/approvals/${reviseId}`);
  await expect(card.locator('.alert-title', { hasText: 'Überarbeitung verlangt' })).toBeVisible();
  await card.getByLabel('Rolle').fill('Vertrieb Innendienst');
  // The password is stored only sealed: it is given again.
  await card.getByRole('button', { name: 'Erneut einreichen' }).click();
  await expect(card.getByText('Bitte ausfüllen.')).toBeVisible();
  await card.getByLabel('Passwort').fill(PERSON_PASSWORD);
  await card.getByRole('button', { name: 'Erneut einreichen' }).click();
  await expect(card.getByText('Wartet auf Petra Lang')).toBeVisible();
  await expect(card.locator('.facts')).toContainText('Vertrieb Innendienst');
  await expect(card.locator('.stream .event')).toHaveCount(3);

  // Approved in its revised form; the history keeps every step.
  await loginAs(page, c.petra);
  await page.goto(`/approvals/${reviseId}`);
  await card.getByRole('button', { name: 'Genehmigen' }).click();
  await expect(card.locator('.decision-head .badge')).toHaveText('Genehmigt');
  await expect(card.locator('.stream .event')).toHaveCount(4);
  await page.goto('/organization');
  await expect(page.locator('.org-chart a.position', { hasText: 'Rita Rohentwurf' })).toContainText(
    'Vertrieb Innendienst',
  );
});

test('a standing approval covers a test purchase; the approver gets the notice', async ({
  page,
}) => {
  const c = await company(page);
  // Petra (on top, all rights) lets Jonas place test purchases.
  await created(page.request, `/api/actors/${c.jonas.id}/permissions`, {
    permission: 'test_purchase.place',
    scopeType: 'org_unit',
    scopeId: c.unit.id,
  });
  await page.goto('/approvals');
  await page.getByRole('link', { name: 'Dauerfreigaben' }).click();
  await page.getByLabel('Für', { exact: true }).selectOption({ label: 'Jonas Krüger' });
  await page.getByLabel('Zweck oder Warengruppe').fill('Verbrauchsmaterial');
  await page.getByLabel('Gegenpartei').first().fill('Stahlhandel Süd');
  await page.getByLabel('Höchstens je Nutzung').fill('500,00');
  await page.getByLabel('Höchstens je Zeitraum').fill('2.000,00');
  await page.getByLabel('Gültig bis').fill('2099-06-30');
  await page.getByRole('button', { name: 'Dauerfreigabe erteilen' }).click();
  const granted = page.locator('section', { hasText: 'Von dir erteilt' }).locator('.list-item');
  await expect(granted).toHaveCount(1);
  await expect(granted).toContainText('Verbrauchsmaterial bei Stahlhandel Süd');
  await expect(granted).toContainText('500,00 €');

  await loginAs(page, c.jonas.email);
  await page.goto('/approvals/standing');
  const purchase = page.locator('section', { hasText: 'Testkauf' });
  await purchase.getByLabel('Betrag').fill('120,50');
  await purchase.getByLabel('Gegenpartei').fill('Stahlhandel Süd');
  await purchase.getByLabel('Zweck').fill('Verbrauchsmaterial');
  await purchase.getByRole('button', { name: 'Testkauf auslösen' }).click();
  await expect(purchase.getByText('Testkauf ausgeführt')).toBeVisible();
  // Above the frame: a single approval of a human.
  await purchase.getByLabel('Betrag').fill('800,00');
  await purchase.getByRole('button', { name: 'Testkauf auslösen' }).click();
  await expect(purchase.getByText('Freigabe beantragt')).toBeVisible();

  await loginAs(page, c.petra);
  await page.goto('/approvals/standing');
  const notices = page.locator('section', { hasText: 'Meldungen' }).locator('.list-item');
  await expect(notices).toHaveCount(1);
  await expect(notices).toContainText('Jonas Krüger: 120,50 € bei Stahlhandel Süd');
  await expect(granted).toContainText('120,50 € von 2.000,00 €');
  await page.goto('/approvals');
  await page.locator('.list-item', { hasText: '800,00 €' }).click();
  await expect(page.locator('article.decision')).toContainText(
    'Der Betrag liegt über der Grenze je Nutzung der Dauerfreigabe.',
  );
});
