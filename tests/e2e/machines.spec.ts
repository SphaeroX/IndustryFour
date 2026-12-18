import { expect, test } from '@playwright/test';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_21: the founder of a simulated company puts an order on a machine, sees
// it run in the control room, reports a fault by hand and finds it on the page
// of the machine; the tile of the figure says its definition.

test('an order runs, a fault is reported and shows on the machine', async ({ page }) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Maschinen',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller',
    },
  });
  expect(created.status()).toBe(201);

  // Before the first shift hour: machines are off, the figure has no data yet.
  await page.goto('/control-room');
  const tile = page.locator('[data-tile="maschinen"]');
  await expect(tile.locator('[data-machine="presse-1"]')).toContainText('Aus');
  await expect(page.locator('[data-tile="oee"]')).toContainText('Noch keine Daten');

  // The first step opens the market: its product kinds are what an order makes.
  expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
  await page.goto('/machines');
  await expect(page.getByRole('heading', { level: 1, name: 'Maschinen' })).toBeVisible();
  await page
    .getByRole('combobox', { name: 'Maschine', exact: true })
    .selectOption({ label: 'Kaltumformpresse 1' });
  await page.getByLabel('Gutteile').fill('5000');
  await page.getByRole('button', { name: 'Auftrag anlegen' }).click();
  await expect(page.getByText(/Fertigungsauftrag F-0001 ist angelegt/)).toBeVisible();
  await expect(page.locator('[data-order="F-0001"]')).toContainText('In Arbeit');

  // One hour of the clock: the press runs; the figure shows its three factors.
  expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
  await page.goto('/control-room');
  await expect(tile.locator('[data-machine="presse-1"]')).toContainText('Läuft');
  const oee = page.locator('[data-tile="oee"]');
  await expect(oee).toContainText('Ziel 75 %');
  await expect(oee).toContainText('Verfügbarkeit × Leistung × Qualität, heute');
  await expect(oee.locator('.source-tag')).toHaveAttribute('title', /ISO 22400-2/);

  await page.goto('/machines');
  await page.getByRole('link', { name: 'Kaltumformpresse 1' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Kaltumformpresse 1' })).toBeVisible();
  await page.getByLabel('Was ist los?').fill('Lautes Klopfen am Stempel, Maschine angehalten.');
  await page.getByRole('button', { name: 'Störung melden' }).click();
  await expect(page.getByText(/Die Störung ist gemeldet/)).toBeVisible();
  const faults = page.locator('section', { has: page.getByRole('heading', { name: 'Störungen' }) });
  await expect(faults).toContainText('Manuelle Störmeldung');
  await expect(faults).toContainText('Lautes Klopfen am Stempel');
  await expect(faults.locator('.badge')).toHaveText('Offen');
  // While the fault is open there is no second report.
  await expect(page.getByRole('button', { name: 'Störung melden' })).toHaveCount(0);

  await page.goto('/control-room');
  await expect(tile).toHaveClass(/is-error/);
  await expect(tile.locator('[data-machine="presse-1"]')).toContainText('Störung');
});
