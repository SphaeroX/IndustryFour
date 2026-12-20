import { s, type Infer } from '../validation/schema.ts';
import { PERMISSIONS } from './permissions.ts';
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
