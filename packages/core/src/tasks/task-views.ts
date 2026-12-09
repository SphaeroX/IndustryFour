import type { ActorKind } from '../actors/org-chart.ts';
import type { EventActorKind } from '../events/event-rules.ts';
import type { AssignmentRule } from './assignment.ts';
import type { TaskState } from './task-states.ts';

/** Shapes of the task interface between server and web UI (Task_07). */

export interface ActorRefView {
  id: string;
  kind: ActorKind;
  displayName: string;
}

/** One task in a list of the inbox. */
export interface TaskListItemView {
  id: string;
  title: string;
  typeCode: string;
  /** Name of a company task type; null for the built-in type (the UI names it). */
  typeName: string | null;
  rule: AssignmentRule;
  state: TaskState;
  assignee: ActorRefView | null;
  creator: ActorRefView | null;
  /** ISO 8601: until when the assignee must accept or reject (null once accepted). */
  acceptDeadline: string | null;
  /** YYYY-MM-DD, the day the task is due; optional. */
  dueOn: string | null;
  createdAt: string;
}

/** GET /api/tasks: tasks assigned to me, and others I may see (created by me or `task.read`). */
export interface TaskListView {
  mine: TaskListItemView[];
  others: TaskListItemView[];
}

/** GET /api/tasks/summary: counter of the navigation. */
export interface TaskSummaryView {
  /** Open tasks assigned to the logged-in actor. */
  open: number;
}

export interface TaskHistoryEntryView {
  id: string;
  name: string;
  occurredAt: string;
  actor: { kind: EventActorKind; id: string | null; displayName: string | null };
  /** Recipient of an assignment. */
  assignee: ActorRefView | null;
  /** `rule` or `supervisor` for assignments; `deadline` for expiries. */
  via: string | null;
  /** Reason of a rejection or cancellation. */
  reason: string | null;
}

/** GET /api/tasks/:id: everything the inbox shows of one task. */
export interface TaskDetailView extends TaskListItemView {
  description: string | null;
  documentation: string | null;
  goal: { id: string; title: string };
  orgUnitId: string | null;
  /** Who gets the task when the current assignee rejects it; null: nobody is left. */
  nextRecipient: ActorRefView | null;
  /** What the logged-in actor may do now (the server checks again). */
  actions: {
    accept: boolean;
    reject: boolean;
    start: boolean;
    document: boolean;
    complete: boolean;
    cancel: boolean;
  };
  history: TaskHistoryEntryView[];
}

export interface GoalView {
  id: string;
  title: string;
}

export interface TaskTypeView {
  code: string;
  /** Null for the built-in type `general` (the UI names it). */
  name: string | null;
  rule: AssignmentRule;
  orgUnitId: string | null;
  roleTitle: string | null;
  acceptHours: number | null;
}

/** GET /api/tasks/setup: what the form "Aufgabe anlegen" offers. */
export interface TaskSetupView {
  goals: GoalView[];
  types: TaskTypeView[];
  /** Whether the logged-in actor may create tasks and goals (somewhere). */
  permissions: { createTask: boolean; createGoal: boolean };
}
