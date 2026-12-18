import { randomBytes } from 'node:crypto';

/**
 * Task_28: the password of an account nobody signs in to (the comparison firms
 * of a simulation). Random, long enough for the rules of the signup, never shown.
 */
export function hiddenPassword(): string {
  return `${randomBytes(24).toString('base64url')}-Aa1!`;
}
