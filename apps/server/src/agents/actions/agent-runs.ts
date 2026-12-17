import { randomUUID } from 'node:crypto';
import { and, eq, inArray, max, sql } from 'drizzle-orm';
import {
  AGENT_LIMITS,
  RUN_END_REASONS,
  s,
  type DataClass,
  type JsonObject,
  type RunEndReason,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type InputSchema,
} from '../../actions/catalog.ts';
import { agentProfiles, agentRuns, agentRunSteps, agentWakeups } from '../../db/schema.ts';
import { findActorPlace } from '../../permissions/permission-repository.ts';
import { findTaskRow } from '../../tasks/task-repository.ts';
import {
  countRunning,
  countRunsOfTask,
  findMessages,
  findProfile,
  findRun,
  isAgentStopped,
  maxConcurrentRuns,
  openTasksOf,
  openWakeups,
  type RunRow,
} from '../agent-repository.ts';

/**
 * System actions of the agent runtime (Task_12): waking an agent, starting,
 * recording, taking over and ending a run. Only the system runs them
 * (`agent.dispatch`); every change of a run is an event of the audit trail.
 */

const WAKE_REASONS = [
  'task_assigned',
  'message',
  'approval_decided',
  'schedule',
  'resumed',
  // Task_15: a new helper starts with its subtask.
  'helper_started',
  // Task_16: named in a project room, or given a submitted document.
  'project_mention',
  'document_submitted',
  // Task_19: an event the agent subscribed to happened in its area.
  'event',
] as const;

export const wakeAgentInputSchema = s.object({
  agentId: s.uuid(),
  reason: s.string({ oneOf: WAKE_REASONS }),
  taskId: s.optional(s.uuid()),
  approvalId: s.optional(s.uuid()),
  messageId: s.optional(s.uuid()),
  projectMessageId: s.optional(s.uuid()),
  documentId: s.optional(s.uuid()),
  eventId: s.optional(s.uuid()),
  chainDepth: s.optional(s.integer({ min: 0, max: 100 })),
});

/**
 * Task_19, "event in the own area": wakes every agent that subscribed to the
 * event and sits in the org unit of the event or above it (null unit: the whole
 * company, every subscriber). Called by the action that recorded the event; the
 * wake-up is a follow-up in the same transaction. A stopped agent keeps the
 * wake-up for when it resumes, like every other wake-up.
 */
export async function wakeSubscribers(
  ctx: ActionContext,
  event: { id: string; name: string },
  unitId: string | null,
): Promise<number> {
  const rows = await ctx.scope.tx.execute<{ agent_id: string }>(sql`
    with recursive above(id) as (
      select ${unitId}::uuid where ${unitId}::uuid is not null
      union
      select u.parent_id from org_units u join above on u.id = above.id
      where u.tenant_id = ${ctx.scope.tenantId} and u.parent_id is not null
    )
    select p.agent_id from agent_profiles p
    join actors a on a.tenant_id = p.tenant_id and a.id = p.agent_id
    where p.tenant_id = ${ctx.scope.tenantId}
      and ${event.name} = any(p.subscriptions)
      and a.status = 'active'
      and (${unitId}::uuid is null or a.org_unit_id in (select id from above))
    order by p.agent_id`);
  for (const row of rows.rows) {
    ctx.followUp('agent.wake', { agentId: row.agent_id, reason: 'event', eventId: event.id });
  }
  return rows.rows.length;
}

export function leaseEnd(ctx: ActionContext): Date {
  return new Date(ctx.clock.now().getTime() + AGENT_LIMITS.leaseMinutes * 60_000);
}

