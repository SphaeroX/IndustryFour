import { readString, type FieldErrors, type ValidationResult } from '../validation/validation.ts';
import {
  LOGIN_NAME_MAX_LENGTH,
  LOGIN_NAME_PATTERN,
  MAIL_DOMAIN_LABEL_PATTERN,
} from './mail-domain.ts';
import {
  isOperatingMode,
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

export function validateCreateTenantInput(
  raw: unknown,
): ValidationResult<CreateTenantInput, CreateTenantField> {
  const errors: FieldErrors<CreateTenantField> = {};

  const tenantName = readString(raw, 'tenantName')?.trim() ?? '';
  if (tenantName === '') errors.tenantName = 'required';
  else if (tenantName.length > TENANT_NAME_MAX_LENGTH) errors.tenantName = 'too_long';

  const mailDomainLabel = readString(raw, 'mailDomainLabel')?.trim() ?? '';
  if (mailDomainLabel === '') errors.mailDomainLabel = 'required';
  else if (!MAIL_DOMAIN_LABEL_PATTERN.test(mailDomainLabel))
    errors.mailDomainLabel = 'invalid_format';

  const operatingMode = readString(raw, 'operatingMode')?.trim() ?? '';
  if (operatingMode === '') errors.operatingMode = 'required';
  else if (!isOperatingMode(operatingMode)) errors.operatingMode = 'invalid_format';
  else if (!SELECTABLE_OPERATING_MODES.includes(operatingMode))
    errors.operatingMode = 'not_selectable';

  const displayName = readString(raw, 'displayName')?.trim() ?? '';
  if (displayName === '') errors.displayName = 'required';
  else if (displayName.length > DISPLAY_NAME_MAX_LENGTH) errors.displayName = 'too_long';

  const loginName = readString(raw, 'loginName')?.trim() ?? '';
  if (loginName === '') errors.loginName = 'required';
  else if (loginName.length > LOGIN_NAME_MAX_LENGTH) errors.loginName = 'too_long';
  else if (!LOGIN_NAME_PATTERN.test(loginName)) errors.loginName = 'invalid_format';

  const password = readString(raw, 'password') ?? '';
  if (password === '') errors.password = 'required';
  else if (password.length < PASSWORD_MIN_LENGTH) errors.password = 'too_short';
  else if (password.length > PASSWORD_MAX_LENGTH) errors.password = 'too_long';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      tenantName,
      mailDomainLabel,
      operatingMode: operatingMode as OperatingMode,
      displayName,
      loginName,
      password,
    },
  };
}
