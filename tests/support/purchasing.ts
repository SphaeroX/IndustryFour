import { sql } from 'drizzle-orm';
import { expect } from 'vitest';
import { withTenant, type Database } from '../../apps/server/src/db/database.ts';

/**
 * Task_19: what holds for the stock after every run: the quantity of each item
 * equals the sum of its movements and the last movement's quantity after it,
 * no movement left the stock below zero, an order never received more than it
 * ordered, and every booked supplier invoice has its payable. Call it at the
 * end of every purchasing test, next to `expectBooksBalanced`.
 */
export async function expectStockConsistent(db: Database, tenantId: string): Promise<void> {
  const problems = await withTenant(db, tenantId, async (scope) => {
    const rows = await scope.tx.execute<{ problem: string; ref: string }>(sql`
      select 'sum_of_movements' as problem, i.key as ref from stock_items i
      where i.tenant_id = ${tenantId}
        and i.quantity <> coalesce((select sum(m.quantity) from stock_movements m
                                    where m.tenant_id = i.tenant_id and m.item_id = i.id), 0)
      union all
      select 'last_movement', i.key from stock_items i
      where i.tenant_id = ${tenantId}
        and exists (select 1 from stock_movements m where m.tenant_id = i.tenant_id and m.item_id = i.id)
        and i.quantity <> (select m.quantity_after from stock_movements m
                           where m.tenant_id = i.tenant_id and m.item_id = i.id
                           order by m.seq desc limit 1)
      union all
      select 'negative_stock', m.id::text from stock_movements m
      where m.tenant_id = ${tenantId} and m.quantity_after < 0
      union all
      select 'over_received', o.reference from purchase_orders o
      where o.tenant_id = ${tenantId} and o.received_quantity > o.quantity
      union all
      select 'booked_without_payable', v.reference from supplier_invoices v
      where v.tenant_id = ${tenantId} and v.state = 'booked' and v.open_item_id is null`);
    return rows.rows;
  });
  expect(problems).toEqual([]);
}
