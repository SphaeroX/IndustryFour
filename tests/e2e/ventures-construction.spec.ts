import { expect, test, type Page } from '@playwright/test';
import { withScriptLock } from './support/script-lock.ts';
import { PASSWORD, uniqueLabel } from './support/tenants.ts';

// Task_23: after the project start the design agent (scripted test model)
// writes requirements, bill of materials and routing; the founder, lead of the
// project, approves them on the page of the venture. Then the same agent writes
// the hints on regulations, which the page marks as no legal advice; after the
// confirmation the costing runs (Task_24).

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

test('construction and regulations run through the decisions of the lead', async ({ page }) => {
  const created = await page.request.post('/api/tenants', {
    data: {
      tenantName: 'Schraubenwerk Konstruktion',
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
    productKind: 'normschrauben',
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

  await page.goto(`/ventures/${ventureId}`);
  const meter = page.getByRole('progressbar', { name: 'Produktentstehung' });
  await expect(meter).toContainText('Stufe 4 von 10: Konstruktion');
  await expect(
    page.getByText(/Als Nächstes: Entscheidung über die Unterlagen der Stufe/),
  ).toBeVisible();
  const documents = page.getByRole('region', { name: 'Unterlagen der Stufe Konstruktion' });
  await expect(documents.locator('[data-document]')).toHaveCount(3);
  await expect(documents).toContainText('Stückliste, Fassung');
  await page.getByLabel('Freigeben').check();
  await expect(page.getByLabel('Projektleitung')).toHaveCount(0);
  await page.getByRole('button', { name: 'Entscheiden' }).click();
  await expect(meter).toContainText('Stufe 5 von 10: Vorschriften');

  // The same agent writes the hints on regulations.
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
  await page.reload();
  await expect(page.getByText('Hinweise, keine Rechtsberatung')).toBeVisible();
  const notes = page.getByRole('region', { name: 'Unterlagen der Stufe Vorschriften' });
  await expect(notes).toContainText('Sim-Katalog Kennzeichnung, Nr. 4');
  await expect(notes).toContainText('Keine Rechtsberatung');
  await page.getByLabel('Freigeben').check();
  await page.getByRole('button', { name: 'Entscheiden' }).click();
  await expect(meter).toContainText('Stufe 6 von 10: Kalkulation');
  // Since Task_24 accounting works on the costing (approved by the user, 18.12.2026).
  await expect(page.getByText('In Arbeit').first()).toBeVisible();
});
