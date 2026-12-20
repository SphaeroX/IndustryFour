import { s, type Infer } from '../validation/schema.ts';
import {
  DISPLAY_NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../tenants/create-tenant-input.ts';
import { LOGIN_NAME_MAX_LENGTH, LOGIN_NAME_PATTERN } from '../tenants/mail-domain.ts';
import { ACTOR_KINDS } from './org-chart.ts';
import { ROLE_TEMPLATE_CODES } from '../permissions/role-templates.ts';

export const ROLE_TITLE_MAX_LENGTH = 100;
export const ORG_UNIT_NAME_MAX_LENGTH = 100;

/**
 * Role titles of the concept (section 5.1), offered as suggestions; the title
 * stays free text. The UI translates the codes (`roleTitle.<code>`).
 */
export const ROLE_TITLE_SUGGESTIONS = [
  'ceo',
  'manager',
  'teamLead',
  'foreman',
  'maintenance',
  'employee',
  'hr',
  'sales',
  'marketing',
  'accounting',
  'processEngineer',
  'projectManager',
  'consultant',
] as const;

/** Input of the action `actor.create` (POST /api/actors). */
export const createActorInputSchema = s.object(
  {
    kind: s.optional(
      s.string({ oneOf: ACTOR_KINDS, description: 'human or agent; default human' }),
    ),
    displayName: s.string({ maxLength: DISPLAY_NAME_MAX_LENGTH }),
    roleTitle: s.string({ maxLength: ROLE_TITLE_MAX_LENGTH }),
    supervisorId: s.optional(s.uuid({ description: 'Default: the top of the org chart' })),
    orgUnitId: s.optional(s.uuid({ description: 'Default: no org unit' })),
    loginName: s.optional(
      s.string({
        maxLength: LOGIN_NAME_MAX_LENGTH,
        pattern: LOGIN_NAME_PATTERN,
        description: 'Local part of the address; default: derived from the name',
      }),
    ),
    password: s.optional(
      s.string({
        trim: false,
        minLength: PASSWORD_MIN_LENGTH,
        maxLength: PASSWORD_MAX_LENGTH,
        sensitive: true,
        description: 'Required for humans; agents have no password',
      }),
    ),
    roleTemplate: s.optional(
      s.string({
        oneOf: ROLE_TEMPLATE_CODES,
        description:
          'Start role by its template code; the actor gets this role (linked, scoped to its ' +
          'org unit where the role says so). Default: the role "Ohne Rolle".',
      }),
    ),
    // Task_33: any role of the company instead of a template code (not the CEO role).
    roleId: s.optional(
      s.uuid({ description: 'The role of the new actor; wins over roleTemplate' }),
    ),
  },
  {
    // A human logs in with a password, an agent never does (Task_05).
    rules(value) {
      const human = (value.kind ?? 'human') === 'human';
      if (human && value.password === undefined) return { password: 'required' };
      if (!human && value.password !== undefined) return { password: 'not_selectable' };
      return {};
    },
  },
);
export type CreateActorInput = Infer<typeof createActorInputSchema>;

/** Input of the action `actor.move` (POST /api/actors/:id/move). */
export const moveActorInputSchema = s.object({
  actorId: s.uuid(),
  supervisorId: s.optional(s.uuid({ description: 'New supervisor; default: unchanged' })),
  orgUnitId: s.optional(s.uuid({ description: 'New org unit; missing means no org unit' })),
});
export type MoveActorInput = Infer<typeof moveActorInputSchema>;

/** Input of the action `actor.deactivate` (POST /api/actors/:id/deactivate). */
export const deactivateActorInputSchema = s.object({ actorId: s.uuid() });
export type DeactivateActorInput = Infer<typeof deactivateActorInputSchema>;

/** Input of the action `org_unit.create` (POST /api/org-units). */
export const createOrgUnitInputSchema = s.object({
  name: s.string({ maxLength: ORG_UNIT_NAME_MAX_LENGTH }),
  parentId: s.optional(
    s.uuid({ description: 'Parent org unit; default: directly below the company' }),
  ),
});
export type CreateOrgUnitInput = Infer<typeof createOrgUnitInputSchema>;
