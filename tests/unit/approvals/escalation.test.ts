import { describe, expect, it } from 'vitest';
import { escalateFrom, findDecider, type DeciderCandidate } from '@industryfour/core';

// Escalation chain (Task_08, concept 5.5): an approval goes to the next human
// supervisor in the line who may decide; agents, inactive actors and humans
// without the right are skipped; the chain ends safely at the top (a human).

const human = (
  id: string,
  supervisorId: string | null,
  extra: Partial<DeciderCandidate> = {},
): DeciderCandidate => ({
  id,
  kind: 'human',
  supervisorId,
  active: true,
  mayDecide: true,
  ...extra,
});
const agent = (id: string, supervisorId: string | null): DeciderCandidate => ({
  id,
  kind: 'agent',
  supervisorId,
  active: true,
  mayDecide: false,
});

describe('decider of an approval', () => {
  it('is the direct supervisor when he is a human who may decide', () => {
    const line = [human('ceo', null), human('lead', 'ceo'), agent('buyer', 'lead')];
    expect(findDecider(line, 'buyer')).toBe('lead');
  });

  it('skips agents as supervisors and goes to the next human', () => {
    const line = [human('ceo', null), human('lead', 'ceo'), agent('a1', 'lead'), agent('a2', 'a1')];
    expect(findDecider(line, 'a2')).toBe('lead');
  });

  it('reaches the top through a line of agents only', () => {
    const line = [human('ceo', null), agent('a1', 'ceo'), agent('a2', 'a1'), agent('a3', 'a2')];
    expect(findDecider(line, 'a3')).toBe('ceo');
  });

  it('skips humans without the right to decide and deactivated humans', () => {
    const line = [
      human('ceo', null),
      human('manager', 'ceo'),
      human('gone', 'manager', { active: false }),
      human('foreman', 'gone', { mayDecide: false }),
      agent('agent', 'foreman'),
    ];
    expect(findDecider(line, 'agent')).toBe('manager');
  });

  it('falls back to the top even when the top lacks the right (the chain always ends)', () => {
    const line = [human('ceo', null, { mayDecide: false }), agent('a1', 'ceo')];
    expect(findDecider(line, 'a1')).toBe('ceo');
  });

  it('has no decider for the top itself: its own request counts as decided', () => {
    expect(findDecider([human('ceo', null)], 'ceo')).toBeNull();
  });

  it('never returns the requester, an agent or an unknown actor', () => {
    const line = [human('ceo', null), agent('boss', 'ceo'), human('me', 'boss')];
    expect(findDecider(line, 'me')).toBe('ceo');
    expect(findDecider(line, 'unknown')).toBeNull();
  });

  it('escalates one step above the current decider and stops at the top', () => {
    const line = [
      human('ceo', null),
      human('manager', 'ceo'),
      human('lead', 'manager'),
      agent('agent', 'lead'),
    ];
    expect(escalateFrom(line, 'agent', 'lead')).toBe('manager');
    expect(escalateFrom(line, 'agent', 'manager')).toBe('ceo');
    expect(escalateFrom(line, 'agent', 'ceo')).toBeNull();
  });

  it('never escalates to the requester himself', () => {
    const line = [human('ceo', null), human('manager', 'ceo'), human('lead', 'manager')];
    // The manager asks; lead is not above him. Above the manager only the top.
    expect(escalateFrom(line, 'manager', 'ceo')).toBeNull();
    expect(findDecider(line, 'manager')).toBe('ceo');
  });
});
