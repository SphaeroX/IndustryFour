import { sql } from 'drizzle-orm';
import type { LoginInput } from '@industryfour/core';
import { withTenant, type Database } from '../db/database.ts';
import { verifyAgainstDummy, verifyPassword } from './password.ts';
import { createSession } from './sessions.ts';

export interface LoginSuccess {
  tenantId: string;
  actorId: string;
  token: string;
}

/** Returns null for unknown address and wrong password alike. */
export async function login(db: Database, input: LoginInput): Promise<LoginSuccess | null> {
  const result = await db.execute<{ tenant_id: string; actor_id: string; password_hash: string }>(
    sql`select tenant_id, actor_id, password_hash from auth_find_login(${input.email})`,
  );
  const account = result.rows[0];
  if (!account) return verifyAgainstDummy(input.password).then(() => null);
  if (!(await verifyPassword(account.password_hash, input.password))) return null;

  const token = await withTenant(db, account.tenant_id, (scope) =>
    createSession(scope, account.actor_id),
  );
  return { tenantId: account.tenant_id, actorId: account.actor_id, token };
}
