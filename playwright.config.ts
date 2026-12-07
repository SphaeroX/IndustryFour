import { defineConfig, devices } from '@playwright/test';

// Browser flows and screenshot comparisons against the approved design.
// The webServer entry is added with the first UI task (Roadmap Task_03).
export default defineConfig({
  testDir: './tests/e2e',
  projects: [
    { name: 'desktop', use: devices['Desktop Chrome'] },
    { name: 'mobile', use: devices['Pixel 5'] },
  ],
});
