import { expect, test, type Page } from '@playwright/test';
import { DESIGN_URL } from '../../playwright.config.ts';
import { loginAsLindner } from './support/tenants.ts';

// Screenshot comparison with the approved design (docs/design.md, "Bildvergleich").
// For every screen, theme and width the reference image is taken from the design
// page (docs/design/screens/...) and the app must match it. Reference images are
// only re-recorded after an approved design change:
//   npx playwright test design-match --update-snapshots -g "design reference"

const SCREENS = [
  { name: 'login', design: 'anmeldung.html', state: 'normal', app: '/login', login: false },
  { name: 'signup', design: 'anmeldung.html', state: 'firma', app: '/signup', login: false },
  { name: 'home', design: 'geruest.html', state: 'leer', app: '/', login: true },
] as const;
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
      await expect(page).toHaveScreenshot(file(testInfo.project.name), {
        fullPage: true,
        mask: [page.locator(VOLATILE)],
      });
    });

    test(`app matches the design: ${screen.name} ${theme}`, async ({ page }, testInfo) => {
      await page.addInitScript((value) => localStorage.setItem('i4-theme', value), theme);
      if (screen.login) await loginAsLindner(page);
      await page.goto(screen.app);
      await expect(page.locator('h1')).toBeVisible();
      await settle(page);
      await expect(page).toHaveScreenshot(file(testInfo.project.name), {
        fullPage: true,
        mask: [page.locator(VOLATILE)],
        ...TOLERANCE,
      });
    });
  }
}
