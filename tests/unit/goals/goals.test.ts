import { describe, expect, it } from 'vitest';
import {
  checkGoalMove,
  createGoalInputSchema,
  goalDependents,
  goalOrder,
  goalProgress,
  PERMISSIONS,
  setGoalStateInputSchema,
  type GoalLink,
} from '@industryfour/core';

/**
 * Task_37: company goals as a tree. Sub-goals hang below a goal, any depth;
 * moving a goal below one of its own sub-goals is refused; the progress of a
 * goal counts achieved sub-goals and completed tasks.
 */

const tree: GoalLink[] = [
  { id: 'umsatz', parentId: null },
  { id: 'nord', parentId: 'umsatz' },
  { id: 'sued', parentId: 'umsatz' },
  { id: 'messe', parentId: 'nord' },
  { id: 'kosten', parentId: null },
];

describe('the goal tree', () => {
  it('orders goals depth first, each with its depth', () => {
    expect(goalOrder(tree)).toEqual([
      { id: 'umsatz', depth: 0 },
      { id: 'nord', depth: 1 },
      { id: 'messe', depth: 2 },
      { id: 'sued', depth: 1 },
      { id: 'kosten', depth: 0 },
    ]);
  });

  it('a goal moves below another goal or to the top', () => {
    expect(checkGoalMove(tree, 'sued', 'nord')).toBeNull();
    expect(checkGoalMove(tree, 'messe', null)).toBeNull();
    expect(checkGoalMove(tree, 'kosten', 'messe')).toBeNull();
  });

  it('refuses moving a goal below itself or one of its own sub-goals', () => {
    expect(checkGoalMove(tree, 'umsatz', 'umsatz')).toBe('creates_cycle');
    expect(checkGoalMove(tree, 'umsatz', 'messe')).toBe('creates_cycle');
    expect(checkGoalMove(tree, 'nord', 'messe')).toBe('creates_cycle');
  });

  it('refuses unknown goals', () => {
    expect(checkGoalMove(tree, 'fehlt', null)).toBe('not_found');
    expect(checkGoalMove(tree, 'nord', 'fehlt')).toBe('not_found');
  });
});

describe('progress of a goal', () => {
  it('counts achieved sub-goals and completed tasks; dropped and cancelled do not count', () => {
    expect(
      goalProgress({
        children: [{ state: 'achieved' }, { state: 'open' }, { state: 'dropped' }],
        tasks: [{ state: 'completed' }, { state: 'in_progress' }, { state: 'cancelled' }],
      }),
    ).toEqual({ done: 2, total: 4 });
    expect(goalProgress({ children: [], tasks: [] })).toEqual({ done: 0, total: 0 });
  });

  it('names what still hangs on a goal before it is dropped', () => {
    expect(
      goalDependents({
        children: [{ state: 'open' }, { state: 'achieved' }],
        tasks: [{ state: 'assigned' }, { state: 'completed' }, { state: 'cancelled' }],
      }),
    ).toEqual({ openGoals: 1, openTasks: 1 });
  });
});

describe('input', () => {
  it('a goal may name its parent and a description', () => {
    expect(
      createGoalInputSchema.parse({
        title: 'Neukunden Nord',
        parentId: '11111111-1111-4111-8111-111111111111',
        description: 'Zehn neue Kunden im Norden.',
      }),
    ).toMatchObject({ ok: true });
  });

  it('the state of a goal is open, achieved or dropped', () => {
    const goalId = '11111111-1111-4111-8111-111111111111';
    expect(setGoalStateInputSchema.parse({ goalId, state: 'achieved' })).toMatchObject({
      ok: true,
    });
    expect(setGoalStateInputSchema.parse({ goalId, state: 'done' })).toMatchObject({ ok: false });
  });

  it('linking the people responsible is a permission of its own', () => {
    expect(PERMISSIONS).toContain('goal.assign');
  });
});
