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
  /** Given to humans only; an agent created from the template does not get it. */
  humansOnly?: true;
}

const atTenant = (...permissions: PermissionName[]): TemplateEntry[] =>
  permissions.map((permission) => ({ permission, scope: 'tenant' }));
const inOwnUnit = (...permissions: PermissionName[]): TemplateEntry[] =>
  permissions.map((permission) => ({ permission, scope: 'own_unit' }));
/**
 * Every human writes messages to anybody in the company (superiors, colleagues
 * of other units; concept 5.1: every actor has an address). Decided by the
 * coordinating session for the user on 09.12.2026. Agents keep their templates.
 */
const HUMAN_MESSAGES: TemplateEntry = {
  permission: 'message.send',
  scope: 'tenant',
  humansOnly: true,
};

export const ROLE_TEMPLATES = {
  ceo: atTenant(
    'actor.create',
    'actor.move',
    'actor.deactivate',
    'org_unit.create',
    'permission.grant',
    'permission.revoke',
    'permission.read',
    // Task_33: roles.
    'role.manage',
    'audit.read',
    'tenant.update',
    'simulation.control',
    'task.create',
    'task.read',
    'task.work',
    'task.cancel',
    'task_type.create',
    'goal.create',
    'goal.assign',
    // Task_38: the shared arrangement of the canvas.
    'canvas.arrange',
    'approval.decide',
    'approval_rule.create',
    'standing_approval.create',
    'standing_approval.revoke',
    'test_purchase.place',
    'ledger.read',
    'payment.execute',
    'ledger.correct',
    // Task_19: purchasing.
    'stock.read',
    'stock.move',
    'stock.correct',
    'purchase_order.place',
    'goods_receipt.post',
    'supplier_invoice.record',
    'supplier_invoice.resolve',
    'supplier.manage',
    'supplier_message.send',
    // Task_20: market and customers.
    'market.research',
    'market_offer.set',
    'customer_request.read',
    // Task_25: offers and orders.
    'offer.read',
    'offer.write',
    'offer.send',
    'offer.discount',
    // Task_21: machines and production.
    'machine.read',
    'production_order.create',
    'machine_fault.report',
    'machine_maintenance.request',
    // Task_22: product ventures.
    'venture.create',
    // Granted on to market research (hiring needs it at the top).
    'venture.propose',
    'venture.read',
    'venture.decide',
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
    'helper.create',
    'project.create',
    'project.read',
    'project.manage',
    'project.post',
    'document.write',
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
    // Task_16: heads of a unit start projects there and read the projects of the unit.
    'project.create',
    'project.read',
    // Task_21: the machines of the unit hang below it.
    'machine.read',
    'production_order.create',
    'machine_fault.report',
    'machine_maintenance.request',
    // Task_37: heads of a unit link the positions of the unit to goals.
    'goal.assign',
  ).concat(HUMAN_MESSAGES),
  teamLead: inOwnUnit(
    'actor.create',
    'actor.move',
    'permission.read',
    'task.create',
    'task.read',
    'task.work',
    'knowledge.search',
  ).concat(HUMAN_MESSAGES),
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
  ).concat(HUMAN_MESSAGES),
  // Task_21: rights on machines come by a grant (the simulation gives them at the
  // unit of the machines); a foreman must stay able to give this template.
  maintenance: inOwnUnit('task.work', 'knowledge.search').concat(HUMAN_MESSAGES),
  // Own tasks at the own place; an employee may sit on the company level.
  employee: [
    { permission: 'task.work', scope: 'own_place' },
    { permission: 'knowledge.search', scope: 'own_place' },
    HUMAN_MESSAGES,
  ],
  hr: atTenant(
    'actor.create',
    'actor.move',
    'actor.deactivate',
    'permission.read',
    'task.work',
    'knowledge.search',
  ).concat(HUMAN_MESSAGES),
  // Task_25: offers of the own unit (the customer requests of Vertrieb).
  sales: inOwnUnit(
    'task.work',
    'knowledge.search',
    'customer_request.read',
    'offer.read',
    'offer.write',
    'offer.send',
    'offer.discount',
  ).concat(HUMAN_MESSAGES),
  marketing: inOwnUnit('task.work', 'knowledge.search').concat(HUMAN_MESSAGES),
  accounting: inOwnUnit(
    'task.work',
    'test_purchase.place',
    'knowledge.search',
    // Task_18: books and payments of the company, at the place of the accountant.
    'ledger.read',
    'payment.execute',
    // Task_19: purchasing at the place of the accountant (Konzept 7.4).
    'stock.read',
    'stock.move',
    'purchase_order.place',
    'goods_receipt.post',
    'supplier_invoice.record',
    'supplier.manage',
    'supplier_message.send',
  )
    .concat(HUMAN_MESSAGES)
    .concat([
      { permission: 'stock.correct', scope: 'own_unit', humansOnly: true },
      { permission: 'supplier_invoice.resolve', scope: 'own_unit', humansOnly: true },
    ]),
  processEngineer: inOwnUnit('task.work', 'knowledge.search').concat(HUMAN_MESSAGES),
  projectManager: inOwnUnit(
    'task.create',
    'task.read',
    'task.work',
    'knowledge.search',
    // Task_16: a project manager starts projects in the own unit.
    'project.create',
  ).concat(HUMAN_MESSAGES),
  /** Reads, never acts (concept 5.1); a human consultant writes messages like everybody. */
  consultant: atTenant('audit.read', 'task.read', 'knowledge.search').concat(HUMAN_MESSAGES),
} satisfies Record<string, TemplateEntry[]>;

export type RoleTemplateCode = keyof typeof ROLE_TEMPLATES;
export const ROLE_TEMPLATE_CODES = Object.keys(ROLE_TEMPLATES) as RoleTemplateCode[];

export type ResolvedTemplate =
  { ok: true; grants: Grant[] } | { ok: false; code: 'required' | 'invalid_format' };

/**
 * Whether the template gives rights in the actor's own unit, so the actor must
 * have one (B4: the hiring form says so before the server refuses). Widening
 * such rights to the whole company for an actor without a unit would give more
 * than the template means, so there is no fallback.
 */
export function roleTemplateNeedsUnit(code: string, kind: 'human' | 'agent' = 'human'): boolean {
  if (!Object.hasOwn(ROLE_TEMPLATES, code)) return false;
  return ROLE_TEMPLATES[code as RoleTemplateCode].some(
    (entry: TemplateEntry) => entry.scope === 'own_unit' && (kind === 'human' || !entry.humansOnly),
  );
}

/**
 * The grants a template gives an actor in this org unit (null: no unit). An
 * agent does not get the entries for humans only.
 */
export function resolveRoleTemplate(
  code: string,
  orgUnitId: string | null,
  kind: 'human' | 'agent' = 'human',
): ResolvedTemplate {
  if (!Object.hasOwn(ROLE_TEMPLATES, code)) return { ok: false, code: 'invalid_format' };
  const entries: TemplateEntry[] = ROLE_TEMPLATES[code as RoleTemplateCode].filter(
    (entry: TemplateEntry) => kind === 'human' || !entry.humansOnly,
  );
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
