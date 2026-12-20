import { expect, test, type Page } from '@playwright/test';
import { withScriptLock } from './support/script-lock.ts';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_43 (target scenario of the user, shortened in the browser): in a
// simulated company the CEO hires the HR team lead on the org chart; the HR
// agent (scripted test model) proposes a new position from the catalog; the
// CEO approves it in the popup "Freigaben" over the canvas, and only then the
// position stands on the org chart. The full run from the idea to sales is
// covered through the interface of the server (tests/integration/scenarios).

async function post(page: Page, url: string, data: object = {}) {
  const response = await page.request.post(url, { data });
  expect(response.ok(), `${url}: ${await response.text()}`).toBe(true);
  return response.json() as Promise<Record<string, unknown>>;
}

const work = (page: Page) => page.getByRole('toolbar', { name: 'Arbeit' });

test('the CEO hires HR on the org chart; a position HR proposes exists only after the yes', async ({
  page,
}) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Idee',
      mailDomainLabel: uniqueLabel(),
      operatingMode: 'simulation',
      displayName: 'Petra Lang',
      loginName: 'petra.lang',
      password: PASSWORD,
      scenario: 'schraubenhersteller-ruhig',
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
  await post(page, '/api/simulation/step');

  // The CEO hires the HR team lead from the catalog, right on the org chart.
  await page.goto('/organization');
  // "Stelle besetzen" on the org chart (desktop and phone), kind: agent from the catalog.
  await page.locator('.page-actions').getByRole('button', { name: 'Stelle besetzen' }).click();
  await page.getByLabel('Art', { exact: true }).selectOption('catalog');
  const panel = page.locator('aside.detail');
  await expect(panel.getByRole('heading', { name: 'Agenten-Katalog' })).toBeVisible();
  await panel.locator('.catalog-item', { hasText: 'Teamleitung HR' }).click();
  await panel.getByLabel('Name').fill('HR-Agent');
  await panel.getByRole('button', { name: 'Einstellen' }).click();
  await expect(page).toHaveURL(/\/organization\/[0-9a-f-]{36}$/);
  const hrId = page.url().split('/').at(-1)!;
  await expect(page.locator(`[data-node="${hrId}"]`)).toContainText('Teamleitung HR');

  // HR proposes a position from the catalog (test model, one simulation step).
  await withScriptLock(page, async () => {
    await post(page, '/api/messages', {
      recipientId: hrId,
      body: 'Wir brauchen jemanden für die IT.',
    });
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            {
              name: 'agent_hiring.request',
              input: { templateCode: 'it', displayName: 'IT-Agent', reason: 'Software' },
            },
          ],
        },
      ],
    });
    await post(page, '/api/simulation/step');
  });

  // Nothing on the org chart before the decision; the CEO decides in the popup.
  await page.goto('/organization');
  await expect(page.locator('.org-node', { hasText: 'IT-Agent' })).toHaveCount(0);
  await expect(work(page).getByRole('button', { name: /Freigaben/ })).toContainText('1');
  await work(page)
    .getByRole('button', { name: /Freigaben/ })
    .click();
  const approvals = page.getByRole('dialog', { name: 'Freigaben' });
  await approvals
    .locator('.list-item', { hasText: 'Einstellung aus dem Katalog vorschlagen' })
    .click();
  const card = approvals.locator('article.decision');
  await expect(card).toContainText('IT-Agent');
  await card.getByRole('button', { name: 'Genehmigen' }).click();
  await expect(card.locator('.decision-head .badge')).toHaveText('Genehmigt');
  await page.keyboard.press('Escape');

  // Now the position stands on the org chart, below the HR team lead.
  await expect(page.locator('.org-node', { hasText: 'IT-Agent' })).toBeVisible();
  const actors = (await (await page.request.get('/api/actors')).json()) as {
    displayName: string;
    supervisorId: string | null;
    kind: string;
  }[];
  expect(actors.find((actor) => actor.displayName === 'IT-Agent')).toMatchObject({
    kind: 'agent',
    supervisorId: hrId,
  });
});
