import {
  BOOTSTRAP_PERMISSIONS,
  COMMISSION_PERMISSION,
  isPermissionName,
  SYSTEM_PERMISSIONS,
} from '@industryfour/core';

/**
 * What a route requires besides being logged in (Task_06). Every route declares
 * it in `config.access` (or is `config.public`); a route without a declaration
 * is refused at runtime, and the gap test fails.
 *
 * - `authenticated`: every logged-in actor, on purpose (own session, reading the
 *   org chart); scoped checks inside the handler where needed.
 * - `{ permission }`: a single permission, held anywhere; the handler filters
 *   by its scopes (lists) or checks the place (single items).
 * - `{ action }`: the route runs this action; the catalog checks its permission
 *   for the places it touches.
 */
export type RouteAccess = 'authenticated' | { permission: string } | { action: string };

export interface AccessRoute {
  method: string;
  url: string;
  public: boolean;
  access?: RouteAccess;
}

export interface ActionPermission {
  name: string;
  permission: string;
}

const knownPermission = (name: string) =>
  isPermissionName(name) ||
  (BOOTSTRAP_PERMISSIONS as readonly string[]).includes(name) ||
  (SYSTEM_PERMISSIONS as readonly string[]).includes(name) ||
  // Task_36: held by nobody, allowed along a commission path (see the authorizer).
  name === COMMISSION_PERMISSION;

/**
 * Interfaces without a declared permission check: routes without `access`,
 * routes naming an unknown permission or action, actions without a known
 * permission. Empty means every interface is checked.
 */
export function findAccessGaps(
  routes: readonly AccessRoute[],
  actions: readonly ActionPermission[],
): string[] {
  const gaps: string[] = [];
  const actionNames = new Set(actions.map((action) => action.name));
  for (const route of routes) {
    const where = `${route.method} ${route.url}`;
    if (route.public) continue;
    const access = route.access;
    if (access === undefined) gaps.push(`${where}: no access declared`);
    else if (access === 'authenticated') continue;
    else if ('permission' in access && !knownPermission(access.permission)) {
      gaps.push(`${where}: unknown permission ${access.permission}`);
    } else if ('action' in access && !actionNames.has(access.action)) {
      gaps.push(`${where}: unknown action ${access.action}`);
    }
  }
  for (const action of actions) {
    if (!action.permission || !knownPermission(action.permission)) {
      gaps.push(`action ${action.name}: no known permission (${action.permission || 'none'})`);
    }
  }
  return gaps;
}
