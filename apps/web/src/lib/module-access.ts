import {
  levelOf,
  MODULE_CODES,
  modulePermissions,
  type Grant,
  type ModuleCode,
  type ModuleLevel,
  type RoleScopeMode,
  type RolesView,
  type RoleView,
  type Scope,
} from '@industryfour/core';

/**
 * Task_34: lines between roles, people and modules, and who holds a module.
 * The level is computed from the single permissions (`levelOf`); the CEO role
 * holds every module, fixed.
 */

export type LineLevel = ModuleLevel | 'all';

export interface RoleAccess {
  level: LineLevel;
  /** Common scope of the module's entries; null without access or when they differ. */
  scope: RoleScopeMode | null;
}

export function roleAccess(role: RoleView, module: ModuleCode): RoleAccess {
  if (role.isCeo) return { level: 'all', scope: 'tenant' };
  const own = modulePermissions(module) as readonly string[];
  const entries = role.entries.filter((entry) => own.includes(entry.permission));
  const scopes = [...new Set(entries.map((entry) => entry.scope))];
  return { level: levelOf(module, entries), scope: scopes.length === 1 ? scopes[0]! : null };
}

export interface SpecialAccess {
  level: ModuleLevel;
  scope: Scope | null;
}

const scopeKey = (scope: Scope) =>
  scope.type === 'tenant' ? 'tenant' : `${scope.type}:${scope.id}`;

export function specialAccess(grants: readonly Grant[], module: ModuleCode): SpecialAccess {
  const own = modulePermissions(module) as readonly string[];
  const mine = grants.filter((grant) => own.includes(grant.permission));
  const scopes = new Map(mine.map((grant) => [scopeKey(grant.scope), grant.scope]));
  return {
    level: levelOf(module, mine),
    scope: scopes.size === 1 ? [...scopes.values()][0]! : null,
  };
}

export interface AccessLine {
  from: { kind: 'role' | 'actor'; id: string };
  module: ModuleCode;
  level: LineLevel;
  /** Lines of the CEO role cannot be removed. */
  fixed: boolean;
}

export interface AccessSelection {
  roleId?: string;
  actorId?: string;
  module?: ModuleCode;
}

function roleLines(role: RoleView): AccessLine[] {
  return MODULE_CODES.flatMap((module) => {
    const { level } = roleAccess(role, module);
    return level === 'none'
      ? []
      : [{ from: { kind: 'role' as const, id: role.id }, module, level, fixed: role.isCeo }];
  });
}

function actorLines(actorId: string, grants: readonly Grant[]): AccessLine[] {
  return MODULE_CODES.flatMap((module) => {
    const { level } = specialAccess(grants, module);
    return level === 'none'
      ? []
      : [{ from: { kind: 'actor' as const, id: actorId }, module, level, fixed: false }];
  });
}

/**
 * The lines to draw: by default only those of the selection (a role, a person
 * or a module); with `all` every access, the CEO lines left out (they go
 * everywhere and would hide the rest).
 */
export function accessLines(
  view: RolesView,
  selection: AccessSelection,
  all: boolean,
): AccessLine[] {
  const every = [
    ...view.roles.flatMap(roleLines),
    ...Object.entries(view.specialGrants).flatMap(([id, grants]) => actorLines(id, grants)),
  ];
  if (all) return every.filter((line) => !line.fixed);
  if (selection.roleId) {
    const role = view.roles.find((item) => item.id === selection.roleId);
    return role ? roleLines(role) : [];
  }
  if (selection.actorId)
    return actorLines(selection.actorId, view.specialGrants[selection.actorId] ?? []);
  if (selection.module)
    return every.filter((line) => line.module === selection.module && !line.fixed);
  return [];
}

export interface ModuleHolders {
  roles: { roleId: string; level: LineLevel; scope: RoleScopeMode | null; fixed: boolean }[];
  specials: { actorId: string; level: ModuleLevel; scope: Scope | null }[];
}

/** Who holds a module: over a role, or by a special right. */
export function moduleHolders(view: RolesView, module: ModuleCode): ModuleHolders {
  return {
    roles: view.roles.flatMap((role) => {
      const access = roleAccess(role, module);
      return access.level === 'none'
        ? []
        : [{ roleId: role.id, level: access.level, scope: access.scope, fixed: role.isCeo }];
    }),
    specials: Object.entries(view.specialGrants).flatMap(([actorId, grants]) => {
      const access = specialAccess(grants, module);
      return access.level === 'none' ? [] : [{ actorId, ...access }];
    }),
  };
}
