import { randomUUID } from 'node:crypto';
import type { Clock, FieldErrorCode } from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { createSession } from '../auth/sessions.ts';
import { withTenant, type Database } from '../db/database.ts';

export type SignUpOutcome =
  | { status: 'done'; tenantId: string; actorId: string; token: string }
  | { status: 'invalid'; errors: Record<string, FieldErrorCode> }
  | { status: 'denied' | 'approval_required' | 'pending_approval' };

/**
 * Self-service signup: runs the action `tenant.create` for the person signing
 * up, who becomes the master user with the prepared id, and opens the first
 * session, all in one transaction.
 */
export async function signUp(
  db: Database,
  catalog: ActionCatalog,
  clock: Clock,
  input: unknown,
): Promise<SignUpOutcome> {
  const tenantId = randomUUID();
  const founderId = randomUUID();
  try {
    return await withTenant(db, tenantId, async (scope) => {
      const outcome = await catalog.execute(
        scope,
        { actor: { kind: 'human', id: founderId } },
        'tenant.create',
        input,
      );
      if (outcome.status === 'invalid') return outcome;
      if (outcome.status !== 'done') return { status: outcome.status };
      const token = await createSession(scope, clock, founderId);
      return { status: 'done', tenantId, actorId: founderId, token };
    });
  } catch (error) {
    if (isUniqueViolation(error, 'tenants_mail_domain_key')) {
      return { status: 'invalid', errors: { mailDomainLabel: 'taken' } };
    }
    throw error;
  }
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  // drizzle wraps the driver error; the PostgreSQL error is in `cause`.
  for (let current: unknown = error; current; current = (current as { cause?: unknown }).cause) {
    const pgError = current as { code?: string; constraint?: string };
    if (pgError.code === '23505' && pgError.constraint === constraint) return true;
  }
  return false;
}
