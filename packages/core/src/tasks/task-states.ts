/**
 * State machine of a task (Task_07, concept 5.4): created → assigned →
 * accepted or rejected → in progress → documented → completed. One table says
 * which action leads from which state to which and who runs it; every other
 * pair is refused. `cancelled` ends a task that is no longer needed.
 */
export const TASK_STATES = [
  'created',
  'assigned',
  'accepted',
  'rejected',
  'in_progress',
  'documented',
  'completed',
  'cancelled',
] as const;
export type TaskState = (typeof TASK_STATES)[number];

/** Actions of the catalog that change the state of a task. */
export const TASK_ACTIONS = [
  'task.create',
  'task.assign',
  'task.accept',
  'task.reject',
  'task.expire',
  'task.start',
  'task.document',
  'task.complete',
  'task.cancel',
] as const;
export type TaskAction = (typeof TASK_ACTIONS)[number];

/**
 * Who runs a transition: the creator, the system (assignment rule, deadline
 * run), the current assignee only, or somebody with the permission to manage
 * tasks at the place of the task.
 */
export type TransitionActor = 'creator' | 'system' | 'assignee' | 'manager';

export interface TaskTransition {
  action: TaskAction;
  /** Null: the task does not exist yet. */
  from: readonly (TaskState | null)[];
  to: TaskState;
  by: TransitionActor;
}

const OPEN_STATES = [
  'created',
  'assigned',
  'accepted',
  'in_progress',
  'documented',
] as const satisfies readonly TaskState[];

export const TASK_TRANSITIONS: readonly TaskTransition[] = [
  { action: 'task.create', from: [null], to: 'created', by: 'creator' },
  { action: 'task.assign', from: ['created', 'rejected'], to: 'assigned', by: 'system' },
  { action: 'task.accept', from: ['assigned'], to: 'accepted', by: 'assignee' },
  { action: 'task.reject', from: ['assigned'], to: 'rejected', by: 'assignee' },
  { action: 'task.expire', from: ['assigned'], to: 'rejected', by: 'system' },
  { action: 'task.start', from: ['accepted'], to: 'in_progress', by: 'assignee' },
  { action: 'task.document', from: ['in_progress'], to: 'documented', by: 'assignee' },
  { action: 'task.complete', from: ['documented'], to: 'completed', by: 'assignee' },
  { action: 'task.cancel', from: OPEN_STATES, to: 'cancelled', by: 'manager' },
];

/** The state an action leads to from `state`, or null when the table does not allow it. */
export function taskTransition(state: TaskState | null, action: TaskAction): TaskState | null {
  const row = TASK_TRANSITIONS.find((transition) => transition.action === action);
  return row && row.from.includes(state) ? row.to : null;
}

export function transitionOf(action: TaskAction): TaskTransition {
  return TASK_TRANSITIONS.find((transition) => transition.action === action)!;
}

/** Open: still waiting for somebody. `rejected` only lasts until the next assignment. */
export function isOpenTaskState(state: TaskState): boolean {
  return state !== 'completed' && state !== 'cancelled';
}

/** States in which the task counts towards the workload of its assignee. */
export const WORKLOAD_STATES = [
  'accepted',
  'in_progress',
  'documented',
] as const satisfies readonly TaskState[];
