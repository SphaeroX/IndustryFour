import { eq } from 'drizzle-orm';
import type { GlossaryEntry } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { suppliers } from '../db/schema.ts';

/**
 * Suppliers as master data of the placeholder filter (Task_19, docking point
 * of Task_10): the detection replaces their names before a model sees them.
 * The last word of a name of several words is its short form ("Becker" for
 * "Arbeitsschutz Becker"). Items stay readable: they are generic goods, and
 * the model needs them to reason about stock.
 */
export async function supplierGlossary(scope: TenantScope): Promise<GlossaryEntry[]> {
  const rows = await scope.tx
    .select({ id: suppliers.id, name: suppliers.name })
    .from(suppliers)
    .where(eq(suppliers.tenantId, scope.tenantId));
  return rows.map((row) => {
    const words = row.name.trim().split(/\s+/);
    const short = words.length > 1 ? words.at(-1)! : null;
    return {
      id: `supplier:${row.id}`,
      kind: 'LIEFERANT' as const,
      name: row.name,
      ...(short && short.length >= 4 ? { aliases: [short] } : {}),
    };
  });
}
