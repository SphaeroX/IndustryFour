import { expect } from 'vitest';
import type { ActorView, ApprovalDetailView, PermissionName } from '@industryfour/core';
import type { App } from '../../apps/server/src/app.ts';
import { signUp, type SignedUp } from './app.ts';

/**
 * Helpers for tests of the agent runtime (Task_12): a company whose calls go to
 * the test model, agents with a budget and permissions, tasks for them.
 */

export interface Http {
  get<T>(cookie: string, url: string): Promise<{ status: number; body: T }>;
  post<T>(cookie: string, url: string, payload?: object): Promise<{ status: number; body: T }>;
}

export function http(app: () => App): Http {
  async function call<T>(method: 'GET' | 'POST', cookie: string, url: string, payload?: object) {
    const response = await app().inject({ method, url, headers: { cookie }, payload });
    return { status: response.statusCode, body: response.json<T>() };
  }
  return {
    get: (cookie, url) => call('GET', cookie, url),
    post: (cookie, url, payload = {}) => call('POST', cookie, url, payload),
  };
}

/** Tools of the agents in these tests. */
export const AGENT_PERMISSIONS: PermissionName[] = [
  'task.work',
  'message.send',
  'message.read',
  'agent_memory.write',
];

export async function firmWithTestModel(
  app: App,
  api: Http,
  options: { placeholders?: boolean } = {},
): Promise<SignedUp> {
  const firm = await signUp(app);
  const reply = await api.post(firm.cookie, '/api/model-settings', {
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling: 'strictly_confidential',
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
    ...(options.placeholders ? { testPlaceholders: true } : {}),
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
  return firm;
}

export async function createAgent(
  api: Http,
  firm: SignedUp,
  options: {
    name?: string;
    supervisorId?: string;
    orgUnitId?: string;
    permissions?: PermissionName[];
    budget?: number | null;
  } = {},
): Promise<ActorView> {
  const reply = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
    kind: 'agent',
    displayName: options.name ?? 'Auftrags-Agent',
    roleTitle: 'Sachbearbeitung',
    supervisorId: options.supervisorId ?? firm.session.actor.id,
    ...(options.orgUnitId ? { orgUnitId: options.orgUnitId } : {}),
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  const agent = reply.body.actor;
  for (const permission of options.permissions ?? AGENT_PERMISSIONS) {
    const grant = await api.post(firm.cookie, `/api/actors/${agent.id}/permissions`, {
      permission,
      scopeType: 'tenant',
    });
    expect(grant.status, JSON.stringify(grant.body)).toBeLessThan(300);
  }
  if (options.budget !== null) {
    const budget = await api.post(firm.cookie, '/api/operating-budgets', {
      actorId: agent.id,
      amountMinor: options.budget ?? 1000,
      currency: 'USD',
    });
    expect(budget.status, JSON.stringify(budget.body)).toBe(200);
  }
  return agent;
}

export async function goalOf(api: Http, firm: SignedUp): Promise<string> {
  const reply = await api.post<{ id: string }>(firm.cookie, '/api/goals', {
    title: 'Lieferfähigkeit halten',
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body.id;
}

export async function taskFor(
  api: Http,
  firm: SignedUp,
  assigneeId: string,
  title = 'Angebot prüfen',
): Promise<string> {
  const goalId = await goalOf(api, firm);
  const reply = await api.post<{ id: string }>(firm.cookie, '/api/tasks', {
    title,
    goalId,
    assigneeId,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body.id;
}

export async function approvalDetail(api: Http, firm: SignedUp, id: string) {
  const reply = await api.get<ApprovalDetailView>(firm.cookie, `/api/approvals/${id}`);
  expect(reply.status).toBe(200);
  return reply.body;
}

export async function decide(
  api: Http,
  firm: SignedUp,
  id: string,
  decision: 'approve' | 'reject',
  reason?: string,
) {
  const detail = await approvalDetail(api, firm, id);
  const reply = await api.post(firm.cookie, `/api/approvals/${id}/${decision}`, {
    checksum: detail.checksum,
    ...(reason ? { reason } : {}),
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
}
