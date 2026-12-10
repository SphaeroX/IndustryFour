import { expect, test } from '@playwright/test';
import {
  AGENT_REPLY,
  chatFirm,
  post,
  withScriptLock,
  WIRE_QUESTION,
  WIRE_SCRIPT,
} from './support/chat-scenes.ts';

// Task_13: the central chat in the browser, on the scripted test model (no real
// model). Runs on desktop and phone.

test.describe.configure({ timeout: 120_000 });

test('asks the company knowledge, opens the source and creates the proposed task', async ({
  page,
}) => {
  const firm = await chatFirm(page);
  await page.goto('/chat');
  await expect(page.getByText('Frag das Firmenwissen')).toBeVisible();

  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', { steps: WIRE_SCRIPT });
    await page.getByLabel('Nachricht').fill(WIRE_QUESTION);
    await page.getByRole('button', { name: 'Senden' }).click();
    await expect(page.getByText('Aufgabe anlegen?')).toBeVisible();
  });

  // The answer cites its source; the figure comes from the data.
  const answer = page.locator('.msg-agent').last();
  await expect(answer.locator('.msg-bubble')).toContainText(
    'Offene Aufgaben, die du sehen darfst: 1.',
  );
  await expect(answer.locator('.source')).toHaveCount(2);

  // Nothing is created before the confirmation.
  const before = await (await page.request.get('/api/tasks')).json();
  await page.getByLabel('Ziel der Aufgabe').selectOption({ label: 'Lieferfähigkeit halten' });
  await page.getByRole('button', { name: 'Anlegen' }).click();
  await expect(page.getByText('Aufgabe angelegt')).toBeVisible();
  const after = await (await page.request.get('/api/tasks')).json();
  expect(JSON.stringify(after)).toContain('Draht 2 mm nachbestellen');
  expect(JSON.stringify(before)).not.toContain('Draht 2 mm nachbestellen');

  await answer.getByRole('link', { name: /Drahtbestand prüfen/ }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${firm.taskId}$`));
});

test('says why no answer comes when no model is allowed, in English too', async ({ page }) => {
  await chatFirm(page, { models: false });
  await page.goto('/chat');
  await page.getByRole('button', { name: 'Wer arbeitet hier?' }).click();
  await expect(page.getByText('Kein KI-Modell zugelassen')).toBeVisible();

  await page.getByRole('button', { name: 'Konto von Petra Lang' }).click();
  await page.getByRole('dialog', { name: 'Konto' }).getByLabel('Sprache').selectOption('en');
  await page.keyboard.press('Escape');
  await expect(page.getByText('No AI model allowed')).toBeVisible();
  await expect(page.getByLabel('Message')).toHaveAttribute(
    'placeholder',
    'Ask a question or address someone with @ …',
  );
  await expect(page.getByRole('heading', { name: 'Chat', level: 1 })).toBeVisible();
});

test('addresses an agent with @; its reply shows as its statement', async ({ page }) => {
  const firm = await chatFirm(page);
  await page.goto('/chat');
  await expect(page.getByText('Frag das Firmenwissen')).toBeVisible();

  // An unknown name is not sent anywhere.
  await page.getByLabel('Nachricht').fill('@Niemand hallo');
  await page.getByRole('button', { name: 'Senden' }).click();
  await expect(page.getByText('Niemand mit diesem Namen.')).toBeVisible();

  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'message.send', input: { recipientId: firm.meId, body: AGENT_REPLY } },
          ],
        },
        { text: 'Beantwortet.' },
      ],
    });
    await page.getByLabel('Nachricht').fill('@Einkauf-Agent wie lange reicht der Draht?');
    await page.getByRole('button', { name: 'Senden' }).click();
    await expect(page).toHaveURL(new RegExp(`/chat/${firm.agentId}$`));
    // The wake tick of the e2e server runs every 5 s; the page reads again meanwhile.
    await expect(page.locator('.chat-pane').getByText(AGENT_REPLY)).toBeVisible({
      timeout: 45_000,
    });
  });
  await expect(page.getByText('Aussage des Agenten, kein bestätigtes Firmenwissen')).toBeVisible();
  await expect(page.locator('.mention')).toHaveText('@Einkauf-Agent');
});
