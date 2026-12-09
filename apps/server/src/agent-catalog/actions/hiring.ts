import { and, eq } from 'drizzle-orm';
import type { EventActor } from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type InputSchema,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import { agentHirings, type HiringPlan } from '../../db/schema.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';

async function ownPlace(scope: TenantScope, actor: EventActor) {
  return actor.kind === 'system'
    ? [{ type: 'tenant' as const }]
    : [await actorLocation(scope, actor.id)];
}

/**
 * Bookkeeping of a hiring from the agent catalog (Task_15). These two actions
 * only note what the person who filed the hiring planned and how far it got;
 * the hiring itself runs through `actor.create`, `permission.grant`,
 * `agent.configure` and `operating_budget.set` with their approvals (see
 * agent-catalog/hiring.ts). Not offered to agents (no tool, humans only).
 */

export interface FileHiringInput {
  hiringId: string;
  templateCode: string;
  displayName: string;
  plan: HiringPlan;
  personnelApprovalId: string | null;
  actorId: string | null;
}

/** Built by the hiring service from checked parts. */
const fileSchema: InputSchema<FileHiringInput> = {
  parse(raw) {
    const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    const ok =
      typeof value.hiringId === 'string' &&
      typeof value.templateCode === 'string' &&
      typeof value.displayName === 'string' &&
      typeof value.plan === 'object' &&
      value.plan !== null &&
      (typeof value.personnelApprovalId === 'string' || typeof value.actorId === 'string');
    return ok
      ? { ok: true, value: value as unknown as FileHiringInput }
      : { ok: false, errors: { hiringId: 'invalid_format' } };
  },
  toJsonSchema: () => ({ type: 'object', description: 'Built by the hiring; not for agents.' }),
  sensitiveFields: () => [],
};

export const fileHiringAction = defineAction({
  name: 'agent_hiring.file',
  description: 'Notes a hiring from the agent catalog and its plan (humans; built by the catalog).',
  input: fileSchema,
  permission: 'actor.create',
  // The note lies at the place of its filer (who may hire only below himself anyway).
  locate: (scope, _input, actor) => ownPlace(scope, actor),
  events: ['agent_hiring.filed'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (ctx.actor.kind !== 'human') throw new ActionDeniedError('humans_only');
    const now = ctx.clock.now();
    await ctx.scope.tx.insert(agentHirings).values({
      tenantId: ctx.scope.tenantId,
      id: input.hiringId,
      templateCode: input.templateCode,
      displayName: input.displayName,
      requestedBy: ctx.actor.id,
      plan: input.plan,
      personnelApprovalId: input.personnelApprovalId,
      actorId: input.actorId,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.record({
      subject: { type: 'agent_hiring', id: input.hiringId },
      dataClass: 'internal',
      payload: {
        hiringId: input.hiringId,
        templateCode: input.templateCode,
        personnelApprovalId: input.personnelApprovalId,
        actorId: input.actorId,
        tools: input.plan.tools,
        budgetMinor: input.plan.budgetMinor,
      },
      details: { displayName: input.displayName, mission: input.plan.mission },
    });
    return { hiringId: input.hiringId };
  },
});

export interface AdvanceHiringInput {
  hiringId: string;
  actorId?: string;
  configured?: boolean;
  budgetApprovalId?: string | null;
  failure?: string | null;
}

const advanceSchema: InputSchema<AdvanceHiringInput> = {
  parse(raw) {
    const value = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    return typeof value.hiringId === 'string'
      ? { ok: true, value: value as unknown as AdvanceHiringInput }
      : { ok: false, errors: { hiringId: 'invalid_format' } };
  },
  toJsonSchema: () => ({ type: 'object', description: 'Built by the hiring; not for agents.' }),
  sensitiveFields: () => [],
};

export const advanceHiringAction = defineAction({
  name: 'agent_hiring.advance',
  description: 'Notes how far a hiring from the agent catalog got (its filer only).',
  input: advanceSchema,
  permission: 'actor.create',
  locate: (scope, _input, actor) => ownPlace(scope, actor),
  events: ['agent_hiring.advanced'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const [hiring] = await ctx.scope.tx
      .select()
      .from(agentHirings)
      .where(
        and(eq(agentHirings.tenantId, ctx.scope.tenantId), eq(agentHirings.id, input.hiringId)),
      )
      .for('update');
    if (!hiring) throw new InvalidInputError({ hiringId: 'not_found' });
    if (ctx.actor.kind !== 'human' || ctx.actor.id !== hiring.requestedBy) {
      throw new ActionDeniedError('not_own_hiring');
    }
    const now = ctx.clock.now();
    const change = {
      ...(input.actorId ? { actorId: input.actorId } : {}),
      ...(input.configured ? { configuredAt: now } : {}),
      ...(input.budgetApprovalId !== undefined ? { budgetApprovalId: input.budgetApprovalId } : {}),
      failure: input.failure ?? null,
      updatedAt: now,
    };
    await ctx.scope.tx.update(agentHirings).set(change).where(eq(agentHirings.id, hiring.id));
    await ctx.record({
      subject: { type: 'agent_hiring', id: hiring.id },
      dataClass: 'internal',
      payload: {
        hiringId: hiring.id,
        actorId: input.actorId ?? hiring.actorId,
        configured: input.configured === true,
        budgetApprovalId: input.budgetApprovalId ?? null,
        failure: input.failure ?? null,
      },
    });
    return { hiringId: hiring.id };
  },
});
