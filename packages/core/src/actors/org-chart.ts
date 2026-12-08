/**
 * Rules of the org chart (Task_05): every actor has exactly one supervisor,
 * except the top, which is a human and stays in place; the tree has no
 * cycles; a deactivated actor hands its subordinates to its own supervisor.
 * Pure functions over the actors of one tenant, used by the actions.
 */

export const ACTOR_KINDS = ['human', 'agent'] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

export const ACTOR_STATUSES = ['active', 'deactivated'] as const;
export type ActorStatus = (typeof ACTOR_STATUSES)[number];

/** What the rules need to know of an actor. */
export interface OrgMember {
  id: string;
  kind: ActorKind;
  status: ActorStatus;
  /** Null only for the top of the tree. */
  supervisorId: string | null;
}

export type OrgRuleCode = 'not_found' | 'inactive' | 'creates_cycle' | 'top_fixed';

export interface OrgRuleViolation {
  field: 'actorId' | 'supervisorId';
  code: OrgRuleCode;
}

function byId<M extends OrgMember>(members: readonly M[]): Map<string, M> {
  return new Map(members.map((member) => [member.id, member]));
}

/** A supervisor must exist and be active. */
export function checkSupervisor(
  members: readonly OrgMember[],
  supervisorId: string,
): 'not_found' | 'inactive' | null {
  const supervisor = byId(members).get(supervisorId);
  if (!supervisor) return 'not_found';
  return supervisor.status === 'active' ? null : 'inactive';
}

/** True if `id` is `ancestorId` or lies anywhere below it. */
export function isWithin(members: readonly OrgMember[], ancestorId: string, id: string): boolean {
  const index = byId(members);
  const seen = new Set<string>();
  for (let current = index.get(id); current; current = index.get(current.supervisorId ?? '')) {
    if (current.id === ancestorId) return true;
    // Guards against a cycle in damaged data; the rules never create one.
    if (seen.has(current.id)) return false;
    seen.add(current.id);
  }
  return false;
}

/**
 * Moving `actorId` below `supervisorId`. The top cannot move: putting it below
 * anyone would leave the company without a human at its head.
 */
export function checkMove(
  members: readonly OrgMember[],
  actorId: string,
  supervisorId: string,
): OrgRuleViolation | null {
  const actor = byId(members).get(actorId);
  if (!actor) return { field: 'actorId', code: 'not_found' };
  if (actor.status !== 'active') return { field: 'actorId', code: 'inactive' };
  if (actor.supervisorId === null) return { field: 'actorId', code: 'top_fixed' };
  const supervisor = checkSupervisor(members, supervisorId);
  if (supervisor) return { field: 'supervisorId', code: supervisor };
  if (isWithin(members, actorId, supervisorId)) {
    return { field: 'supervisorId', code: 'creates_cycle' };
  }
  return null;
}

export type DeactivationCheck =
  | { ok: true; successorId: string; subordinateIds: string[] }
  | { ok: false; code: 'not_found' | 'inactive' | 'top_fixed' };

/**
 * Deactivating `actorId`: its direct subordinates move to its supervisor. The
 * top cannot be deactivated, so an active human always remains.
 */
export function checkDeactivate(members: readonly OrgMember[], actorId: string): DeactivationCheck {
  const actor = byId(members).get(actorId);
  if (!actor) return { ok: false, code: 'not_found' };
  if (actor.status !== 'active') return { ok: false, code: 'inactive' };
  if (actor.supervisorId === null) return { ok: false, code: 'top_fixed' };
  const subordinateIds = members
    .filter((member) => member.supervisorId === actorId && member.status === 'active')
    .map((member) => member.id);
  return { ok: true, successorId: actor.supervisorId, subordinateIds };
}

export type OrgTreeNode<M extends OrgMember> = M & {
  /** Active direct subordinates, also when they are not loaded. */
  childCount: number;
  /** Null when the branch is not loaded (below the requested depth). */
  children: OrgTreeNode<M>[] | null;
};

export interface OrgTreeOptions {
  /** Start of the tree; default: the top (first active actor without supervisor). */
  rootId?: string;
  /** Levels to load including the root; at least 1. */
  depth: number;
}

/**
 * The active actors as a tree below `rootId`, in the order of `members`.
 * Below `depth` the children are not included (null), only counted, so a big
 * tree can be shown collapsed and branches loaded on demand.
 */
export function buildOrgTree<M extends OrgMember>(
  members: readonly M[],
  options: OrgTreeOptions,
): OrgTreeNode<M> | null {
  const active = members.filter((member) => member.status === 'active');
  const children = new Map<string, M[]>();
  for (const member of active) {
    if (member.supervisorId === null) continue;
    const list = children.get(member.supervisorId) ?? [];
    list.push(member);
    children.set(member.supervisorId, list);
  }
  const root = options.rootId
    ? active.find((member) => member.id === options.rootId)
    : active.find((member) => member.supervisorId === null);
  if (!root) return null;

  const visit = (member: M, level: number, path: Set<string>): OrgTreeNode<M> => {
    const below = (children.get(member.id) ?? []).filter((child) => !path.has(child.id));
    const loaded =
      level < options.depth
        ? below.map((child) => visit(child, level + 1, new Set(path).add(child.id)))
        : null;
    return { ...member, childCount: below.length, children: loaded };
  };
  return visit(root, 1, new Set([root.id]));
}
