import { s, type Infer } from '../validation/schema.ts';
import { PERMISSION_LEVELS } from './check.ts';
import { PERMISSIONS } from './permissions.ts';
import { SCOPE_TYPES, type Scope } from './scope.ts';

/**
 * Input of the actions `permission.grant` and `permission.revoke`
 * (POST /api/actors/:id/permissions and .../permissions/revoke). Machines and
 * projects are not selectable until they exist (Task_21, Task_16).
 */
export const permissionChangeInputSchema = s.object(
  {
    actorId: s.uuid({ description: 'Actor whose permissions change' }),
    permission: s.string({ oneOf: PERMISSIONS, description: 'Single permission' }),
    scopeType: s.string({
      oneOf: SCOPE_TYPES,
      selectable: ['tenant', 'org_unit'],
      description: 'tenant: whole company; org_unit: the unit and everything below it',
    }),
    scopeId: s.optional(s.uuid({ description: 'The org unit; only with scopeType org_unit' })),
    // Task_08: "with_approval": the holder may start the action, a human approves each run.
    level: s.optional(
      s.string({ oneOf: PERMISSION_LEVELS, description: 'full (default) or with_approval' }),
    ),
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
export type PermissionChangeInput = Infer<typeof permissionChangeInputSchema>;

export function scopeOfInput(input: PermissionChangeInput): Scope {
  return input.scopeType === 'tenant' || input.scopeId === undefined
    ? { type: 'tenant' }
    : { type: input.scopeType, id: input.scopeId };
}