export const wakeAgentAction = defineAction({
  name: 'agent.wake',
  description: 'Puts a wake-up for an agent into its inbox. Run by the system only.',
  input: wakeAgentInputSchema,
  permission: 'agent.dispatch',
  events: ['agent.wake_requested'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const agent = await findActorPlace(ctx.scope, input.agentId);
    if (!agent || agent.kind !== 'agent') throw new InvalidInputError({ agentId: 'not_found' });
    const id = randomUUID();
    const now = ctx.clock.now();
    await ctx.scope.tx.insert(agentWakeups).values({
      tenantId: ctx.scope.tenantId,
      id,
      agentId: input.agentId,
      reason: input.reason,
      taskId: input.taskId ?? null,
      approvalId: input.approvalId ?? null,
      messageId: input.messageId ?? null,
      projectMessageId: input.projectMessageId ?? null,
      documentId: input.documentId ?? null,
      eventId: input.eventId ?? null,
      chainDepth: input.chainDepth ?? 0,
      createdAt: now,
    });
    if (input.reason === 'schedule') {
      const profile = await findProfile(ctx.scope, input.agentId);
      await ctx.scope.tx
        .update(agentProfiles)
        .set({
          nextScheduledAt: profile.scheduleMinutes
            ? new Date(now.getTime() + profile.scheduleMinutes * 60_000)
            : null,
        })
        .where(
          and(
            eq(agentProfiles.tenantId, ctx.scope.tenantId),
            eq(agentProfiles.agentId, input.agentId),
          ),
        );
    }
    await ctx.record({
      subject: { type: 'actor', id: input.agentId },
      dataClass: 'internal',
      payload: {
        wakeupId: id,
        reason: input.reason,
        taskId: input.taskId ?? null,
        approvalId: input.approvalId ?? null,
        messageId: input.messageId ?? null,
        ...(input.projectMessageId ? { projectMessageId: input.projectMessageId } : {}),
        ...(input.documentId ? { documentId: input.documentId } : {}),
        ...(input.eventId ? { eventId: input.eventId } : {}),
      },
    });
    return { wakeupId: id };
  },
});

export const startRunInputSchema = s.object({
  runId: s.uuid(),
  agentId: s.uuid(),
  leaseOwner: s.string({ maxLength: 100 }),
});

