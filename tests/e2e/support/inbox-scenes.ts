import { expect, type Page } from '@playwright/test';
import { post, type ChatFirm } from './chat-scenes.ts';

// Task_14: companies for the mailbox and the anomalies in the browser
// (tests/e2e/inbox.spec.ts and the design comparison). No real model.

/** Answer of the decision AI: a customer inquiry. */
export const INQUIRY = JSON.stringify({
  category: 'inquiry',
  confidence: 'high',
  reason: 'Der Kunde fragt ein Angebot an.',
  fields: { customer: 'Maier GmbH', product: 'Schraube M8', quantity: 5000 },
});

const READ = { toolCalls: [{ name: 'message.read', input: {} }] };
/** An agent run that reads its mail four times in a row (threshold 4), then ends. */
export const LOOP_SCRIPT = [READ, READ, READ, READ, { text: 'Fertig.' }];

/** Sales with the collective address vertrieb@… and the category "Anfrage"; Petra is in sales. */
export async function salesAddress(page: Page, firm: ChatFirm): Promise<string> {
  const unit = await post<{ id: string }>(page, '/api/org-units', { name: 'Vertrieb' });
  await post(page, `/api/actors/${firm.meId}/move`, { orgUnitId: unit.id });
  const group = await post<{ email: string; groupId: string }>(page, '/api/mail-groups', {
    name: 'Vertrieb',
    localPart: 'vertrieb',
    orgUnitId: unit.id,
    goalId: firm.goalId,
  });
  await post(page, '/api/message-categories', {
    groupId: group.groupId,
    code: 'inquiry',
    name: 'Anfrage',
    description: 'Kunde fragt ein Angebot an.',
  });
  return group.email;
}

/** Waits until the latest run of the agent has ended (every scripted step used). */
export async function waitForRunEnd(page: Page, agentId: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const agent = (await (await page.request.get(`/api/agents/${agentId}`)).json()) as {
          runs: { state: string }[];
        };
        return agent.runs[0]?.state ?? null;
      },
      { timeout: 60_000 },
    )
    .toBe('ended');
}
