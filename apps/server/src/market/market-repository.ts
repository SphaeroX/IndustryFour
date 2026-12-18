import { sql } from 'drizzle-orm';
import type { OrderBookTileView, SalesBookTileView } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';

/** The tile "Auftragsbestand"; null before the market reached the company. */
export async function orderBookTile(scope: TenantScope): Promise<OrderBookTileView | null> {
  const rows = await scope.tx.execute<{
    kinds: number;
    pieces: number;
    inquiries: number;
    orders: number;
  }>(sql`
    select (select count(*) from market_product_kinds where tenant_id = ${scope.tenantId})::int as kinds,
           coalesce(sum(quantity) filter (where request_type <> 'complaint'), 0)::int as pieces,
           count(*) filter (where request_type = 'inquiry')::int as inquiries,
           count(*) filter (where request_type = 'order')::int as orders
    from customer_requests where tenant_id = ${scope.tenantId} and status = 'open'`);
  const row = rows.rows[0];
  if (!row || row.kinds === 0) return null;
  return { openPieces: row.pieces, openInquiries: row.inquiries, openOrders: row.orders };
}

/** Task_26: offers, orders and turnover of the tile "Auftragsbestand"; null without a market. */
export async function salesBookTile(scope: TenantScope): Promise<SalesBookTileView | null> {
  const rows = await scope.tx.execute<{
    currency: string | null;
    offers: number;
    sales_orders: number;
    revenue: string;
  }>(sql`
    select (select model->>'currency' from market_worlds where tenant_id = ${scope.tenantId}) as currency,
           (select count(*) from offers where tenant_id = ${scope.tenantId}
              and status = 'sent')::int as offers,
           (select count(*) from sales_orders where tenant_id = ${scope.tenantId}
              and status = 'open')::int as sales_orders,
           (select coalesce(sum(i.amount_minor), 0) from deliveries d
            join open_items i on i.tenant_id = d.tenant_id and i.id = d.open_item_id
            where d.tenant_id = ${scope.tenantId}) as revenue`);
  const row = rows.rows[0];
  if (!row?.currency) return null;
  return {
    openOffers: row.offers,
    openSalesOrders: row.sales_orders,
    revenueMinor: Number(row.revenue),
    currency: row.currency,
  };
}
