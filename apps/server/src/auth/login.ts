import { sql } from 'drizzle-orm';
import type { Clock, LoginInput } from '@industryfour/core';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';
import { appendEvent } from '../events/event-store.ts';
import { verifyAgainstDummy, verifyPassword } from './password.ts';
import { createSession, deleteSession, type SessionIdentity } from './sessions.ts';

export interface LoginSuccess {
  tenantId: string;
  actorId: string;
  token: string;
}

/**
 * Returns null for unknown address and wrong password alike. Login is not an
 * action (it changes no business data) but leaves an event: `actor.logged_in`,
 * or `actor.login_failed` with the system as originator when the address is
 * known. An unknown address belongs to no tenant and leaves no event. Neither
 * event contains the password or anything of the session.
 */
export async function login(
  db: Database,
  clock: Clock,
  input: LoginInput,
): Promise<LoginSuccess | null> {
  const result = await db.execute<{ tenant_id: string; actor_id: string; password_hash: string }>(
    sql`select tenant_id, actor_id, password_hash from auth_find_login(${input.email})`,
  );
  const account = result.rows[0];
  if (!account) return verifyAgainstDummy(input.password).then(() => null);
  const subject = { type: 'actor', id: account.actor_id };

  if (!(await verifyPassword(account.password_hash, input.password))) {
    await withTenant(db, account.tenant_id, (scope) =>
      appendEvent(scope, clock, {
        name: 'actor.login_failed',
        actor: { kind: 'system' },
        subject,
        dataClass: 'internal',
        payload: { reason: 'wrong_password' },
      }),
    );
    return null;
  }

  const token = await withTenant(db, account.tenant_id, async (scope) => {
    const sessionToken = await createSession(scope, clock, account.actor_id);
    await appendEvent(scope, clock, {
      name: 'actor.logged_in',
      actor: { kind: 'human', id: account.actor_id },
      subject,
      dataClass: 'internal',
    });
    return sessionToken;
  });
  return { tenantId: account.tenant_id, actorId: account.actor_id, token };
}

/** Ends the session and records `actor.logged_out`. */
export async function logout(scope: TenantScope, clock: Clock, session: SessionIdentity) {
  await deleteSession(scope, session.sessionId);
  await appendEvent(scope, clock, {
    name: 'actor.logged_out',
    actor: { kind: 'human', id: session.actorId },
    subject: { type: 'actor', id: session.actorId },
    dataClass: 'internal',
  });
}
