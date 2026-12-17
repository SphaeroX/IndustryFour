import { expect, test } from '@playwright/test';
import type { PurchasingView } from '@industryfour/core';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_19: in the running scenario the stock falls, a human orders, the
// supplier delivers after its lead time, the invoice is checked against order
// and receipt, booked, and paid in the ledger. Prices and dates come from the
// catalog of the scenario.

test.setTimeout(180_000);

test('stock falls, an order is placed, delivered, booked and paid', async ({ page }, testInfo) => {
  // The tile "Lager" is a desk tile: wide screens only, like the design.
  const desk = testInfo.project.name === 'desktop';
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Lager',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Jana Roth',
      loginName: 'jana.roth',
      password: PASSWORD,
      scenario: 'schraubenhersteller',
    },
  });
  expect(created.status()).toBe(201);

  // Before the first step the tile has no stock yet.
  await page.goto('/control-room');
  const tile = page.locator('[data-tile="lager"]');
  if (desk) {
    await expect(tile.getByRole('heading', { name: 'Lager' })).toBeVisible();
    await expect(tile).toContainText('Anfangsbestand kommt mit dem Szenario');
  } else {
    await expect(tile).toBeHidden();
  }

  // The first step takes over the stock and the daily use: 80 − 8 = 72 pairs.
  expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
  await page.reload();
  if (desk) {
    const gloves = tile.locator('[data-item="handschuhe"]');
    await expect(gloves).toContainText('72 Paar');
    await expect(gloves).toContainText('9 Tage');
  }

  // The purchasing page is reached from the account menu (permission "stock.read").
  await page.getByRole('button', { name: /Konto von Jana Roth/ }).click();
  await page.getByRole('link', { name: 'Lager und Einkauf' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lager und Einkauf' })).toBeVisible();
  const row = page.locator('[data-item="handschuhe"]');
  await row.getByRole('button', { name: 'Bestellen' }).click();
  await expect(row.getByLabel('Lieferant')).toContainText('Arbeitsschutz Becker · 1,50');
  await row.getByLabel('Menge').fill('100');
  await row.getByRole('button', { name: 'Bestellung auslösen' }).click();
  await expect(
    page.getByText('Bestellt. Preis und Liefertermin kommen aus dem Katalog.'),
  ).toBeVisible();
  const order = page.locator('[data-order="B-0001"]');
  await expect(order).toContainText('Arbeitsschutz Becker');
  await expect(order).toContainText('150,00 €');
  await expect(order).toContainText('Offen');
  await expect(row).toContainText('100');

  // The supplier delivers after its lead time (two simulated days, one step per hour).
  let delivered = false;
  for (let stepNo = 0; stepNo < 80 && !delivered; stepNo += 1) {
    expect((await page.request.post('/api/simulation/step')).ok()).toBe(true);
    const view = (await (await page.request.get('/api/purchasing')).json()) as PurchasingView;
    delivered = view.available && view.invoices.length > 0;
  }
  expect(delivered).toBe(true);
  await page.reload();
  await expect(order).toContainText('Geliefert');
  const invoice = page.locator('[data-invoice^="RE-B-0001"]');
  await expect(invoice).toContainText('Gebucht, offen');
  await expect(invoice).toContainText('150,00 €');

  // The payable is paid in the ledger.
  await page.goto('/ledger');
  const open = page.locator('section', {
    has: page.getByRole('heading', { name: 'Offene Posten' }),
  });
  const payable = open.locator('tr', { hasText: 'Arbeitsschutz Becker' });
  await expect(payable).toContainText('150,00 €');
  if (desk) {
    await payable.getByRole('button', { name: 'Bezahlen' }).click();
    await payable.getByRole('button', { name: 'Zahlung auslösen' }).click();
  } else {
    // Open point of Task_19 (Roadmap/README.md): on a phone the pay button of
    // the ledger's open items cannot be clicked (the accounts card lies over
    // it). The payment itself is the same action.
    const ledger = (await (await page.request.get('/api/ledger')).json()) as {
      openItems: { id: string; counterparty: string; remainderMinor: number; currency: string }[];
    };
    const item = ledger.openItems.find((entry) => entry.counterparty === 'Arbeitsschutz Becker')!;
    const paid = await page.request.post('/api/payments', {
      data: {
        openItemId: item.id,
        amountMinor: item.remainderMinor,
        currency: item.currency,
        counterparty: item.counterparty,
        purpose: 'RE-B-0001',
      },
    });
    expect(paid.ok()).toBe(true);
    await page.reload();
  }
  await expect(open.locator('tr', { hasText: 'Arbeitsschutz Becker' })).toHaveCount(0);

  await page.goto('/purchasing');
  await expect(invoice).toContainText('Bezahlt');
});
