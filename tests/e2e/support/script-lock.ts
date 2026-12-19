import { mkdirSync, rmdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * The test model is one for the whole e2e server. A script written through the
 * development route belongs to the company of the session (Nachprüfung
 * 19.12.2026: before, the customer mails of the simulated companies of other
 * tests took its steps); the tests that script it still take turns with this
 * lock, across files, desktop and phone.
 *
 * The lock is released only when every step the test wrote is used (Nacharbeiten
 * zum Agentenkern, A2): a run often shows its effect (a message in the room, the
 * reply of an agent) before it takes its last scripted step ("Erledigt."). Released
 * at that moment, the next test appended its own script behind the leftover step,
 * and whichever model call came first took the wrong answer.
 */
const LOCK = 'test-results/.agent-script-lock';

export async function withScriptLock(page: Page, run: () => Promise<void>): Promise<void> {
  mkdirSync('test-results', { recursive: true });
  for (;;) {
    try {
      mkdirSync(LOCK, { recursive: false });
      break;
    } catch {
      // Waiting for the turn is not the test's own time: under load (many tests
      // with a script, --repeat-each) the queue alone used up the timeout.
      const since = Date.now();
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (test.info().timeout > 0) test.setTimeout(test.info().timeout + Date.now() - since);
    }
  }
  try {
    await run();
    await expect
      .poll(
        async () => {
          const response = await page.request.get('/api/dev/test-model/script');
          return ((await response.json()) as { remaining: number }).remaining;
        },
        { message: 'every scripted step of the test model is used', timeout: 60_000 },
      )
      .toBe(0);
  } finally {
    rmdirSync(LOCK);
  }
}
