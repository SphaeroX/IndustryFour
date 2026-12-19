import { expect, test } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// AI models (Task_09): the founder opens "KI-Modelle" from the account menu,
// sees that no cloud model is set up (the browser tests never get a key) and
// sends every data class to the test model. Nothing here calls a real model.

test('the founder sees the model routing and changes it', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/');
  await page.getByRole('button', { name: /Konto von Petra Lang/ }).click();
  await page.getByRole('link', { name: 'KI-Modelle' }).click();

  await expect(page).toHaveURL(/\/settings\/models$/);
  await expect(page.getByRole('heading', { level: 1, name: 'KI-Modelle' })).toBeVisible();
  await expect(page.getByText('Kein Cloud-Modell eingerichtet')).toBeVisible();
  const connectors = page.getByRole('region', { name: 'Verbindungen' });
  // Task_31 (approved by the user, 19.12.2026): DeepSeek has no key either, so the
  // check looks at the line of Claude.
  await expect(
    connectors
      .getByRole('listitem')
      .filter({ hasText: 'Claude (Cloud)' })
      .getByText('Kein Schlüssel'),
  ).toBeVisible();
  await expect(connectors.getByText('Keine Adresse')).toBeVisible();
  // Default of the concept: strictly confidential data goes to no model.
  const routing = page.getByRole('region', { name: 'Wohin welche Daten gehen' });
  await expect(
    routing.getByText('Kein Modell darf diese Daten sehen; der Aufruf wird abgelehnt.'),
  ).toBeVisible();

  await page.getByLabel('Testmodell darf sehen').selectOption('strictly_confidential');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Ab dem nächsten Aufruf gilt die neue Zuordnung.')).toBeVisible();
  await expect(routing.getByText('Testmodell · test')).toHaveCount(4);

  // The change is in the audit trail.
  await page.goto('/audit-trail');
  await expect(
    page.getByText('hat festgelegt, welches KI-Modell welche Daten sehen darf'),
  ).toBeVisible();
});

test('a model name with spaces is refused with a field error', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/settings/models');
  await page.getByLabel('Claude: Modell für die Arbeit').fill('not a model');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Ungültige Eingabe.')).toBeVisible();
});

// Task_10: placeholders per connector, with an honest note on their limits.
test('the founder sees the placeholder note and switches placeholders per model', async ({
  page,
}) => {
  await createTenantViaApi(page.request);
  await page.goto('/settings/models');
  const note = page.getByRole('region', { name: 'Platzhalter statt Namen und Zahlen' });
  await expect(note.getByText(/Ein Schutz mit Lücken, kein Versprechen/)).toBeVisible();
  await expect(note.getByText(/Was nicht erkannt wird/)).toBeVisible();

  const claude = page.getByRole('switch', { name: /Platzhalter für Claude/ });
  const local = page.getByRole('switch', { name: /Platzhalter für das lokale Modell/ });
  await expect(claude).toHaveAttribute('aria-checked', 'true');
  await expect(local).toHaveAttribute('aria-checked', 'false');
  await local.click();
  await expect(local).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Ab dem nächsten Aufruf gilt die neue Zuordnung.')).toBeVisible();

  await page.reload();
  await expect(
    page.getByRole('switch', { name: /Platzhalter für das lokale Modell/ }),
  ).toHaveAttribute('aria-checked', 'true');
});

// Task_31: DeepSeek as a second cloud provider. The founder lets it replace
// Claude; a new company starts with Claude and DeepSeek sees nothing.
test('the founder lets DeepSeek replace Claude', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/settings/models');
  const connectors = page.getByRole('region', { name: 'Verbindungen' });
  await expect(
    connectors
      .getByRole('listitem')
      .filter({ hasText: 'DeepSeek (Cloud)' })
      .getByText('Kein Schlüssel'),
  ).toBeVisible();
  await expect(page.getByLabel('DeepSeek darf sehen')).toHaveValue('none');
  await expect(page.getByRole('switch', { name: /Platzhalter für DeepSeek/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  await page.getByLabel('Claude darf sehen').selectOption('none');
  await page.getByLabel('DeepSeek darf sehen').selectOption('internal');
  await page.getByLabel('DeepSeek: Modell der Entscheidungs-KI').fill('deepseek-flash');
  await page.getByLabel('DeepSeek: Modell für die Arbeit').fill('deepseek-v4-pro');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByText('Ab dem nächsten Aufruf gilt die neue Zuordnung.')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('DeepSeek darf sehen')).toHaveValue('internal');
  await expect(page.getByLabel('Claude darf sehen')).toHaveValue('none');
  await expect(page.getByLabel('DeepSeek: Modell für die Arbeit')).toHaveValue('deepseek-v4-pro');
});
