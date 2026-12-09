import { mkdirSync, rmdirSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createTenantViaApi, PASSWORD } from './support/tenants.ts';

// Task_15: hiring standard agents from the catalog in the org chart, and
// time-limited helpers. The test model plays every model answer (no real model).

test.describe.configure({ timeout: 180_000 });

/** Same lock as tests/e2e/agents.spec.ts: the test model has one script for the server. */
const LOCK = 'test-results/.agent-script-lock';

async function withScriptLock(run: () => Promise<void>): Promise<void> {
  mkdirSync('test-results', { recursive: true });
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

async function post<T>(request: APIRequestContext, url: string, data: object): Promise<T> {
  const response = await request.post(url, { data });
  expect(response.status(), `${url}: ${await response.text()}`).toBeLessThan(300);
  return (await response.json()) as T;
}

async function get<T>(request: APIRequestContext, url: string): Promise<T> {
  const response = await request.get(url);
  expect(response.status(), url).toBe(200);
  return (await response.json()) as T;
}

/** A company on the test model; the CEO is logged in on the page. */
async function firm(page: Page): Promise<{ ceoId: string; email: string }> {
  await page.request.get('/api/health');
  const email = await createTenantViaApi(page.request);
  await post(page.request, '/api/session', { email, password: PASSWORD });
  await post(page.request, '/api/model-settings', {
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling: 'strictly_confidential',
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
  });
  const session = await get<{ actor: { id: string } }>(page.request, '/api/session');
  return { ceoId: session.actor.id, email };
}

/** "Stelle besetzen", then "KI-Agent aus dem Katalog" in the kind of position. */
async function openCatalog(page: Page): Promise<void> {
  await page.locator('.page-actions').getByRole('button', { name: 'Stelle besetzen' }).click();
  await page.getByLabel('Art', { exact: true }).selectOption('catalog');
  await expect(page.getByRole('heading', { name: 'Agenten-Katalog' })).toBeVisible();
}

const tool = (name: string, input: object = {}) => ({ toolCalls: [{ name, input }] });

interface HelperView {
  creatorId: string;
  endedAt: string | null;
  endReason: string | null;
}

test('the CEO hires from the catalog, the agent works and creates a helper that ends', async ({
  page,
}) => {
  await firm(page);
  const unit = await post<{ id: string }>(page.request, '/api/org-units', { name: 'Projekte' });

  // Hire through the org chart: catalog, template, form.
  await page.goto('/organization');
  await openCatalog(page);
  const panel = page.locator('.detail');
  await expect(panel.getByRole('heading', { name: 'Agenten-Katalog' })).toBeVisible();
  await expect(panel.locator('.catalog-item')).toHaveCount(9);
  await panel.locator('.catalog-item', { hasText: 'Projektleitung' }).click();
  await expect(panel.getByLabel('Auftrag')).toHaveValue(/Projekt/);
  await panel.getByLabel('Name').fill('Projektleiter-Agent');
  await panel.getByLabel('Bereich').selectOption(unit.id);
  await panel.getByRole('button', { name: 'Einstellen' }).click();

  // The top hires in one step: the agent stands in the chart and has its mission.
  const card = page.locator('.position', { hasText: 'Projektleiter-Agent' });
  await expect(card).toBeVisible();
  await expect(page).toHaveURL(/\/organization\/[0-9a-f-]{36}$/);
  const agentId = page.url().split('/').at(-1)!;
  await expect(page.locator('.detail')).toContainText('Projekte');
  const detail = await get<{ mission: string; tools: string[]; state: { budget: boolean } }>(
    page.request,
    `/api/agents/${agentId}`,
  );
  expect(detail.tools).toContain('helper.create');
  expect(detail.state.budget).toBe(true);

  // It works: accepts a task and hands a part to a helper. The helper answers
  // with the default reply of the test model, then ends.
  const goal = await post<{ id: string }>(page.request, '/api/goals', { title: 'Neues Produkt' });
  await withScriptLock(async () => {
    const { stopId } = await post<{ stopId: string }>(page.request, '/api/agent-stops', {
      targetType: 'agent',
      targetId: agentId,
    });
    const task = await post<{ id: string }>(page.request, '/api/tasks', {
      title: 'Projekt planen',
      goalId: goal.id,
      assigneeId: agentId,
    });
    await post(page.request, '/api/dev/test-model/script', {
      steps: [
        tool('task.accept', { taskId: task.id }),
        tool('helper.create', {
          taskId: task.id,
          name: 'Recherche-Helfer',
          subtask: 'Sammle drei Lieferanten für Edelstahlschrauben und melde sie mir.',
          tools: ['message.send'],
          permissions: ['message.send'],
        }),
        { text: 'Teilarbeit an einen Helfer gegeben.' },
      ],
    });
    await post(page.request, `/api/agent-stops/${stopId}/resume`, {});
    await expect
      .poll(
        async () =>
          Object.values(
            (
              await get<{ agents: { helpers: Record<string, HelperView> } }>(
                page.request,
                '/api/org-chart',
              )
            ).agents.helpers,
          ).map((helper) => helper.endReason),
        { timeout: 60_000 },
      )
      .toEqual(['done']);
  });

  // In the details of its creator: the helper, ended and deactivated.
  await page.goto(`/organization/${agentId}`);
  const helpers = page.locator('.helper-list');
  await expect(helpers).toContainText('Recherche-Helfer');
  await expect(helpers).toContainText('Deaktiviert');
  await helpers.getByRole('link', { name: 'Recherche-Helfer' }).click();
  await expect(page.locator('.detail')).toContainText('Helfer von Projektleiter-Agent');
  await expect(page.locator('.detail')).toContainText('Deaktiviert');
});

test('a manager files hirings; with the approvals of the CEO five agents can work', async ({
  page,
  browser,
}) => {
  const { ceoId } = await firm(page);
  const unit = await post<{ id: string }>(page.request, '/api/org-units', { name: 'Vertrieb' });
  const { actor: manager } = await post<{ actor: { id: string; email: string } }>(
    page.request,
    '/api/actors',
    {
      displayName: 'Mara Vogt',
      roleTitle: 'Bereichsleitung',
      orgUnitId: unit.id,
      supervisorId: ceoId,
      roleTemplate: 'manager',
      loginName: 'mara.vogt',
      password: PASSWORD,
    },
  );
  for (const permission of [
    'agent.configure',
    'operating_budget.set',
    'message.read',
    'agent_memory.write',
  ]) {
    await post(page.request, `/api/actors/${manager.id}/permissions`, {
      permission,
      scopeType: 'org_unit',
      scopeId: unit.id,
    });
  }

  const context = await browser.newContext();
  const own = await context.newPage();
  await post(own.request, '/api/session', { email: manager.email, password: PASSWORD });

  // The first through the org chart: a request, not yet an agent.
  await own.goto('/organization');
  await openCatalog(own);
  const panel = own.locator('.detail');
  await panel.locator('.catalog-item', { hasText: 'Vertrieb' }).click();
  await panel.getByLabel('Name').fill('Angebots-Agent');
  await panel.getByRole('button', { name: 'Einstellen' }).click();
  const filed = own.getByRole('status').filter({ hasText: 'Einstellung beantragt' });
  await expect(filed).toBeVisible();
  await expect(own.locator('.position', { hasText: 'Angebots-Agent' })).toHaveCount(0);

  // Four more through the same endpoint.
  const catalog = await get<{
    templates: { code: string; mission: { de: string }; tools: string[] }[];
  }>(own.request, '/api/agent-catalog');
  const more = ['marketing', 'maintenance', 'process-engineering', 'design-engineering'];
  for (const code of more) {
    const template = catalog.templates.find((item) => item.code === code)!;
    const reply = await own.request.post('/api/agent-catalog/hire', {
      data: {
        templateCode: code,
        displayName: `${code}-agent`,
        supervisorId: manager.id,
        orgUnitId: unit.id,
        mission: template.mission.de,
        tools: template.tools,
        budgetMinor: 500,
      },
    });
    expect(reply.status(), await reply.text()).toBe(202);
  }

  // The CEO decides: first the positions, then the budgets.
  async function approveAll(action: string): Promise<number> {
    const list = await get<{ toDecide: { id: string; actionName: string }[] }>(
      page.request,
      '/api/approvals',
    );
    const open = list.toDecide.filter((item) => item.actionName === action);
    for (const item of open) {
      const detail = await get<{ checksum: string }>(page.request, `/api/approvals/${item.id}`);
      await post(page.request, `/api/approvals/${item.id}/approve`, { checksum: detail.checksum });
    }
    return open.length;
  }
  expect(await approveAll('actor.create')).toBe(5);
  expect(await approveAll('operating_budget.set')).toBe(5);

  const hirings = await get<{ hirings: { state: string }[] }>(own.request, '/api/agent-catalog');
  expect(hirings.hirings.map((hiring) => hiring.state)).toEqual(Array(5).fill('ready'));

  // The manager sees where each hiring stands, and the five agents in the chart.
  await own.goto('/organization');
  await openCatalog(own);
  await expect(own.locator('.hiring-item')).toHaveCount(5);
  await expect(own.locator('.hiring-item').first()).toContainText('Arbeitsfähig');
  await own.goto('/organization');
  await expect(own.locator('.position .actor-tag')).toHaveCount(5);
  await context.close();
});
