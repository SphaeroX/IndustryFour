import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Browser flows and screenshot comparisons against the approved design (docs/testing.md).
// Playwright starts everything itself, on ports apart from `npm run dev`:
//   3101 API server with a fresh database industryfour_e2e,
//   5174 web UI (Vite, proxies /api to 3101, own cache directory node_modules/.vite-e2e),
//   5175 static server for docs/design (the reference screens),
//   3102 and 5176 a second pair with the demo company switched on (database
//   industryfour_e2e_demo, own cache node_modules/.vite-e2e-demo), only for
//   tests/e2e/demo.spec.ts: every other test runs without the demo.
const API_PORT = 3101;
const WEB_PORT = 5174;
export const DESIGN_URL = 'http://127.0.0.1:5175';
const DEMO_API_PORT = 3102;
const DEMO_WEB_PORT = 5176;
export const DEMO_URL = `http://127.0.0.1:${DEMO_WEB_PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  // Screenshots of design and app share one file per state, theme and width,
  // kept apart per operating system (fonts render differently on Linux and Windows).
  snapshotPathTemplate: '{testDir}/__screenshots__/{platform}/{testFileName}/{arg}{ext}',
  fullyParallel: true,
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    locale: 'de-DE',
    timezoneId: 'Europe/Berlin',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 5'], viewport: { width: 375, height: 812 }, deviceScaleFactor: 1 },
    },
  ],
  webServer: [
    {
      command: 'node scripts/e2e-server.ts',
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      env: { E2E_API_PORT: String(API_PORT) },
      reuseExistingServer: false,
    },
    {
      command: 'node node_modules/vite/bin/vite.js --config apps/web/vite.config.ts',
      url: `http://127.0.0.1:${WEB_PORT}`,
      env: {
        WEB_PORT: String(WEB_PORT),
        API_PROXY_TARGET: `http://127.0.0.1:${API_PORT}`,
        // Own cache and process lock, apart from `npm run dev` (docs/testing.md).
        WEB_CACHE_DIR: path.resolve(import.meta.dirname, 'node_modules/.vite-e2e'),
      },
      reuseExistingServer: false,
    },
    {
      command: 'node scripts/serve-design.ts 5175',
      url: `${DESIGN_URL}/screens.html`,
      reuseExistingServer: false,
    },
    {
      command: 'node scripts/e2e-server.ts',
      // Ready once the demo company is built (the route answers 404 until then).
      url: `http://127.0.0.1:${DEMO_API_PORT}/api/demo-access`,
      env: { E2E_API_PORT: String(DEMO_API_PORT), E2E_DEMO: '1' },
      reuseExistingServer: false,
    },
    {
      command: 'node node_modules/vite/bin/vite.js --config apps/web/vite.config.ts',
      url: DEMO_URL,
      env: {
        WEB_PORT: String(DEMO_WEB_PORT),
        API_PROXY_TARGET: `http://127.0.0.1:${DEMO_API_PORT}`,
        WEB_CACHE_DIR: path.resolve(import.meta.dirname, 'node_modules/.vite-e2e-demo'),
      },
      reuseExistingServer: false,
    },
  ],
});
