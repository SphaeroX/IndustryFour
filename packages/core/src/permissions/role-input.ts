import { s, type Infer } from '../validation/schema.ts';
import { PERMISSIONS } from './permissions.ts';
import { ACCESS_LEVELS, MODULE_CODES } from './modules.ts';
import { ROLE_SCOPE_MODES } from './roles.ts';

/** Longest name of a role made by the company. */
export const ROLE_NAME_MAX_LENGTH = 60;

/** Input of the action `role.create` (POST /api/roles). */
export const createRoleInputSchema = s.object({
  name: s.string({ maxLength: ROLE_NAME_MAX_LENGTH, description: 'Name of the new role' }),
});
export type CreateRoleInput = Infer<typeof createRoleInputSchema>;

/** Input of the action `role.update` (POST /api/roles/:id/entries): one entry more or less. */
export const updateRoleInputSchema = s.object({
  roleId: s.uuid({ description: 'The role whose rights change' }),
  change: s.string({ oneOf: ['add', 'remove'] as const, description: 'add or remove the entry' }),
  permission: s.string({ oneOf: PERMISSIONS, description: 'Single permission' }),
  scope: s.string({
    oneOf: ROLE_SCOPE_MODES,
    description:
      'tenant: whole company; own_unit: the org unit of each actor of the role; own_place: ' +
      'its unit, without one the company level',
  }),
});
export type UpdateRoleInput = Infer<typeof updateRoleInputSchema>;

/** Input of the action `actor.assign_role` (POST /api/actors/:id/role). */
export const assignRoleInputSchema = s.object({
  actorId: s.uuid({ description: 'The actor that gets the role' }),
  roleId: s.uuid({ description: 'Its new role' }),
});
export type AssignRoleInput = Infer<typeof assignRoleInputSchema>;

const moduleField = s.string({ oneOf: MODULE_CODES, description: 'Module of the company' });
const accessLevelField = s.string({
  oneOf: ['none', ...ACCESS_LEVELS] as const,
  description:
    'none: no access; view: see; edit: see and change; edit_approval: like edit, each change ' +
    'goes to an approval first',
});

/** Input of `role.set_access` (POST /api/roles/:id/access): the level of a role on a module. */
export const setRoleAccessInputSchema = s.object({
  roleId: s.uuid({ description: 'The role whose access changes' }),
  module: moduleField,
  level: accessLevelField,
  scope: s.string({
    oneOf: ROLE_SCOPE_MODES,
    description:
      'tenant: whole company; own_unit: the unit of each actor; own_place: unit or company',
  }),
});
export type SetRoleAccessInput = Infer<typeof setRoleAccessInputSchema>;

/** Input of `actor.set_access` (POST /api/actors/:id/access): special access of one person. */
export const setActorAccessInputSchema = s.object(
  {
    actorId: s.uuid({ description: 'The actor whose special access changes' }),
    module: moduleField,
    level: accessLevelField,
    scopeType: s.string({
      oneOf: ['tenant', 'org_unit'] as const,
      description: 'tenant: whole company; org_unit: the unit and everything below it',
    }),
    scopeId: s.optional(s.uuid({ description: 'The org unit; not with scopeType tenant' })),
    reason: s.optional(s.string({ maxLength: 200, description: 'Why (shown at the actor)' })),
  },
  {
    rules(value) {
      if (value.scopeType === 'org_unit' && value.scopeId === undefined) {
        return { scopeId: 'required' };
      }
      if (value.scopeType === 'tenant' && value.scopeId !== undefined) {
        return { scopeId: 'not_selectable' };
      }
      return {};
    },
  },
);
export type SetActorAccessInput = Infer<typeof setActorAccessInputSchema>;
