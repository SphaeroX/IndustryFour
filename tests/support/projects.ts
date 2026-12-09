import { expect } from 'vitest';
import type { ActorView, OrgUnitView } from '@industryfour/core';
import type { App } from '../../apps/server/src/app.ts';
import { sessionCookieOf, TEST_PASSWORD, type SignedUp } from './app.ts';
import { goalOf, type Http } from './agents.ts';

/**
 * Company for the tests of project rooms (Task_16), the sample company of the
 * project decision table (tests/fixtures/permissions/project-decision-table.ts):
 *   Werk ─┬─ Halle 1     Lena (lead of P1), Tom (participant), Kai (colleague
 *         │              without part; all three template employee), Bea (head of
 *         │              Halle 1, template manager)
 *         └─ Halle 2
 * P1 in Halle 1 with Lena as lead and Tom taking part; the top (Petra) created it.
 */
export interface Person {
  actor: ActorView;
  cookie: string;
}

export async function login(app: App, email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookieOf(response.headers['set-cookie']);
}

export async function person(
  app: App,
  api: Http,
  firm: SignedUp,
  displayName: string,
  orgUnit: OrgUnitView | null,
  roleTemplate?: string,
): Promise<Person> {
  const reply = await api.post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
    displayName,
    roleTitle: 'Projektmitarbeit',
    password: TEST_PASSWORD,
    supervisorId: firm.session.actor.id,
    ...(orgUnit ? { orgUnitId: orgUnit.id } : {}),
    ...(roleTemplate ? { roleTemplate } : {}),
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return { actor: reply.body.actor, cookie: await login(app, reply.body.actor.email) };
}

export async function unit(api: Http, firm: SignedUp, name: string, parent?: OrgUnitView) {
  const reply = await api.post<OrgUnitView>(firm.cookie, '/api/org-units', {
    name,
    ...(parent ? { parentId: parent.id } : {}),
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body;
}

export async function createProject(
  api: Http,
  cookie: string,
  input: {
    name?: string;
    goalId: string;
    leadId: string;
    orgUnitId?: string;
    agentReplyLimit?: number;
  },
): Promise<string> {
  const reply = await api.post<{ id: string }>(cookie, '/api/projects', {
    name: input.name ?? 'Bilderrahmen-Schraube',
    objective: 'Neues Produkt bis Tag 40 im Verkauf',
    ...input,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body.id;
}

export async function addParticipant(
  api: Http,
  cookie: string,
  projectId: string,
  actorId: string,
) {
  const reply = await api.post(cookie, `/api/projects/${projectId}/participants`, { actorId });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
}

export async function projectCompany(app: App, api: Http, firm: SignedUp) {
  const werk = await unit(api, firm, 'Werk');
  const halle1 = await unit(api, firm, 'Halle 1', werk);
  const halle2 = await unit(api, firm, 'Halle 2', werk);
  const lena = await person(app, api, firm, 'Lena Leitung', halle1, 'employee');
  const tom = await person(app, api, firm, 'Tom Teil', halle1, 'employee');
  const kai = await person(app, api, firm, 'Kai Kollege', halle1, 'employee');
  const bea = await person(app, api, firm, 'Bea Bereich', halle1, 'manager');
  const goalId = await goalOf(api, firm);
  const projectId = await createProject(api, firm.cookie, {
    goalId,
    leadId: lena.actor.id,
    orgUnitId: halle1.id,
  });
  await addParticipant(api, firm.cookie, projectId, tom.actor.id);
  return { werk, halle1, halle2, lena, tom, kai, bea, goalId, projectId };
}
