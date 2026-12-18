import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { withScriptLock } from './support/script-lock.ts';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_25: a customer request of the running scenario followed in the browser up
// to the order. The founder sets the missing offer price on the task page, the
// sales agent (scripted test model) drafts and asks to send, the founder sees the
// terms of the offer on the approval card and approves, and on the next company
// day the customer accepts (rule set of the market): the task page names the order.

const SCENARIO = JSON.parse(
  readFileSync(
    new URL('../../apps/server/scenarios/schraubenhersteller.json', import.meta.url),
    'utf8',
  ),
) as { customers: unknown[]; productKinds: unknown[] };
/** First step: the wording of every customer, product kind and concern (2 kinds). */
const WORDING_CALLS = SCENARIO.customers.length * SCENARIO.productKinds.length * 2;
const LETTER = 'Vielen Dank für Ihre Anfrage. Gern bieten wir Ihnen wie folgt an.';

async function post(page: Page, url: string, data: object = {}) {
  const response = await page.request.post(url, { data });
  expect(response.ok(), `${url}: ${await response.text()}`).toBe(true);
  return response.json() as Promise<Record<string, unknown>>;
}

async function modelSettings(page: Page, testCeiling: string) {
  await post(page, '/api/model-settings', {
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling,
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
  });
}

async function offerStatus(page: Page, taskId: string): Promise<string | null> {
  const view = (await (await page.request.get(`/api/tasks/${taskId}/offer`)).json()) as {
    offer: { status: string } | null;
  };
  return view.offer?.status ?? null;
}

test('a customer request becomes an order, the sending approved by a human', async ({ page }) => {
  test.setTimeout(120_000);
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Angebote',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller-angebote',
    },
  });
  expect(created.status()).toBe(201);
  await modelSettings(page, 'strictly_confidential');

  // First step: the wording of the customers, then the mail of day 0 is classified.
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

  // No offer price yet: the founder sets it on the task page.
  await page.goto(`/tasks/${taskId}`);
  const offer = page.locator('section.card', { hasText: 'Kein Angebotspreis' });
  await expect(offer).toBeVisible();
  // The task page fits the phone: long agent names in the facts wrap instead of
  // widening the page (the phone would zoom out and clicks would miss).
  const width = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(width[0]).toBeLessThanOrEqual(width[1]!);
  await offer.getByLabel(/Angebotspreis je/).fill('45,00');
  await offer.getByRole('button', { name: 'Angebotspreis festlegen' }).click();
  await expect(page.getByLabel('Anschreiben')).toBeVisible();

  // The founder asks the sales agent; in its run it drafts and asks to send.
  const agentId = (
    (await (await page.request.get(`/api/tasks/${taskId}`)).json()) as {
      assignee: { id: string; kind: string };
    }
  ).assignee;
  expect(agentId.kind).toBe('agent');
  await withScriptLock(page, async () => {
    await post(page, '/api/messages', {
      recipientId: agentId.id,
      body: 'Bitte erstelle das Angebot zur Kundenanfrage.',
    });
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'task.accept', input: { taskId } },
            { name: 'offer.draft', input: { taskId, letter: LETTER } },
          ],
        },
        { toolCalls: [{ name: 'offer.send', input: { taskId, revision: 1 } }] },
      ],
    });
    await post(page, '/api/simulation/step');
  });
  // From here on no model call of this company (the next mails go to a human).
  await modelSettings(page, 'none');
  expect(await offerStatus(page, taskId)).toBe('draft');

  // The approval card shows what goes out: the terms of the offer.
  await page.goto('/approvals');
  await page.locator('.list-item', { hasText: 'Angebot an einen Kunden schicken' }).click();
  const card = page.locator('article.decision');
  const terms = card.locator('section.card', { hasText: 'Angebot Nr. 1' });
  await expect(terms).toBeVisible();
  await expect(terms).toContainText('16.000');
  await expect(terms).toContainText('45,00');
  await expect(terms).toContainText(LETTER);
  await card.getByRole('button', { name: 'Genehmigen' }).click();
  await expect(card.locator('.decision-head .badge')).toHaveText('Genehmigt');

  await page.goto(`/tasks/${taskId}`);
  await expect(page.locator('section.card', { hasText: 'Angebot Nr. 1' })).toContainText(
    'Versandt',
  );

  // The customer decides in the first step of the next company day.
  for (let i = 0; i < 30 && (await offerStatus(page, taskId)) === 'sent'; i++) {
    await post(page, '/api/simulation/step');
  }
  await page.reload();
  const accepted = page.locator('section.card', { hasText: 'Angebot Nr. 1' });
  await expect(accepted).toContainText('Angenommen');
  await expect(accepted).toContainText('Auftrag');
  await expect(accepted).toContainText('Nr. 1');
});
