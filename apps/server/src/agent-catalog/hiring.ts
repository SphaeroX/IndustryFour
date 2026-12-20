import { randomUUID } from 'node:crypto';
import { and, desc, eq, sql } from 'drizzle-orm';
import {
  hireFromCatalogInputSchema,
  SELECTABLE_AGENT_TOOLS,
  SUBSCRIBABLE_EVENTS,
  type AgentCatalogView,
  type AgentTemplate,
  type EventActor,
  type FieldErrorCode,
  type HiringState,
  type HiringView,
} from '@industryfour/core';
import type { ActionCatalog, ActionOutcome } from '../actions/catalog.ts';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';
import { actors, agentHirings, approvals, events, type HiringPlan } from '../db/schema.ts';
import { loadAgentCatalog } from './template-files.ts';
import type { FrozenHiringRequest } from './actions/request-hiring.ts';

/**
 * Hiring from the agent catalog (Task_15). Filling a position is a personnel
 * decision of a human, so there is no shortcut: the hiring runs, with the
 * rights of the person who files it, exactly the actions a hiring by hand
 * would run, each with its own approval:
 *
 * 1. `actor.create` (class personnel): at the top it runs at once, below it
 *    becomes a request; nothing exists until a human approved it;
 * 2. `permission.grant` for the extra permissions of the template;
 * 3. `agent.configure` (mission, tools, step limit, schedule);
 * 4. `operating_budget.set` (class money): at the top at once, below it a
 *    second request. Without a budget the agent makes no model call.
 *
 * Steps 2 to 4 run when the agent exists: at the top in the same transaction
 * as step 1, otherwise right after the personnel request was approved, again
 * with the rights of the filer (decided for the user on 09.12.2026: the plan
 * is the filer's own, approved request; nothing runs with more rights).
 */

/** Permissions a hiring needs besides those of its template's extra grants. */
const HIRING_ACTIONS = ['actor.create', 'agent.configure', 'operating_budget.set'] as const;

export type HireResult =
  | { status: 'invalid'; errors: Record<string, FieldErrorCode> }
  | { status: 'denied'; reason: string }
  | { status: 'filed'; hiring: HiringView };

export interface HiringService {
  catalogView(tenantId: string, actorId: string): Promise<AgentCatalogView>;
  hire(tenantId: string, actorId: string, input: unknown): Promise<HireResult>;
  /** Goes on with the hirings that waited for this (now decided) request. */
  afterDecision(tenantId: string, approvalId: string): Promise<void>;
}

class StepFailed extends Error {
  readonly step: string;
  readonly outcome: ActionOutcome;
  constructor(step: string, outcome: ActionOutcome) {
    super(`hiring step ${step} ended with ${outcome.status}`);
    this.step = step;
    this.outcome = outcome;
  }
}

