import { and, eq, isNull } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import {
  NO_ROLE_CODE,
  AGENT_LIMITS,
  checkHelperTools,
  createHelperInputSchema,
  HELPER_END_REASONS,
  HELPER_LIMITS,
  helperGrants,
  isOpenTaskState,
  s,
  type TaskState,
} from '@industryfour/core';
import { ActionDeniedError, defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { insertActor, newAddress } from '../../actors/actions/create-actor.ts';
import { actors, agentHelpers, agentProfiles } from '../../db/schema.ts';
import {
  findRoleByCode,
  actorLocation,
  findActorPlace,
  loadHolder,
} from '../../permissions/permission-repository.ts';
import { findTaskRow } from '../../tasks/task-repository.ts';
import { findProfile } from '../agent-repository.ts';
import { activeHelpers, findHelper } from '../helper-repository.ts';

/**
 * Co-workers (Task_15, concept 5.6): an agent creates a time-limited helper for
 * a part of one of its own open tasks. The helper is a real agent below its
 * creator, with at most the creator's rights (passed per permission, same
 * scope, and checked again as an intersection at every action), tools only
 * from the creator's list, no budget of its own (its calls count against the
 * creator's), and an end: with the task, after its lifetime, by a stop.
 *
 * No approval (decided for the user on 09.12.2026): concept 5.6 counts only a
 * permanent agent as hiring. A helper gets nothing its creator does not have,
 * spends nothing beyond the creator's budget and ends by itself; the limits
 * (at most `maxHelpers` at once, no helpers of helpers, at most
 * HELPER_LIMITS.maxLifetimeMinutes) bound the growth. Keeping a helper for good
 * is a hiring request to a human like every other.
 */
export const createHelperAction = defineAction({
  name: 'helper.create',
  description:
    'Creates a time-limited helper agent for a part of one of your own open tasks. It gets ' +
    'only permissions and tools you hold, spends your budget, reports to you and ends with ' +
    'the task (or after its lifetime). Helpers cannot create helpers.',
  input: createHelperInputSchema,
  permission: 'helper.create',
  locate: async (scope, _input, actor) =>
    actor.kind === 'system' ? [{ type: 'tenant' }] : [await actorLocation(scope, actor.id)],
  events: ['helper.created', 'actor.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'agent') throw new ActionDeniedError('agents_only');
    const creatorId = ctx.actor.id;
    if (await findHelper(ctx.scope, creatorId)) throw new ActionDeniedError('helper_of_helper');
    // One creator at a time: the count below cannot be passed by parallel calls.
    const [creatorRow] = await ctx.scope.tx
      .select({ orgUnitId: actors.orgUnitId, displayName: actors.displayName })
      .from(actors)
      .where(and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.id, creatorId)))
      .for('update');
    if (!creatorRow) throw new ActionDeniedError('unknown_actor');

    const task = await findTaskRow(ctx.scope, input.taskId);
    if (!task || task.assigneeId !== creatorId)
      throw new InvalidInputError({ taskId: 'not_found' });
    if (!isOpenTaskState(task.state as TaskState)) {
      throw new InvalidInputError({ taskId: 'not_selectable' });
    }
    const profile = await findProfile(ctx.scope, creatorId);
    const running = await activeHelpers(ctx.scope, creatorId);
    if (running.length >= profile.maxHelpers) throw new ActionDeniedError('helper_limit');

    const tools = checkHelperTools(profile.tools, input.tools);
    if (!tools.ok) throw new ActionDeniedError(`tool_not_held:${tools.tool}`.slice(0, 60));
    const creator = await loadHolder(ctx.scope, ctx.actor);
    if (!creator) throw new ActionDeniedError('unknown_actor');
    const grants = helperGrants(creator, input.permissions);
    if (!grants.ok)
      throw new ActionDeniedError(`${grants.reason}:${grants.permission}`.slice(0, 60));

    const now = ctx.clock.now();
    const lifetime = Math.min(
      input.lifetimeMinutes ?? HELPER_LIMITS.defaultLifetimeMinutes,
      HELPER_LIMITS.maxLifetimeMinutes,
    );
    const expiresAt = new Date(now.getTime() + lifetime * 60_000);
    const helperId = randomUUID();
    await insertActor(ctx, {
      id: helperId,
      kind: 'agent',
      displayName: input.name,
      email: await newAddress(ctx, input.name),
      roleTitle: `Helfer von ${creatorRow.displayName}`.slice(0, 100),
      supervisorId: creatorId,
      orgUnitId: creatorRow.orgUnitId,
      roleTemplate: null,
      // Task_33: a helper has no role; what its creator hands on are special rights.
      roleId: (await findRoleByCode(ctx.scope, NO_ROLE_CODE))!.id,
      roleGrants: [],
      grants: grants.grants,
    });
    await ctx.scope.tx.insert(agentProfiles).values({
      tenantId: ctx.scope.tenantId,
      agentId: helperId,
      mission: input.subtask,
      tools: input.tools,
      maxSteps: Math.min(profile.maxSteps, AGENT_LIMITS.defaultMaxSteps),
      scheduleMinutes: null,
      nextScheduledAt: null,
      coreMemory: '',
      maxHelpers: 0,
      updatedBy: creatorId,
      updatedAt: now,
    });
    await ctx.scope.tx.insert(agentHelpers).values({
      tenantId: ctx.scope.tenantId,
      helperId,
      creatorId,
      taskId: task.id,
      subtask: input.subtask,
      createdAt: now,
      expiresAt,
    });
    await ctx.record({
      name: 'helper.created',
      subject: { type: 'actor', id: helperId },
      dataClass: 'internal',
      payload: {
        helperId,
        creatorId,
        taskId: task.id,
        tools: input.tools,
        permissions: grants.grants.map((grant) => grant.permission),
        expiresAt: expiresAt.toISOString(),
      },
      details: { subtask: input.subtask },
    });
    ctx.followUp('agent.wake', { agentId: helperId, reason: 'helper_started' });
    return { helperId, expiresAt: expiresAt.toISOString() };
  },
});

