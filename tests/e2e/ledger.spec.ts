import { expect, test } from '@playwright/test';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_18: the simulated bank and the ledger in the browser. Before the first
// step the tile "Kontostand" has no balance; one step opens the account with
// the start capital, pays the salaries of the month and the account fee. The
// ledger names what the simulation leaves out.

test('the balance appears after the first step and the ledger shows bookings and statement', async ({
  page,
}) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Buch',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller',
    },
  });
  expect(created.status()).toBe(201);
  await page.goto('/control-room');
  const tile = page.locator('[data-tile="kontostand"]');
  await expect(tile.getByRole('heading', { name: 'Kontostand' })).toBeVisible();
  await expect(tile).toContainText('Noch keiner');
  await expect(tile).toContainText('Startkapital wird beim Start gebucht');

  // One step by hand before the clock was started (as the API allows it).
  expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
  await page.reload();
  // 50.000 € start capital − 18.500 € salaries − 9 € account fee.
  await expect(tile.locator('.kpi-value')).toHaveText('31.491€');
  await expect(tile).toContainText('Erster Tag des Laufs');
  await expect(tile).toContainText('Spielgeld · Hauptbuch');

  // The ledger is reached from the account menu (permission "ledger.read").
  await page.getByRole('button', { name: /Konto von Petra Lang/ }).click();
  await page.getByRole('link', { name: 'Hauptbuch und Bank' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Hauptbuch' })).toBeVisible();
  await expect(page.getByText('Vereinfachte Buchführung der Simulation')).toBeVisible();
  await expect(page.getByText(/Ohne Steuern, Umsatzsteuer, Sozialabgaben/)).toBeVisible();
  await expect(page.getByText(/Alle Prüfsummen stimmen/)).toBeVisible();
  const journal = page.locator('section', {
    has: page.getByRole('heading', { name: 'Buchungen' }),
  });
  await expect(journal).toContainText('Startkapital laut Szenario');
  await expect(journal).toContainText('Gehälter 2027-01');
  const statement = page.locator('section', {
    has: page.getByRole('heading', { name: /Kontoauszug SIM-/ }),
  });
  await expect(statement).toContainText('31.491,00 €');
  await expect(page.getByText('Keine offenen Posten.')).toBeVisible();
});
