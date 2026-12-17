import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import {
  AGENT_LIMITS,
  agentStatusOf,
  DEFAULT_AGENT_TOOLS,
  HELPER_LIMITS,
  isUnitWithin,
  type AgentStatus,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import {
  actors,
  agentProfiles,
  agentRuns,
  agentRunSteps,
  agentRuntimeSettings,
  agentStops,
  agentWakeups,
  approvals,
  messages,
  tasks,
  operatingBudgets,
} from '../db/schema.ts';
import { listUnitNodes } from '../permissions/permission-repository.ts';
import { findHelper } from './helper-repository.ts';

/**
 * Reads of the agent runtime (Task_12). Writing happens only in the actions of
 * agents/actions and messages/actions.
 */

export type RunRow = typeof agentRuns.$inferSelect;
export type StepRow = typeof agentRunSteps.$inferSelect;
export type WakeupRow = typeof agentWakeups.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;

export interface AgentProfile {
  agentId: string;
  mission: string;
  tools: string[];
  maxSteps: number;
  scheduleMinutes: number | null;
  coreMemory: string;
  /** Task_15: helpers it may have at the same time. */
  maxHelpers: number;
  /** Task_19: events that wake the agent. */
  subscriptions: string[];
  /** False: no row yet, defaults apply. */
  stored: boolean;
}

export async function findProfile(scope: TenantScope, agentId: string): Promise<AgentProfile> {
  const [row] = await scope.tx
    .select()
    .from(agentProfiles)
    .where(and(eq(agentProfiles.tenantId, scope.tenantId), eq(agentProfiles.agentId, agentId)));
  if (!row) {
    return {
      agentId,
      mission: '',
      tools: [...DEFAULT_AGENT_TOOLS],
      maxSteps: AGENT_LIMITS.defaultMaxSteps,
      scheduleMinutes: null,
      coreMemory: '',
      maxHelpers: HELPER_LIMITS.defaultMaxHelpers,
      subscriptions: [],
      stored: false,
    };
  }
  return {
    agentId,
    mission: row.mission,
    tools: row.tools,
    maxSteps: row.maxSteps,
    scheduleMinutes: row.scheduleMinutes,
    coreMemory: row.coreMemory,
    maxHelpers: row.maxHelpers,
    subscriptions: row.subscriptions,
    stored: true,
  };
}

export async function maxConcurrentRuns(scope: TenantScope): Promise<number> {
  const [row] = await scope.tx
    .select({ max: agentRuntimeSettings.maxConcurrentRuns })
    .from(agentRuntimeSettings)
    .where(eq(agentRuntimeSettings.tenantId, scope.tenantId));
  return row?.max ?? AGENT_LIMITS.defaultMaxConcurrentRuns;
}

export async function listActiveStops(scope: TenantScope) {
  return scope.tx
    .select()
    .from(agentStops)
    .where(and(eq(agentStops.tenantId, scope.tenantId), isNull(agentStops.resumedAt)))
    .orderBy(asc(agentStops.stoppedAt));
}

/** Whether an active stop covers the agent (itself, its unit or above, the company). */
export async function isAgentStopped(scope: TenantScope, agentId: string): Promise<boolean> {
  // Task_15: a helper stops when it ended, and whenever its creator is stopped
  // or no longer active (the stop of the creator stops its helpers).
  const helper = await findHelper(scope, agentId);
  if (helper) {
    if (helper.endedAt) return true;
    const [creator] = await scope.tx
      .select({ status: actors.status })
      .from(actors)
      .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, helper.creatorId)));
    if (creator?.status !== 'active') return true;
    if (await stoppedItself(scope, helper.creatorId)) return true;
  }
  return stoppedItself(scope, agentId);
}

async function stoppedItself(scope: TenantScope, agentId: string): Promise<boolean> {
  const stops = await listActiveStops(scope);
  if (stops.length === 0) return false;
  const [agent] = await scope.tx
    .select({ orgUnitId: actors.orgUnitId })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, agentId)));
  const units = stops.some((stop) => stop.targetType === 'org_unit')
    ? await listUnitNodes(scope)
    : [];
  return stops.some(
    (stop) =>
      stop.targetType === 'tenant' ||
      (stop.targetType === 'agent' && stop.targetId === agentId) ||
      (stop.targetType === 'org_unit' &&
        !!agent?.orgUnitId &&
        isUnitWithin(units, stop.targetId!, agent.orgUnitId)),
  );
}

export async function findRun(
  scope: TenantScope,
  runId: string,
  options: { lock?: boolean } = {},
): Promise<RunRow | null> {
  const query = scope.tx
    .select()
    .from(agentRuns)
    .where(and(eq(agentRuns.tenantId, scope.tenantId), eq(agentRuns.id, runId)));
  const [row] = options.lock ? await query.for('update') : await query;
  return row ?? null;
}

export async function listSteps(scope: TenantScope, runId: string): Promise<StepRow[]> {
  return scope.tx
    .select()
    .from(agentRunSteps)
    .where(and(eq(agentRunSteps.tenantId, scope.tenantId), eq(agentRunSteps.runId, runId)))
    .orderBy(asc(agentRunSteps.seq));
}

export async function countRunning(scope: TenantScope): Promise<number> {
  const [row] = await scope.tx
    .select({ n: count() })
    .from(agentRuns)
    .where(and(eq(agentRuns.tenantId, scope.tenantId), eq(agentRuns.state, 'running')));
  return row?.n ?? 0;
}

export async function countRunsOfTask(scope: TenantScope, taskId: string): Promise<number> {
  const [row] = await scope.tx
    .select({ n: count() })
    .from(agentRuns)
    .where(and(eq(agentRuns.tenantId, scope.tenantId), eq(agentRuns.taskId, taskId)));
  return row?.n ?? 0;
}

