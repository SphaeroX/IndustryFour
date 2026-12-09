import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ProjectBoardView,
  type ProjectMessageView,
  type ProjectRoomView,
  type ProjectSummaryView,
  type TaskDetailView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { projects } from '../../../apps/server/src/db/schema.ts';
import { createTestApp, signUp } from '../../support/app.ts';
import { http } from '../../support/agents.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf } from '../../support/events.ts';
import { addParticipant, createProject, person, projectCompany } from '../../support/projects.ts';

// Project rooms (Task_16) on the level of the interface: taking part widens what
// one sees (room, board, documents of the project) and opens nothing else. The
// same cases as the project decision table, through the routes.

const clock = manualClock('2026-12-09T08:00:00.000Z');
let app: App;
let database: DatabaseHandle;
const api = http(() => app);
beforeAll(async () => {
  app = await createTestApp({ clock });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

async function room(cookie: string, projectId: string) {
  return api.get<ProjectRoomView>(cookie, `/api/projects/${projectId}`);
}
async function post(cookie: string, projectId: string, body: string) {
  return api.post<{ id: string }>(cookie, `/api/projects/${projectId}/messages`, { body });
}

describe('starting a project', () => {
  it('needs a goal and a lead; the lead takes part from the start and the event is recorded', async () => {
    const firm = await signUp(app);
    const invalid = await api.post<{ fields: object }>(firm.cookie, '/api/projects', {});
    expect(invalid.status).toBe(422);
    const { projectId, lena } = await projectCompany(app, api, firm);
    const view = await room(lena.cookie, projectId);
    expect(view.status).toBe(200);
    expect(view.body.leadId).toBe(lena.actor.id);
    expect(view.body.participants.map((entry) => [entry.displayName, entry.lead])).toEqual([
      ['Lena Leitung', true],
      ['Tom Teil', false],
    ]);
    expect(view.body.may).toEqual({
      post: true,
      manage: true,
      writeDocuments: true,
      createTask: true,
    });
    const names = (await eventsOf(firm.session.tenant.id)).map((event) => event.name);
    expect(names).toEqual(expect.arrayContaining(['project.created', 'project.participant_added']));
  });

  it('is refused to somebody without the permission to start projects', async () => {
    const firm = await signUp(app);
    const { tom, goalId } = await projectCompany(app, api, firm);
    const reply = await api.post(tom.cookie, '/api/projects', {
      name: 'Eigenes Projekt',
      objective: 'Ziel',
      goalId,
      leadId: tom.actor.id,
    });
    expect(reply.status).toBe(403);
  });
});

describe('who sees and writes in a room', () => {
  it('a participant reads the room and writes into it', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    expect((await room(tom.cookie, projectId)).body.may).toEqual({
      post: true,
      manage: false,
      writeDocuments: true,
      createTask: true,
    });
    expect((await post(tom.cookie, projectId, 'Erste Skizze liegt bei.')).status).toBe(201);
    const messages = await api.get<ProjectMessageView[]>(
      tom.cookie,
      `/api/projects/${projectId}/messages`,
    );
    expect(messages.status).toBe(200);
    expect(messages.body.map((message) => [message.authorName, message.body])).toEqual([
      ['Tom Teil', 'Erste Skizze liegt bei.'],
    ]);
    const list = await api.get<ProjectSummaryView[]>(tom.cookie, '/api/projects');
    expect(list.body.map((entry) => entry.id)).toEqual([projectId]);
  });

  it('a colleague of the same unit without part sees nothing and cannot write', async () => {
    const firm = await signUp(app);
    const { projectId, kai } = await projectCompany(app, api, firm);
    expect((await room(kai.cookie, projectId)).status).toBe(404);
    expect((await api.get(kai.cookie, `/api/projects/${projectId}/messages`)).status).toBe(404);
    expect((await api.get(kai.cookie, `/api/projects/${projectId}/board`)).status).toBe(404);
    expect((await api.get(kai.cookie, `/api/projects/${projectId}/documents`)).status).toBe(404);
    expect((await post(kai.cookie, projectId, 'Darf ich?')).status).toBe(403);
    expect((await api.get<ProjectSummaryView[]>(kai.cookie, '/api/projects')).body).toEqual([]);
  });

  it('a removed participant loses room and writing at once', async () => {
    const firm = await signUp(app);
    const { projectId, tom, lena } = await projectCompany(app, api, firm);
    const removed = await api.post(lena.cookie, `/api/projects/${projectId}/participants/remove`, {
      actorId: tom.actor.id,
    });
    expect(removed.status, JSON.stringify(removed.body)).toBe(200);
    expect((await room(tom.cookie, projectId)).status).toBe(404);
    expect((await post(tom.cookie, projectId, 'Noch da?')).status).toBe(403);
    // Taking part again gives it back.
    await addParticipant(api, lena.cookie, projectId, tom.actor.id);
    expect((await room(tom.cookie, projectId)).status).toBe(200);
  });

  it('the lead manages the project, a plain participant does not; the lead cannot be removed', async () => {
    const firm = await signUp(app);
    const { projectId, tom, kai, lena } = await projectCompany(app, api, firm);
    const byTom = await api.post(tom.cookie, `/api/projects/${projectId}/participants`, {
      actorId: kai.actor.id,
    });
    expect(byTom.status).toBe(403);
    await addParticipant(api, lena.cookie, projectId, kai.actor.id);
    const twice = await api.post<{ fields: object }>(
      lena.cookie,
      `/api/projects/${projectId}/participants`,
      {
        actorId: kai.actor.id,
      },
    );
    expect(twice.status).toBe(422);
    const lead = await api.post<{ fields: object }>(
      firm.cookie,
      `/api/projects/${projectId}/participants/remove`,
      { actorId: lena.actor.id },
    );
    expect(lead.status).toBe(422);
    expect(lead.body.fields).toEqual({ actorId: 'lead' });
  });

  it('the head of the unit reads the projects of the unit but does not write; other units stay closed', async () => {
    const firm = await signUp(app);
    const { projectId, bea, halle2, goalId, lena } = await projectCompany(app, api, firm);
    expect((await room(bea.cookie, projectId)).status).toBe(200);
    expect((await room(bea.cookie, projectId)).body.may.post).toBe(false);
    expect((await post(bea.cookie, projectId, 'Von außen')).status).toBe(403);
    const elsewhere = await createProject(api, firm.cookie, {
      name: 'Halle-2-Projekt',
      goalId,
      leadId: lena.actor.id,
      orgUnitId: halle2.id,
    });
    expect((await room(bea.cookie, elsewhere)).status).toBe(404);
  });

  it('an explicit permission with scope project opens exactly that project', async () => {
    const firm = await signUp(app);
    const { projectId, kai, goalId, lena } = await projectCompany(app, api, firm);
    const other = await createProject(api, firm.cookie, {
      name: 'Zweites',
      goalId,
      leadId: lena.actor.id,
    });
    const grant = await api.post(firm.cookie, `/api/actors/${kai.actor.id}/permissions`, {
      permission: 'project.read',
      scopeType: 'project',
      scopeId: projectId,
    });
    expect(grant.status, JSON.stringify(grant.body)).toBe(201);
    expect((await room(kai.cookie, projectId)).status).toBe(200);
    expect((await room(kai.cookie, other)).status).toBe(404);
    expect((await post(kai.cookie, projectId, 'Nur lesen')).status).toBe(403);
    const unknown = await api.post(firm.cookie, `/api/actors/${kai.actor.id}/permissions`, {
      permission: 'project.read',
      scopeType: 'project',
      scopeId: '00000000-0000-4000-8000-000000000000',
    });
    expect(unknown.status).toBe(422);
  });

  it('another company sees nothing, neither through the routes nor in the database', async () => {
    const firm = await signUp(app);
    const { projectId } = await projectCompany(app, api, firm);
    const other = await signUp(app);
    expect((await room(other.cookie, projectId)).status).toBe(404);
    // For the other company the project does not exist: the same answer as for any unknown id.
    const foreign = await api.post<{ fields: object }>(
      other.cookie,
      `/api/projects/${projectId}/messages`,
      {
        body: 'Hallo',
      },
    );
    expect(foreign.status).toBe(422);
    expect(foreign.body.fields).toEqual({ projectId: 'not_found' });
    const rows = await withTenant(database.db, other.session.tenant.id, (scope) =>
      scope.tx.select().from(projects),
    );
    expect(rows).toEqual([]);
    const own = await withTenant(database.db, firm.session.tenant.id, (scope) =>
      scope.tx.select().from(projects),
    );
    expect(own.map((row) => row.id)).toEqual([projectId]);
  });

  it('nobody without a session', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(response.statusCode).toBe(401);
  });
});

