import { expect, test } from '@playwright/test';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_17: a company from the scenario "Schraubenhersteller". The founder opens
// the control room, starts the clock, sees it run by itself, pauses it, moves
// it one step by hand and starts a new run, which is a new company.

test('the founder starts, pauses and steps the clock and starts a new run', async ({ page }) => {
  const label = uniqueLabel();
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Probe',
      mailDomainLabel: label,
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller',
    },
  });
  expect(created.status()).toBe(201);
  await page.goto('/control-room');

  await expect(page.getByRole('heading', { level: 1, name: /Leitstand/ })).toBeVisible();
  const clock = page.locator('[data-tile="uhr"]');
  await expect(clock.locator('.clock-value')).toHaveText('Tag 0 · 08:00');
  await expect(clock.getByText('Nicht gestartet')).toBeVisible();
  await expect(clock.getByText(/Startwert 4711, Startkapital 50\.000\s€ Spielgeld/)).toBeVisible();
  // Beside the clock: the real costs of the run and the (still empty) event stream.
  await expect(page.locator('[data-tile="agentenkosten"]')).toContainText(
    'Noch keine Modellaufrufe',
  );
  const stream = page.locator('[data-tile="ereignisstrom"]');
  await expect(stream).toContainText('Noch keine Ereignisse');

  // Fastest tempo: one simulated hour every 1.25 s of real time.
  await clock.getByLabel('Tempo').selectOption('fast');
  await clock.getByRole('button', { name: 'Simulation starten' }).click();
  await expect(clock.getByText('Läuft')).toBeVisible();
  await expect(clock.locator('.clock-value')).toHaveText(/Tag 0 · Mo 09:00/, { timeout: 10_000 });

  await clock.getByRole('button', { name: 'Uhr anhalten' }).click();
  await expect(clock.getByText('Angehalten', { exact: true })).toBeVisible();
  const before = await clock.locator('.clock-value').textContent();
  const hour = Number(/(\d\d):00$/.exec(before ?? '')![1]);
  await clock.getByRole('button', { name: 'Ein Schritt' }).click();
  await expect(clock.locator('.clock-value')).toHaveText(
    new RegExp(`${String(hour + 1).padStart(2, '0')}:00$`),
  );

  // Every step of the clock shows up in the stream, on the company's clock.
  await expect(stream.locator('.event').first()).toBeVisible();
  await expect(stream.locator('.event-time').first()).toHaveText(/^\d\d:00$/);

  const run = page.locator('[data-tile="lauf"]');
  await expect(run.getByRole('heading', { name: 'Lauf 1' })).toBeVisible();
  await run.getByLabel('Passwort für den neuen Lauf').fill(PASSWORD);
  await run.getByRole('button', { name: 'Neuen Lauf starten' }).click();
  await expect(
    page.locator('[data-tile="lauf"]').getByRole('heading', { name: 'Lauf 2' }),
  ).toBeVisible();
  await expect(page.locator('[data-tile="uhr"] .clock-value')).toHaveText('Tag 0 · 08:00');
  // The new run has its own address; the old run keeps its login.
  const session = await page.request.get('/api/session');
  expect(((await session.json()) as { tenant: { mailDomain: string } }).tenant.mailDomain).toBe(
    `${label}-2.sim`,
  );
});

// Task_20: the first step brings the customers' requests of day 0; the tile
// "Auftragsbestand" shows the pieces they asked for and how many inquiries.
test('after the first step the order book shows the requests of the customers', async ({
  page,
}) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Markt',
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
  const book = page.locator('[data-tile="auftragsbestand"]');
  await expect(book).toContainText('Noch keiner');
  expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
  await page.reload();
  await expect(book.locator('.kpi-value')).toHaveText(/^[\d.]+\s*Stk\.$/);
  await expect(book.locator('.mini-facts')).toContainText('Anfragen');
  await expect(book.locator('.mini-facts')).toContainText('Bestellwünsche');
});

test('a company without a scenario has no clock', async ({ page }) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Ohne Szenario',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
    },
  });
  expect(created.status()).toBe(201);
  await page.goto('/control-room');
  await expect(page.getByText('Kein Szenario')).toBeVisible();
});