export function createHiringService(options: {
  db: Database;
  catalog: ActionCatalog;
  templatesDir?: string;
}): HiringService {
  const { db, catalog } = options;
  const load = () => loadAgentCatalog(options.templatesDir);

  async function missingFor(scope: TenantScope, actor: EventActor, template?: AgentTemplate) {
    const needed: string[] = [...HIRING_ACTIONS];
    if (!template || template.permissions.length > 0) needed.push('permission.grant');
    const missing: string[] = [];
    for (const name of needed) {
      if (!(await catalog.check(scope, { actor }, name)).allowed) missing.push(name);
    }
    return missing;
  }

  async function run(scope: TenantScope, actor: EventActor, name: string, input: unknown) {
    const outcome = await catalog.execute(scope, { actor }, name, input);
    if (outcome.status !== 'done' && outcome.status !== 'pending_approval') {
      throw new StepFailed(name, outcome);
    }
    return outcome;
  }

  /** Steps 2 to 4 for an agent that exists; in the transaction of the caller. */
  async function setUp(
    scope: TenantScope,
    hiring: { id: string; requestedBy: string; plan: HiringPlan },
    actorId: string,
  ) {
    const filer: EventActor = { kind: 'human', id: hiring.requestedBy };
    const [agent] = await scope.tx
      .select({ orgUnitId: actors.orgUnitId })
      .from(actors)
      .where(and(eq(actors.tenantId, scope.tenantId), eq(actors.id, actorId)));
    for (const entry of hiring.plan.permissions) {
      const unit = entry.scope === 'own_place' ? (agent?.orgUnitId ?? null) : null;
      await run(scope, filer, 'permission.grant', {
        actorId,
        permission: entry.permission,
        scopeType: unit ? 'org_unit' : 'tenant',
        ...(unit ? { scopeId: unit } : {}),
      });
    }
    await run(scope, filer, 'agent.configure', {
      actorId,
      mission: hiring.plan.mission,
      tools: hiring.plan.tools,
      maxSteps: hiring.plan.maxSteps,
      ...(hiring.plan.scheduleMinutes ? { scheduleMinutes: hiring.plan.scheduleMinutes } : {}),
      ...(hiring.plan.subscriptions?.length ? { subscriptions: hiring.plan.subscriptions } : {}),
    });
    const budget = await run(scope, filer, 'operating_budget.set', {
      actorId,
      amountMinor: hiring.plan.budgetMinor,
      currency: hiring.plan.currency,
    });
    await run(scope, filer, 'agent_hiring.advance', {
      hiringId: hiring.id,
      actorId,
      configured: true,
      budgetApprovalId: budget.status === 'pending_approval' ? budget.approvalId : null,
    });
  }

  async function approvalState(scope: TenantScope, id: string | null) {
    if (!id) return null;
    const [row] = await scope.tx
      .select({ state: approvals.state })
      .from(approvals)
      .where(and(eq(approvals.tenantId, scope.tenantId), eq(approvals.id, id)));
    return row?.state ?? null;
  }

  async function viewOf(
    scope: TenantScope,
    row: typeof agentHirings.$inferSelect,
  ): Promise<HiringView> {
    let state: HiringState;
    const personnel = await approvalState(scope, row.personnelApprovalId);
    if (row.failure) state = 'failed';
    else if (!row.configuredAt)
      state = personnel === 'rejected' ? 'rejected' : 'awaiting_personnel';
    else if (!row.budgetApprovalId) state = 'ready';
    else {
      const budget = await approvalState(scope, row.budgetApprovalId);
      state =
        budget === 'approved'
          ? 'ready'
          : budget === 'rejected'
            ? 'budget_rejected'
            : 'awaiting_budget';
    }
    return {
      hiringId: row.id,
      templateCode: row.templateCode,
      displayName: row.displayName,
      state,
      actorId: row.actorId,
      personnelApprovalId: row.personnelApprovalId,
      budgetApprovalId: row.budgetApprovalId,
      failure: row.failure,
      requestedBy: row.requestedBy,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async function findHiring(scope: TenantScope, id: string) {
    const [row] = await scope.tx
      .select()
      .from(agentHirings)
      .where(and(eq(agentHirings.tenantId, scope.tenantId), eq(agentHirings.id, id)));
    return row ?? null;
  }

  /** The agent the approved personnel request created. */
  async function createdBy(scope: TenantScope, approvalId: string): Promise<string | null> {
    const [row] = await scope.tx
      .select({ subjectId: events.subjectId })
      .from(events)
      .where(
        and(
          eq(events.tenantId, scope.tenantId),
          eq(events.name, 'actor.created'),
          sql`${events.payload}->>'approvalId' = ${approvalId}`,
        ),
      )
      .limit(1);
    return row?.subjectId ?? null;
  }

  /**
   * Task_43: an approved proposal of an agent (`agent_hiring.request`) becomes
   * a hiring from the catalog, filed by the human who approved it, with the
   * mission, tools and permissions of the template. The new position reports
   * to the proposing agent unless the proposal named another supervisor.
   */
  async function hireProposal(tenantId: string, approvalId: string) {
    const [row] = await withTenant(db, tenantId, (scope) =>
      scope.tx
        .select()
        .from(approvals)
        .where(and(eq(approvals.tenantId, tenantId), eq(approvals.id, approvalId))),
    );
    if (!row || row.actionName !== 'agent_hiring.request') return;
    if (row.state !== 'approved' || !row.decidedBy || row.decidedByKind !== 'human') return;
    const proposal = row.input as unknown as FrozenHiringRequest;
    const { templates } = await load();
    const template = templates.find((item) => item.code === proposal.templateCode);
    if (!template) return;
    await this_.hire(tenantId, row.decidedBy, {
      templateCode: template.code,
      displayName: proposal.displayName,
      ...(proposal.roleTitle ? { roleTitle: proposal.roleTitle } : {}),
      supervisorId: proposal.supervisorId ?? row.requesterId,
      ...(proposal.orgUnitId ? { orgUnitId: proposal.orgUnitId } : {}),
      mission: template.mission.de,
      tools: template.tools,
      budgetMinor: proposal.amountMinor ?? proposal.budgetMinor ?? template.budget.amountMinor,
    });
  }

  const this_: HiringService = {
    async catalogView(tenantId, actorId) {
      const { templates, problems } = await load();
      return withTenant(db, tenantId, async (scope) => {
        const missing = await missingFor(scope, { kind: 'human', id: actorId });
        const rows = await scope.tx
          .select()
          .from(agentHirings)
          .where(and(eq(agentHirings.tenantId, tenantId), eq(agentHirings.requestedBy, actorId)))
          .orderBy(desc(agentHirings.createdSeq))
          .limit(20);
        const hirings: HiringView[] = [];
        for (const row of rows) hirings.push(await viewOf(scope, row));
        return { templates, problems, canHire: missing.length === 0, missing, hirings };
      });
    },

    async hire(tenantId, actorId, raw) {
      const parsed = hireFromCatalogInputSchema.parse(raw);
      if (!parsed.ok)
        return { status: 'invalid', errors: parsed.errors as Record<string, FieldErrorCode> };
      const input = parsed.value;
      const { templates } = await load();
      const template = templates.find((item) => item.code === input.templateCode);
      if (!template) return { status: 'invalid', errors: { templateCode: 'not_found' } };
      const unknownTool = input.tools.find(
        (tool) => !(SELECTABLE_AGENT_TOOLS as readonly string[]).includes(tool),
      );
      if (unknownTool) return { status: 'invalid', errors: { tools: 'not_selectable' } };
      const unknownEvent = input.subscriptions?.find(
        (name) => !(SUBSCRIBABLE_EVENTS as readonly string[]).includes(name),
      );
      if (unknownEvent) return { status: 'invalid', errors: { subscriptions: 'not_selectable' } };
      const filer: EventActor = { kind: 'human', id: actorId };
      const roleTitle = input.roleTitle ?? template.roleTitle.de;
      const plan: HiringPlan = {
        mission: input.mission,
        tools: input.tools,
        maxSteps: template.maxSteps,
        scheduleMinutes: template.scheduleMinutes,
        subscriptions: input.subscriptions ?? template.subscriptions,
        budgetMinor: input.budgetMinor,
        currency: template.budget.currency,
        permissions: template.permissions,
      };
      try {
        return await withTenant(db, tenantId, async (scope) => {
          const missing = await missingFor(scope, filer, template);
          if (missing.length > 0)
            return { status: 'denied', reason: `missing:${missing[0]}` } as const;
          const created = await run(scope, filer, 'actor.create', {
            kind: 'agent',
            displayName: input.displayName,
            roleTitle,
            roleTemplate: template.roleTemplate,
            ...(input.supervisorId ? { supervisorId: input.supervisorId } : {}),
            ...(input.orgUnitId ? { orgUnitId: input.orgUnitId } : {}),
          });
          const hiringId = randomUUID();
          const agentId =
            created.status === 'done' ? (created.result as { actorId: string }).actorId : null;
          await run(scope, filer, 'agent_hiring.file', {
            hiringId,
            templateCode: template.code,
            displayName: input.displayName,
            plan,
            personnelApprovalId: created.status === 'pending_approval' ? created.approvalId : null,
            actorId: agentId,
          });
          if (agentId) await setUp(scope, { id: hiringId, requestedBy: actorId, plan }, agentId);
          return {
            status: 'filed',
            hiring: await viewOf(scope, (await findHiring(scope, hiringId))!),
          } as const;
        });
      } catch (error) {
        if (!(error instanceof StepFailed)) throw error;
        if (error.outcome.status === 'invalid')
          return { status: 'invalid', errors: error.outcome.errors };
        if (error.outcome.status === 'denied')
          return { status: 'denied', reason: error.outcome.reason };
        return { status: 'denied', reason: error.outcome.status };
      }
    },

    async afterDecision(tenantId, approvalId) {
      await hireProposal(tenantId, approvalId);
      const waiting = await withTenant(db, tenantId, (scope) =>
        scope.tx
          .select()
          .from(agentHirings)
          .where(
            and(
              eq(agentHirings.tenantId, tenantId),
              eq(agentHirings.personnelApprovalId, approvalId),
            ),
          ),
      );
      for (const hiring of waiting) {
        if (hiring.configuredAt) continue;
        try {
          await withTenant(db, tenantId, async (scope) => {
            const actorId = await createdBy(scope, approvalId);
            if (!actorId) return;
            await setUp(scope, hiring, actorId);
          });
        } catch (error) {
          if (!(error instanceof StepFailed)) throw error;
          const outcome = error.outcome;
          const reason =
            outcome.status === 'denied'
              ? outcome.reason
              : outcome.status === 'invalid'
                ? Object.keys(outcome.errors).join(',')
                : outcome.status;
          await withTenant(db, tenantId, async (scope) => {
            const actorId = await createdBy(scope, approvalId);
            await run(scope, { kind: 'human', id: hiring.requestedBy }, 'agent_hiring.advance', {
              hiringId: hiring.id,
              ...(actorId ? { actorId } : {}),
              failure: `${error.step}: ${reason}`.slice(0, 200),
            });
          });
        }
      }
    },
  };
  return this_;
}
