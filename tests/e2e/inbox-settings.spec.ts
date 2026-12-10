import { expect, test, type Page } from '@playwright/test';
import { createTenantViaApi, PASSWORD } from './support/tenants.ts';

// Nacharbeiten zum Agentenkern (B7): the settings page of the mailbox and the
// decision AI, built from existing parts like "KI-Modelle". Reachable from the
// account menu only with `inbox.configure` or `decision_settings.update`.
// Nothing here calls a model.

async function post<T>(page: Page, url: string, data: object): Promise<T> {
  const response = await page.request.post(url, { data });
  expect(response.ok(), `${url}: ${await response.text()}`).toBe(true);
  return (await response.json()) as T;
}

async function openSettings(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /^Konto von/ }).click();
  await page
    .getByRole('dialog', { name: 'Konto' })
    .getByRole('link', { name: 'Sammeladressen und Entscheidungs-KI' })
    .click();
  await expect(page).toHaveURL(/\/settings\/inbox$/);
}

test('the founder sets up a collective address, a category and the decision AI', async ({
  page,
}) => {
  await createTenantViaApi(page.request);
  await post(page, '/api/org-units', { name: 'Vertrieb' });
  await post(page, '/api/goals', { title: 'Umsatz halten' });
  await openSettings(page);
  await expect(
    page.getByRole('heading', { level: 1, name: 'Sammeladressen und Entscheidungs-KI' }),
  ).toBeVisible();
  await expect(page.getByText('Noch keine Sammeladresse')).toBeVisible();

  // A collective address; the wrong address part is refused at the field first.
  const group = page.getByRole('region', { name: 'Sammeladresse anlegen' });
  await group.getByLabel('Name', { exact: true }).fill('Vertrieb');
  await group.getByLabel('Adresse vor dem @').fill('Vertrieb Süd');
  await group.getByLabel('Bereich').selectOption({ label: 'Vertrieb' });
  await group.getByLabel('Ziel der Aufgaben').selectOption({ label: 'Umsatz halten' });
  await group.getByRole('button', { name: 'Anlegen' }).click();
  await expect(group.getByText('Ungültige Eingabe.')).toBeVisible();
  await expect(group.getByLabel('Adresse vor dem @')).toBeFocused();
  await group.getByLabel('Adresse vor dem @').fill('vertrieb');
  await group.getByRole('button', { name: 'Anlegen' }).click();
  const addresses = page.getByRole('region', { name: 'Sammeladressen' });
  await expect(addresses.getByText(/^vertrieb@/)).toBeVisible();

  // A category of that address.
  const category = page.getByRole('region', { name: 'Kategorie anlegen' });
  await category.getByLabel('Sammeladresse').selectOption({ label: 'Vertrieb' });
  await category.getByLabel('Kürzel').fill('inquiry');
  await category.getByLabel('Name', { exact: true }).fill('Anfrage');
  await category.getByLabel('Beschreibung').fill('Der Kunde fragt ein Angebot an.');
  await category.getByLabel('Aufgabentyp').selectOption({ label: 'Allgemein' });
  await category.getByRole('button', { name: 'Anlegen' }).click();
  await expect(addresses.getByText('Anfrage')).toBeVisible();

  // Thresholds and the actions the decision AI rates.
  const decision = page.getByRole('region', { name: 'Entscheidungs-KI' });
  await decision.getByLabel('Gleiche Werkzeugaufrufe in Folge').fill('6');
  await decision.getByRole('checkbox', { name: 'Aufgabe anlegen' }).check();
  await decision.getByRole('button', { name: 'Speichern' }).click();
  await expect(decision.getByText('Gespeichert')).toBeVisible();
  await page.reload();
  await expect(
    page
      .getByRole('region', { name: 'Entscheidungs-KI' })
      .getByLabel('Gleiche Werkzeugaufrufe in Folge'),
  ).toHaveValue('6');
  await expect(
    page
      .getByRole('region', { name: 'Entscheidungs-KI' })
      .getByRole('checkbox', { name: 'Aufgabe anlegen' }),
  ).toBeChecked();

  // English and dark.
  await page.getByRole('button', { name: /^Konto von/ }).click();
  await page.getByRole('dialog', { name: 'Konto' }).getByLabel('Sprache').selectOption('en');
  await page.keyboard.press('Escape');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Collective addresses and decision AI' }),
  ).toBeVisible();
  await page.getByRole('button', { name: /Switch color scheme/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('region', { name: 'Collective addresses' })).toBeVisible();
});

test('without either right there is no entry and the page says so', async ({ page }) => {
  await createTenantViaApi(page.request);
  const session = (await (await page.request.get('/api/session')).json()) as {
    actor: { id: string };
  };
  const clerk = await post<{ actor: { email: string } }>(page, '/api/actors', {
    displayName: 'Otto Ohne',
    roleTitle: 'Sachbearbeitung',
    supervisorId: session.actor.id,
    password: PASSWORD,
  });
  await page.request.delete('/api/session');
  await post(page, '/api/session', { email: clerk.actor.email, password: PASSWORD });
  await page.goto('/');
  await page.getByRole('button', { name: /^Konto von/ }).click();
  const menu = page.getByRole('dialog', { name: 'Konto' });
  await expect(menu.getByRole('link', { name: 'Postfach' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'Sammeladressen und Entscheidungs-KI' })).toHaveCount(
    0,
  );
  await page.goto('/settings/inbox');
  await expect(page.getByText('Dafür fehlt dir das Recht')).toBeVisible();
});
