import { mkdirSync, rmdirSync } from 'node:fs';
import { expect, type Page } from '@playwright/test';
import { createTenantViaApi, uniqueLabel } from './tenants.ts';

// Task_13: companies for the chat in the browser (tests/e2e/chat.spec.ts and the
// design comparison). No real model: the scripted test model answers.

/**
 * The test model has one script for the whole server (see agents.spec.ts): a
 * test that scripts it holds this lock, the same one agents.spec.ts takes,
 * until every step it wrote is used.
 */
const LOCK = 'test-results/.agent-script-lock';

export async function withScriptLock(run: () => Promise<void>): Promise<void> {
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

export async function post<T>(page: Page, url: string, data: object): Promise<T> {
  const response = await page.request.post(url, { data });
  expect(response.status(), `${url}: ${await response.text()}`).toBeLessThan(300);
  return (await response.json()) as T;
}

export interface ChatFirm {
  email: string;
  meId: string;
  agentId: string;
  jonasId: string;
  goalId: string;
  taskId: string;
}

/**
 * Schraubenwerk Lindner on the test model: Petra Lang (logged in), Jonas
 * Krüger, the purchasing agent and one task about the wire, assigned to Jonas.
 * Without `models` no model is allowed, and the chat says so.
 */
export async function chatFirm(page: Page, { models = true } = {}): Promise<ChatFirm> {
  await page.request.get('/api/health');
  const email = await createTenantViaApi(page.request, {
    tenantName: 'Schraubenwerk Lindner GmbH',
    mailDomainLabel: `lindner-s${uniqueLabel().slice(4)}`,
  });
  const session = (await (await page.request.get('/api/session')).json()) as {
    actor: { id: string };
  };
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
  type Created = { actor: { id: string } };
  const jonas = await post<Created>(page, '/api/actors', {
    displayName: 'Jonas Krüger',
    roleTitle: 'Meister Fertigung',
    supervisorId: session.actor.id,
    password: 'jonas-geheim-12345',
  });
  await post(page, `/api/actors/${jonas.actor.id}/permissions`, {
    permission: 'task.work',
    scopeType: 'tenant',
  });
  const agent = await post<Created>(page, '/api/actors', {
    kind: 'agent',
    displayName: 'Einkauf-Agent',
    roleTitle: 'Einkauf und Lager',
    supervisorId: session.actor.id,
  });
  for (const permission of ['message.read', 'message.send']) {
    await post(page, `/api/actors/${agent.actor.id}/permissions`, {
      permission,
      scopeType: 'tenant',
    });
  }
  await post(page, '/api/operating-budgets', {
    actorId: agent.actor.id,
    amountMinor: 1000,
    currency: 'USD',
  });
  await post(page, `/api/agents/${agent.actor.id}/profile`, {
    mission: 'Hält Draht und Bleche vorrätig.',
    tools: ['message.read', 'message.send'],
  });
  const goal = await post<{ id: string }>(page, '/api/goals', { title: 'Lieferfähigkeit halten' });
  const task = await post<{ id: string }>(page, '/api/tasks', {
    title: 'Drahtbestand prüfen',
    description: 'Der Draht 2 mm reicht nur noch für eine Woche Fertigung.',
    goalId: goal.id,
    assigneeId: jonas.actor.id,
  });
  return {
    email,
    meId: session.actor.id,
    agentId: agent.actor.id,
    jonasId: jonas.actor.id,
    goalId: goal.id,
    taskId: task.id,
  };
}

export const WIRE_QUESTION = 'Wie lange reicht der Draht?';

/** The answer about the wire: it reads a figure, proposes a task and cites the task. */
export const WIRE_SCRIPT = [
  {
    toolCalls: [
      { name: 'knowledge.figure', input: { metric: 'visible_open_tasks' } },
      { name: 'task.create', input: { title: 'Draht 2 mm nachbestellen' } },
    ],
  },
  {
    text: 'Der Draht 2 mm reicht nur noch für eine Woche Fertigung [S1]. Offene Aufgaben, die du sehen darfst: {{F1}}.',
  },
];

/** Asks the wire question through the API, with the scripted answer. */
export async function askAboutWire(page: Page): Promise<void> {
  await withScriptLock(async () => {
    await post(page, '/api/dev/test-model/script', { steps: WIRE_SCRIPT });
    await post(page, '/api/chat/knowledge', { question: WIRE_QUESTION });
  });
}

export const AGENT_REPLY = 'Der Draht reicht noch eine Woche. Ich hole zwei Angebote ein.';

/** Petra writes to the agent; the agent answers her through its run. */
export async function agentAnswers(page: Page, firm: ChatFirm, body: string): Promise<void> {
  await withScriptLock(async () => {
    await post(page, '/api/dev/test-model/script', {
      steps: [
        {
          toolCalls: [
            { name: 'message.send', input: { recipientId: firm.meId, body: AGENT_REPLY } },
          ],
        },
        { text: 'Beantwortet.' },
      ],
    });
    await post(page, '/api/messages', { recipientId: firm.agentId, body });
    await expect
      .poll(
        async () => {
          const detail = await (await page.request.get(`/api/agents/${firm.agentId}`)).json();
          return detail.runs.map((run: { endReason: string | null }) => run.endReason);
        },
        { timeout: 30_000 },
      )
      .toEqual(['completed']);
  });
}
