import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { withScriptLock } from './support/script-lock.ts';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_26: an order of the running scenario followed in the browser from the
// payment back to the customer mail. The founder answers the request of day 0;
// the customer accepts on day 1, the machine makes the goods, they leave with
// the invoice and the customer pays (variant without shipping days and payment
// term). From the payment in the ledger one click leads to the order, from there
// to the customer mail (task of the request) and to the machine.

const SCENARIO = JSON.parse(
  readFileSync(
    new URL('../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
    'utf8',
  ),
) as { customers: unknown[]; productKinds: unknown[] };
const WORDING_CALLS = SCENARIO.customers.length * SCENARIO.productKinds.length * 2;
const LETTER = 'Vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen wie folgt an.';

async function post(page: Page, url: string, data: object = {}) {
  const response = await page.request.post(url, { data });
  expect(response.ok(), `${url}: ${await response.text()}`).toBe(true);
  return response.json() as Promise<Record<string, unknown>>;
}

async function paid(page: Page): Promise<boolean> {
  const ledger = (await (await page.request.get('/api/ledger')).json()) as {
    entries?: { kind: string }[];
  };
  return (ledger.entries ?? []).some((entry) => entry.kind === 'payment_in');
}

test('from the payment in the ledger to the order and back to the customer mail', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Abwicklung',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller-abwicklung',
    },
  });
  expect(created.status()).toBe(201);
  await post(page, '/api/model-settings', {
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling: 'strictly_confidential',
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
  });

  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        ...Array.from({ length: WORDING_CALLS }, () => ({ text: 'Guten Tag.' })),
        {
          text: JSON.stringify({
            category: 'anfrage',
            confidence: 'high',
            reason: 'Kundenanfrage',
            fields: {},
          }),
        },
      ],
    });
    await post(page, '/api/simulation/step');
  });
  const tasks = (await (await page.request.get('/api/tasks')).json()) as {
    mine: { id: string; typeCode: string }[];
    others: { id: string; typeCode: string }[];
  };
  const request = [...tasks.mine, ...tasks.others].find(
    (task) => task.typeCode === 'kundenanfrage',
  );
  expect(request).toBeDefined();
  const taskId = request!.id;

  // The founder prices, drafts and sends the offer (a human needs no approval).
  await post(page, '/api/market-offers', { productKind: 'normschrauben', priceMinor: 4500 });
  await post(page, `/api/tasks/${taskId}/offer`, { letter: LETTER });
  await post(page, `/api/tasks/${taskId}/offer/send`, { revision: 1 });

  // The company runs until the customer paid. Under the lock: model calls of this
  // company (classifications, agent runs) take no answer meant for another test.
  await withScriptLock(page, async () => {
    for (let i = 0; i < 72 && !(await paid(page)); i++) await post(page, '/api/simulation/step');
  });
  expect(await paid(page)).toBe(true);

  // From the payment in the ledger to the order.
  await page.goto('/ledger');
  const payment = page.locator('tr', { hasText: 'Zahlungseingang' });
  await expect(payment).toBeVisible();
  // The ledger fits the phone: wide tables scroll in their own frame instead of
  // widening the page (the phone would zoom out and clicks would miss).
  const width = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
  await payment.getByRole('link', { name: 'Auftrag' }).click();
  await expect(page).toHaveURL(/\/sales-orders\//);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Auftrag Nr. 1');
  await expect(page.locator('.page-sub')).toContainText('Bezahlt');
  const chain = page.locator('[data-chain="sales-order"]');
  await expect(chain.locator('[data-link="invoice"]')).toContainText('RE-1');
  await expect(chain.locator('[data-link="payment"]')).toContainText('720,00');
  await expect(chain.locator('[data-link="complaint"]')).toHaveText('Keine');
  const orderUrl = page.url();

  // To the machine that made the goods.
  await chain.locator('[data-link="production"]').getByRole('link').click();
  await expect(page).toHaveURL(/\/machines\//);

  // Back to the order, then to the customer mail (the task of the request).
  await page.goto(orderUrl);
  await chain.locator('[data-link="mail"]').getByRole('link', { name: 'Anfrage Nr. 1' }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}$`));
  // The task page leads to the order again.
  await page.getByRole('link', { name: 'Verkettung ansehen' }).click();
  await expect(page).toHaveURL(orderUrl);
});
