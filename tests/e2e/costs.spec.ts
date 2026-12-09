import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// AI costs and operating budgets (Task_11): the founder opens "KI-Kosten" from
// the account menu, gives an agent a monthly budget, sees it as a meter on the
// page and in the org chart, and enters a price. Below the top, changing a
// budget is a money decision: it becomes an approval request. No model is
// called here; bookings are covered by tests/integration/costs.

const PERSON_PASSWORD = 'person-geheim-123';

async function createActor(request: APIRequestContext, input: Record<string, string>) {
  const response = await request.post('/api/actors', { data: input });
  expect(response.status()).toBe(201);
  const { actor } = (await response.json()) as { actor: { id: string } };
  return actor.id;
}

function budgetLine(page: Page, name: string) {
  return page
    .getByRole('region', { name: 'Betriebsbudgets' })
    .getByRole('listitem')
    .filter({ hasText: name });
}

test('the founder sets an agent budget and sees it as a meter', async ({ page }) => {
  await createTenantViaApi(page.request);
  await createActor(page.request, {
    kind: 'agent',
    displayName: 'Einkauf-Agent',
    roleTitle: 'Disposition',
  });
  await page.goto('/');
  await page.getByRole('button', { name: /Konto von Petra Lang/ }).click();
  await page.getByRole('link', { name: 'KI-Kosten' }).click();

  await expect(page).toHaveURL(/\/costs$/);
  await expect(page.getByRole('heading', { level: 1, name: 'KI-Kosten' })).toBeVisible();
  await expect(page.getByText('Agenten ohne Budget')).toBeVisible();
  const line = budgetLine(page, 'Einkauf-Agent');
  await expect(line.getByText('Kein Budget')).toBeVisible();

  await line.getByRole('button', { name: 'Budget ändern: Einkauf-Agent' }).click();
  await line.getByLabel('Budget je Monat').fill('25,00');
  await line.getByRole('button', { name: 'Budget speichern' }).click();

  const meter = budgetLine(page, 'Einkauf-Agent').getByRole('meter', { name: 'Betriebsbudget' });
  await expect(meter).toContainText('0,00 $ von 25,00 $');
  await expect(page.getByText('Agenten ohne Budget')).toHaveCount(0);

  // The org chart shows the budget on the card of the agent.
  await page.goto('/organization');
  const card = page.locator('.org-chart a.position').filter({ hasText: 'Einkauf-Agent' });
  await expect(card.getByRole('meter', { name: 'Betriebsbudget' })).toContainText(
    '0,00 $ von 25,00 $',
  );

  // The change is in the audit trail.
  await page.goto('/audit-trail');
  await expect(page.getByText('Petra Lang hat ein Betriebsbudget festgelegt')).toBeVisible();
});

test('the founder enters a price for the local model', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/costs');
  const prices = page.getByRole('region', { name: 'Preisliste' });
  await expect(prices.getByText('opus-5-5')).toBeVisible();
  await expect(prices.getByText('Startwert, zu prüfen').first()).toBeVisible();

  await prices.getByRole('button', { name: 'Preis eintragen' }).click();
  await prices.getByLabel('Anbindung').selectOption({ label: 'Lokales Modell' });
  await prices.getByLabel('Modell').fill('qwen-local');
  await prices.getByLabel('Eingabe je Million Token').fill('0');
  await prices.getByLabel('Ausgabe je Million Token').fill('0');
  await prices.getByLabel('Geprüft am').fill('2026-12-09');
  await prices.getByRole('button', { name: 'Preis speichern' }).click();

  const entry = prices.getByRole('listitem').filter({ hasText: 'qwen-local' });
  await expect(entry.getByText('eigener Preis')).toBeVisible();
});

test('a budget set below the top becomes an approval request', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  const domain = email.split('@')[1]!;
  await createActor(page.request, {
    kind: 'agent',
    displayName: 'Lager-Agent',
    roleTitle: 'Lager',
  });
  const hansId = await createActor(page.request, {
    displayName: 'Hans Weber',
    roleTitle: 'Controlling',
    password: PERSON_PASSWORD,
  });
  for (const permission of ['cost.read', 'operating_budget.set']) {
    const grant = await page.request.post(`/api/actors/${hansId}/permissions`, {
      data: { permission, scopeType: 'tenant' },
    });
    expect(grant.status()).toBeLessThan(300);
  }
  await page.request.delete('/api/session');
  const login = await page.request.post('/api/session', {
    data: { email: `hans.weber@${domain}`, password: PERSON_PASSWORD },
  });
  expect(login.status()).toBe(200);

  await page.goto('/costs');
  const line = budgetLine(page, 'Lager-Agent');
  await line.getByRole('button', { name: 'Budget ändern: Lager-Agent' }).click();
  await line.getByLabel('Budget je Monat').fill('10');
  await line.getByRole('button', { name: 'Budget speichern' }).click();

  await expect(page.getByText('Freigabe beantragt')).toBeVisible();
  await expect(page.getByText('Die Änderung gilt, sobald Petra Lang sie freigibt.')).toBeVisible();
  // Not in force until the founder decides.
  await expect(budgetLine(page, 'Lager-Agent').getByText('Kein Budget')).toBeVisible();
});

test('a field error for an invalid amount', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/costs');
  const cap = budgetLine(page, 'Firmenobergrenze');
  await cap.getByRole('button', { name: 'Budget ändern: Firmenobergrenze' }).click();
  await cap.getByLabel('Budget je Monat').fill('viel');
  await cap.getByRole('button', { name: 'Budget speichern' }).click();
  await expect(cap.getByText('Ungültige Eingabe.')).toBeVisible();
});
