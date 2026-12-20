import { and, asc, desc, eq, inArray, isNotNull, sql, type SQL } from 'drizzle-orm';
import {
  checkPermission,
  covers,
  DEFAULT_ASSIGNMENT_RULE,
  GENERAL_TASK_TYPE,
  isUnitWithin,
  nextRecipient,
  orderCandidates,
  poolByRole,
  unitLocation,
  WORKLOAD_STATES,
  type ActorRefView,
  type CandidateInfo,
  type ChainMember,
  type GoalView,
  type Holder,
  type Scope,
  type TaskListItemView,
  type TaskState,
  type TaskTypeView,
  type UnitNode,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, goals, tasks, taskTypes } from '../db/schema.ts';
import {
  listGrants,
  listTenantGrants,
  listUnitNodes,
} from '../permissions/permission-repository.ts';
import { visibleProjectIds } from '../projects/project-repository.ts';

/** Read side of tasks, goals and task types (Task_07). Writes happen only in ./actions. */

export type TaskRow = typeof tasks.$inferSelect;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The task row; `lock` takes the row lock until the end of the transaction (transitions). */
export async function findTaskRow(
  scope: TenantScope,
  id: string,
  options: { lock?: boolean } = {},
): Promise<TaskRow | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const query = scope.tx
    .select()
    .from(tasks)
    .where(and(eq(tasks.tenantId, scope.tenantId), eq(tasks.id, id.toLowerCase())));
  const rows = options.lock ? await query.for('update') : await query;
  return rows[0] ?? null;
}

/** Location of a task for the permission check: its org unit, else the company level. */
export function taskLocation(task: Pick<TaskRow, 'orgUnitId'> | null): Scope {
  return unitLocation(task?.orgUnitId ?? null);
}

/** The built-in type: general work, human first, pool from the org unit of the task. */
export const GENERAL_TYPE: TaskTypeView = {
  code: GENERAL_TASK_TYPE,
  name: null,
  rule: DEFAULT_ASSIGNMENT_RULE,
  orgUnitId: null,
  roleTitle: null,
  acceptHours: null,
};

export async function listTaskTypes(scope: TenantScope): Promise<TaskTypeView[]> {
  const rows = await scope.tx
    .select({
      code: taskTypes.code,
      name: taskTypes.name,
      rule: taskTypes.rule,
      orgUnitId: taskTypes.orgUnitId,
      roleTitle: taskTypes.roleTitle,
      acceptHours: taskTypes.acceptHours,
    })
    .from(taskTypes)
    .where(eq(taskTypes.tenantId, scope.tenantId))
    .orderBy(asc(taskTypes.name));
  return [GENERAL_TYPE, ...rows];
}

export async function findTaskType(scope: TenantScope, code: string): Promise<TaskTypeView | null> {
  return (await listTaskTypes(scope)).find((type) => type.code === code) ?? null;
}

export async function listGoals(scope: TenantScope): Promise<GoalView[]> {
  return scope.tx
    .select({ id: goals.id, title: goals.title })
    .from(goals)
    .where(eq(goals.tenantId, scope.tenantId))
    .orderBy(asc(goals.createdSeq));
}

interface ActorFacts {
  id: string;
  kind: 'human' | 'agent';
  displayName: string;
  roleTitle: string;
  status: string;
  supervisorId: string | null;
  orgUnitId: string | null;
  roleId: string | null;
  order: number;
}

async function actorFacts(scope: TenantScope): Promise<ActorFacts[]> {
  return scope.tx
    .select({
      id: actors.id,
      kind: actors.kind,
      displayName: actors.displayName,
      roleTitle: actors.roleTitle,
      status: actors.status,
      supervisorId: actors.supervisorId,
      orgUnitId: actors.orgUnitId,
      roleId: actors.roleId,
      order: sql<number>`${actors.createdSeq}::int`,
    })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId))
    .orderBy(asc(actors.createdSeq));
}

/** Actors that hold `task.work` covering their own place (they can take a task). */
async function workers(scope: TenantScope, facts: readonly ActorFacts[], units: UnitNode[]) {
  // Task_33: rights of the role and special rights together.
  const grants = await listTenantGrants(scope, 'task.work');
  const place = new Map(facts.map((actor) => [actor.id, unitLocation(actor.orgUnitId)]));
  const result = new Set<string>();
  for (const [actorId, own] of grants) {
    const location = place.get(actorId);
    if (location && own.some((grant) => covers(units, grant.scope, location))) result.add(actorId);
  }
  return result;
}

