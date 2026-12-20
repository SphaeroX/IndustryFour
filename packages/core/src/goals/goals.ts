import { s, type Infer } from '../validation/schema.ts';
import type { TaskState } from '../tasks/task-states.ts';
import type { ActorRefView } from '../tasks/task-views.ts';

/**
 * Task_37: company goals as a tree (concept 5.4: every task leads back to a
 * goal or project). Sub-goals hang below a goal, any depth; one or more
 * positions are responsible for a goal. Sub-goals inherit nothing.
 */

export const GOAL_STATES = ['open', 'achieved', 'dropped'] as const;
export type GoalState = (typeof GOAL_STATES)[number];

export interface GoalLink {
  id: string;
  parentId: string | null;
}

/** The goals depth first (in the given order of siblings), each with its depth. */
export function goalOrder(goals: readonly GoalLink[]): { id: string; depth: number }[] {
  const known = new Set(goals.map((goal) => goal.id));
  const children = new Map<string | null, GoalLink[]>();
  for (const goal of goals) {
    // A parent that is gone makes a goal a top goal rather than losing it.
    const parent = goal.parentId && known.has(goal.parentId) ? goal.parentId : null;
    children.set(parent, [...(children.get(parent) ?? []), goal]);
  }
  const result: { id: string; depth: number }[] = [];
  const seen = new Set<string>();
  const walk = (parent: string | null, depth: number) => {
    for (const goal of children.get(parent) ?? []) {
      if (seen.has(goal.id)) continue;
      seen.add(goal.id);
      result.push({ id: goal.id, depth });
      walk(goal.id, depth + 1);
    }
  };
  walk(null, 0);
  return result;
}

/** Whether `goalId` may hang below `parentId` (null: a top goal); like `checkMove` of the org chart. */
export function checkGoalMove(
  goals: readonly GoalLink[],
  goalId: string,
  parentId: string | null,
): 'not_found' | 'creates_cycle' | null {
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  if (!byId.has(goalId)) return 'not_found';
  if (parentId === null) return null;
  if (!byId.has(parentId)) return 'not_found';
  // Walk up from the new parent: meeting the goal itself means a cycle.
  let current: string | null = parentId;
  const visited = new Set<string>();
  while (current !== null && !visited.has(current)) {
    if (current === goalId) return 'creates_cycle';
    visited.add(current);
    current = byId.get(current)?.parentId ?? null;
  }
  return null;
}

export interface GoalParts {
  children: readonly { state: GoalState }[];
  tasks: readonly { state: TaskState }[];
}

/** Achieved sub-goals and completed tasks of all that count (not dropped, not cancelled). */
export function goalProgress(parts: GoalParts): { done: number; total: number } {
  const children = parts.children.filter((child) => child.state !== 'dropped');
  const tasks = parts.tasks.filter((task) => task.state !== 'cancelled');
  return {
    done:
      children.filter((child) => child.state === 'achieved').length +
      tasks.filter((task) => task.state === 'completed').length,
    total: children.length + tasks.length,
  };
}

/** What still hangs on a goal (shown before it is dropped). */
export function goalDependents(parts: GoalParts): { openGoals: number; openTasks: number } {
  return {
    openGoals: parts.children.filter((child) => child.state === 'open').length,
    openTasks: parts.tasks.filter(
      (task) => task.state !== 'completed' && task.state !== 'cancelled',
    ).length,
  };
}

export const createGoalInputSchema = s.object({
  title: s.string({ maxLength: 200, description: 'The goal, e.g. "Lieferfähigkeit halten".' }),
  parentId: s.optional(s.uuid({ description: 'The goal this one is a sub-goal of.' })),
  description: s.optional(
    s.string({ maxLength: 2000, description: 'What reaching the goal means.' }),
  ),
});
export type CreateGoalInput = Infer<typeof createGoalInputSchema>;

export const moveGoalInputSchema = s.object({
  goalId: s.uuid({ description: 'The goal to move.' }),
  parentId: s.optional(
    s.uuid({ description: 'Its new parent goal; without one it becomes a top goal.' }),
  ),
});
export type MoveGoalInput = Infer<typeof moveGoalInputSchema>;

export const setGoalStateInputSchema = s.object({
  goalId: s.uuid({ description: 'The goal.' }),
  state: s.string({ oneOf: GOAL_STATES, description: 'open, achieved or dropped.' }),
  confirm: s.optional(
    s.boolean({
      description:
        'Required to drop a goal that still has open sub-goals or tasks (after seeing them).',
    }),
  ),
});
export type SetGoalStateInput = Infer<typeof setGoalStateInputSchema>;

export const goalOwnerInputSchema = s.object({
  goalId: s.uuid({ description: 'The goal.' }),
  actorId: s.uuid({ description: 'The position responsible for the goal.' }),
});
export type GoalOwnerInput = Infer<typeof goalOwnerInputSchema>;

/** One goal of GET /api/goals. */
export interface GoalNodeView {
  id: string;
  title: string;
  description: string | null;
  parentId: string | null;
  state: GoalState;
  ownerIds: string[];
  progress: { done: number; total: number };
  /** Open sub-goals and tasks (shown before dropping). */
  dependents: { openGoals: number; openTasks: number };
}

export interface GoalsView {
  /** Depth first, as the lane shows them. */
  goals: (GoalNodeView & { depth: number })[];
  /** Whether the viewer may add, move and close goals (`goal.create`). */
  mayCreate: boolean;
  /** Whether the viewer may link people somewhere (`goal.assign`); the place is checked per person. */
  mayAssign: boolean;
}

/** GET /api/goals/:id: the goal with the tasks the viewer may see. */
export interface GoalDetailView {
  goal: GoalNodeView;
  tasks: { id: string; title: string; state: TaskState; assignee: ActorRefView | null }[];
}
