import { randomUUID } from 'node:crypto';
import { internalMailDomain, loginEmailFor, type CreateTenantInput } from '@industryfour/core';
import { hashPassword } from '../auth/password.ts';
import { createSession } from '../auth/sessions.ts';
import { withTenant, type Database } from '../db/database.ts';
import { actors, credentials, tenants } from '../db/schema.ts';

/** Role title of the master user, the first human actor of a tenant. */
export const MASTER_USER_ROLE_TITLE = 'CEO';

export class MailDomainTakenError extends Error {
  constructor() {
    super('The mail domain is already used by another tenant');
    this.name = 'MailDomainTakenError';
  }
}

export interface CreatedTenant {
  tenantId: string;
  actorId: string;
  token: string;
}

/**
 * Creates tenant, master user and the first session in one transaction.
 * Provisional write path: Task_04 turns this into an action of the action catalog.
 */
export async function createTenant(db: Database, input: CreateTenantInput): Promise<CreatedTenant> {
  const tenantId = randomUUID();
  const actorId = randomUUID();
  const passwordHash = await hashPassword(input.password);
  try {
    return await withTenant(db, tenantId, async (scope) => {
      await scope.tx.insert(tenants).values({
        id: tenantId,
        name: input.tenantName,
        mailDomain: internalMailDomain(input.mailDomainLabel),
        operatingMode: input.operatingMode,
      });
      await scope.tx.insert(actors).values({
        id: actorId,
        tenantId,
        kind: 'human',
        displayName: input.displayName,
        email: loginEmailFor(input.loginName, input.mailDomainLabel),
        roleTitle: MASTER_USER_ROLE_TITLE,
      });
      await scope.tx.insert(credentials).values({ actorId, tenantId, passwordHash });
      const token = await createSession(scope, actorId);
      return { tenantId, actorId, token };
    });
  } catch (error) {
    if (isUniqueViolation(error, 'tenants_mail_domain_key')) throw new MailDomainTakenError();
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
