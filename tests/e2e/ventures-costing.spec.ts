import { expect, test, type Page } from '@playwright/test';
import { withScriptLock } from './support/script-lock.ts';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_24: after construction and regulations (decided through the server) the
// accounting agent (scripted test model) proposes the price; the costs on the
// page are the system's. The founder approves the price, the marketing agent
// writes copy and campaign plan, the page names the simplification of the
// campaign, and with the approval the product is sellable and the budget booked.

async function post(page: Page, url: string, data: object = {}) {
  const response = await page.request.post(url, { data });
  expect(response.ok(), `${url}: ${await response.text()}`).toBe(true);
  return response.json() as Promise<Record<string, unknown>>;
}

async function venture(page: Page, id: string) {
  return (await (await page.request.get(`/api/ventures/${id}`)).json()) as {
    taskId: string;
    stageKey: string;
  };
}

async function decide(page: Page, ventureId: string, extra: object = {}) {
  const view = (await (await page.request.get(`/api/ventures/${ventureId}`)).json()) as {
    submitted: { version: number; contentHash: string };
  };
  await post(page, `/api/ventures/${ventureId}/decision`, {
    decision: 'approve',
    version: view.submitted.version,
    contentHash: view.submitted.contentHash,
    ...extra,
  });
}

test('costing and marketing make the product sellable', async ({ page }) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Kalkulation',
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
  const session = (await (await page.request.get('/api/session')).json()) as {
    actor: { id: string };
  };

  // Idea and market report as in Task_22, here through the interface of the server.
  const idea = (await post(page, '/api/ventures', {
    title: 'Edelstahlschrauben für Außenanlagen',
    description: 'Rostfreie Schrauben für Zäune und Terrassen.',
    productKind: 'edelstahlschrauben',
  })) as { venture: { ventureId: string } };
  const ventureId = idea.venture.ventureId;
  const analysis = await venture(page, ventureId);
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'task.accept', input: { taskId: analysis.taskId } },
            { name: 'market_data.read', input: {} },
          ],
        },
        {
          toolCalls: [
            {
              name: 'venture.write_report',
              input: {
                ventureId,
                keyPoints: 'Stabile Nachfrage.',
                demand: 'Stabil.',
                priceLevel: 'Im Rahmen.',
                trend: 'Leicht positiv.',
                risks: 'Rohstoffpreise.',
                recommendation: 'go',
                recommendationText: 'Weiterverfolgen.',
              },
            },
          ],
        },
        { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
        { text: 'Vorgelegt.' },
      ],
    });
    await post(page, '/api/simulation/step');
  });
  await decide(page, ventureId, { leadId: session.actor.id });
  await post(page, `/api/tasks/${(await venture(page, ventureId)).taskId}/accept`);

  // The design agent writes the three documents of the construction.
  const construction = await venture(page, ventureId);
  expect(construction.stageKey).toBe('construction');
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'task.accept', input: { taskId: construction.taskId } },
            { name: 'venture.view', input: { ventureId } },
          ],
        },
        {
          toolCalls: [
            {
              name: 'venture.write_document',
              input: {
                ventureId,
                documentType: 'requirements-spec',
                fields: {
                  product: 'Edelstahlschraube M8',
                  purpose: 'Befestigung im Außenbereich.',
                  requirements: [{ requirement: 'Korrosionsbeständig', priority: 'must' }],
                  properties: [
                    { property: 'werkstoff', value: 'edelstahl-a2' },
                    { property: 'abmessung', value: 'm8' },
                    { property: 'beschichtung', value: 'ohne' },
                  ],
                },
              },
            },
            {
              name: 'venture.write_document',
              input: {
                ventureId,
                documentType: 'bill-of-materials',
                fields: {
                  product: 'Edelstahlschraube M8',
                  per: 1000,
                  items: [
                    { position: 1, article: 'draht-2mm', quantity: { value: 5, unit: 'kg' } },
                  ],
                },
              },
            },
            {
              name: 'venture.write_document',
              input: {
                ventureId,
                documentType: 'routing',
                fields: {
                  product: 'Edelstahlschraube M8',
                  steps: [
                    {
                      step: 1,
                      operation: 'Kopf pressen',
                      machine: 'presse-1',
                      cycleTime: { value: 1, unit: 's' },
                    },
                  ],
                },
              },
            },
          ],
        },
        { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
        { text: 'Unterlagen vorgelegt.' },
      ],
    });
    await post(page, '/api/simulation/step');
  });

  await decide(page, ventureId);
  const regulations = await venture(page, ventureId);
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'task.accept', input: { taskId: regulations.taskId } },
            {
              name: 'venture.write_document',
              input: {
                ventureId,
                documentType: 'regulatory-notes',
                fields: {
                  product: 'Edelstahlschraube M8',
                  notes: [
                    { requirement: 'stoffe-svhc', relevance: 'Die Stoffliste ist zu prüfen.' },
                    {
                      requirement: 'edelstahl-kennzeichnung',
                      relevance: 'Edelstahl A2 ist gewählt.',
                    },
                  ],
                },
              },
            },
          ],
        },
        { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
        { text: 'Hinweise vorgelegt.' },
      ],
    });
    await post(page, '/api/simulation/step');
  });
  await decide(page, ventureId);

  // The accounting agent proposes the price; the costs it writes are replaced.
  const costing = await venture(page, ventureId);
  expect(costing.stageKey).toBe('costing');
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'task.accept', input: { taskId: costing.taskId } },
            {
              name: 'venture.write_document',
              input: {
                ventureId,
                documentType: 'costing',
                fields: {
                  product: 'Edelstahlschraube M8',
                  lotSize: { value: 1, unit: 'Stk' },
                  costs: [
                    {
                      item: 'Erfunden',
                      kind: 'material',
                      amount: { amountMinor: 1, currency: 'EUR' },
                    },
                  ],
                  salesPrice: { amountMinor: 9900, currency: 'EUR' },
                  notes: 'Knapp unter dem Preisniveau des Markts.',
                },
              },
            },
          ],
        },
        { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
        { text: 'Kalkulation vorgelegt.' },
      ],
    });
    await post(page, '/api/simulation/step');
  });

  await page.goto(`/ventures/${ventureId}`);
  const meter = page.getByRole('progressbar', { name: 'Produktentstehung' });
  await expect(meter).toContainText('Stufe 6 von 10: Kalkulation');
  const sheet = page.getByRole('region', { name: 'Unterlagen der Stufe Kalkulation' });
  await expect(sheet).toContainText('draht-2mm');
  await expect(sheet).not.toContainText('Erfunden');
  await expect(sheet).toContainText('Knapp unter dem Preisniveau');
  await page.getByLabel('Freigeben').check();
  await page.getByRole('button', { name: 'Entscheiden' }).click();
  await expect(meter).toContainText('Stufe 7 von 10: Marktauftritt');
  const product = page.getByRole('region', { name: /Produkt: Edelstahlschraube M8/ });
  await expect(product).toContainText('Preis freigegeben');
  await expect(product).toContainText('99,00');

  // The marketing agent writes copy and campaign plan.
  const marketing = await venture(page, ventureId);
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'task.accept', input: { taskId: marketing.taskId } },
            {
              name: 'venture.write_document',
              input: {
                ventureId,
                documentType: 'product-copy',
                fields: {
                  productName: 'Edelstahlschraube M8',
                  shortText: 'Rostfrei für Zaun und Terrasse.',
                  longText: 'Die Edelstahlschraube M8 aus A2 hält im Freien, ohne zu rosten.',
                },
              },
            },
            {
              name: 'venture.write_document',
              input: {
                ventureId,
                documentType: 'campaign-plan',
                fields: {
                  product: 'Edelstahlschraube M8',
                  budget: { amountMinor: 300_000, currency: 'EUR' },
                  days: 14,
                  audience: 'Metallbau',
                  channels: 'Fachzeitschrift',
                  message: 'Rostfrei und sofort lieferbar.',
                },
              },
            },
          ],
        },
        { toolCalls: [{ name: 'venture.submit_report', input: { ventureId } }] },
        { text: 'Marktauftritt vorgelegt.' },
      ],
    });
    await post(page, '/api/simulation/step');
  });
  await page.reload();
  await expect(page.getByText('Vereinfachung der Simulation').first()).toBeVisible();
  const copy = page.getByRole('region', { name: 'Unterlagen der Stufe Marktauftritt' });
  await expect(copy.locator('[data-document]')).toHaveCount(2);
  await page.getByLabel('Freigeben').check();
  await page.getByRole('button', { name: 'Entscheiden' }).click();
  await expect(meter).toContainText('Stufe 8 von 10: Verkauf');
  await expect(product).toContainText('Verkaufsfähig');
  await expect(page.getByText('Ruht').first()).toBeVisible();
});
