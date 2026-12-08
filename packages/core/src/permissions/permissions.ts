/**
 * Single permissions (Einzelrechte) of the application (Task_06). A permission
 * is named like an action, `<object>.<verb>`; every action of the catalog names
 * the one it needs, read routes declare theirs. A permission that is not in this
 * list cannot be held by anybody ("default deny"). Later tasks add their own.
 */
export const PERMISSIONS = [
  /** Create actors (humans and agents) in the org chart ("Einstellen"). */
  'actor.create',
  'actor.move',
  'actor.deactivate',
  'org_unit.create',
  /** Give permissions to other actors (only those one holds oneself). */
  'permission.grant',
  'permission.revoke',
  /** See the permissions of other actors. */
  'permission.read',
  /** Read the audit trail (event log). */
  'audit.read',
  /** Change company settings; the action follows with the settings. */
  'tenant.update',
] as const;

export type PermissionName = (typeof PERMISSIONS)[number];

export const PERMISSION_NAME_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

export function isPermissionName(value: string): value is PermissionName {
  return (PERMISSIONS as readonly string[]).includes(value);
}

/**
 * Permissions nobody holds: founding a company (`tenant.create`) is allowed
 * exactly while the company does not exist yet (see the authorizer of the server).
 */
export const BOOTSTRAP_PERMISSIONS = ['tenant.create'] as const;