/**
 * Ends a helper (system): marks it ended with its reason and deactivates it.
 * It stays in the org chart history and the audit trail; nothing is deleted.
 */
export const endHelperAction = defineAction({
  name: 'helper.end',
  description: 'Ends a time-limited helper and deactivates it. Run by the system only.',
  input: s.object({ helperId: s.uuid(), reason: s.string({ oneOf: HELPER_END_REASONS }) }),
  permission: 'agent.dispatch',
  events: ['helper.ended'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const [helper] = await ctx.scope.tx
      .select()
      .from(agentHelpers)
      .where(
        and(
          eq(agentHelpers.tenantId, ctx.scope.tenantId),
          eq(agentHelpers.helperId, input.helperId),
          isNull(agentHelpers.endedAt),
        ),
      )
      .for('update');
    if (!helper) throw new ActionDeniedError('not_active');
    const now = ctx.clock.now();
    await ctx.scope.tx
      .update(agentHelpers)
      .set({ endedAt: now, endReason: input.reason })
      .where(
        and(
          eq(agentHelpers.tenantId, ctx.scope.tenantId),
          eq(agentHelpers.helperId, input.helperId),
        ),
      );
    const place = await findActorPlace(ctx.scope, input.helperId);
    if (place?.active) {
      await ctx.scope.tx
        .update(actors)
        .set({ status: 'deactivated', deactivatedAt: now })
        .where(and(eq(actors.tenantId, ctx.scope.tenantId), eq(actors.id, input.helperId)));
    }
    await ctx.record({
      subject: { type: 'actor', id: input.helperId },
      dataClass: 'internal',
      payload: {
        helperId: input.helperId,
        creatorId: helper.creatorId,
        taskId: helper.taskId,
        reason: input.reason,
      },
    });
    return { helperId: input.helperId };
  },
});
