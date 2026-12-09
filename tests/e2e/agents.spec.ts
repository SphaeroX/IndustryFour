import { mkdirSync, rmdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { createTenantViaApi, PASSWORD } from './support/tenants.ts';

// Task_12: an agent works in the org chart on the scripted test model (no real
// model): it completes a task, files a request a human decides, and stops and
// resumes on the emergency stop. The e2e server runs the wake tick every 5 s.

test.describe.configure({ timeout: 120_000 });

/**
 * The test model has one script for the whole server, and every model call of
 * any company takes the next step: the tests that script it take turns, across
 * desktop and phone. The companies of the other tests allow no model, so the
 * model layer refuses their calls before the test model (a run woken by
 * "Fortsetzen" ends with "kein Modell erlaubt").
 */
const LOCK = 'test-results/.agent-script-lock';

async function withScriptLock(run: () => Promise<void>): Promise<void> {
  for (;;) {
    try {
      mkdirSync(LOCK, { recursive: false });
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  try {
    await run();
  } finally {
    rmdirSync(LOCK);
  }
}

async function post<T>(page: Page, url: string, data: object): Promise<T> {
  const response = await page.request.post(url, { data });
  expect(response.status(), `${url}: ${await response.text()}`).toBeLessThan(300);
  return (await response.json()) as T;
}

interface Firm {
  agentId: string;
}

/** A company on the test model with one agent below the master user. */
async function firmWithAgent(page: Page, tools: string[], models = true): Promise<Firm> {
  await page.request.get('/api/health');
  mkdirSync('test-results', { recursive: true });
  const email = await createTenantViaApi(page.request);
  await post(page, '/api/session', { email, password: PASSWORD });
  const session = await (await page.request.get('/api/session')).json();
  if (models) {
    await post(page, '/api/model-settings', {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
    });
  }
  const { actor } = await post<{ actor: { id: string } }>(page, '/api/actors', {
    kind: 'agent',
    displayName: 'Einkaufs-Agent',
    roleTitle: 'Einkauf',
    supervisorId: session.actor.id,
  });
  for (const permission of ['task.work', 'message.read', 'test_purchase.place']) {
    await post(page, `/api/actors/${actor.id}/permissions`, { permission, scopeType: 'tenant' });
  }
  await post(page, '/api/operating-budgets', {
    actorId: actor.id,
    amountMinor: 1000,
    currency: 'USD',
  });
  await post(page, `/api/agents/${actor.id}/profile`, { mission: 'Kauft Material.', tools });
  return { agentId: actor.id };
}

async function runs(page: Page, agentId: string): Promise<(string | null)[]> {
  const detail = await (await page.request.get(`/api/agents/${agentId}`)).json();
  return detail.runs.map((run: { endReason: string | null }) => run.endReason);
}

const tool = (name: string, input: object = {}) => ({ toolCalls: [{ name, input }] });

test('an agent completes a task and waits for a human approval', async ({ page }) => {
  const { agentId } = await firmWithAgent(page, [
    'task.view',
    'task.accept',
    'task.start',
    'task.document',
    'task.complete',
    'message.read',
    'test_purchase.place',
  ]);
  const goal = await post<{ id: string }>(page, '/api/goals', { title: 'Lieferfähigkeit halten' });

  await withScriptLock(async () => {
    // 1. A task: the agent accepts, starts, documents and completes it. It is
    //    held while the task is filed and the script written.
    const { stopId } = await post<{ stopId: string }>(page, '/api/agent-stops', {
      targetType: 'agent',
      targetId: agentId,
    });
    const task = await post<{ id: string }>(page, '/api/tasks', {
      title: 'Lagerbestand prüfen',
      goalId: goal.id,
      assigneeId: agentId,
    });
    await post(page, '/api/dev/test-model/script', {
      steps: [
        tool('task.accept', { taskId: task.id }),
        tool('task.start', { taskId: task.id }),
        tool('task.document', {
          taskId: task.id,
          documentation: 'Bestand gezählt: 1.200 Bleche, Mindestbestand 800 eingehalten.',
        }),
        tool('task.complete', { taskId: task.id }),
        { text: 'Bestand geprüft.' },
      ],
    });
    await post(page, `/api/agent-stops/${stopId}/resume`, {});
    await expect.poll(() => runs(page, agentId), { timeout: 30_000 }).toEqual(['completed']);
    const done = await (await page.request.get(`/api/tasks/${task.id}`)).json();
    expect(done.state).toBe('completed');

    // 2. A purchase needs an approval: the run ends and waits.
    await post(page, '/api/dev/test-model/script', {
      steps: [
        tool('test_purchase.place', {
          amountMinor: 4200,
          currency: 'EUR',
          counterparty: 'Stahl AG',
          purpose: 'Bleche',
        }),
        { text: 'Kauf ist durch.' },
      ],
    });
    await post(page, '/api/messages', { recipientId: agentId, body: 'Bitte Bleche kaufen.' });
    await expect
      .poll(() => runs(page, agentId), { timeout: 30_000 })
      .toEqual(['waiting_approval', 'completed']);

    await page.goto(`/organization/${agentId}`);
    const card = page.locator('.position', { hasText: 'Einkaufs-Agent' });
    await expect(card.locator('.badge')).toHaveText('Wartet auf Freigabe');
    const detail = page.locator('.detail');
    await expect(detail).toContainText('Kauft Material.');
    await expect(detail).toContainText('wartet auf Freigabe');
    await expect(detail).toContainText('erledigt');

    // 3. A human approves; the agent wakes and finishes.
    await page.goto('/approvals');
    await page.locator('.list-item', { hasText: 'Einkaufs-Agent' }).click();
    await page.getByRole('button', { name: 'Genehmigen' }).click();
    await expect(page.locator('.decision-head .badge')).toHaveText('Genehmigt');
    await expect
      .poll(() => runs(page, agentId), { timeout: 30_000 })
      .toEqual(['completed', 'waiting_approval', 'completed']);
  });

  await page.goto(`/organization/${agentId}`);
  await expect(
    page.locator('.position', { hasText: 'Einkaufs-Agent' }).locator('.badge'),
  ).toHaveText('Ruht');
  await expect(page).toHaveScreenshot(`agent-detail-${test.info().project.name}.png`, {
    fullPage: true,
    maxDiffPixels: 400,
    mask: [page.locator('.detail dd.mono'), page.locator('.detail li')],
  });
});

test('the emergency stop holds all agents or one until a human resumes', async ({ page }) => {
  const { agentId } = await firmWithAgent(page, ['task.view'], false);
  await emergencyStop(page, agentId);
});

async function emergencyStop(page: Page, agentId: string): Promise<void> {
  await page.goto(`/organization/${agentId}`);
  const card = page.locator('.position', { hasText: 'Einkaufs-Agent' });
  const detail = page.locator('.detail');
  await expect(detail.getByText('Anhalten wirkt sofort.', { exact: false })).toBeVisible();

  // One agent.
  await detail.getByRole('button', { name: 'Agent anhalten' }).click();
  await expect(card.locator('.badge')).toHaveText('Angehalten');
  await expect(card.locator('.avatar-dot.dot-paused')).toHaveCount(1);
  await detail.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(card.locator('.badge')).toHaveText('Ruht');

  // The whole company.
  await page.getByRole('button', { name: 'Alle Agenten anhalten' }).click();
  const alert = page.getByRole('status').filter({ hasText: 'Alle Agenten angehalten' });
  await expect(alert).toBeVisible();
  await expect(card.locator('.badge')).toHaveText('Angehalten');
  await expect(page.getByRole('button', { name: 'Alle Agenten anhalten' })).toHaveCount(0);
  await alert.getByRole('button', { name: 'Fortsetzen' }).click();
  await expect(alert).toHaveCount(0);
  await expect(card.locator('.badge')).toHaveText('Ruht');

  // "Fortsetzen" woke the agent; its company allows no model, so the run ends
  // before the test model and takes no step of the other test's script. The
  // run of the first "Fortsetzen" may already have started when "Alle Agenten
  // anhalten" came: the stop ends it as "stopped" (O-16), equally before the
  // model. The last "Fortsetzen" wakes it again; that run (newest first) ends
  // "model_refused". No run may end any other way.
  await expect
    .poll(async () => (await runs(page, agentId)).at(0), { timeout: 30_000 })
    .toBe('model_refused');
  for (const reason of await runs(page, agentId)) {
    expect(['model_refused', 'stopped']).toContain(reason);
  }
}
