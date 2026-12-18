import { sql } from 'drizzle-orm';
import { expect } from 'vitest';
import { receivablesReconcile } from '@industryfour/core';
import { withTenant, type Database } from '../../apps/server/src/db/database.ts';

/**
 * Task_26: what holds for the orders after every run: the invoices to customers
 * equal the payments plus the open receivables (checksum), every order has at
 * most one production order, one delivery and one invoice, every delivery its
 * invoice, finished goods equal the sum of their movements and never go below
 * zero. Call it at the end of every sales test, next to `expectBooksBalanced`.
 */
export async function expectOrdersConsistent(db: Database, tenantId: string): Promise<void> {
  const { problems, totals } = await withTenant(db, tenantId, async (scope) => {
    const rows = await scope.tx.execute<{ problem: string; ref: string }>(sql`
      select 'two_production_orders' as problem, sales_order_id::text as ref from production_orders
      where tenant_id = ${tenantId} and sales_order_id is not null
      group by sales_order_id having count(*) > 1
      union all
      select 'two_deliveries', sales_order_id::text from deliveries
      where tenant_id = ${tenantId} group by sales_order_id having count(*) > 1
      union all
      select 'delivered_without_delivery', o.id::text from sales_orders o
      where o.tenant_id = ${tenantId} and o.status <> 'open'
        and not exists (select 1 from deliveries d where d.tenant_id = o.tenant_id
                        and d.sales_order_id = o.id)
      union all
      select 'invoice_amount', d.id::text from deliveries d
      join sales_orders o on o.tenant_id = d.tenant_id and o.id = d.sales_order_id
      join open_items i on i.tenant_id = d.tenant_id and i.id = d.open_item_id
      where d.tenant_id = ${tenantId} and i.amount_minor <> o.total_minor
      union all
      select 'finished_goods_sum', g.product_kind from finished_goods g
      where g.tenant_id = ${tenantId}
        and g.quantity <> coalesce((select sum(m.quantity) from finished_goods_movements m
                                    where m.tenant_id = g.tenant_id
                                      and m.product_kind = g.product_kind), 0)
      union all
      select 'finished_goods_negative', m.id::text from finished_goods_movements m
      where m.tenant_id = ${tenantId} and m.quantity_after < 0`);
    const sums = await scope.tx.execute<{ invoiced: string; paid: string; open: string }>(sql`
      select coalesce(sum(i.amount_minor), 0) as invoiced,
             coalesce((select sum(l.credit_minor) from journal_lines l
                       join journal_entries e on e.tenant_id = l.tenant_id and e.id = l.entry_id
                       where l.tenant_id = ${tenantId} and l.account = '1100'
                         and e.kind = 'payment_in'), 0) as paid,
             coalesce((select sum(l.debit_minor - l.credit_minor) from journal_lines l
                       join open_items o on o.tenant_id = l.tenant_id and o.id = l.open_item_id
                       where l.tenant_id = ${tenantId} and o.side = 'receivable'), 0) as open
      from open_items i
      where i.tenant_id = ${tenantId} and i.side = 'receivable'`);
    return { problems: rows.rows, totals: sums.rows[0]! };
  });
  expect(problems).toEqual([]);
  expect(
    receivablesReconcile({
      invoicedMinor: Number(totals.invoiced),
      paidMinor: Number(totals.paid),
      openMinor: Number(totals.open),
    }),
    JSON.stringify(totals),
  ).toBe(true);
}
