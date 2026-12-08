import {
  checkPermission,
  unitLocation,
  type ActorView,
  type OrgUnitView,
  type OwnPermissionsView,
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
): { key: MessageKey; name: string } {
  if (scope.type === 'tenant') return { key: 'rights.scope.tenant', name: '' };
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
