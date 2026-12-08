import { expect, test, type Page } from '@playwright/test';
import { DESIGN_URL } from '../../playwright.config.ts';
import { createTenantViaApi, loginAsLindner, uniqueLabel } from './support/tenants.ts';

// Screenshot comparison with the approved design (docs/design.md, "Bildvergleich").
// For every screen, theme and width the reference image is taken from the design
// page (docs/design/screens/...) and the app must match it. Reference images are
// only re-recorded after an approved design change:
//   npx playwright test design-match --update-snapshots -g "design reference"

/** Logs in and returns the path of the app page to compare. */
type Prepare = (page: Page) => Promise<string>;

/** A fresh company of the design examples: two events, founder logged in by the sign-up. */
async function newLindner(page: Page): Promise<void> {
  await createTenantViaApi(page.request, {
    tenantName: 'Schraubenwerk Lindner GmbH',
    // Unique, but as long as "lindner-schrauben" in the design: the hidden
    // personal details then wrap the same way.
    mailDomainLabel: `lindner-s${uniqueLabel().slice(4)}`,
  });
}

const SCREENS: { name: string; design: string; state: string; prepare: Prepare; hide?: string }[] =
  [
    { name: 'login', design: 'anmeldung.html', state: 'normal', prepare: async () => '/login' },
    { name: 'signup', design: 'anmeldung.html', state: 'firma', prepare: async () => '/signup' },
    {
      name: 'home',
      design: 'geruest.html',
      state: 'leer',
      prepare: async (page) => {
        await loginAsLindner(page);
        return '/';
      },
    },
    {
      name: 'audit-trail',
      design: 'pruefpfad.html',
      state: 'neu',
      prepare: async (page) => {
        await newLindner(page);
        return '/audit-trail';
      },
      // Date of the day heading: depends on when the test runs.
      hide: '.audit-list time',
    },
    {
      name: 'audit-trail-detail',
      design: 'pruefpfad.html',
      state: 'detail',
      prepare: async (page) => {
        await newLindner(page);
        const response = await page.request.get('/api/events?name=tenant.created');
        const { items } = (await response.json()) as { items: { id: string }[] };
        return `/audit-trail/${items[0]!.id}`;
      },
      // Dates, ids and hashes differ in every run; their boxes keep their size.
      hide: '.audit-list time, .audit-detail time, .audit-detail .mono',
    },
  ];
const THEMES = ['light', 'dark'] as const;

/** The time of the first event depends on when the test runs. */
const VOLATILE = '.event-time';

/**
 * The design traces the Lucide icons by hand, the app uses the originals from
 * lucide-react: a few hundred pixels differ (measured 08.12.2026: login and signup
 * 0, start page 143 to 244). Anything larger is a real deviation.
 */
const TOLERANCE = { maxDiffPixels: 400 };

async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
}

/** Hides volatile text; the boxes keep their size, so the layout stays comparable. */
async function hide(page: Page, selector: string | undefined) {
  if (selector)
    await page.addStyleTag({ content: `${selector} { visibility: hidden !important; }` });
}

for (const screen of SCREENS) {
  for (const theme of THEMES) {
    const file = (projectName: string) => `${screen.name}-${theme}-${projectName}.png`;

    test(`design reference: ${screen.name} ${theme}`, async ({ page }, testInfo) => {
      await page.goto(`${DESIGN_URL}/screens/${screen.design}?theme=${theme}#${screen.state}`);
      // The design pages load no font file; give them the font of the app.
      await page.addStyleTag({
        content:
          "@font-face { font-family: 'Inter'; font-weight: 100 900; src: url('/fonts/inter/InterVariable.woff2') format('woff2'); }",
      });
      await settle(page);
      await hide(page, screen.hide);
      await expect(page).toHaveScreenshot(file(testInfo.project.name), {
        fullPage: true,
        mask: [page.locator(VOLATILE)],
      });
    });

    test(`app matches the design: ${screen.name} ${theme}`, async ({ page }, testInfo) => {
      await page.addInitScript((value) => localStorage.setItem('i4-theme', value), theme);
      await page.goto(await screen.prepare(page));
      await expect(page.locator('h1')).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await settle(page);
      await hide(page, screen.hide);
      await expect(page).toHaveScreenshot(file(testInfo.project.name), {
        fullPage: true,
        mask: [page.locator(VOLATILE)],
        ...TOLERANCE,
      });
    });
  }
}
