import { describe, expect, it } from 'vitest';
import {
  AGENT_REPLY_LIMIT,
  agentStreakAfter,
  boardColumnOf,
  BOARD_COLUMNS,
  createProjectInputSchema,
  createTaskInputSchema,
  findMentions,
  permissionChangeInputSchema,
  postProjectMessageInputSchema,
  replyLimitReached,
  TASK_STATES,
} from '@industryfour/core';

const GOAL = '11111111-1111-4111-8111-111111111111';
const LEAD = '22222222-2222-4222-8222-222222222222';
const PROJECT = '33333333-3333-4333-8333-333333333333';

describe('project input', () => {
  it('needs a name, an objective, a company goal and a lead', () => {
    expect(createProjectInputSchema.parse({})).toEqual({
      ok: false,
      errors: { name: 'required', objective: 'required', goalId: 'required', leadId: 'required' },
    });
    const parsed = createProjectInputSchema.parse({
      name: ' Bilderrahmen-Schraube ',
      objective: 'Produkt bis Tag 40 im Verkauf',
      goalId: GOAL,
      leadId: LEAD,
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        name: 'Bilderrahmen-Schraube',
        objective: 'Produkt bis Tag 40 im Verkauf',
        goalId: GOAL,
        leadId: LEAD,
      },
    });
  });

  it('keeps the limit of agent replies in a row within its bounds', () => {
    const base = { name: 'P', objective: 'Ziel', goalId: GOAL, leadId: LEAD };
    expect(AGENT_REPLY_LIMIT.default).toBeGreaterThanOrEqual(AGENT_REPLY_LIMIT.min);
    expect(createProjectInputSchema.parse({ ...base, agentReplyLimit: 0 }).ok).toBe(false);
    expect(
      createProjectInputSchema.parse({ ...base, agentReplyLimit: AGENT_REPLY_LIMIT.max + 1 }).ok,
    ).toBe(false);
    expect(createProjectInputSchema.parse({ ...base, agentReplyLimit: 3 }).ok).toBe(true);
  });

  it('takes a room message of at most 4000 characters', () => {
    expect(
      postProjectMessageInputSchema.parse({ projectId: PROJECT, body: 'x'.repeat(4001) }),
    ).toEqual({
      ok: false,
      errors: { body: 'too_long' },
    });
  });

  it('lets a task refer to a project instead of a goal, but never to neither', () => {
    expect(createTaskInputSchema.parse({ title: 'Stückliste', projectId: PROJECT })).toEqual({
      ok: true,
      value: { title: 'Stückliste', projectId: PROJECT },
    });
    expect(createTaskInputSchema.parse({ title: 'Stückliste' })).toEqual({
      ok: false,
      errors: { goalId: 'required' },
    });
  });

  it('makes the scope "project" selectable when giving a permission, with its id', () => {
    const actorId = LEAD;
    expect(
      permissionChangeInputSchema.parse({
        actorId,
        permission: 'project.read',
        scopeType: 'project',
        scopeId: PROJECT,
      }).ok,
    ).toBe(true);
    expect(
      permissionChangeInputSchema.parse({
        actorId,
        permission: 'project.read',
        scopeType: 'project',
      }),
    ).toEqual({ ok: false, errors: { scopeId: 'required' } });
    // Task_21 made machines selectable, with their id (test adjusted with the
    // approval of the user, 18.12.2026; before: not selectable until Task_21).
    expect(
      permissionChangeInputSchema.parse({
        actorId,
        permission: 'project.read',
        scopeType: 'machine',
        scopeId: PROJECT,
      }).ok,
    ).toBe(true);
    expect(
      permissionChangeInputSchema.parse({
        actorId,
        permission: 'project.read',
        scopeType: 'machine',
      }),
    ).toEqual({ ok: false, errors: { scopeId: 'required' } });
  });
});

describe('mentions in a room', () => {
  const people = [
    { id: 'a', displayName: 'Projektleiter-Agent' },
    { id: 'b', displayName: 'Petra Lang' },
    { id: 'c', displayName: 'Petra' },
  ];

  it('finds participants addressed with @ and their full name, longest name first', () => {
    expect(
      findMentions('Flachkopf. @Projektleiter-Agent bitte Stückliste anstoßen.', people),
    ).toEqual(['a']);
    expect(findMentions('@petra lang und @Petra, bitte prüfen', people)).toEqual(['b', 'c']);
  });

  it('ignores names without @, inside words and unknown names', () => {
    expect(findMentions('Projektleiter-Agent ohne Zeichen', people)).toEqual([]);
    expect(findMentions('mail@Petra.de', people)).toEqual([]);
    expect(findMentions('@Petrus kommt', people)).toEqual([]);
  });
});

describe('agent replies in a row', () => {
  it('counts agent messages and starts again at a human message', () => {
    expect(agentStreakAfter(0, 'agent')).toBe(1);
    expect(agentStreakAfter(4, 'agent')).toBe(5);
    expect(agentStreakAfter(4, 'human')).toBe(0);
  });

  it('stops at the limit, not one before', () => {
    expect(replyLimitReached(2, 3)).toBe(false);
    expect(replyLimitReached(3, 3)).toBe(true);
  });
});

describe('board of a project', () => {
  it('puts every task state into exactly one column, cancelled tasks into none', () => {
    for (const state of TASK_STATES) {
      const column = boardColumnOf(state, false);
      if (state === 'cancelled') expect(column).toBeNull();
      else expect(BOARD_COLUMNS).toContain(column);
    }
    expect(boardColumnOf('in_progress', false)).toBe('in_progress');
    expect(boardColumnOf('completed', false)).toBe('done');
    expect(boardColumnOf('assigned', false)).toBe('open');
  });

  it('shows an open task whose agent waits for an approval in its own column', () => {
    expect(boardColumnOf('in_progress', true)).toBe('waiting_approval');
    expect(boardColumnOf('completed', true)).toBe('done');
  });
});