/** Everybody as the chain of supervisors sees them (who is active, who may work on tasks). */
export async function chainMembers(scope: TenantScope): Promise<ChainMember[]> {
  const facts = await actorFacts(scope);
  const canWork = await workers(scope, facts, await listUnitNodes(scope));
  return facts.map((actor) => ({
    id: actor.id,
    supervisorId: actor.supervisorId,
    active: actor.status === 'active',
    canWork: canWork.has(actor.id),
  }));
}

/** Who gets the task next (rule, then supervisors; nobody twice); null: nobody is left. */
export async function recipientFor(scope: TenantScope, task: TaskRow) {
  return nextRecipient({
    candidateIds: task.candidateIds,
    askedIds: task.askedIds,
    creatorId: task.creatorId,
    members: await chainMembers(scope),
  });
}

/** Open accepted tasks per actor: the number the rule "by workload" uses. */
async function workloads(scope: TenantScope): Promise<Map<string, number>> {
  const rows = await scope.tx
    .select({ actorId: tasks.assigneeId, count: sql<number>`count(*)::int` })
    .from(tasks)
    .where(
      and(
        eq(tasks.tenantId, scope.tenantId),
        isNotNull(tasks.assigneeId),
        inArray(tasks.state, [...WORKLOAD_STATES]),
      ),
    )
    .groupBy(tasks.assigneeId);
  return new Map(rows.map((row) => [row.actorId!, row.count]));
}

/**
 * Candidates of a rule in their order: active actors who may work on tasks, in
 * the org unit (with everything below) and with the role title of the pool,
 * except the creator. Without a pool: the whole company.
 */
export async function orderedCandidates(
  scope: TenantScope,
  pool: {
    rule: TaskTypeView['rule'];
    orgUnitId: string | null;
    roleTitle: string | null;
    /** Task_36: only holders of this role (a task along a commission path). */
    roleId?: string;
  },
  creatorId: string | null,
  /** Task_14: only humans (a message the decision AI could not sort goes to a human). */
  options: { humansOnly?: boolean } = {},
): Promise<string[]> {
  const facts = await actorFacts(scope);
  const units = await listUnitNodes(scope);
  const canWork = await workers(scope, facts, units);
  const load = await workloads(scope);
  const eligible = facts.filter(
    (actor) =>
      actor.status === 'active' &&
      actor.id !== creatorId &&
      (!options.humansOnly || actor.kind === 'human') &&
      canWork.has(actor.id) &&
      (pool.orgUnitId === null ||
        (actor.orgUnitId !== null && isUnitWithin(units, pool.orgUnitId, actor.orgUnitId))) &&
      (pool.roleId === undefined || actor.roleId === pool.roleId),
  );
  // Task_43: exact holders of the title first, else a lead holding it as a word.
  const byRole = pool.roleTitle?.trim() ? poolByRole(eligible, pool.roleTitle) : eligible;
  const candidates: CandidateInfo[] = byRole.map((actor) => ({
    id: actor.id,
    kind: actor.kind,
    workload: load.get(actor.id) ?? 0,
    order: actor.order,
  }));
  return orderCandidates(pool.rule, candidates);
}

/**
 * Which tasks of others an actor may see (`task.read` with its scopes); his own
 * (assigned to him or created by him) he always sees.
 */
export type TaskVisibility =
  { all: true } | { unitIds: readonly string[]; projectIds: readonly string[] };

export async function taskVisibility(scope: TenantScope, actorId: string): Promise<TaskVisibility> {
  const grants = (await listGrants(scope, actorId)).filter(
    (grant) => grant.permission === 'task.read',
  );
  if (grants.some((grant) => grant.scope.type === 'tenant')) return { all: true };
  const units = await listUnitNodes(scope);
  const roots = grants.flatMap((grant) =>
    grant.scope.type === 'org_unit' ? [grant.scope.id] : [],
  );
  return {
    unitIds: units
      .filter((unit) => roots.some((root) => isUnitWithin(units, root, unit.id)))
      .map((unit) => unit.id),
    // Task_16: the board of a project one sees (taking part or `project.read`).
    projectIds: await visibleProjectIds(scope, actorId),
  };
}

