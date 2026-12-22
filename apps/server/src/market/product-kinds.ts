import { asc, desc, eq } from 'drizzle-orm';
import type { TenantScope } from '../db/database.ts';
import { marketProductKinds } from '../db/schema.ts';

/**
 * The product kinds a form offers. The launched ones come first, because the
 * forms choose the first one; without an order the database would decide.
 */
export function productKindChoices(scope: TenantScope): Promise<{ key: string; name: string }[]> {
  return scope.tx
    .select({ key: marketProductKinds.key, name: marketProductKinds.name })
    .from(marketProductKinds)
    .where(eq(marketProductKinds.tenantId, scope.tenantId))
    .orderBy(desc(marketProductKinds.launched), asc(marketProductKinds.key));
}
