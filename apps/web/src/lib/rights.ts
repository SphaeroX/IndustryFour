import {
  checkPermission,
  checkTemplate,
  NO_ROLE_CODE,
  resolveRole,
  withoutBaseChat,
  resolveRoleTemplate,
  ROLE_TEMPLATE_CODES,
  unitLocation,
  type RoleTemplateCode,
  type ActorView,
  type OrgUnitView,
  type OwnPermissionsView,
  type RoleView,
  type Scope,
} from '@industryfour/core';
import type { MessageKey } from '../i18n/messages.de.ts';

/**
 * Whether the "Rechte" button shows for an actor: everybody sees his own
 * rights, others need `permission.read` covering the actor's place. Only for
 * the display; the server checks again (GET /api/actors/:id/permissions).
 */
export function mayOpenRights(
  own: OwnPermissionsView,
  viewerId: string,
  target: ActorView,
  units: readonly OrgUnitView[],
): boolean {
  if (target.id === viewerId) return true;
  const holder = { id: viewerId, active: true, grants: own.grants };
  return checkPermission(holder, 'permission.read', [unitLocation(target.orgUnitId)], units)
    .allowed;
}

/** How a scope reads: "Ganze Firma" or "Bereich Linie A (mit allem darunter)". */
export function scopeText(
  scope: Scope,
  units: readonly OrgUnitView[],
  projects: readonly { id: string; name: string }[] = [],
): { key: MessageKey; name: string } {
  if (scope.type === 'tenant') return { key: 'rights.scope.tenant', name: '' };
  // Task_16: a right in exactly one project.
  if (scope.type === 'project') {
    const name = projects.find((project) => project.id === scope.id)?.name ?? scope.id;
    return { key: 'rights.scope.project', name };
  }
  const name = units.find((unit) => unit.id === scope.id)?.name ?? scope.id;
  return { key: 'rights.scope.unit', name };
}

/** Value of a scope in a select field, and back. */
export function scopeValue(scope: Scope): string {
  return scope.type === 'tenant' ? 'tenant' : `${scope.type}:${scope.id}`;
}

export function scopeOfValue(value: string): Scope {
  if (value === 'tenant') return { type: 'tenant' };
  const [type, id] = value.split(':') as ['org_unit', string];
  return { type, id };
}

/**
 * Whether the viewer may run an action on this position (move, deactivate): his
 * permission must cover the place of the position, not just exist somewhere
 * (Task_07, weakness of Task_06). Only for the display; the server checks again.
 */
export function mayActOn(
  own: OwnPermissionsView,
  viewerId: string,
  permission: string,
  target: ActorView,
  units: readonly OrgUnitView[],
): boolean {
  const holder = { id: viewerId, active: true, grants: own.grants };
  return checkPermission(holder, permission, [unitLocation(target.orgUnitId)], units).allowed;
}

/**
 * Role templates the viewer may give a new actor in this org unit: all their
 * permissions with at least the template's scope (delegation rule). Templates
 * for a unit need one; without a unit only company-level templates qualify.
 */
export function grantableTemplates(
  own: OwnPermissionsView,
  viewerId: string,
  orgUnitId: string | null,
  units: readonly OrgUnitView[],
): RoleTemplateCode[] {
  const holder = { id: viewerId, active: true, grants: own.grants };
  return ROLE_TEMPLATE_CODES.filter((code) => {
    const resolved = resolveRoleTemplate(code, orgUnitId);
    return resolved.ok && checkTemplate(holder, resolved.grants, units).allowed;
  });
}

/**
 * Task_33: roles the viewer may give a new position in this org unit: every
 * right the role gives there held by the viewer (delegation rule). Never the
 * CEO role or "Ohne Rolle" (the empty choice); a role with rights of the own
 * unit needs a unit.
 */
export function assignableRoles(
  own: OwnPermissionsView,
  viewerId: string,
  roles: readonly RoleView[],
  orgUnitId: string | null,
  units: readonly OrgUnitView[],
): RoleView[] {
  const holder = { id: viewerId, active: true, grants: own.grants };
  return roles.filter((role) => {
    if (role.isCeo || role.code === NO_ROLE_CODE) return false;
    if (!orgUnitId && role.entries.some((entry) => entry.scope === 'own_unit')) return false;
    const grants = withoutBaseChat(resolveRole(role, { kind: 'human', orgUnitId }));
    return checkTemplate(holder, grants, units).allowed;
  });
}

/** How a role is named: a start role by its template's text, an own role by its name. */
export function roleLabelKey(
  role: Pick<RoleView, 'code' | 'name'>,
): { key: MessageKey } | { name: string } {
  if (role.code === NO_ROLE_CODE) return { key: 'roles.none' };
  if (role.code) return { key: `roleTitle.${role.code}` as MessageKey };
  return { name: role.name ?? '' };
}
