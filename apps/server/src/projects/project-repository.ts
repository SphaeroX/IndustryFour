import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import {
  checkHelperPermission,
  checkPermissionLevel,
  participationGrants,
  projectScope,
  withMachines,
  withProjects,
  type EventActor,
  type Holder,
  type Participation,
  type ProjectPlace,
  type Scope,
  type UnitNode,
} from '@industryfour/core';
import { findHelper } from '../agents/helper-repository.ts';
import type { TenantScope } from '../db/database.ts';
import {
  actors,
  machines,
  projectMessages,
  projectParticipants,
  projects,
  tasks,
} from '../db/schema.ts';
import { findActorPlace, listUnitNodes, loadHolder } from '../permissions/permission-repository.ts';

/**
 * Reading projects (Task_16). Who sees a project is decided here with the rights
 * model: taking part gives the permissions of a participant for the project
 * (`participationGrants`), a permission `project.read` covering the project
 * (company, its unit or a unit above, the project itself) lets one read it.
 * Row level security only separates the companies (docs/architecture.md).
 */

export type ProjectRow = typeof projects.$inferSelect;
export type ProjectMessageRow = typeof projectMessages.$inferSelect;

export async function findProject(scope: TenantScope, id: string): Promise<ProjectRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await scope.tx
    .select()
    .from(projects)
    .where(and(eq(projects.tenantId, scope.tenantId), eq(projects.id, id)));
  return row ?? null;
}

export async function listProjects(scope: TenantScope): Promise<ProjectRow[]> {
  return scope.tx
    .select()
    .from(projects)
    .where(eq(projects.tenantId, scope.tenantId))
    .orderBy(desc(projects.createdSeq));
}

export async function listProjectPlaces(scope: TenantScope): Promise<ProjectPlace[]> {
  return scope.tx
    .select({ id: projects.id, orgUnitId: projects.orgUnitId })
    .from(projects)
    .where(eq(projects.tenantId, scope.tenantId));
}

/**
 * The unit tree with the projects and machines below their units: what the
 * permission check walks (Task_16, Task_21).
 */
export async function placeTree(scope: TenantScope): Promise<UnitNode[]> {
  const places = await scope.tx
    .select({ id: machines.id, orgUnitId: machines.orgUnitId })
    .from(machines)
    .where(eq(machines.tenantId, scope.tenantId));
  return withMachines(
    withProjects(await listUnitNodes(scope), await listProjectPlaces(scope)),
    places,
  );
}

/** Location of a project for the permission check (an unknown id still names only itself). */
export function projectLocation(projectId: string): Scope {
  return projectScope(projectId);
}

/** Active participations of an actor; the lead of a project leads it. */
export async function listParticipations(
  scope: TenantScope,
  actorId: string,
): Promise<Participation[]> {
  const rows = await scope.tx
    .select({ projectId: projectParticipants.projectId, leadId: projects.leadId })
    .from(projectParticipants)
    .innerJoin(
      projects,
      and(
        eq(projects.tenantId, projectParticipants.tenantId),
        eq(projects.id, projectParticipants.projectId),
      ),
    )
    .where(
      and(
        eq(projectParticipants.tenantId, scope.tenantId),
        eq(projectParticipants.actorId, actorId),
        isNull(projectParticipants.removedAt),
      ),
    );
  return rows.map((row) => ({ projectId: row.projectId, lead: row.leadId === actorId }));
}

/** The holder as the permission check sees it, with the rights of taking part. */
export async function holderWithParticipation(
  scope: TenantScope,
  actor: EventActor,
): Promise<Holder | null> {
  const holder = await loadHolder(scope, actor);
  if (!holder) return null;
  const participations = await listParticipations(scope, holder.id);
  return { ...holder, grants: [...holder.grants, ...participationGrants(participations)] };
}

/**
 * Whether an actor holds a permission at these places: its own grants and
 * participations; a helper (Task_15) also only what its creator holds.
 */
