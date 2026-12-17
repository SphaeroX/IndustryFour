import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  AGENT_LIMITS,
  agentConfigureInputSchema,
  agentStopInputSchema,
  appendToMemory,
  s,
  type EventActor,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
} from '../../actions/catalog.ts';
import { actors, agentProfiles, agentRuntimeSettings, agentStops } from '../../db/schema.ts';
import { actorLocation, findActorPlace } from '../../permissions/permission-repository.ts';
import { findProfile, isAgentStopped, listActiveStops } from '../agent-repository.ts';
import { activeHelpers } from '../helper-repository.ts';

/**
 * Actions of humans over agents (Task_12): defining an agent, the emergency
 * stop and resuming, the limit of concurrent runs; and the core memory an agent
 * writes for itself. Defining, stopping and resuming are for humans only (the
 * database refuses these permissions for agents); nobody changes himself.
 */

function requireHuman(actor: EventActor): string {
  if (actor.kind !== 'human') throw new ActionDeniedError('humans_only');
  return actor.id;
}

async function requireAgent(ctx: ActionContext, actorId: string) {
  const agent = await findActorPlace(ctx.scope, actorId);
  if (!agent || agent.kind !== 'agent') throw new InvalidInputError({ actorId: 'not_found' });
  return agent;
}

async function writeProfile(
  ctx: ActionContext,
  agentId: string,
  change: Partial<typeof agentProfiles.$inferInsert>,
) {
  const current = await findProfile(ctx.scope, agentId);
  const row = {
    tenantId: ctx.scope.tenantId,
    agentId,
    mission: current.mission,
    tools: current.tools,
    maxSteps: current.maxSteps,
    scheduleMinutes: current.scheduleMinutes,
    coreMemory: current.coreMemory,
    maxHelpers: current.maxHelpers,
    subscriptions: current.subscriptions,
    updatedBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
    updatedAt: ctx.clock.now(),
    ...change,
  };
  await ctx.scope.tx
    .insert(agentProfiles)
    .values(row)
    .onConflictDoUpdate({ target: [agentProfiles.tenantId, agentProfiles.agentId], set: row });
}

export const configureAgentAction = defineAction({
  name: 'agent.configure',
  description:
    'Defines an agent: its mission, the tools it may use, its step limit and its schedule. ' +
    'Humans only; an agent never changes itself.',
  input: agentConfigureInputSchema,
  permission: 'agent.configure',
  locate: async (scope, input) => [await actorLocation(scope, input.actorId)],
  events: ['agent.configured'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const by = requireHuman(ctx.actor);
    if (by === input.actorId) throw new ActionDeniedError('own_configuration');
    await requireAgent(ctx, input.actorId);
    const now = ctx.clock.now();
    await writeProfile(ctx, input.actorId, {
      mission: input.mission,
      tools: input.tools,
      maxSteps: input.maxSteps ?? AGENT_LIMITS.defaultMaxSteps,
      scheduleMinutes: input.scheduleMinutes ?? null,
      ...(input.maxHelpers !== undefined ? { maxHelpers: input.maxHelpers } : {}),
      ...(input.subscriptions !== undefined
        ? { subscriptions: [...new Set(input.subscriptions)] }
        : {}),
      nextScheduledAt: input.scheduleMinutes
        ? new Date(now.getTime() + input.scheduleMinutes * 60_000)
        : null,
    });
    await ctx.record({
      subject: { type: 'actor', id: input.actorId },
      dataClass: 'internal',
      payload: {
        agentId: input.actorId,
        tools: input.tools,
        maxSteps: input.maxSteps ?? AGENT_LIMITS.defaultMaxSteps,
        scheduleMinutes: input.scheduleMinutes ?? null,
        ...(input.maxHelpers !== undefined ? { maxHelpers: input.maxHelpers } : {}),
        ...(input.subscriptions !== undefined ? { subscriptions: input.subscriptions } : {}),
      },
      details: { mission: input.mission },
    });
    return { agentId: input.actorId };
  },
});

export const stopAgentsAction = defineAction({
  name: 'agent.stop',
  description:
    'Emergency stop: stops one agent, all agents of an org unit or all agents of the ' +
    'company at once. Stopped agents never start again by themselves. Humans only.',
  input: agentStopInputSchema,
  permission: 'agent.stop',
  locate: async (scope, input) => {
    if (input.targetType === 'agent') return [await actorLocation(scope, input.targetId)];
    if (input.targetType === 'org_unit' && input.targetId) {
      return [{ type: 'org_unit', id: input.targetId }];
    }
    return [{ type: 'tenant' }];
  },
  events: ['agent.stopped'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const by = requireHuman(ctx.actor);
    if (input.targetType === 'tenant' && input.targetId) {
      throw new InvalidInputError({ targetId: 'invalid_format' });
    }
    if (input.targetType !== 'tenant' && !input.targetId) {
      throw new InvalidInputError({ targetId: 'required' });
    }
    if (input.targetType === 'agent') {
      const agent = await findActorPlace(ctx.scope, input.targetId!);
      if (!agent || agent.kind !== 'agent') throw new InvalidInputError({ targetId: 'not_found' });
    }
    const id = randomUUID();
    await ctx.scope.tx.insert(agentStops).values({
      tenantId: ctx.scope.tenantId,
      id,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      stoppedBy: by,
      stoppedAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'agent_stop', id },
      dataClass: 'internal',
      payload: { stopId: id, targetType: input.targetType, targetId: input.targetId ?? null },
    });
    // Task_15: the helpers the stop covers (directly or through their creator)
    // end now, so they never start again by themselves after a resume.
    for (const helper of await activeHelpers(ctx.scope)) {
      if (await isAgentStopped(ctx.scope, helper.helperId)) {
        ctx.followUp('helper.end', { helperId: helper.helperId, reason: 'stopped' });
      }
    }
    return { stopId: id };
  },
});

