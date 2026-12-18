import { eq } from 'drizzle-orm';
import type { GlossaryEntry } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { customers } from '../db/schema.ts';

/**
 * Customers as master data of the placeholder filter (Task_20, docking point
 * of Task_10): the detection replaces their names before a model sees them,
 * also in the wording of a customer mail the simulation has written. Only the
 * full name: a part of a customer name is often a common word ("Anlagen",
 * "Werkstatt") that must stay readable.
 */
export async function customerGlossary(scope: TenantScope): Promise<GlossaryEntry[]> {
  const rows = await scope.tx
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .where(eq(customers.tenantId, scope.tenantId));
  return rows.map((row) => ({ id: `customer:${row.id}`, kind: 'KUNDE' as const, name: row.name }));
}
