import { expect, test, type Page } from '@playwright/test';
import { withScriptLock } from './support/script-lock.ts';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_22: the founder hands in a product idea, the market research agent
// (scripted test model) writes and submits its report, the founder approves
// it and takes the project lead; project room and charter follow by themselves.

async function post(page: Page, url: string, data: object = {}) {
  const response = await page.request.post(url, { data });
  expect(response.ok(), `${url}: ${await response.text()}`).toBe(true);
  return response.json() as Promise<Record<string, unknown>>;
}

test('an idea runs through market report and decision into a project room', async ({ page }) => {
  // Quiet variant of the scenario: no customer mails take steps of the script.
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Vorhaben',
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
  // The first step opens the market with its product kinds.
  await post(page, '/api/simulation/step');

  await page.goto('/ventures');
  await expect(page.getByRole('heading', { level: 1, name: 'Produktentstehung' })).toBeVisible();
  await page.getByLabel('Name der Idee').fill('Edelstahlschrauben für Außenanlagen');
  await page.getByLabel('Beschreibung').fill('Rostfreie Schrauben für Zäune und Terrassen.');
  await page.getByRole('button', { name: 'Idee einbringen' }).click();
  await expect(page.getByText('Die Idee ist eingebracht.')).toBeVisible();
  const row = page.locator('[data-venture]').first();
  await expect(row).toContainText('Stufe 2 von 10');
  await expect(row).toContainText('In Arbeit');
  const ventureId = (await row.getAttribute('data-venture'))!;
  const venture = (await (await page.request.get(`/api/ventures/${ventureId}`)).json()) as {
    taskId: string;
  };

  // The run of market research: accept, read the market, write, submit.
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'task.accept', input: { taskId: venture.taskId } },
            { name: 'market_data.read', input: {} },
          ],
        },
        {
          toolCalls: [
            {
              name: 'venture.write_report',
              input: {
                ventureId,
                keyPoints: 'Stabile Nachfrage. Preisniveau hält.',
                demand: 'Die Nachfrage ist stabil.',
                priceLevel: 'Das Preisniveau liegt im Rahmen.',
                trend: 'Der Trend ist leicht positiv.',
                risks: 'Edelstahlpreise schwanken.',
                recommendation: 'go',
                recommendationText: 'Weiterverfolgen.',
              },
            },
          ],
        },
        { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
        { text: 'Marktbericht vorgelegt.' },
      ],
    });
    await post(page, '/api/simulation/step');
  });

  await page.getByRole('link', { name: 'Edelstahlschrauben für Außenanlagen' }).click();
  await expect(page.getByRole('heading', { name: 'Marktbericht, Fassung 1' })).toBeVisible();
  await expect(page.locator('[data-figure="demand_per_day"]')).toContainText('Stk./Tag');
  await expect(page.locator('[data-figure="price_level"]')).toContainText(
    'Werkzeugaufruf Marktdaten',
  );
  const meter = page.getByRole('progressbar', { name: 'Produktentstehung' });
  await expect(meter).toContainText('Stufe 2 von 10: Marktanalyse');
  await expect(page.getByText(/Als Nächstes: Entscheidung über den Marktbericht/)).toBeVisible();

  await expect(page.getByRole('heading', { name: 'Entscheidung über Fassung 1' })).toBeVisible();
  await page.getByLabel('Freigeben').check();
  const session = (await (await page.request.get('/api/session')).json()) as {
    actor: { id: string };
  };
  await page.getByLabel('Projektleitung').selectOption(session.actor.id);
  await page.getByRole('button', { name: 'Entscheiden' }).click();
  await expect(page.getByText('Wartet auf Projektleitung').first()).toBeVisible();
  await expect(meter).toContainText('Stufe 3 von 10: Projektstart');

  // Taking the lead starts project, room and charter.
  const lead = (await (await page.request.get(`/api/ventures/${ventureId}`)).json()) as {
    taskId: string;
  };
  await post(page, `/api/tasks/${lead.taskId}/accept`);
  await page.reload();
  await page.getByRole('link', { name: 'Zum Projektraum' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Edelstahlschrauben für Außenanlagen' }),
  ).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'Produktentstehung' })).toContainText(
    'Stufe 4 von 10: Konstruktion',
  );
  await expect(page.getByText('Projektauftrag: Edelstahlschrauben für Außenanlagen')).toBeVisible();
  await expect(page.getByText('Marktbericht: Edelstahlschrauben für Außenanlagen')).toBeVisible();
});