export async function actorMay(
  scope: TenantScope,
  actor: EventActor,
  permission: string,
  places: readonly Scope[],
  tree?: readonly UnitNode[],
): Promise<{ allowed: boolean; withApproval: boolean; reason?: string }> {
  const holder = await holderWithParticipation(scope, actor);
  if (!holder) return { allowed: false, withApproval: false, reason: 'unknown_actor' };
  const helper = actor.kind === 'agent' ? await findHelper(scope, holder.id) : null;
  const creator = helper
    ? await holderWithParticipation(scope, { kind: 'agent', id: helper.creatorId })
    : null;
  if (helper && !creator) return { allowed: false, withApproval: false, reason: 'unknown_actor' };
  const units = tree ?? (await placeTree(scope));
  const decision = creator
    ? checkHelperPermission(holder, creator, permission, places, units)
    : checkPermissionLevel(holder, permission, places, units);
  return decision.allowed
    ? { allowed: true, withApproval: decision.withApproval }
    : { allowed: false, withApproval: false, reason: decision.reason };
}

async function eventActorOf(scope: TenantScope, actorId: string): Promise<EventActor | null> {
  const place = await findActorPlace(scope, actorId);
  return place ? { kind: place.kind, id: place.id } : null;
}

/** Ids of the projects the actor may see (taking part or `project.read`). */
export async function visibleProjectIds(scope: TenantScope, actorId: string): Promise<string[]> {
  const actor = await eventActorOf(scope, actorId);
  if (!actor) return [];
  const tree = await placeTree(scope);
  const all = await listProjectPlaces(scope);
  const visible: string[] = [];
  for (const project of all) {
    const decision = await actorMay(
      scope,
      actor,
      'project.read',
      [projectLocation(project.id)],
      tree,
    );
    if (decision.allowed) visible.push(project.id);
  }
  return visible;
}

/** The project, if the actor may see it; null otherwise (the route answers 404). */
export async function findVisibleProject(
  scope: TenantScope,
  actorId: string,
  projectId: string,
): Promise<ProjectRow | null> {
  const project = await findProject(scope, projectId);
  if (!project) return null;
  const actor = await eventActorOf(scope, actorId);
  if (!actor) return null;
  const decision = await actorMay(scope, actor, 'project.read', [projectLocation(project.id)]);
  return decision.allowed ? project : null;
}

export interface ParticipantRow {
  id: string;
  displayName: string;
  kind: 'human' | 'agent';
  roleTitle: string;
  status: string;
}

/** Active participants in the order they joined. */
export async function listParticipants(
  scope: TenantScope,
  projectId: string,
): Promise<ParticipantRow[]> {
  return scope.tx
    .select({
      id: actors.id,
      displayName: actors.displayName,
      kind: actors.kind,
      roleTitle: actors.roleTitle,
      status: actors.status,
    })
    .from(projectParticipants)
    .innerJoin(
      actors,
      and(
        eq(actors.tenantId, projectParticipants.tenantId),
        eq(actors.id, projectParticipants.actorId),
      ),
    )
    .where(
      and(
        eq(projectParticipants.tenantId, scope.tenantId),
        eq(projectParticipants.projectId, projectId),
        isNull(projectParticipants.removedAt),
      ),
    )
    .orderBy(asc(projectParticipants.addedAt), asc(projectParticipants.id));
}

export async function listRoomMessages(
  scope: TenantScope,
  projectId: string,
  limit = 200,
): Promise<ProjectMessageRow[]> {
  const rows = await scope.tx
    .select()
    .from(projectMessages)
    .where(
      and(eq(projectMessages.tenantId, scope.tenantId), eq(projectMessages.projectId, projectId)),
    )
    .orderBy(desc(projectMessages.createdSeq))
    .limit(limit);
  return rows.reverse();
}

export async function findRoomMessages(
  scope: TenantScope,
  ids: readonly string[],
): Promise<ProjectMessageRow[]> {
  if (ids.length === 0) return [];
  return scope.tx
    .select()
    .from(projectMessages)
    .where(and(eq(projectMessages.tenantId, scope.tenantId), inArray(projectMessages.id, [...ids])))
    .orderBy(asc(projectMessages.createdSeq));
}

/** The project of a task, if it belongs to one (costs, board). */
export async function projectOfTask(scope: TenantScope, taskId: string): Promise<string | null> {
  const [row] = await scope.tx
    .select({ projectId: tasks.projectId })
    .from(tasks)
    .where(and(eq(tasks.tenantId, scope.tenantId), eq(tasks.id, taskId)));
  return row?.projectId ?? null;
}