export const resumeAgentsAction = defineAction({
  name: 'agent.resume',
  description:
    'Lifts an emergency stop; the agents it covered are woken and start a new run. ' +
    'Humans only.',
  input: s.object({ stopId: s.uuid() }),
  permission: 'agent.resume',
  locate: async (scope, input) => {
    const stops = await listActiveStops(scope);
    const stop = stops.find((row) => row.id === input.stopId);
    if (stop?.targetType === 'agent') return [await actorLocation(scope, stop.targetId!)];
    if (stop?.targetType === 'org_unit') return [{ type: 'org_unit', id: stop.targetId! }];
    return [{ type: 'tenant' }];
  },
  events: ['agent.resumed'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const by = requireHuman(ctx.actor);
    const stops = await listActiveStops(ctx.scope);
    const stop = stops.find((row) => row.id === input.stopId);
    if (!stop) throw new InvalidInputError({ stopId: 'not_found' });
    await ctx.scope.tx
      .update(agentStops)
      .set({ resumedBy: by, resumedAt: ctx.clock.now() })
      .where(and(eq(agentStops.tenantId, ctx.scope.tenantId), eq(agentStops.id, stop.id)));
    await ctx.record({
      subject: { type: 'agent_stop', id: stop.id },
      dataClass: 'internal',
      payload: { stopId: stop.id, targetType: stop.targetType, targetId: stop.targetId },
    });
    // Wake the agents that may work again; their new run reads the state of the task.
    const agents = await ctx.scope.tx
      .select({ id: actors.id })
      .from(actors)
      .where(
        and(
          eq(actors.tenantId, ctx.scope.tenantId),
          eq(actors.kind, 'agent'),
          eq(actors.status, 'active'),
        ),
      );
    for (const agent of agents) {
      const covered =
        stop.targetType === 'tenant' ||
        (stop.targetType === 'agent' && stop.targetId === agent.id) ||
        stop.targetType === 'org_unit';
      if (covered && !(await isAgentStopped(ctx.scope, agent.id))) {
        ctx.followUp('agent.wake', { agentId: agent.id, reason: 'resumed' });
      }
    }
    return { stopId: stop.id };
  },
});

export const configureRuntimeAction = defineAction({
  name: 'agent_runtime.configure',
  description: 'Sets how many agent runs may work at the same time in the company.',
  input: s.object({
    maxConcurrentRuns: s.integer({ min: 1, max: AGENT_LIMITS.maxConcurrentRunsCeiling }),
  }),
  permission: 'agent.configure',
  events: ['agent_runtime.configured'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const by = requireHuman(ctx.actor);
    const row = {
      tenantId: ctx.scope.tenantId,
      maxConcurrentRuns: input.maxConcurrentRuns,
      updatedBy: by,
      updatedAt: ctx.clock.now(),
    };
    await ctx.scope.tx
      .insert(agentRuntimeSettings)
      .values(row)
      .onConflictDoUpdate({ target: agentRuntimeSettings.tenantId, set: row });
    await ctx.record({
      subject: { type: 'tenant', id: ctx.scope.tenantId },
      dataClass: 'internal',
      payload: { maxConcurrentRuns: input.maxConcurrentRuns },
    });
    return { maxConcurrentRuns: input.maxConcurrentRuns };
  },
});

export const writeMemoryAction = defineAction({
  name: 'agent_memory.write',
  description:
    'Writes your own core memory: short notes you need in every later run (append a line ' +
    `or replace all). At most ${AGENT_LIMITS.coreMemoryChars} characters; when it is full, ` +
    'condense it with replace.',
  input: s.object({
    mode: s.string({ oneOf: ['append', 'replace'] as const }),
    text: s.string({ maxLength: AGENT_LIMITS.coreMemoryChars }),
  }),
  permission: 'agent_memory.write',
  locate: async (scope, _input, actor) => [
    await actorLocation(scope, actor.kind === 'system' ? undefined : actor.id),
  ],
  events: ['agent_memory.written'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'agent') throw new ActionDeniedError('agents_only');
    const profile = await findProfile(ctx.scope, ctx.actor.id);
    const next =
      input.mode === 'replace'
        ? { ok: true as const, memory: input.text }
        : appendToMemory(profile.coreMemory, input.text, AGENT_LIMITS.coreMemoryChars);
    if (!next.ok) throw new InvalidInputError({ text: 'memory_full' });
    await writeProfile(ctx, ctx.actor.id, { coreMemory: next.memory });
    await ctx.record({
      subject: { type: 'actor', id: ctx.actor.id },
      dataClass: 'internal',
      payload: { agentId: ctx.actor.id, mode: input.mode, length: next.memory.length },
    });
    return { length: next.memory.length };
  },
});
