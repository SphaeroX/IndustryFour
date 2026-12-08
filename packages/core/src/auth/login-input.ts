import { s } from '../validation/schema.ts';
import type { ValidationResult } from '../validation/validation.ts';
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
export const loginInputSchema = s.object({
  email: s.string({ lowercase: true, maxLength: EMAIL_MAX_LENGTH }),
  password: s.string({ trim: false, maxLength: PASSWORD_MAX_LENGTH, sensitive: true }),
});

export function validateLoginInput(raw: unknown): ValidationResult<LoginInput, LoginField> {
  return loginInputSchema.parse(raw);
}
