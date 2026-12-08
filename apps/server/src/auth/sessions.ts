import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { Database, TenantScope } from '../db/database.ts';
import { sessions } from '../db/schema.ts';

export const SESSION_COOKIE = 'i4_session';
/** Absolute lifetime of a session. After that the user logs in again. */
export const SESSION_LIFETIME_HOURS = 12;

export interface SessionIdentity {
  sessionId: string;
  tenantId: string;
  actorId: string;
}

/** 32 random bytes, base64url: 43 characters. Only its hash is stored. */
function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export async function createSession(scope: TenantScope, actorId: string): Promise<string> {
  const token = newToken();
  await scope.tx.insert(sessions).values({
    id: randomUUID(),
    tenantId: scope.tenantId,
    actorId,
    tokenHash: hashToken(token),
    // Database time, not the clock of this process (the clock interface follows in Task_04).
    expiresAt: sql`now() + make_interval(hours => ${SESSION_LIFETIME_HOURS})`,
  });
  return token;
}

/** Looks up a valid session before the tenant is known (security definer function). */
export async function findSession(db: Database, token: string): Promise<SessionIdentity | null> {
  const result = await db.execute<{ session_id: string; tenant_id: string; actor_id: string }>(
    sql`select session_id, tenant_id, actor_id from auth_find_session(${hashToken(token)})`,
  );
  const row = result.rows[0];
  return row ? { sessionId: row.session_id, tenantId: row.tenant_id, actorId: row.actor_id } : null;
}

export async function deleteSession(scope: TenantScope, sessionId: string): Promise<void> {
  await scope.tx
    .delete(sessions)
    .where(and(eq(sessions.tenantId, scope.tenantId), eq(sessions.id, sessionId)));
}