export const startRunAction = defineAction({
  name: 'agent_run.start',
  description:
    'Starts a run of an agent: takes all its open wake-ups, picks one task and locks the ' +
    'run. Refuses a stopped agent, a second run and more runs than the company allows.',
  input: startRunInputSchema,
  permission: 'agent.dispatch',
  events: ['agent_run.started', 'agent_run.ended'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const agent = await findActorPlace(ctx.scope, input.agentId);
    if (!agent || agent.kind !== 'agent') throw new InvalidInputError({ agentId: 'not_found' });
    // An inactive agent (also an ended helper) gets a run that ends at once and
    // takes its wake-ups; a stopped active one waits for the resume.
    if (agent.active && (await isAgentStopped(ctx.scope, input.agentId))) {
      throw new ActionDeniedError('stopped');
    }
    // Serialises starts of one company: the count below stays true until commit.
    await ctx.scope.tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`agent_runs:${ctx.scope.tenantId}`}))`,
    );
    if ((await countRunning(ctx.scope)) >= (await maxConcurrentRuns(ctx.scope))) {
      throw new ActionDeniedError('concurrency_limit');
    }
    const wakeups = await openWakeups(ctx.scope, input.agentId);
    if (wakeups.length === 0) throw new ActionDeniedError('nothing_to_wake');

    const open = await openTasksOf(ctx.scope, input.agentId);
    const wanted = wakeups.find((wakeup) => open.some((task) => task.id === wakeup.taskId));
    const task = open.find((row) => row.id === wanted?.taskId) ?? open[0] ?? null;
    const profile = await findProfile(ctx.scope, input.agentId);
    const triggerMessages = await findMessages(
      ctx.scope,
      wakeups.flatMap((wakeup) => (wakeup.messageId ? [wakeup.messageId] : [])),
    );
    const now = ctx.clock.now();
    const overLimit = task
      ? (await countRunsOfTask(ctx.scope, task.id)) >= AGENT_LIMITS.maxRunsPerTask
      : false;
    const triggers: JsonObject[] = wakeups.map((wakeup) => ({
      reason: wakeup.reason,
      taskId: wakeup.taskId,
      approvalId: wakeup.approvalId,
      messageId: wakeup.messageId,
    }));
    const run = {
      tenantId: ctx.scope.tenantId,
      id: input.runId,
      agentId: input.agentId,
      taskId: task?.id ?? null,
      triggers,
      stepsUsed: 0,
      maxSteps: profile.maxSteps,
      chainDepth: Math.max(0, ...wakeups.map((wakeup) => wakeup.chainDepth)),
      tainted: triggerMessages.some((message) => message.origin === 'external'),
      startedAt: now,
    };
    if (overLimit) {
      // Run limit: no model call; the task goes to a human.
      await ctx.scope.tx.insert(agentRuns).values({
        ...run,
        state: 'ended',
        endReason: 'run_limit',
        endedAt: now,
      });
    } else {
      await ctx.scope.tx.insert(agentRuns).values({
        ...run,
        state: 'running',
        leaseOwner: input.leaseOwner,
        leaseUntil: leaseEnd(ctx),
      });
    }
    await ctx.scope.tx
      .update(agentWakeups)
      .set({ runId: input.runId })
      .where(
        and(
          eq(agentWakeups.tenantId, ctx.scope.tenantId),
          inArray(
            agentWakeups.id,
            wakeups.map((wakeup) => wakeup.id),
          ),
        ),
      );
    await ctx.record({
      subject: { type: 'agent_run', id: input.runId },
      dataClass: 'internal',
      payload: {
        runId: input.runId,
        agentId: input.agentId,
        taskId: task?.id ?? null,
        reasons: wakeups.map((wakeup) => wakeup.reason),
        tainted: run.tainted,
      },
    });
    if (overLimit) {
      await recordEnd(ctx, { ...run, state: 'ended', stepsUsed: 0 } as RunRow, 'run_limit', null);
      if (task) ctx.followUp('task.hand_over', { taskId: task.id, reason: 'run_limit' });
    }
    return { runId: input.runId, taskId: task?.id ?? null, ended: overLimit };
  },
});

async function recordEnd(
  ctx: ActionContext,
  run: RunRow,
  reason: RunEndReason,
  detail: string | null,
) {
  await ctx.record({
    name: 'agent_run.ended',
    subject: { type: 'agent_run', id: run.id },
    dataClass: 'internal',
    payload: {
      runId: run.id,
      agentId: run.agentId,
      taskId: run.taskId,
      reason,
      detail,
      steps: run.stepsUsed,
    },
  });
}

/** Free-form step content: checked by hand (only the system writes it). */
interface StepInput {
  runId: string;
  leaseOwner: string;
  kind: 'prompt' | 'model' | 'tool';
  toolCallId?: string;
  toolName?: string;
  outcome?: string;
  callId?: string;
  content: JsonObject;
  dataClass: DataClass;
  tainted?: boolean;
}

const stepInputSchema: InputSchema<StepInput> = {
  parse(raw) {
    const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const errors: Record<string, 'required' | 'invalid_format'> = {};
    if (typeof value.runId !== 'string') errors.runId = 'required';
    if (typeof value.leaseOwner !== 'string') errors.leaseOwner = 'required';
    if (!['prompt', 'model', 'tool'].includes(value.kind as string)) errors.kind = 'invalid_format';
    if (typeof value.content !== 'object' || value.content === null) errors.content = 'required';
    if (typeof value.dataClass !== 'string') errors.dataClass = 'required';
    if (value.kind === 'tool' && typeof value.toolCallId !== 'string') {
      errors.toolCallId = 'required';
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return { ok: true, value: value as unknown as StepInput };
  },
  toJsonSchema: () => ({ type: 'object' }),
  sensitiveFields: () => [],
};

/** The run, locked, still running and still ours (fencing); otherwise `lease_lost`. */
async function ownRun(ctx: ActionContext, runId: string, leaseOwner: string): Promise<RunRow> {
  const run = await findRun(ctx.scope, runId, { lock: true });
  if (!run) throw new InvalidInputError({ runId: 'not_found' });
  if (run.state !== 'running' || run.leaseOwner !== leaseOwner) {
    throw new ActionDeniedError('lease_lost');
  }
  return run;
}

export const recordStepAction = defineAction({
  name: 'agent_run.record_step',
  description:
    'Stores a step of a run (the prompt, an answer of the model or the result of a tool) ' +
    'and renews its lock. A tool call is stored once only. Run by the system only.',
  input: stepInputSchema,
  permission: 'agent.dispatch',
  events: ['agent_run.prompted', 'agent_run.model_called', 'agent_run.tool_called'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const run = await ownRun(ctx, input.runId, input.leaseOwner);
    const [last] = await ctx.scope.tx
      .select({ seq: max(agentRunSteps.seq) })
      .from(agentRunSteps)
      .where(and(eq(agentRunSteps.tenantId, ctx.scope.tenantId), eq(agentRunSteps.runId, run.id)));
    const seq = (last?.seq ?? -1) + 1;
    // A second store of the same tool call fails on the unique index and
    // rolls the tool back with it.
    await ctx.scope.tx.insert(agentRunSteps).values({
      tenantId: ctx.scope.tenantId,
      runId: run.id,
      seq,
      kind: input.kind,
      toolCallId: input.toolCallId ?? null,
      toolName: input.toolName ?? null,
      outcome: input.outcome ?? null,
      callId: input.callId ?? null,
      content: input.content,
      dataClass: input.dataClass,
      createdAt: ctx.clock.now(),
    });
    await ctx.scope.tx
      .update(agentRuns)
      .set({
        stepsUsed: run.stepsUsed + (input.kind === 'model' ? 1 : 0),
        tainted: run.tainted || input.tainted === true,
        leaseUntil: leaseEnd(ctx),
      })
      .where(and(eq(agentRuns.tenantId, ctx.scope.tenantId), eq(agentRuns.id, run.id)));
    const name =
      input.kind === 'prompt'
        ? 'agent_run.prompted'
        : input.kind === 'model'
          ? 'agent_run.model_called'
          : 'agent_run.tool_called';
    await ctx.record({
      name,
      subject: { type: 'agent_run', id: run.id },
      dataClass: 'internal',
      payload: {
        runId: run.id,
        agentId: run.agentId,
        seq,
        ...(input.callId ? { callId: input.callId } : {}),
        ...(input.kind === 'tool'
          ? {
              tool: input.toolName ?? null,
              toolCallId: input.toolCallId ?? null,
              outcome: input.outcome ?? null,
            }
          : {}),
        ...(input.kind === 'model' ? { outcome: input.outcome ?? null } : {}),
      },
    });
    return { seq };
  },
});

export const takeOverRunAction = defineAction({
  name: 'agent_run.take_over',
  description:
    'Takes over a run whose lock ran out (the server stopped in the middle) so that it ' +
    'can go on from its stored steps. Run by the system only.',
  input: s.object({ runId: s.uuid(), leaseOwner: s.string({ maxLength: 100 }) }),
  permission: 'agent.dispatch',
  events: ['agent_run.taken_over'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const run = await findRun(ctx.scope, input.runId, { lock: true });
    if (!run) throw new InvalidInputError({ runId: 'not_found' });
    if (run.state !== 'running' || !run.leaseUntil || run.leaseUntil >= ctx.clock.now()) {
      throw new ActionDeniedError('lease_active');
    }
    await ctx.scope.tx
      .update(agentRuns)
      .set({ leaseOwner: input.leaseOwner, leaseUntil: leaseEnd(ctx) })
      .where(and(eq(agentRuns.tenantId, ctx.scope.tenantId), eq(agentRuns.id, run.id)));
    await ctx.record({
      subject: { type: 'agent_run', id: run.id },
      dataClass: 'internal',
      payload: { runId: run.id, agentId: run.agentId, previousOwner: run.leaseOwner },
    });
    return { runId: run.id };
  },
});

export const finishRunAction = defineAction({
  name: 'agent_run.finish',
  description:
    'Ends a run with its reason. A run that hit the step limit hands its task to the ' +
    'supervisor of the agent. Run by the system only.',
  input: s.object({
    runId: s.uuid(),
    leaseOwner: s.string({ maxLength: 100 }),
    reason: s.string({ oneOf: RUN_END_REASONS }),
    detail: s.optional(s.string({ maxLength: 200 })),
  }),
  permission: 'agent.dispatch',
  events: ['agent_run.ended'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const run = await ownRun(ctx, input.runId, input.leaseOwner);
    await ctx.scope.tx
      .update(agentRuns)
      .set({
        state: 'ended',
        endReason: input.reason,
        endDetail: input.detail ?? null,
        endedAt: ctx.clock.now(),
        leaseOwner: null,
        leaseUntil: null,
      })
      .where(and(eq(agentRuns.tenantId, ctx.scope.tenantId), eq(agentRuns.id, run.id)));
    await recordEnd(ctx, run, input.reason, input.detail ?? null);
    if (input.reason === 'step_limit' && run.taskId) {
      const task = await findTaskRow(ctx.scope, run.taskId);
      if (task && task.assigneeId === run.agentId && task.state !== 'completed') {
        ctx.followUp('task.hand_over', { taskId: run.taskId, reason: 'step_limit' });
      }
    }
    return { runId: run.id };
  },
});
