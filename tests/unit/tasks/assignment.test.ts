import { describe, expect, it } from 'vitest';
import {
  ASSIGNMENT_RULES,
  DEFAULT_ACCEPT_HOURS,
  acceptDeadline,
  nextRecipient,
  orderCandidates,
  type CandidateInfo,
  type ChainMember,
} from '@industryfour/core';

// Assignment of tasks (Task_07, concept 5.4): rules per task type, the order of
// candidates, and the chain that ends with the supervisor.

const human = (id: string, workload = 0, order = 0): CandidateInfo => ({
  id,
  kind: 'human',
  workload,
  order,
});
const agent = (id: string, workload = 0, order = 0): CandidateInfo => ({
  id,
  kind: 'agent',
  workload,
  order,
});

describe('assignment rules', () => {
  it('are human first (default), agent first and by workload', () => {
    expect([...ASSIGNMENT_RULES]).toEqual(['human_first', 'agent_first', 'by_workload']);
  });

  const pool = [agent('a1', 0, 1), human('h1', 3, 2), agent('a2', 1, 3), human('h2', 0, 4)];

  it('human first: every available human before any agent, in org chart order', () => {
    expect(orderCandidates('human_first', pool)).toEqual(['h1', 'h2', 'a1', 'a2']);
  });

  it('human first assigns to a human as long as one is available', () => {
    expect(orderCandidates('human_first', [agent('a1', 0, 1), human('h1', 9, 2)])[0]).toBe('h1');
    expect(orderCandidates('human_first', [agent('a1', 0, 1)])[0]).toBe('a1');
  });

  it('agent first: every agent before any human', () => {
    expect(orderCandidates('agent_first', pool)).toEqual(['a1', 'a2', 'h1', 'h2']);
  });

  it('by workload: fewest open accepted tasks first, ties in org chart order', () => {
    expect(orderCandidates('by_workload', pool)).toEqual(['a1', 'h2', 'a2', 'h1']);
  });
});

describe('next recipient', () => {
  // Chain: top ── boss ── (w1, w2, w3); outsider elsewhere.
  const members: ChainMember[] = [
    { id: 'top', supervisorId: null, active: true, canWork: true },
    { id: 'boss', supervisorId: 'top', active: true, canWork: true },
    { id: 'w1', supervisorId: 'boss', active: true, canWork: true },
    { id: 'w2', supervisorId: 'boss', active: true, canWork: true },
    { id: 'w3', supervisorId: 'boss', active: true, canWork: true },
  ];
  const base = { candidateIds: ['w1', 'w2', 'w3'], creatorId: 'top', members };

  it('asks the candidates in the recorded order', () => {
    expect(nextRecipient({ ...base, askedIds: [] })).toEqual({ id: 'w1', via: 'rule' });
    expect(nextRecipient({ ...base, askedIds: ['w1'] })).toEqual({ id: 'w2', via: 'rule' });
  });

  it('after the last candidate goes to the supervisor, then up the line', () => {
    expect(nextRecipient({ ...base, askedIds: ['w1', 'w2', 'w3'] })).toEqual({
      id: 'boss',
      via: 'supervisor',
    });
    expect(nextRecipient({ ...base, askedIds: ['w1', 'w2', 'w3', 'boss'] })).toEqual({
      id: 'top',
      via: 'supervisor',
    });
  });

  it('asks nobody twice and ends at the top', () => {
    expect(nextRecipient({ ...base, askedIds: ['w1', 'w2', 'w3', 'boss', 'top'] })).toBeNull();
  });

  it('skips inactive candidates and those without the permission to work on tasks', () => {
    const changed = members.map((member) =>
      member.id === 'w1'
        ? { ...member, active: false }
        : member.id === 'w2'
          ? { ...member, canWork: false }
          : member,
    );
    expect(nextRecipient({ ...base, members: changed, askedIds: [] })).toEqual({
      id: 'w3',
      via: 'rule',
    });
  });

  it('without candidates starts the chain at the creator', () => {
    expect(nextRecipient({ candidateIds: [], creatorId: 'w1', members, askedIds: [] })).toEqual({
      id: 'w1',
      via: 'supervisor',
    });
    expect(nextRecipient({ candidateIds: [], creatorId: 'w1', members, askedIds: ['w1'] })).toEqual(
      { id: 'boss', via: 'supervisor' },
    );
  });

  it('without candidates and creator (system task) goes to the top', () => {
    expect(nextRecipient({ candidateIds: [], creatorId: null, members, askedIds: [] })).toEqual({
      id: 'top',
      via: 'supervisor',
    });
  });

  it('stops on a broken chain instead of looping', () => {
    const loop: ChainMember[] = [
      { id: 'x', supervisorId: 'y', active: true, canWork: false },
      { id: 'y', supervisorId: 'x', active: true, canWork: false },
    ];
    expect(nextRecipient({ candidateIds: [], creatorId: 'x', members: loop, askedIds: [] })).toBe(
      null,
    );
  });
});

describe('accept deadline', () => {
  it('is one day unless the task type says otherwise', () => {
    expect(DEFAULT_ACCEPT_HOURS).toBe(24);
    const now = new Date('2026-12-08T08:00:00.000Z');
    expect(acceptDeadline(now, null).toISOString()).toBe('2026-12-09T08:00:00.000Z');
    expect(acceptDeadline(now, 4).toISOString()).toBe('2026-12-08T12:00:00.000Z');
  });
});
