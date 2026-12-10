import { expect, test, type Page } from '@playwright/test';
import { withScriptLock } from './support/script-lock.ts';
import { createTenantViaApi, PASSWORD } from './support/tenants.ts';

// Task_16: a project room in the browser. The CEO creates a project, takes in a
// person and an agent, names the agent in the room and puts a task on the board;
// the person writes a requirements specification in two versions and submits it;
// the CEO (a human, not the author) approves it; the versions are compared.
// The test model plays the answer of the agent (no real model).

test.describe.configure({ timeout: 180_000 });

async function post<T>(page: Page, url: string, data: object): Promise<T> {
  const response = await page.request.post(url, { data });
  expect(response.status(), `${url}: ${await response.text()}`).toBeLessThan(300);
  return (await response.json()) as T;
}

const LENA_PASSWORD = 'lena-geheim-12345';

async function loginAs(page: Page, email: string, password: string) {
  await post(page, '/api/session', { email, password });
}

test('a project room from start to an approved requirements specification', async ({ page }) => {
  await page.request.get('/api/health');
  const ceoEmail = await createTenantViaApi(page.request);
  await loginAs(page, ceoEmail, PASSWORD);
  await post(page, '/api/model-settings', {
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling: 'strictly_confidential',
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
  });
  await post(page, '/api/goals', { title: 'Neues Produkt bis Tag 40' });
  const lena = await post<{ actor: { id: string; email: string } }>(page, '/api/actors', {
    displayName: 'Lena Konstrukteurin',
    roleTitle: 'Konstruktion',
    roleTemplate: 'employee',
    password: LENA_PASSWORD,
  });
  const agent = await post<{ actor: { id: string } }>(page, '/api/actors', {
    kind: 'agent',
    displayName: 'Projektleiter-Agent',
    roleTitle: 'Projektleitung',
  });
  await post(page, '/api/operating-budgets', {
    actorId: agent.actor.id,
    amountMinor: 1000,
    currency: 'USD',
  });
  await post(page, `/api/agents/${agent.actor.id}/profile`, {
    mission: 'Leitet Projekte.',
    tools: ['project.view', 'project.post'],
  });

  // The CEO creates the project in the browser and is its lead.
  await page.goto('/project-rooms');
  await page.getByRole('button', { name: 'Projekt anlegen' }).click();
  await page.getByLabel('Name').fill('Bilderrahmen-Schraube');
  await page.getByLabel('Ziel des Projekts').fill('Produkt bis Tag 40 im Verkauf');
  await page.getByLabel('Unternehmensziel').selectOption({ label: 'Neues Produkt bis Tag 40' });
  const ceo = (await (await page.request.get('/api/session')).json()) as {
    actor: { id: string };
  };
  await page.getByLabel('Projektleitung').selectOption(ceo.actor.id);
  await page.locator('form').getByRole('button', { name: 'Projekt anlegen' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Bilderrahmen-Schraube' }),
  ).toBeVisible();
  const projectUrl = page.url();

  // A person and an agent take part.
  // "Teilnehmer" opens and closes the form: wait until a person is in before
  // opening it again, or the second click closes the form while the first is saved.
  const participants = page.locator('.participants');
  for (const [id, name] of [
    [lena.actor.id, 'Lena Konstrukteurin'],
    [agent.actor.id, 'Projektleiter-Agent'],
  ] as const) {
    await page.getByRole('button', { name: 'Teilnehmer', exact: true }).click();
    await page.getByLabel('Mensch oder Agent').selectOption(id);
    await page.getByRole('button', { name: 'Aufnehmen' }).click();
    await expect(participants).toContainText(name);
    await expect(page.getByLabel('Mensch oder Agent')).toHaveCount(0);
  }
  await expect(participants).toContainText('Lena Konstrukteurin');
  await expect(participants).toContainText('Projektleiter-Agent');

  // Named in the room, the agent answers there (scripted test model).
  const project = projectUrl.split('/').pop()!;
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            {
              name: 'project.post',
              input: { projectId: project, body: 'Ich lege die Stückliste an.' },
            },
          ],
        },
        { text: 'Erledigt.' },
      ],
    });
    await page.getByLabel('Nachricht').fill('@Projektleiter-Agent bitte Stückliste anstoßen.');
    await page.getByRole('button', { name: 'Senden' }).click();
    await expect(page.locator('.mention', { hasText: '@Projektleiter-Agent' })).toBeVisible();
    await expect(page.locator('.msg-agent')).toContainText('Ich lege die Stückliste an.', {
      timeout: 60_000,
    });
  });

  // A task on the board of the project.
  await page.getByRole('button', { name: 'Aufgabe anlegen' }).first().click();
  await page.getByLabel('Titel').fill('Stückliste erstellen');
  await page.locator('#room-task-assignee').selectOption(lena.actor.id);
  await page.locator('form').getByRole('button', { name: 'Aufgabe anlegen' }).click();
  await expect(page.getByRole('region', { name: 'Offen' })).toContainText('Stückliste erstellen');

  // Lena writes the requirements specification in two versions and submits it.
  await loginAs(page, lena.actor.email, LENA_PASSWORD);
  await page.goto(projectUrl);
  await page.getByRole('link', { name: 'Dokument anlegen' }).click();
  await page.getByLabel('Dokumenttyp').selectOption({ label: 'Lastenheft' });
  await page.getByLabel('Titel *').fill('Lastenheft Bilderrahmen-Schraube');
  await page.getByRole('button', { name: 'Dokument anlegen' }).click();
  // The structure is checked: the required fields are named.
  await expect(page.locator('.field-error').first()).toBeVisible();
  await page.getByLabel('Produkt *').fill('Bilderrahmen-Schraube');
  await page.getByLabel('Einsatzzweck *').fill('Bilderrahmen an Holzwand befestigen');
  await page.getByLabel('Anforderung *').fill('Hält 5 kg');
  await page.getByLabel('Priorität *').selectOption('must');
  await page.getByRole('button', { name: 'Dokument anlegen' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Lastenheft Bilderrahmen-Schraube',
  );
  await page.getByRole('button', { name: 'Neue Version schreiben' }).click();
  await page.getByLabel('Anforderung *').fill('Hält 8 kg');
  await page.getByRole('button', { name: 'Als neue Version speichern' }).click();
  await expect(page.getByText('Version 2', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Zur Freigabe vorlegen' }).click();
  await expect(page.locator('.page-actions .badge')).toHaveText('Wartet auf Freigabe');
  const approval = await page.getByRole('link', { name: 'Antrag ansehen' }).getAttribute('href');

  // The CEO, not the author, approves exactly this version.
  await loginAs(page, ceoEmail, PASSWORD);
  await page.goto(approval!);
  await page.getByRole('button', { name: 'Genehmigen' }).click({ timeout: 15_000 });
  await expect(page.locator('.decision-head .badge')).toHaveText('Genehmigt');
  await page.goBack();
  await page.goto(projectUrl);
  await page.getByRole('link', { name: /Lastenheft Bilderrahmen-Schraube/ }).click();
  await expect(page.locator('.page-actions .badge')).toHaveText('Freigegeben');

  // The comparison shows what changed between the versions.
  const compare = page.getByRole('region', { name: 'Versionen vergleichen' });
  await expect(compare.locator('del')).toHaveText('Hält 5 kg');
  await expect(compare.locator('ins')).toHaveText('Hält 8 kg');
});
