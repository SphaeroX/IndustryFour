import { expect, test } from '@playwright/test';
import { chatFirm, post } from './support/chat-scenes.ts';

// Nacharbeiten zum Agentenkern (B6): a refusal in the chat ("Kein KI-Modell
// zugelassen") leads to the page that fixes it, for someone who may change it
// there; everyone else keeps the plain text. No model is called.

test('the founder gets a link from the refusal to the AI models', async ({ page }) => {
  await chatFirm(page, { models: false });
  await page.goto('/chat');
  await page.getByRole('button', { name: 'Wer arbeitet hier?' }).click();
  await expect(page.getByText('Kein KI-Modell zugelassen')).toBeVisible();
  await page.getByRole('link', { name: 'KI-Modelle öffnen' }).click();
  await expect(page).toHaveURL(/\/settings\/models$/);
  await expect(page.getByRole('heading', { level: 1, name: 'KI-Modelle' })).toBeVisible();
});

test('without the right to change the models the refusal stays plain text', async ({ page }) => {
  const firm = await chatFirm(page, { models: false });
  await post(page, `/api/actors/${firm.jonasId}/permissions`, {
    permission: 'knowledge.search',
    scopeType: 'tenant',
  });
  const actors = (await (await page.request.get('/api/actors')).json()) as {
    id: string;
    email: string;
  }[];
  const jonas = actors.find((actor) => actor.id === firm.jonasId)!;
  await page.request.delete('/api/session');
  await post(page, '/api/session', { email: jonas.email, password: 'jonas-geheim-12345' });
  await page.goto('/chat');
  await page.getByRole('button', { name: 'Wer arbeitet hier?' }).click();
  await expect(page.getByText('Kein KI-Modell zugelassen')).toBeVisible();
  await expect(page.getByRole('link', { name: 'KI-Modelle öffnen' })).toHaveCount(0);
});
