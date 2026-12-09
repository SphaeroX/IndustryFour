import { s, type Infer } from '../validation/schema.ts';
import { ASSIGNMENT_RULES } from './assignment.ts';

/**
 * Input schemas of the task actions (Task_07). The same schemas check the forms
 * of the UI, the routes of the server and (Task_12) the tool calls of agents.
 * Free text (title, description, reason, documentation) never goes into the
 * hashed payload of an event, only into its details.
 */

/** The documentation of a finished task becomes company knowledge: a token entry is not enough. */
export const DOCUMENTATION_MIN_LENGTH = 10;

export const TASK_TYPE_CODE_PATTERN = /^[a-z][a-z0-9_]{1,39}$/;
const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Built-in task type, available in every company: general work, human first. */
export const GENERAL_TASK_TYPE = 'general';

export const createTaskInputSchema = s.object(
  {
    title: s.string({ maxLength: 200, description: 'Short title of the task.' }),
    description: s.optional(
      s.string({ maxLength: 4000, description: 'What is to be done, for whom, by when.' }),
    ),
    goalId: s.optional(
      s.uuid({
        description:
          'Company goal the task serves; required unless the task belongs to a project ' +
          '(no work without purpose).',
      }),
    ),
    // Task_16: a project that itself serves a goal is reference enough.
    projectId: s.optional(s.uuid({ description: 'Project the task belongs to (its board).' })),
    typeCode: s.optional(
      s.string({
        pattern: TASK_TYPE_CODE_PATTERN,
        description: `Code of the task type; default "${GENERAL_TASK_TYPE}".`,
      }),
    ),
    orgUnitId: s.optional(
      s.uuid({ description: 'Org unit the task belongs to; its candidates come from there.' }),
    ),
    assigneeId: s.optional(
      s.uuid({ description: 'Ask this actor first instead of the candidates of the rule.' }),
    ),
    dueOn: s.optional(
      s.string({
        pattern: DATE_PATTERN,
        description: 'Day by which the task is due (YYYY-MM-DD).',
      }),
    ),
  },
  {
    rules(value) {
      return value.goalId === undefined && value.projectId === undefined
        ? { goalId: 'required' }
        : {};
    },
  },
);
export type CreateTaskInput = Infer<typeof createTaskInputSchema>;

/** Input of the transitions without further data (assign, accept, start, complete, expire). */
export const taskRefInputSchema = s.object({
  taskId: s.uuid({ description: 'The task.' }),
});
export type TaskRefInput = Infer<typeof taskRefInputSchema>;

export const rejectTaskInputSchema = s.object({
  taskId: s.uuid({ description: 'The task.' }),
  reason: s.string({
    maxLength: 2000,
    description: 'Why the task is rejected; the next recipient sees it.',
  }),
});
export type RejectTaskInput = Infer<typeof rejectTaskInputSchema>;

export const documentTaskInputSchema = s.object({
  taskId: s.uuid({ description: 'The task.' }),
  documentation: s.string({
    minLength: DOCUMENTATION_MIN_LENGTH,
    maxLength: 8000,
    description: 'What was done and with which result; becomes company knowledge.',
  }),
});
export type DocumentTaskInput = Infer<typeof documentTaskInputSchema>;

export const cancelTaskInputSchema = s.object({
  taskId: s.uuid({ description: 'The task.' }),
  reason: s.string({ maxLength: 2000, description: 'Why the task is no longer needed.' }),
});
export type CancelTaskInput = Infer<typeof cancelTaskInputSchema>;

export const createTaskTypeInputSchema = s.object({
  code: s.string({ pattern: TASK_TYPE_CODE_PATTERN, description: 'Code, e.g. fault_report.' }),
  name: s.string({ maxLength: 100, description: 'Name shown to people.' }),
  rule: s.optional(
    s.string({ oneOf: ASSIGNMENT_RULES, description: 'Assignment rule; default human_first.' }),
  ),
  orgUnitId: s.optional(s.uuid({ description: 'Candidates come from this org unit.' })),
  roleTitle: s.optional(
    s.string({ maxLength: 100, description: 'Candidates have this role (title).' }),
  ),
  acceptHours: s.optional(
    s.integer({ min: 1, max: 720, description: 'Hours to accept or reject; default 24.' }),
  ),
});
export type CreateTaskTypeInput = Infer<typeof createTaskTypeInputSchema>;

export const createGoalInputSchema = s.object({
  title: s.string({ maxLength: 200, description: 'The goal, e.g. "Lieferfähigkeit halten".' }),
});
export type CreateGoalInput = Infer<typeof createGoalInputSchema>;