export async function openWakeups(scope: TenantScope, agentId?: string): Promise<WakeupRow[]> {
  return scope.tx
    .select()
    .from(agentWakeups)
    .where(
      and(
        eq(agentWakeups.tenantId, scope.tenantId),
        isNull(agentWakeups.runId),
        agentId ? eq(agentWakeups.agentId, agentId) : undefined,
      ),
    )
    .orderBy(asc(agentWakeups.createdSeq));
}

export async function wakeupsOfRun(scope: TenantScope, runId: string): Promise<WakeupRow[]> {
  return scope.tx
    .select()
    .from(agentWakeups)
    .where(and(eq(agentWakeups.tenantId, scope.tenantId), eq(agentWakeups.runId, runId)))
    .orderBy(asc(agentWakeups.createdSeq));
}

/** Runs whose lock ran out (the server stopped in the middle). */
export async function expiredRuns(scope: TenantScope, now: Date): Promise<RunRow[]> {
  return scope.tx
    .select()
    .from(agentRuns)
    .where(
      and(
        eq(agentRuns.tenantId, scope.tenantId),
        eq(agentRuns.state, 'running'),
        sql`${agentRuns.leaseUntil} < ${now.toISOString()}::timestamptz`,
      ),
    );
}

export async function dueSchedules(scope: TenantScope, now: Date) {
  return scope.tx
    .select({ agentId: agentProfiles.agentId })
    .from(agentProfiles)
    .where(
      and(
        eq(agentProfiles.tenantId, scope.tenantId),
        sql`${agentProfiles.nextScheduledAt} <= ${now.toISOString()}::timestamptz`,
      ),
    );
}

const WORK_STATES = ['assigned', 'accepted', 'in_progress', 'documented'] as const;

/** Open tasks of an actor, oldest first. */
export async function openTasksOf(scope: TenantScope, actorId: string) {
  return scope.tx
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.tenantId, scope.tenantId),
        eq(tasks.assigneeId, actorId),
        inArray(tasks.state, [...WORK_STATES]),
      ),
    )
    .orderBy(asc(tasks.createdSeq));
}

export async function findMessages(scope: TenantScope, ids: string[]): Promise<MessageRow[]> {
  if (ids.length === 0) return [];
  return scope.tx
    .select()
    .from(messages)
    .where(and(eq(messages.tenantId, scope.tenantId), inArray(messages.id, ids)))
    .orderBy(asc(messages.createdSeq));
}

export async function inboxOf(scope: TenantScope, actorId: string, limit = 20) {
  const rows = await scope.tx
    .select()
    .from(messages)
    .where(and(eq(messages.tenantId, scope.tenantId), eq(messages.recipientId, actorId)))
    .orderBy(desc(messages.createdSeq))
    .limit(limit);
  return rows.reverse();
}

export async function findApprovals(scope: TenantScope, ids: string[]) {
  if (ids.length === 0) return [];
  return scope.tx
    .select({ id: approvals.id, actionName: approvals.actionName, state: approvals.state })
    .from(approvals)
    .where(and(eq(approvals.tenantId, scope.tenantId), inArray(approvals.id, ids)));
}

export interface AgentState {
  status: AgentStatus;
  /** The task the agent works on now, or its oldest open task. */
  taskId: string | null;
  taskTitle: string | null;
  /** Has an operating budget; without one the guard refuses every model call. */
  budget: boolean;
}

/** Status of every agent of the company for the org chart (Task_12). */
export async function agentStates(scope: TenantScope): Promise<Map<string, AgentState>> {
  const agents = await scope.tx
    .select({ id: actors.id })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.kind, 'agent')));
  const result = new Map<string, AgentState>();
  if (agents.length === 0) return result;
  const running = await scope.tx
    .select({ agentId: agentRuns.agentId, taskId: agentRuns.taskId })
    .from(agentRuns)
    .where(and(eq(agentRuns.tenantId, scope.tenantId), eq(agentRuns.state, 'running')));
  const pending = await scope.tx
    .select({ requesterId: approvals.requesterId, n: count() })
    .from(approvals)
    .where(
      and(
        eq(approvals.tenantId, scope.tenantId),
        inArray(approvals.state, ['pending', 'revision_requested']),
      ),
    )
    .groupBy(approvals.requesterId);
  const open = await scope.tx
    .select({ id: tasks.id, title: tasks.title, assigneeId: tasks.assigneeId })
    .from(tasks)
    .where(and(eq(tasks.tenantId, scope.tenantId), inArray(tasks.state, [...WORK_STATES])))
    .orderBy(asc(tasks.createdSeq));
  const budgets = await scope.tx
    .select({ actorId: operatingBudgets.actorId })
    .from(operatingBudgets)
    .where(eq(operatingBudgets.tenantId, scope.tenantId));
  for (const { id } of agents) {
    const run = running.find((row) => row.agentId === id);
    const task = run?.taskId
      ? open.find((row) => row.id === run.taskId)
      : open.find((row) => row.assigneeId === id);
    result.set(id, {
      status: agentStatusOf({
        stopped: await isAgentStopped(scope, id),
        running: !!run,
        pendingApprovals: pending.find((row) => row.requesterId === id)?.n ?? 0,
      }),
      taskId: task?.id ?? null,
      taskTitle: task?.title ?? null,
      budget: budgets.some((row) => row.actorId === id),
    });
  }
  return result;
}

export async function listRunsOf(scope: TenantScope, agentId: string, limit = 20) {
  return scope.tx
    .select()
    .from(agentRuns)
    .where(and(eq(agentRuns.tenantId, scope.tenantId), eq(agentRuns.agentId, agentId)))
    .orderBy(desc(agentRuns.createdSeq))
    .limit(limit);
}
