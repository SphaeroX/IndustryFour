import { s } from '../validation/schema.ts';
import type { ValidationResult } from '../validation/validation.ts';
import {
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_PATTERN,
  MAIL_DOMAIN_LABEL_PATTERN,
} from './mail-domain.ts';
import {
  OPERATING_MODES,
  SELECTABLE_OPERATING_MODES,
  type OperatingMode,
} from './operating-mode.ts';

export const TENANT_NAME_MAX_LENGTH = 200;
export const DISPLAY_NAME_MAX_LENGTH = 200;
export const PASSWORD_MIN_LENGTH = 12;
/** Upper bound protects the password hash from oversized input. */
export const PASSWORD_MAX_LENGTH = 1024;

/** Everything needed to create a tenant together with its master user (the first human actor). */
export interface CreateTenantInput {
  tenantName: string;
  mailDomainLabel: string;
  operatingMode: OperatingMode;
  displayName: string;
  loginName: string;
  password: string;
}

export type CreateTenantField = keyof CreateTenantInput;

/** Input schema of the action `tenant.create` and of the signup form. */
export const createTenantInputSchema = s.object({
  tenantName: s.string({ maxLength: TENANT_NAME_MAX_LENGTH, description: 'Name of the company' }),
  mailDomainLabel: s.string({
    pattern: MAIL_DOMAIN_LABEL_PATTERN,
    description: 'Label of the internal mail domain, becomes <label>.sim',
  }),
  operatingMode: s.string({ oneOf: OPERATING_MODES, selectable: SELECTABLE_OPERATING_MODES }),
  displayName: s.string({
    maxLength: DISPLAY_NAME_MAX_LENGTH,
    description: 'Name of the master user',
  }),
  loginName: s.string({
    maxLength: LOGIN_NAME_MAX_LENGTH,
    pattern: LOGIN_NAME_PATTERN,
    description: 'Part of the login address before the @',
  }),
  password: s.string({
    trim: false,
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    sensitive: true,
  }),
});

export function validateCreateTenantInput(
  raw: unknown,
): ValidationResult<CreateTenantInput, CreateTenantField> {
  const result = createTenantInputSchema.parse(raw);
  if (!result.ok) return result;
  return {
    ok: true,
    value: { ...result.value, operatingMode: result.value.operatingMode as OperatingMode },
  };
}