describe('the board of a project', () => {
  it('shows the tasks of the project to its participants; a task of the project needs no goal', async () => {
    const firm = await signUp(app);
    const { projectId, tom, lena, kai, goalId } = await projectCompany(app, api, firm);
    const created = await api.post<{ id: string }>(lena.cookie, '/api/tasks', {
      title: 'Stückliste erstellen',
      projectId,
      assigneeId: lena.actor.id,
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const board = await api.get<ProjectBoardView>(tom.cookie, `/api/projects/${projectId}/board`);
    expect(board.status).toBe(200);
    expect(board.body.columns.open.map((card) => [card.title, card.assigneeName])).toEqual([
      ['Stückliste erstellen', 'Lena Leitung'],
    ]);
    // Tom (taking part, neither creator nor assignee) opens it, Kai (no part) does not.
    const task = await api.get<TaskDetailView>(tom.cookie, `/api/tasks/${created.body.id}`);
    expect(task.status).toBe(200);
    expect((await api.get(kai.cookie, `/api/tasks/${created.body.id}`)).status).toBe(404);
    // Seeing is not working: Tom cannot start the task of Lena.
    expect((await api.post(tom.cookie, `/api/tasks/${created.body.id}/accept`)).status).toBe(403);
    // A task of the project is no task of the unit: Tom cannot create one there.
    const outside = await api.post(tom.cookie, '/api/tasks', { title: 'Außerhalb', goalId });
    expect(outside.status).toBe(403);
  });

  it('refuses a task for a project the creator does not take part in', async () => {
    const firm = await signUp(app);
    const { projectId, kai } = await projectCompany(app, api, firm);
    const reply = await api.post(kai.cookie, '/api/tasks', { title: 'Fremd', projectId });
    expect(reply.status).toBe(403);
  });
});

describe('participants are humans and agents of the company', () => {
  it('refuses an unknown actor and somebody of another company', async () => {
    const firm = await signUp(app);
    const { projectId } = await projectCompany(app, api, firm);
    const other = await signUp(app);
    const stranger = await person(app, api, other, 'Fremde Person', null);
    const reply = await api.post<{ fields: object }>(
      firm.cookie,
      `/api/projects/${projectId}/participants`,
      {
        actorId: stranger.actor.id,
      },
    );
    expect(reply.status).toBe(422);
    expect(reply.body.fields).toEqual({ actorId: 'not_found' });
  });
});
