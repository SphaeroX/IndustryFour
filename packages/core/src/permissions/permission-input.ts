import { s, type Infer } from '../validation/schema.ts';
import { PERMISSION_LEVELS } from './check.ts';
import { PERMISSIONS } from './permissions.ts';
import { SCOPE_TYPES, type Scope } from './scope.ts';

/**
 * Input of the actions `permission.grant` and `permission.revoke`
 * (POST /api/actors/:id/permissions and .../permissions/revoke). Projects since
 * Task_16, machines since Task_21.
 */
export const permissionChangeInputSchema = s.object(
  {
    actorId: s.uuid({ description: 'Actor whose permissions change' }),
    permission: s.string({ oneOf: PERMISSIONS, description: 'Single permission' }),
    scopeType: s.string({
      oneOf: SCOPE_TYPES,
      selectable: ['tenant', 'org_unit', 'project', 'machine'],
      description:
        'tenant: whole company; org_unit: the unit and everything below it; project: one ' +
        'project; machine: one machine',
    }),
    scopeId: s.optional(
      s.uuid({ description: 'The org unit, project or machine; not with scopeType tenant' }),
    ),
    // Task_08: "with_approval": the holder may start the action, a human approves each run.
    level: s.optional(
      s.string({ oneOf: PERMISSION_LEVELS, description: 'full (default) or with_approval' }),
    ),
    // Task_33: why the special right is given (shown at the actor).
    reason: s.optional(s.string({ maxLength: 200, description: 'Why (special rights only)' })),
  },
  {
    rules(value) {
      if (
        value.scopeType !== 'tenant' &&
        value.scopeType !== undefined &&
        value.scopeId === undefined
      ) {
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
