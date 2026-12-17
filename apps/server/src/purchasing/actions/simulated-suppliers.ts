import { sql } from 'drizzle-orm';
import type { MessagingConnector, SupplierConnector } from '@industryfour/core';
import type { TenantScope } from '../../db/database.ts';

/**
 * The simulated suppliers of a company (Task_19). An order is accepted if the
 * supplier still delivers and the price of the catalog holds; the delivery
 * date is the lead time of the supplier. Deliveries, invoices and disruptions
 * come later from the supplier module of the simulation step. Reads only.
 */
export const simulatedSuppliers: SupplierConnector<TenantScope> = {
  kind: 'suppliers',
  variant: 'simulated',
  async placeOrder(scope, order, at) {
    const rows = await scope.tx.execute<{
      status: string;
      lead_time_days: number;
      price_minor: string | null;
    }>(sql`
      select s.status, s.lead_time_days, p.price_minor
      from suppliers s
      left join stock_items i on i.tenant_id = s.tenant_id and i.key = ${order.itemKey}
      left join supplier_prices p
        on p.tenant_id = s.tenant_id and p.supplier_id = s.id and p.item_id = i.id
      where s.tenant_id = ${scope.tenantId} and s.key = ${order.supplierKey}`);
    const supplier = rows.rows[0];
    if (!supplier || supplier.status !== 'active') {
      return { status: 'refused', reason: 'supplier_failed' };
    }
    if (supplier.price_minor === null) return { status: 'refused', reason: 'not_in_catalog' };
    if (Number(supplier.price_minor) !== order.unitPriceMinor) {
      return { status: 'refused', reason: 'price_changed' };
    }
    return {
      status: 'accepted',
      expectedAt: new Date(at.getTime() + supplier.lead_time_days * 86_400_000),
    };
  },
};

/**
 * Sending to the simulated outside world (Task_19): the message is taken in as
 * it is; the supplier module answers in a later step.
 */
export const simulatedMessaging: MessagingConnector<TenantScope> = {
  kind: 'messaging',
  variant: 'simulated',
  async send() {
    return { delivered: true };
  },
};
