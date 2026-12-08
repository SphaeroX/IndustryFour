import { readString, type FieldErrors, type ValidationResult } from '../validation/validation.ts';
import { PASSWORD_MAX_LENGTH } from '../tenants/create-tenant-input.ts';

/** Longest possible e-mail address (RFC 5321 path limit is 256; 320 is the common upper bound). */
export const EMAIL_MAX_LENGTH = 320;

export interface LoginInput {
  email: string;
  password: string;
}

export type LoginField = keyof LoginInput;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Checks only presence and length. Whether the address exists is never revealed:
 * unknown address and wrong password get the same answer.
 */
export function validateLoginInput(raw: unknown): ValidationResult<LoginInput, LoginField> {
  const errors: FieldErrors<LoginField> = {};
  const email = normalizeEmail(readString(raw, 'email') ?? '');
  if (email === '') errors.email = 'required';
  else if (email.length > EMAIL_MAX_LENGTH) errors.email = 'too_long';

  const password = readString(raw, 'password') ?? '';
  if (password === '') errors.password = 'required';
  else if (password.length > PASSWORD_MAX_LENGTH) errors.password = 'too_long';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { email, password } };
}
