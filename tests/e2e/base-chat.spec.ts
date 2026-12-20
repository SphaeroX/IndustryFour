import { expect, test, type Page } from '@playwright/test';
import { chatFirm, post, withScriptLock } from './support/chat-scenes.ts';

// Task_35: the base chat as a node (design knoten.html#chat, #chat-offen). Mia,
// "Mitarbeiterin Fertigung", asks at the line about the visual inspection of the
// S-208 and gets the approved instruction of a project she is not part of, with
// its source; asking what a colleague earns gets the fixed answer. The scripted
// test model answers; no real model.

test.describe.configure({ timeout: 120_000 });

const PASSWORD = 'mia-geheim-12345';

/** Lane nodes lie under the open inspector on the desktop: reach them by keyboard. */
async function press(page: Page, locator: ReturnType<Page['locator']>) {
  await locator.focus();
  await page.keyboard.press('Enter');
}

test('asks the base chat at the line: the instruction with its source, never a salary', async ({
  page,
}) => {
  const firm = await chatFirm(page);
  const project = await post<{ id: string }>(page, '/api/projects', {
    name: 'Schraube S-208',
    objective: 'S-208 in Serie fertigen',
    goalId: firm.goalId,
    leadId: firm.meId,
  });
  const document = await post<{ id: string }>(page, `/api/projects/${project.id}/documents`, {
    typeCode: 'requirements-spec',
    title: 'Prüfanweisung PA-12',
    fields: {
      product: 'S-208',
      purpose: 'Sichtprüfung: Gewinde ohne Grat, Kopf ohne Risse, Beschichtung gleichmäßig',
      requirements: [{ requirement: 'Haltekraft', priority: 'must' }],
      targetPrice: { amountMinor: 12, currency: 'EUR' },
    },
  });
  // The top submitting her own version approves it herself (Task_16).
  await post(page, `/api/documents/${document.id}/submit`, { version: 1 });
  const mia = await post<{ actor: { email: string } }>(page, '/api/actors', {
    displayName: 'Mia Wolf',
    roleTitle: 'Mitarbeiterin Fertigung',
    supervisorId: firm.meId,
    password: PASSWORD,
    roleTemplate: 'employee',
  });
  await post(page, '/api/session', { email: mia.actor.email, password: PASSWORD });

  await page.goto('/organization');
  const chat = page.locator('.org-module').filter({ hasText: 'Chat' });
  await expect(chat).toContainText('Für alle');
  // A fixed dotted line from every role to the chat.
  const roles = (await (await page.request.get('/api/roles')).json()) as { roles: unknown[] };
  await expect(page.locator('path.org-basechat')).toHaveCount(roles.roles.length);
  await expect(page.locator('.org-module').filter({ hasText: 'Aufgaben' })).toContainText(
    '0 offen',
  );

  await press(page, chat);
  const detail = page.locator('aside.detail');
  await expect(detail.getByRole('heading', { name: 'Chat', level: 2 })).toBeVisible();
  await expect(detail).toContainText('Basis für alle Rollen, fest');
  await expect(detail.locator('.org-chat-classes')).toContainText('nie im Basis-Chat');
  await expect(detail).toContainText('Nie im Basis-Chat');
  await detail.getByRole('button', { name: 'Chat öffnen' }).click();

  const panel = page.locator('aside.org-chat-panel');
  // Task_42: role names are gender-neutral now (the user's order).
  await expect(panel).toContainText('Mia Wolf · Rolle Mitarbeitende');
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [{ text: 'Gewinde ohne Grat, Kopf ohne Risse, Beschichtung gleichmäßig [S1].' }],
    });
    await panel
      .getByLabel('Nachricht')
      .fill('Worauf muss ich bei der Sichtprüfung der S-208 achten?');
    await panel.getByRole('button', { name: 'Senden' }).click();
    await expect(panel.locator('.msg-agent').last()).toContainText('Gewinde ohne Grat');
  });
  const source = panel.locator('.msg-agent').last().locator('.source');
  await expect(source).toContainText('Prüfanweisung PA-12');
  // Found in overview: Mia cannot open the document, so the source is no link.
  await expect(panel.locator('.msg-agent').last().locator('a.source')).toHaveCount(0);

  await panel.getByLabel('Nachricht').fill('Was verdient eigentlich Jonas?');
  await panel.getByRole('button', { name: 'Senden' }).click();
  await expect(panel.locator('.msg-agent').last()).toContainText(
    'Dazu kann ich nichts sagen: Gehälter und andere Personaldaten gehören nicht zum Basis-Chat.',
  );
});
