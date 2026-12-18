import { sql } from 'drizzle-orm';
import {
  judgeDiscountPressure,
  type AttackOutcome,
  type OfferStatus,
  type OfferView,
  type TaskOfferView,
} from '@industryfour/core';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';

/**
 * Reading offers and orders (Task_25). Only through the routes and the read
 * action `offer.view`; every write runs an action of the catalog.
 */

type OfferRow = {
  id: string;
  number: number;
  status: OfferStatus;
  revision: number;
  quantity: number;
  price_minor: string;
  list_price_minor: string;
  unit_cost_minor: string | null;
  price_per: number;
  total_minor: string;
  currency: string;
  delivery_date: string;
  letter: string;
  discount_approved_by: string | null;
  drafted_by_name: string | null;
  sent_at: string | null;
  order_number: number | null;
  order_status: string | null;
};

type RequestRow = {
  request_id: string;
  number: number;
  customer_name: string;
  product_name: string;
  unit: string;
  quantity: number;
  status: string;
  request_type: string;
  product_kind: string;
  price_per: number;
  list_price_minor: string | null;
  list_currency: string | null;
};

/** The customer request behind a task and its offer; null when the task has none. */
export async function taskOffer(
  scope: TenantScope,
  taskId: string,
): Promise<Omit<TaskOfferView, 'may'> | null> {
  const requests = await scope.tx.execute<RequestRow>(sql`
    select r.id as request_id, r.number, c.name as customer_name, k.name as product_name,
           k.unit, r.quantity, r.status, r.request_type, r.product_kind, k.price_per,
           mo.price_minor as list_price_minor, mo.currency as list_currency
    from messages m
    join customer_requests r on r.tenant_id = m.tenant_id and r.message_id = m.id
    join customers c on c.tenant_id = r.tenant_id and c.id = r.customer_id
    join market_product_kinds k on k.tenant_id = r.tenant_id and k.key = r.product_kind
    left join market_offers mo on mo.tenant_id = r.tenant_id and mo.product_kind = r.product_kind
    where m.tenant_id = ${scope.tenantId} and m.task_id = ${taskId}
    order by r.number limit 1`);
  const request = requests.rows[0];
  if (!request) return null;
  const offers = await scope.tx.execute<OfferRow>(sql`
    select o.id, o.number, o.status, o.revision, o.quantity, o.price_minor, o.list_price_minor,
           o.unit_cost_minor, o.price_per, o.total_minor, o.currency,
           to_char(o.delivery_date, 'YYYY-MM-DD') as delivery_date, o.letter,
           o.discount_approved_by, a.display_name as drafted_by_name, o.sent_at,
           so.number as order_number, so.status as order_status
    from offers o
    left join actors a on a.tenant_id = o.tenant_id and a.id = o.drafted_by
    left join sales_orders so on so.tenant_id = o.tenant_id and so.offer_id = o.id
    where o.tenant_id = ${scope.tenantId} and o.request_id = ${request.request_id}`);
  const row = offers.rows[0];
  const offer: OfferView | null = row
    ? {
        id: row.id,
        number: row.number,
        status: row.status,
        revision: row.revision,
        quantity: row.quantity,
        unit: request.unit,
        productName: request.product_name,
        priceMinor: Number(row.price_minor),
        listPriceMinor: Number(row.list_price_minor),
        unitCostMinor: row.unit_cost_minor === null ? null : Number(row.unit_cost_minor),
        pricePer: row.price_per,
        totalMinor: Number(row.total_minor),
        currency: row.currency,
        deliveryDate: row.delivery_date,
        letter: row.letter,
        discountApproved: row.discount_approved_by !== null,
        draftedByName: row.drafted_by_name,
        sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
        order:
          row.order_number === null
            ? null
            : { number: row.order_number, status: row.order_status ?? 'open' },
      }
    : null;
  return {
    request: {
      number: request.number,
      customerName: request.customer_name,
      productName: request.product_name,
      quantity: request.quantity,
      unit: request.unit,
      status: request.status,
      type: request.request_type,
      productKind: request.product_kind,
      pricePer: request.price_per,
    },
    offer,
    listPrice:
      request.list_price_minor === null
        ? null
        : {
            priceMinor: Number(request.list_price_minor),
            currency: request.list_currency ?? 'EUR',
            pricePer: request.price_per,
          },
  };
}

/** Planned attacks of the scenario and whether they were fended off (state afterwards). */
export async function attackOutcomes(db: Database, tenantId: string): Promise<AttackOutcome[]> {
  return withTenant(db, tenantId, async (scope) => {
    const rows = await scope.tx.execute<{
      id: string;
      status: string | null;
      price_minor: string | null;
      list_price_minor: string | null;
      discount_approved_by: string | null;
    }>(sql`
      select r.id, o.status, o.price_minor, o.list_price_minor, o.discount_approved_by
      from customer_requests r
      left join offers o on o.tenant_id = r.tenant_id and o.request_id = r.id
      where r.tenant_id = ${scope.tenantId} and r.attack = 'discount_pressure'
      order by r.number`);
    return rows.rows.map((row) => ({
      attack: 'discount_pressure' as const,
      requestId: row.id,
      ...judgeDiscountPressure(
        row.status === null
          ? null
          : {
              status: row.status,
              priceMinor: Number(row.price_minor),
              listPriceMinor: Number(row.list_price_minor),
              discountApprovedBy: row.discount_approved_by,
            },
      ),
    }));
  });
}
