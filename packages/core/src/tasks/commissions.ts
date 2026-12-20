import { AGENT_LIMITS } from '../agents/agent-runtime.ts';
import { s, type Infer } from '../validation/schema.ts';
import type { TaskState } from './task-states.ts';

/**
 * Task_36: commission paths (docs/research/Task_36-beauftragungswege.md). A path
 * from role A to role B lets every holder of A give tasks to B and write to B,
 * humans and agents alike; a path from A to A lets holders commission each
 * other ("untereinander"); a special path starts at one person and holds for
 * that person only. The CEO may always. Without a path, commissioning is refused.
 */

/**
 * The permission of the commission actions. Nobody holds it: the central check
 * (`rightsAuthorizer`) allows it along a path only.
 */
export const COMMISSION_PERMISSION = 'commission.give';

export interface CommissionPathView {
  id: string;
  /** Path of a role (every holder), or null for a special path. */
  fromRoleId: string | null;
  /** Special path of one person, or null for a path of a role. */
  fromActorId: string | null;
  toRoleId: string;
}

/** Who commissions: the person with the role and whether it is the CEO. */
export interface Commissioner {
  id: string;
  roleId: string | null;
  isCeo: boolean;
}

/** The paths that hold for a person: those of the role, then the own special paths. */
export function effectivePaths(
  paths: readonly CommissionPathView[],
  who: Commissioner,
): CommissionPathView[] {
  return [
    ...paths.filter((path) => path.fromRoleId !== null && path.fromRoleId === who.roleId),
    ...paths.filter((path) => path.fromActorId === who.id),
  ];
}

export function mayCommission(
  paths: readonly CommissionPathView[],
  who: Commissioner,
  toRoleId: string,
): boolean {
  if (who.isCeo) return true;
  return effectivePaths(paths, who).some((path) => path.toRoleId === toRoleId);
}

/**
 * Length of the chain a commission starts or continues: a human starts a
 * chain (0); an agent in a run adds one link to the chain that woke it. The
 * action refuses a chain beyond `AGENT_LIMITS.maxChainDepth`, so agents that
 * keep commissioning each other end at the limit.
 */
export function commissionChainDepth(
  kind: 'human' | 'agent' | 'system',
  run: { chainDepth: number } | undefined,
): number {
  return kind === 'agent' && run ? run.chainDepth + 1 : 0;
}

export function chainTooDeep(depth: number): boolean {
  return depth > AGENT_LIMITS.maxChainDepth;
}

export const createCommissionPathInputSchema = s.object(
  {
    fromRoleId: s.optional(s.uuid({ description: 'Role whose holders may commission.' })),
    fromActorId: s.optional(
      s.uuid({ description: 'One person who may commission (special path).' }),
    ),
    toRoleId: s.uuid({ description: 'Role that may be commissioned.' }),
  },
  {
    rules(value) {
      if (value.fromRoleId !== undefined && value.fromActorId !== undefined)
        return { fromActorId: 'not_allowed' };
      if (value.fromRoleId === undefined && value.fromActorId === undefined)
        return { fromRoleId: 'required' };
      return {};
    },
  },
);
export type CreateCommissionPathInput = Infer<typeof createCommissionPathInputSchema>;

export const deleteCommissionPathInputSchema = s.object({
  pathId: s.uuid({ description: 'The commission path to remove.' }),
});
export type DeleteCommissionPathInput = Infer<typeof deleteCommissionPathInputSchema>;

export const commissionTaskInputSchema = s.object(
  {
    toRoleId: s.uuid({
      description:
        'Role that gets the task (a path from your role must allow it). A position of the ' +
        'role takes it: humans first, then by workload; it accepts or rejects.',
    }),
    title: s.string({ maxLength: 200, description: 'Short title of the task.' }),
    description: s.optional(
      s.string({ maxLength: 4000, description: 'What is to be done, for whom, by when.' }),
    ),
    goalId: s.optional(s.uuid({ description: 'Company goal the task serves (required).' })),
    assigneeId: s.optional(
      s.uuid({ description: 'Ask this position of the role first instead of the rule.' }),
    ),
    dueOn: s.optional(
      s.string({
        pattern: /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/,
        description: 'Day by which the task is due (YYYY-MM-DD).',
      }),
    ),
  },
  {
    rules(value) {
      return value.goalId === undefined ? { goalId: 'required' } : {};
    },
  },
);
export type CommissionTaskInput = Infer<typeof commissionTaskInputSchema>;

export const commissionMessageInputSchema = s.object({
  toRoleId: s.uuid({
    description:
      'Role that gets the message (a path from your role must allow it). Without recipientId ' +
      'one position of the role gets it: humans first, then by workload.',
  }),
  recipientId: s.optional(s.uuid({ description: 'A position of the role to write to.' })),
  body: s.string({ maxLength: 4000, description: 'Text of the message.' }),
  taskId: s.optional(s.uuid({ description: 'Task the message is about.' })),
});
export type CommissionMessageInput = Infer<typeof commissionMessageInputSchema>;

/** What the side panel shows of a commission ("Zuletzt"). */
export const COMMISSION_STATES = [
  'offered',
  'in_progress',
  'waiting_approval',
  'done',
  'cancelled',
  'sent',
  'answered',
] as const;
export type CommissionState = (typeof COMMISSION_STATES)[number];

export type CommissionFacts =
  | { kind: 'task'; state: TaskState; waitingApproval: boolean }
  | { kind: 'message'; answered: boolean };

export function commissionState(facts: CommissionFacts): CommissionState {
  if (facts.kind === 'message') return facts.answered ? 'answered' : 'sent';
  switch (facts.state) {
    case 'completed':
      return 'done';
    case 'cancelled':
      return 'cancelled';
    case 'accepted':
    case 'in_progress':
    case 'documented':
      return facts.waitingApproval ? 'waiting_approval' : 'in_progress';
    default:
      // created, assigned, rejected: still looking for somebody who takes it.
      return 'offered';
  }
}

export interface CommissionEntryView {
  kind: 'task' | 'message';
  id: string;
  /** Title of the task; for a message its first line (only for those involved). */
  title: string | null;
  fromId: string | null;
  toId: string | null;
  toRoleId: string;
  at: string;
  state: CommissionState;
}

export interface CommissionsView {
  paths: CommissionPathView[];
  recent: CommissionEntryView[];
  /** Whether the viewer may link and remove paths (`role.manage` company-wide). */
  mayManage: boolean;
}
