import type { Grant } from './check.ts';
import type { PermissionName } from './permissions.ts';

/**
 * Role templates (concept 5.1): bundles of permissions copied to an actor when
 * it is created; afterwards only the actor's own grants count, the template is
 * never consulted again (no role check anywhere in the code). A change of a
 * template therefore affects newly created actors only (Roadmap/README.md).
 *
 * `scope: 'own_unit'` means the org unit of the new actor (and everything below);
 * such templates need an org unit. Roles without permissions yet get theirs with
 * the tasks that build their functions.
 */
export interface TemplateEntry {
  permission: PermissionName;
  /**
   * `own_place` (Task_08): the org unit of the new actor if it has one, else the
   * company level where it sits; such entries need no unit.
   */
  scope: 'tenant' | 'own_unit' | 'own_place';
}

const atTenant = (...permissions: PermissionName[]): TemplateEntry[] =>
  permissions.map((permission) => ({ permission, scope: 'tenant' }));
const inOwnUnit = (...permissions: PermissionName[]): TemplateEntry[] =>
  permissions.map((permission) => ({ permission, scope: 'own_unit' }));

export const ROLE_TEMPLATES = {
  ceo: atTenant(
    'actor.create',
    'actor.move',
    'actor.deactivate',
    'org_unit.create',
    'permission.grant',
    'permission.revoke',
    'permission.read',
    'audit.read',
    'tenant.update',
    'task.create',
    'task.read',
    'task.work',
    'task.cancel',
    'task_type.create',
    'goal.create',
    'approval.decide',
    'approval_rule.create',
    'standing_approval.create',
    'standing_approval.revoke',
    'test_purchase.place',
    'model_settings.update',
    'cost.read',
    'operating_budget.set',
    'model_price.set',
    'agent.configure',
    'agent.stop',
    'agent.resume',
    'message.send',
    'message.read',
    'agent_memory.write',
    'knowledge.search',
    'inbox.configure',
    'decision_settings.update',
  ),
  manager: inOwnUnit(
    'actor.create',
    'actor.move',
    'actor.deactivate',
    'org_unit.create',
    'permission.grant',
    'permission.revoke',
    'permission.read',
    'audit.read',
    'task.create',
    'task.read',
    'task.work',
    'task.cancel',
    'approval.decide',
    'standing_approval.create',
    'standing_approval.revoke',
    'knowledge.search',
  ),
  teamLead: inOwnUnit(
    'actor.create',
    'actor.move',
    'permission.read',
    'task.create',
    'task.read',
    'task.work',
    'knowledge.search',
  ),
  // Task_08: foreman and employee work on their own tasks (gap from Task_07).
  // Every template carries the chat (knowledge.search) in its own scope: decided
  // for the user on 09.12.2026 (concept 5.3); the search only returns what the
  // asker may read anyway.
  foreman: inOwnUnit(
    'actor.create',
    'actor.move',
    'permission.read',
    'task.work',
    'knowledge.search',
  ),
  maintenance: inOwnUnit('task.work', 'knowledge.search'),
  // Own tasks at the own place; an employee may sit on the company level.
  employee: [
    { permission: 'task.work', scope: 'own_place' },
    { permission: 'knowledge.search', scope: 'own_place' },
  ],
  hr: atTenant(
    'actor.create',
    'actor.move',
    'actor.deactivate',
    'permission.read',
    'task.work',
    'knowledge.search',
  ),
  sales: inOwnUnit('task.work', 'knowledge.search'),
  marketing: inOwnUnit('task.work', 'knowledge.search'),
  accounting: inOwnUnit('task.work', 'test_purchase.place', 'knowledge.search'),
  processEngineer: inOwnUnit('task.work', 'knowledge.search'),
  projectManager: inOwnUnit('task.create', 'task.read', 'task.work', 'knowledge.search'),
  /** Reads, never acts (concept 5.1). */
  consultant: atTenant('audit.read', 'task.read', 'knowledge.search'),
} satisfies Record<string, TemplateEntry[]>;

export type RoleTemplateCode = keyof typeof ROLE_TEMPLATES;
export const ROLE_TEMPLATE_CODES = Object.keys(ROLE_TEMPLATES) as RoleTemplateCode[];

export type ResolvedTemplate =
  { ok: true; grants: Grant[] } | { ok: false; code: 'required' | 'invalid_format' };

/** The grants a template gives an actor in this org unit (null: no unit). */
export function resolveRoleTemplate(code: string, orgUnitId: string | null): ResolvedTemplate {
  if (!Object.hasOwn(ROLE_TEMPLATES, code)) return { ok: false, code: 'invalid_format' };
  const entries: TemplateEntry[] = ROLE_TEMPLATES[code as RoleTemplateCode];
  const needsUnit = entries.some((entry) => entry.scope === 'own_unit');
  if (needsUnit && !orgUnitId) return { ok: false, code: 'required' };
  return {
    ok: true,
    grants: entries.map((entry) => ({
      permission: entry.permission,
      scope:
        entry.scope === 'tenant' || (entry.scope === 'own_place' && !orgUnitId)
          ? { type: 'tenant' }
          : { type: 'org_unit', id: orgUnitId! },
    })),
  };
}
