import { expect, test } from '@playwright/test';
import { loginAsLindner } from './support/tenants.ts';

test('switches the language on the login page and keeps it', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('combobox', { name: 'Sprache' }).selectOption('en');
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  await page.getByRole('link', { name: 'Create company' }).click();
  await expect(page.getByRole('heading', { name: 'Create company' })).toBeVisible();
});

test('switches the language in the account menu', async ({ page }) => {
  await loginAsLindner(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Konto von Petra Lang' }).click();
  await page.getByRole('dialog', { name: 'Konto' }).getByLabel('Sprache').selectOption('en');
  await expect(
    page.getByRole('heading', { name: 'Welcome to Schraubenwerk Lindner GmbH' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('switches between light and dark and keeps the choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await loginAsLindner(page);
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');

  await page.getByRole('button', { name: 'Farbschema wechseln (Hell/Dunkel)' }).click();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(canvas).toBe('rgb(14, 18, 21)');

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Farbschema wechseln (Hell/Dunkel)' }).click();
  await expect(html).toHaveAttribute('data-theme', 'light');
});

test('follows the dark system setting when nothing was chosen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
