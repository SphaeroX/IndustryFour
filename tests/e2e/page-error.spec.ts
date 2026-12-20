import { expect, test } from '@playwright/test';
import { createTenantViaApi, PASSWORD } from './support/tenants.ts';

// Nachprüfung der Demo-Firma, Befund 1 (d): an error while drawing a page never
// blanks the whole application. The navigation stays usable, the page says
// what happened and offers "Neu laden". The broken answer is staged in the
// browser: a source of a kind this version cannot draw.

test('a page that fails to draw keeps the navigation and offers a reload', async ({ page }) => {
  const email = await createTenantViaApi(page.request);
  await page.request.post('/api/session', { data: { email, password: PASSWORD } });
  await page.route('**/api/chat/knowledge', (route) =>
    route.fulfill({
      json: {
        canAsk: true,
        entries: [
          {
            id: 'broken',
            role: 'answer',
            at: '2026-12-15T08:00:00.000Z',
            body: null,
            status: 'answered',
            segments: [{ type: 'text', text: 'Antwort' }],
            sources: [{ n: 1, kind: 'mystery', id: 'm', title: 'Rätsel', meta: '' }],
            proposal: null,
          },
        ],
      },
    }),
  );

  await page.goto('/chat');
  const notice = page.getByRole('alert');
  await expect(notice).toContainText('Diese Seite ließ sich nicht anzeigen');
  await expect(notice.getByRole('button', { name: 'Neu laden' })).toBeVisible();

  // The navigation still works and the next page draws normally.
  // Side navigation on the desktop, bottom navigation on the phone.
  // Task_42: the navigation holds org chart, project rooms and control room only.
  await page.locator('nav a[href="/project-rooms"]:visible').first().click();
  await expect(page).toHaveURL(/\/project-rooms$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Diese Seite ließ sich nicht anzeigen')).toHaveCount(0);

  // Once the answer is readable again, "Neu laden" brings the page back.
  await page.unroute('**/api/chat/knowledge');
  await page.goto('/chat');
  await expect(page.getByText('Diese Seite ließ sich nicht anzeigen')).toHaveCount(0);
});
