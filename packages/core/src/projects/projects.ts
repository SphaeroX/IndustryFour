import type { TaskState } from '../tasks/task-states.ts';
import { s, type Infer } from '../validation/schema.ts';

/**
 * Projects and their rooms (Task_16, concept 5.3 and 8.1): a project has an
 * objective, a reference to a company goal, a lead, participants (humans and
 * agents), a room everybody taking part writes into, a board of its tasks and
 * handoff documents. Pure rules; the server stores and runs them.
 */

export const PROJECT_STATES = ['active', 'completed', 'cancelled'] as const;
export type ProjectState = (typeof PROJECT_STATES)[number];

/**
 * Agent replies in a row (without a human message or a new document) before
 * the room stops agents and reports to the lead. Per project (assumption of the
 * task); the default is small so that two agents cannot empty the budgets.
 */
export const AGENT_REPLY_LIMIT = { default: 6, min: 1, max: 50 } as const;

const replyLimit = (description: string) =>
  s.integer({ min: AGENT_REPLY_LIMIT.min, max: AGENT_REPLY_LIMIT.max, description });

export const createProjectInputSchema = s.object({
  name: s.string({ maxLength: 120, description: 'Name of the project.' }),
  objective: s.string({ maxLength: 1000, description: 'What the project is to achieve, by when.' }),
  goalId: s.uuid({ description: 'Company goal the project serves.' }),
  leadId: s.uuid({ description: 'Actor who leads the project (takes part automatically).' }),
  orgUnitId: s.optional(s.uuid({ description: 'Org unit the project belongs to.' })),
  agentReplyLimit: s.optional(replyLimit('Agent replies in a row before the room stops agents.')),
});
export type CreateProjectInput = Infer<typeof createProjectInputSchema>;

export const projectParticipantInputSchema = s.object({
  projectId: s.uuid({ description: 'The project.' }),
  actorId: s.uuid({ description: 'Human or agent who takes part (or no longer).' }),
});
export type ProjectParticipantInput = Infer<typeof projectParticipantInputSchema>;

export const updateProjectInputSchema = s.object({
  projectId: s.uuid({ description: 'The project.' }),
  state: s.optional(s.string({ oneOf: PROJECT_STATES, description: 'New state.' })),
  agentReplyLimit: s.optional(replyLimit('New limit of agent replies in a row.')),
});
export type UpdateProjectInput = Infer<typeof updateProjectInputSchema>;

export const postProjectMessageInputSchema = s.object({
  projectId: s.uuid({ description: 'The project whose room gets the message.' }),
  body: s.string({
    maxLength: 4000,
    description: 'Text for all participants. Address somebody with @ and the full name.',
  }),
});
export type PostProjectMessageInput = Infer<typeof postProjectMessageInputSchema>;

export const projectRefInputSchema = s.object({
  projectId: s.uuid({ description: 'The project.' }),
});
export type ProjectRefInput = Infer<typeof projectRefInputSchema>;

const LETTER = /[\p{L}\p{N}_.-]/u;

/**
 * Participants addressed in a message: "@" followed by the full display name
 * (any case), not inside a word or an address, and not followed by a further
 * letter. Longer names win ("@Petra Lang" is Petra Lang, not Petra). Ids in the
 * order of their first mention.
 */
export function findMentions(
  body: string,
  people: readonly { id: string; displayName: string }[],
): string[] {
  const sorted = [...people].sort((a, b) => b.displayName.length - a.displayName.length);
  const found: { id: string; at: number }[] = [];
  const lower = body.toLocaleLowerCase('de');
  for (let at = lower.indexOf('@'); at !== -1; at = lower.indexOf('@', at + 1)) {
    if (at > 0 && LETTER.test(body[at - 1]!)) continue;
    const rest = lower.slice(at + 1);
    const person = sorted.find((candidate) => {
      const name = candidate.displayName.toLocaleLowerCase('de');
      if (!rest.startsWith(name)) return false;
      const next = body[at + 1 + name.length];
      return next === undefined || !/[\p{L}\p{N}_]/u.test(next);
    });
    if (person && !found.some((entry) => entry.id === person.id)) {
      found.push({ id: person.id, at });
    }
  }
  return found.map((entry) => entry.id);
}

/** Agent messages in a row after a message: a human message starts again at 0. */
export function agentStreakAfter(streak: number, author: 'human' | 'agent'): number {
  return author === 'human' ? 0 : streak + 1;
}

export function replyLimitReached(streak: number, limit: number): boolean {
  return streak >= limit;
}

/** Columns of the board (design "Projektraum"), built from the task states of Task_07. */
export const BOARD_COLUMNS = ['open', 'in_progress', 'waiting_approval', 'done'] as const;
export type BoardColumn = (typeof BOARD_COLUMNS)[number];

const COLUMN_OF: Record<TaskState, BoardColumn | null> = {
  created: 'open',
  assigned: 'open',
  accepted: 'open',
  rejected: 'open',
  in_progress: 'in_progress',
  documented: 'in_progress',
  completed: 'done',
  cancelled: null,
};

/**
 * Column of a task; an open task whose agent waits for a human decision on its
 * request goes to "waiting for approval". Cancelled tasks are not on the board.
 */
export function boardColumnOf(state: TaskState, waitingApproval: boolean): BoardColumn | null {
  const column = COLUMN_OF[state];
  if (column === null || column === 'done') return column;
  return waitingApproval ? 'waiting_approval' : column;
}
