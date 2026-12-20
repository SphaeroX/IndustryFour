import type { PermissionLevel } from './check.ts';
import type { PermissionName } from './permissions.ts';

/**
 * Task_34: modules and data of the company as nodes. A module bundles single
 * permissions into levels ("Ansehen", "Bearbeiten", "Bearbeiten mit Freigabe").
 * The level is only a bundle: every action still checks its single permission.
 * A permission belongs to at most one module; permissions without a module stay
 * reachable as single rights. `explicit` rights belong to the module but come
 * with no level (only as a single right, e.g. correcting the stock).
 */

export const MODULE_CODES = [
  'chat',
  'tasks',
  'inbox',
  'sales',
  'stock',
  'ledger',
  'machines',
  'projects',
  'personnel',
] as const;
export type ModuleCode = (typeof MODULE_CODES)[number];

export const ACCESS_LEVELS = ['view', 'edit', 'edit_approval'] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];
/** The level a set of rights amounts to: none, a level, or a selection of its own. */
export type ModuleLevel = AccessLevel | 'none' | 'custom';

export interface ModuleDefinition {
  code: ModuleCode;
  /** Rights of "Ansehen". */
  view: readonly PermissionName[];
  /** Rights "Bearbeiten" adds (with approval at "Bearbeiten mit Freigabe"). */
  edit: readonly PermissionName[];
  /** Rights of the module given only one by one. */
  explicit: readonly PermissionName[];
}

export const MODULES: readonly ModuleDefinition[] = [
  { code: 'chat', view: ['knowledge.search'], edit: [], explicit: [] },
  {
    code: 'tasks',
    view: ['task.read'],
    edit: ['task.create', 'task.work'],
    explicit: ['task.cancel', 'task_type.create'],
  },
  { code: 'inbox', view: ['message.read'], edit: ['message.send'], explicit: ['inbox.configure'] },
  {
    code: 'sales',
    view: ['customer_request.read', 'offer.read'],
    edit: ['offer.write', 'offer.send'],
    explicit: ['offer.discount', 'market_offer.set'],
  },
  {
    code: 'stock',
    view: ['stock.read'],
    edit: ['stock.move', 'goods_receipt.post', 'supplier_invoice.record'],
    explicit: [
      'stock.correct',
      'purchase_order.place',
      'supplier_invoice.resolve',
      'supplier.manage',
      'supplier_message.send',
    ],
  },
  {
    code: 'ledger',
    view: ['ledger.read'],
    edit: ['payment.execute'],
    explicit: ['ledger.correct'],
  },
  {
    code: 'machines',
    view: ['machine.read'],
    edit: ['machine_fault.report', 'machine_maintenance.request'],
    explicit: ['production_order.create'],
  },
  {
    code: 'projects',
    view: ['project.read'],
    edit: ['project.post', 'document.write'],
    explicit: ['project.create', 'project.manage'],
  },
  {
    code: 'personnel',
    view: ['permission.read'],
    edit: ['actor.create', 'actor.move'],
    explicit: ['actor.deactivate', 'org_unit.create'],
  },
];

function moduleDefinition(code: ModuleCode): ModuleDefinition {
  return MODULES.find((module) => module.code === code)!;
}

/** Every right of a module: its levels and its single rights. */
export function modulePermissions(code: ModuleCode): readonly PermissionName[] {
  const module = moduleDefinition(code);
  return [...module.view, ...module.edit, ...module.explicit];
}

/** The module a permission belongs to, null for rights without a module. */
export function moduleOf(permission: string): ModuleCode | null {
  for (const module of MODULES) {
    if ((modulePermissions(module.code) as readonly string[]).includes(permission)) {
      return module.code;
    }
  }
  return null;
}

/** The levels a module offers: only "Ansehen" without rights to edit. */
export function levelsOf(code: ModuleCode): AccessLevel[] {
  return moduleDefinition(code).edit.length === 0 ? ['view'] : [...ACCESS_LEVELS];
}

/** The rights of a level, with their stage (full or with approval). */
export function accessGrants(
  code: ModuleCode,
  level: AccessLevel,
): { permission: PermissionName; level: PermissionLevel }[] {
  const module = moduleDefinition(code);
  const view = module.view.map((permission) => ({ permission, level: 'full' as const }));
  if (level === 'view') return view;
  const stage: PermissionLevel = level === 'edit_approval' ? 'with_approval' : 'full';
  return [...view, ...module.edit.map((permission) => ({ permission, level: stage }))];
}

const key = (grant: { permission: string; level?: PermissionLevel }) =>
  `${grant.permission}:${grant.level ?? 'full'}`;

/** The level a set of rights amounts to in a module (other modules are ignored). */
export function levelOf(
  code: ModuleCode,
  grants: readonly { permission: string; level?: PermissionLevel }[],
): ModuleLevel {
  const own = modulePermissions(code) as readonly string[];
  const present = new Set(grants.filter((g) => own.includes(g.permission)).map(key));
  if (present.size === 0) return 'none';
  for (const level of levelsOf(code)) {
    const wanted = accessGrants(code, level).map(key);
    if (wanted.length === present.size && wanted.every((k) => present.has(k))) return level;
  }
  return 'custom';
}
