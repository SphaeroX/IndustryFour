import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ActorView, InboxSettingsPageView, OrgUnitView } from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { http } from '../../support/agents.ts';

// Nacharbeiten zum Agentenkern (B7): one read for the settings page of the
// mailbox and the decision AI. Each part only with its right; without either
// the page is refused.

let app: App;
const api = http(() => app);
beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
});

async function login(email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  return sessionCookieOf(response.headers['set-cookie']);
}

async function firm() {
  const top = await signUp(app);
  const unit = (await api.post<OrgUnitView>(top.cookie, '/api/org-units', { name: 'Vertrieb' }))
    .body;
  const person = async (displayName: string) => {
    const reply = await api.post<{ actor: ActorView }>(top.cookie, '/api/actors', {
      displayName,
      roleTitle: 'Sachbearbeitung',
      supervisorId: top.session.actor.id,
      orgUnitId: unit.id,
      password: TEST_PASSWORD,
    });
    expect(reply.status).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) };
  };
  return { top, unit, person };
}

describe('GET /api/settings/inbox', () => {
  it('the top sees both parts with what the forms need', async () => {
    const { top, unit } = await firm();
    const reply = await api.get<InboxSettingsPageView>(top.cookie, '/api/settings/inbox');
    expect(reply.status).toBe(200);
    expect(reply.body.permissions).toEqual({ inbox: true, decision: true });
    expect(reply.body.inbox?.groups).toEqual([]);
    expect(reply.body.inbox?.units.map((u) => u.id)).toContain(unit.id);
    expect(reply.body.inbox?.types.map((t) => t.code)).toContain('general');
    expect(reply.body.decision?.settings.toolLoopThreshold).toBe(4);
    expect(reply.body.decision?.actions).toContain('task.create');
    expect(reply.body.decision?.actions).not.toContain('message.dispatch');
  });

  it('lists a collective address and its category after they are made', async () => {
    const { top, unit } = await firm();
    const goal = (await api.post<{ id: string }>(top.cookie, '/api/goals', { title: 'Umsatz' }))
      .body;
    const group = await api.post<{ groupId: string }>(top.cookie, '/api/mail-groups', {
      name: 'Vertrieb',
      localPart: 'vertrieb',
      orgUnitId: unit.id,
      goalId: goal.id,
    });
    expect(group.status).toBe(201);
    await api.post(top.cookie, '/api/message-categories', {
      groupId: group.body.groupId,
      code: 'inquiry',
      name: 'Anfrage',
    });
    const reply = await api.get<InboxSettingsPageView>(top.cookie, '/api/settings/inbox');
    expect(reply.body.inbox?.groups).toEqual([
      expect.objectContaining({ name: 'Vertrieb', orgUnitId: unit.id, goalId: goal.id }),
    ]);
    expect(reply.body.inbox?.groups[0]?.email).toMatch(/^vertrieb@/);
    expect(reply.body.inbox?.categories).toEqual([
      expect.objectContaining({ code: 'inquiry', name: 'Anfrage', typeCode: 'general' }),
    ]);
  });

  it('with only the decision right only the decision part', async () => {
    const { top, person } = await firm();
    const clerk = await person('Dora Entscheid');
    const grant = await api.post(top.cookie, `/api/actors/${clerk.actor.id}/permissions`, {
      permission: 'decision_settings.update',
      scopeType: 'tenant',
    });
    expect(grant.status).toBeLessThan(300);
    const reply = await api.get<InboxSettingsPageView>(clerk.cookie, '/api/settings/inbox');
    expect(reply.status).toBe(200);
    expect(reply.body.permissions).toEqual({ inbox: false, decision: true });
    expect(reply.body.inbox).toBeNull();
    expect(reply.body.decision).not.toBeNull();
  });

  it('without either right the page is refused, and without a login too', async () => {
    const { person } = await firm();
    const clerk = await person('Otto Ohne');
    const reply = await api.get(clerk.cookie, '/api/settings/inbox');
    expect(reply.status).toBe(403);
    const anonymous = await app.inject({ method: 'GET', url: '/api/settings/inbox' });
    expect(anonymous.statusCode).toBe(401);
  });
});
