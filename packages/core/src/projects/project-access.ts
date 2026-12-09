import type { Grant } from '../permissions/check.ts';
import type { PermissionName } from '../permissions/permissions.ts';
import type { Scope, UnitNode } from '../permissions/scope.ts';

/**
 * Scope "project" of the rights model (Task_16, concept 5.3): taking part in a
 * project gives the permissions of a participant for exactly this project,
 * nothing else. They are not stored as grants; they follow the participation,
 * so removing somebody from a project takes them away at once. A project scope
 * covers only its own project (`covers` in scope.ts); a unit scope covers the
 * projects of the unit; the company covers all.
 */

/** What every participant (human or agent) may do in its project. */
export const PARTICIPANT_PERMISSIONS = [
  'project.read',
  'project.post',
  'document.write',
  'task.create',
] as const satisfies readonly PermissionName[];

/** The lead also adds and removes participants and changes the project. */
export const LEAD_PERMISSIONS = [
  ...PARTICIPANT_PERMISSIONS,
  'project.manage',
] as const satisfies readonly PermissionName[];

export interface Participation {
  projectId: string;
  lead: boolean;
}

export function projectScope(projectId: string): Scope {
  return { type: 'project', id: projectId };
}

/** The grants that active participations give, as the permission check sees them. */
export function participationGrants(participations: readonly Participation[]): Grant[] {
  return participations.flatMap((entry) =>
    (entry.lead ? LEAD_PERMISSIONS : PARTICIPANT_PERMISSIONS).map((permission) => ({
      permission,
      scope: projectScope(entry.projectId),
    })),
  );
}

/** Where a project lies: in its org unit, or on the company level. */
export interface ProjectPlace {
  id: string;
  orgUnitId: string | null;
}

/**
 * The unit tree with the projects hung below their units, so that a unit scope
 * covers the projects of the unit. A project unknown to the tree is covered by
 * the company only.
 */
export function withProjects(
  units: readonly UnitNode[],
  projects: readonly ProjectPlace[],
): UnitNode[] {
  return [
    ...units,
    ...projects.map((project) => ({ id: project.id, parentId: project.orgUnitId })),
  ];
}
