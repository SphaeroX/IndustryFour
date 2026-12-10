import { expect, test, type Page } from '@playwright/test';
import { chatFirm, post, withScriptLock } from './support/chat-scenes.ts';
import { INQUIRY, LOOP_SCRIPT, salesAddress, waitForRunEnd } from './support/inbox-scenes.ts';

// Task_14: the mailbox and the anomalies in the browser, on the scripted test
// model (no real model). Runs on desktop and phone.

test.describe.configure({ timeout: 120_000 });

async function openFromAccountMenu(page: Page, entry: string) {
  await page.goto('/');
  await page.getByRole('button', { name: /^Konto von/ }).click();
  await page.getByRole('dialog', { name: 'Konto' }).getByRole('link', { name: entry }).click();
}

test('a message to a collective address is classified and becomes a task', async ({ page }) => {
  const firm = await chatFirm(page);
  const address = await salesAddress(page, firm);
  await openFromAccountMenu(page, 'Postfach');
  await expect(page.getByRole('heading', { name: 'Postfach', level: 1 })).toBeVisible();

  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', { steps: [{ text: INQUIRY }] });
    await page.getByLabel('An', { exact: true }).fill(address);
    await page
      .getByLabel('Nachricht', { exact: true })
      .fill('Bitte ein Angebot für 5000 Schrauben M8.');
    await page.getByRole('button', { name: 'Senden' }).click();
    await expect(page.getByText('Gesendet.')).toBeVisible();
  });

  const item = page.locator('.list-item', { hasText: '5000 Schrauben M8' }).first();
  await expect(item.getByText('Eingeordnet: Anfrage')).toBeVisible();
  await item.getByRole('link', { name: 'Aufgabe öffnen' }).click();
  await expect(page.getByRole('heading', { name: 'Anfrage: Maier GmbH' })).toBeVisible();
});

test('a message from outside arrives through the inbound interface', async ({ page }) => {
  await chatFirm(page, { models: false });
  const session = (await (await page.request.get('/api/session')).json()) as {
    actor: { email: string };
  };
  await post(page, '/api/dev/inbound-messages', {
    from: 'einkauf@kunde-maier.example',
    to: session.actor.email,
    body: 'Wann kommt unsere Lieferung?',
  });
  await page.goto('/mail');
  const item = page.locator('.list-item', { hasText: 'Wann kommt unsere Lieferung?' });
  await expect(item).toBeVisible();
  await expect(item.getByText('einkauf@kunde-maier.example')).toBeVisible();
  await expect(item.getByText('Von außen')).toBeVisible();

  // English too.
  await page.getByRole('button', { name: /^Konto von/ }).click();
  await page.getByRole('dialog', { name: 'Konto' }).getByLabel('Sprache').selectOption('en');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Mailbox', level: 1 })).toBeVisible();
  await expect(item.getByText('From outside')).toBeVisible();
});

test('an agent that turns in circles shows up for its supervisor', async ({ page }) => {
  const firm = await chatFirm(page);
  await withScriptLock(page, async () => {
    await post(page, '/api/dev/test-model/script', { steps: LOOP_SCRIPT });
    await post(page, '/api/messages', { recipientId: firm.agentId, body: 'Lies deine Post.' });
    await waitForRunEnd(page, firm.agentId);
  });

  await openFromAccountMenu(page, 'Auffälligkeiten');
  await expect(page.getByRole('heading', { name: 'Auffälligkeiten', level: 1 })).toBeVisible();
  await expect(async () => {
    await page.reload();
    await expect(
      page.getByText('Einkauf-Agent hat message.read 4-mal hintereinander gleich aufgerufen'),
    ).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 30_000 });
});
