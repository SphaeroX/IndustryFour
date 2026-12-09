import { createHash } from 'node:crypto';
import { and, eq, gte, sql } from 'drizzle-orm';
import {
  approvalChecksumMaterial,
  checkPermissionLevel,
  periodStart,
  type DeciderCandidate,
  type Grant,
  type JsonObject,
  type Scope,
  type StandingPeriod,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import {
  actorPermissions,
  actors,
  approvals,
  standingApprovalUses,
  tenants,
} from '../db/schema.ts';
import { listUnitNodes, scopeOfRow } from '../permissions/permission-repository.ts';

/** Reads of approvals (Task_08). Every change runs through the approval actions. */

export type ApprovalRow = typeof approvals.$inferSelect;

/** SHA-256 over action, frozen input and sealed values (rule `i4-approval-v1`). */
export function approvalChecksum(
  action: string,
  input: unknown,
  sealed: Record<string, string>,
): string {
  return createHash('sha256')
    .update(approvalChecksumMaterial(action, input as Record<string, unknown>, sealed))
    .digest('hex');
}

/** The stored values still match the check value taken when they were frozen. */
export function stillIntact(row: ApprovalRow): boolean {
  return approvalChecksum(row.actionName, row.input, row.sealed) === row.checksum;
}

export async function findApproval(
  scope: TenantScope,
  id: string,
  options: { lock?: boolean } = {},
): Promise<ApprovalRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const query = scope.tx
    .select()
    .from(approvals)
    .where(and(eq(approvals.tenantId, scope.tenantId), eq(approvals.id, id.toLowerCase())));
  const [row] = options.lock ? await query.for('update') : await query;
  return row ?? null;
}

export async function topOf(scope: TenantScope): Promise<string | null> {
  const [row] = await scope.tx
    .select({ masterActorId: tenants.masterActorId })
    .from(tenants)
    .where(eq(tenants.id, scope.tenantId));
  return row?.masterActorId ?? null;
}

/**
 * Everybody in the line as the decider search sees it: who may decide a
 * request located at `location` (a human, active, holding `approval.decide`
 * fully for that place).
 */
export async function deciderCandidates(
  scope: TenantScope,
  location: Scope,
): Promise<DeciderCandidate[]> {
  const people = await scope.tx
    .select({
      id: actors.id,
      kind: actors.kind,
      supervisorId: actors.supervisorId,
      status: actors.status,
    })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  const grants = await scope.tx
    .select()
    .from(actorPermissions)
    .where(
      and(
        eq(actorPermissions.tenantId, scope.tenantId),
        eq(actorPermissions.permission, 'approval.decide'),
      ),
    );
  const units = await listUnitNodes(scope);
  return people.map((person) => {
    const own: Grant[] = grants
      .filter((grant) => grant.actorId === person.id)
      .map((grant) => ({
        permission: grant.permission,
        scope: scopeOfRow(grant),
        level: grant.level,
      }));
    const active = person.status === 'active';
    const decision = checkPermissionLevel(
      { id: person.id, active, grants: own },
      'approval.decide',
      [location],
      units,
    );
    return {
      id: person.id,
      kind: person.kind,
      supervisorId: person.supervisorId,
      active,
      mayDecide: person.kind === 'human' && decision.allowed && !decision.withApproval,
    };
  });
}

/** Spent under a standing approval in the period that contains `now` (cent). */
export async function usedInPeriod(
  scope: TenantScope,
  standingApprovalId: string,
  period: StandingPeriod,
  now: Date,
): Promise<number> {
  const [row] = await scope.tx
    .select({ total: sql<string>`coalesce(sum(${standingApprovalUses.amountMinor}), 0)` })
    .from(standingApprovalUses)
    .where(
      and(
        eq(standingApprovalUses.tenantId, scope.tenantId),
        eq(standingApprovalUses.standingApprovalId, standingApprovalId),
        gte(standingApprovalUses.usedAt, periodStart(now, period)),
      ),
    );
  return Number(row?.total ?? 0);
}

/** The input of a request as the facts show it. */
export function frozenInput(row: ApprovalRow): JsonObject {
  return row.input;
}