export function taskVisibilityFilter(actorId: string, visibility: TaskVisibility): SQL {
  const own = sql`(${tasks.assigneeId} = ${actorId} or ${tasks.creatorId} = ${actorId})`;
  if ('all' in visibility) return sql`true`;
  const parts = [own];
  if (visibility.unitIds.length > 0) parts.push(inArray(tasks.orgUnitId, [...visibility.unitIds]));
  if (visibility.projectIds.length > 0)
    parts.push(inArray(tasks.projectId, [...visibility.projectIds]));
  return sql`(${sql.join(parts, sql` or `)})`;
}

/** The task, if the actor may see it; null otherwise (the route answers 404). */
export async function findVisibleTask(
  scope: TenantScope,
  actorId: string,
  id: string,
): Promise<TaskRow | null> {
  const task = await findTaskRow(scope, id);
  if (!task) return null;
  if (task.assigneeId === actorId || task.creatorId === actorId) return task;
  const visibility = await taskVisibility(scope, actorId);
  if ('all' in visibility) return task;
  if (task.projectId && visibility.projectIds.includes(task.projectId)) return task;
  return task.orgUnitId && visibility.unitIds.includes(task.orgUnitId) ? task : null;
}

const OPEN: TaskState[] = ['created', 'assigned', 'accepted', 'in_progress', 'documented'];

/** Open tasks the actor may see, newest first. */
export async function listVisibleTasks(scope: TenantScope, actorId: string): Promise<TaskRow[]> {
  const visibility = await taskVisibility(scope, actorId);
  return scope.tx
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.tenantId, scope.tenantId),
        inArray(tasks.state, OPEN),
        taskVisibilityFilter(actorId, visibility),
      ),
    )
    .orderBy(desc(tasks.createdSeq));
}

/** Task_37: the tasks of a goal the actor may see, open or closed, oldest first. */
export async function listVisibleGoalTasks(
  scope: TenantScope,
  actorId: string,
  goalId: string,
): Promise<TaskRow[]> {
  const visibility = await taskVisibility(scope, actorId);
  return scope.tx
    .select()
    .from(tasks)
    .where(
      and(
        eq(tasks.tenantId, scope.tenantId),
        eq(tasks.goalId, goalId),
        taskVisibilityFilter(actorId, visibility),
      ),
    )
    .orderBy(asc(tasks.createdSeq));
}

/** Number of open tasks assigned to the actor (counter of the navigation). */
export async function countOpenAssigned(scope: TenantScope, actorId: string): Promise<number> {
  const [row] = await scope.tx
    .select({ count: sql<number>`count(*)::int` })
    .from(tasks)
    .where(
      and(
        eq(tasks.tenantId, scope.tenantId),
        eq(tasks.assigneeId, actorId),
        inArray(tasks.state, OPEN),
      ),
    );
  return row?.count ?? 0;
}

/** Short references (id, kind, name) of actors, for lists and history. */
export async function actorRefs(scope: TenantScope): Promise<Map<string, ActorRefView>> {
  const rows = await scope.tx
    .select({ id: actors.id, kind: actors.kind, displayName: actors.displayName })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  return new Map(rows.map((row) => [row.id, row]));
}

export function listItem(
  task: TaskRow,
  refs: ReadonlyMap<string, ActorRefView>,
  types: readonly TaskTypeView[],
): TaskListItemView {
  return {
    id: task.id,
    title: task.title,
    typeCode: task.typeCode,
    typeName: types.find((type) => type.code === task.typeCode)?.name ?? null,
    rule: task.rule,
    state: task.state,
    assignee: task.assigneeId ? (refs.get(task.assigneeId) ?? null) : null,
    creator: task.creatorId ? (refs.get(task.creatorId) ?? null) : null,
    acceptDeadline: task.acceptDeadline?.toISOString() ?? null,
    dueOn: task.dueOn,
    createdAt: task.createdAt.toISOString(),
  };
}

/** Whether the holder has the permission at this place (for the buttons of the inbox). */
export function holds(
  holder: Holder | null,
  permission: string,
  location: Scope,
  units: readonly UnitNode[],
): boolean {
  return holder !== null && checkPermission(holder, permission, [location], units).allowed;
}
