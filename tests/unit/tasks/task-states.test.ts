import { describe, expect, it } from 'vitest';
import {
  TASK_ACTIONS,
  TASK_STATES,
  TASK_TRANSITIONS,
  isOpenTaskState,
  taskTransition,
  type TaskAction,
  type TaskState,
} from '@industryfour/core';

// State machine of a task (Task_07, concept 5.4): one table says which action
// leads from which state to which, and who may run it. Everything else is
// refused. The cases are generated from the table, so no pair is forgotten.

/** The table of the task, written out by hand as the oracle. */
const EXPECTED: Record<
  Exclude<TaskAction, 'task.create'>,
  Partial<Record<TaskState, TaskState>>
> = {
  'task.assign': { created: 'assigned', rejected: 'assigned' },
  'task.accept': { assigned: 'accepted' },
  'task.reject': { assigned: 'rejected' },
  'task.expire': { assigned: 'rejected' },
  'task.start': { accepted: 'in_progress' },
  'task.document': { in_progress: 'documented' },
  'task.complete': { documented: 'completed' },
  'task.cancel': {
    created: 'cancelled',
    assigned: 'cancelled',
    accepted: 'cancelled',
    in_progress: 'cancelled',
    documented: 'cancelled',
  },
};

describe('task state machine', () => {
  it('knows the states of the concept plus cancelled', () => {
    expect([...TASK_STATES]).toEqual([
      'created',
      'assigned',
      'accepted',
      'rejected',
      'in_progress',
      'documented',
      'completed',
      'cancelled',
    ]);
  });

  for (const action of TASK_ACTIONS.filter((name) => name !== 'task.create')) {
    for (const state of TASK_STATES) {
      const expected = EXPECTED[action as keyof typeof EXPECTED][state] ?? null;
      it(`${action} from ${state}: ${expected ?? 'refused'}`, () => {
        expect(taskTransition(state, action)).toBe(expected);
      });
    }
  }

  it('creates a task in the state created', () => {
    expect(taskTransition(null, 'task.create')).toBe('created');
    for (const state of TASK_STATES) expect(taskTransition(state, 'task.create')).toBeNull();
  });

  it('names who runs each transition', () => {
    const by = Object.fromEntries(TASK_TRANSITIONS.map((row) => [row.action, row.by]));
    expect(by).toEqual({
      'task.create': 'creator',
      'task.assign': 'system',
      'task.accept': 'assignee',
      'task.reject': 'assignee',
      'task.expire': 'system',
      'task.start': 'assignee',
      'task.document': 'assignee',
      'task.complete': 'assignee',
      'task.cancel': 'manager',
    });
  });

  it('ends in completed and cancelled', () => {
    expect(TASK_STATES.filter((state) => !isOpenTaskState(state))).toEqual([
      'completed',
      'cancelled',
    ]);
  });
});
