import { sql } from 'drizzle-orm';
import type { OrderBookTileView } from '@industryfour/core';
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
           coalesce(sum(quantity), 0)::int as pieces,
           count(*) filter (where request_type = 'inquiry')::int as inquiries,
           count(*) filter (where request_type = 'order')::int as orders
    from customer_requests where tenant_id = ${scope.tenantId} and status = 'open'`);
  const row = rows.rows[0];
  if (!row || row.kinds === 0) return null;
  return { openPieces: row.pieces, openInquiries: row.inquiries, openOrders: row.orders };
}
