import { expect, test } from '@playwright/test';
import { createTenantViaApi } from './support/tenants.ts';

// Task_16 (from the design check of Task_15): the empty org chart
// (organigramm#leer) leads to the agent catalog for whoever may fill positions.

test('the empty org chart opens the agent catalog', async ({ page }) => {
  await createTenantViaApi(page.request);
  await page.goto('/organization');
  const empty = page.locator('.empty');
  await expect(empty).toContainText('Noch keine weiteren Stellen');
  await empty.getByRole('button', { name: 'Agenten-Katalog ansehen' }).click();
  await expect(page.getByRole('heading', { name: 'Agenten-Katalog' })).toBeVisible();
});
