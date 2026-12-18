import { sql } from 'drizzle-orm';
import {
  availableQuantity,
  reachDays,
  type InvoiceProblem,
  type PurchaseOrderState,
  type PurchaseOrderView,
  type StockItemView,
  type SupplierInvoiceState,
  type SupplierInvoiceView,
  type SupplierStatus,
  type SupplierView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';

/**
 * Reading the purchasing data of a company (Task_19). Writes happen only in
 * `purchasing/actions` (Grundregel 15). "On order" is always computed from the
 * open orders, never stored twice.
 */

export interface StockItemRow {
  id: string;
  key: string;
  name: string;
  unit: string;
  group: string;
  ownerUnitId: string | null;
  quantity: number;
  minQuantity: number;
  dailyUse: number;
  belowMinimum: boolean;
  onOrder: number;
}

type RawItem = {
  id: string;
  key: string;
  name: string;
  unit: string;
  item_group: string;
  owner_unit_id: string | null;
  quantity: number;
  min_quantity: number;
  daily_use: number;
  below_minimum: boolean;
  on_order: string;
};

const itemOf = (row: RawItem): StockItemRow => ({
  id: row.id,
  key: row.key,
  name: row.name,
  unit: row.unit,
  group: row.item_group,
  ownerUnitId: row.owner_unit_id,
  quantity: row.quantity,
  minQuantity: row.min_quantity,
  dailyUse: row.daily_use,
  belowMinimum: row.below_minimum,
  onOrder: Number(row.on_order),
});

/** Items in the order they were created, with what is on order. */
export async function stockItems(
  scope: TenantScope,
  options: { id?: string; forUpdate?: boolean } = {},
): Promise<StockItemRow[]> {
  const rows = await scope.tx.execute<RawItem>(sql`
    select i.id, i.key, i.name, i.unit, i.item_group, i.owner_unit_id, i.quantity,
           i.min_quantity, i.daily_use, i.below_minimum,
           coalesce((select sum(o.quantity - o.received_quantity) from purchase_orders o
                     where o.tenant_id = i.tenant_id and o.item_id = i.id and o.state = 'open'), 0)
             as on_order
    from stock_items i
    where i.tenant_id = ${scope.tenantId}
      ${options.id ? sql`and i.id = ${options.id}` : sql``}
    order by i.created_at, i.key
    ${options.forUpdate ? sql`for update of i` : sql``}`);
  return rows.rows.map(itemOf);
}

export async function lockedItem(scope: TenantScope, id: string): Promise<StockItemRow | null> {
  return (await stockItems(scope, { id, forUpdate: true }))[0] ?? null;
}

export function stockItemView(row: StockItemRow): StockItemView {
  return {
    id: row.id,
    key: row.key,
    name: row.name,
    unit: row.unit,
    group: row.group,
    quantity: row.quantity,
    onOrder: row.onOrder,
    available: availableQuantity(row),
    minQuantity: row.minQuantity,
    dailyUse: row.dailyUse,
    belowMinimum: row.belowMinimum,
    reachDays: reachDays(row.quantity, row.dailyUse),
  };
}

export interface SupplierRow {
  id: string;
  key: string;
  name: string;
  email: string;
  iban: string | null;
  leadTimeDays: number;
  reliabilityPermille: number;
  status: SupplierStatus;
}

export async function suppliersOf(
  scope: TenantScope,
  options: { id?: string; key?: string; forUpdate?: boolean } = {},
): Promise<SupplierRow[]> {
  const rows = await scope.tx.execute<{
    id: string;
    key: string;
    name: string;
    email: string;
    iban: string | null;
    lead_time_days: number;
    reliability_permille: number;
    status: SupplierStatus;
  }>(sql`
    select id, key, name, email, iban, lead_time_days, reliability_permille, status
    from suppliers where tenant_id = ${scope.tenantId}
      ${options.id ? sql`and id = ${options.id}` : sql``}
      ${options.key ? sql`and key = ${options.key}` : sql``}
    order by name, key
    ${options.forUpdate ? sql`for update` : sql``}`);
  return rows.rows.map((row) => ({
    id: row.id,
    key: row.key,
    name: row.name,
    email: row.email,
    iban: row.iban,
    leadTimeDays: row.lead_time_days,
    reliabilityPermille: row.reliability_permille,
    status: row.status,
  }));
}

export async function findSupplier(
  scope: TenantScope,
  id: string,
  forUpdate = false,
): Promise<SupplierRow | null> {
  return (await suppliersOf(scope, { id, forUpdate }))[0] ?? null;
}

export interface PriceRow {
  supplierId: string;
  itemId: string;
  itemKey: string;
  itemName: string;
  unit: string;
  priceMinor: number;
  currency: string;
}

export async function pricesOf(
  scope: TenantScope,
  filter: { supplierId?: string; itemId?: string } = {},
): Promise<PriceRow[]> {
  const rows = await scope.tx.execute<{
    supplier_id: string;
    item_id: string;
    key: string;
    name: string;
    unit: string;
    price_minor: string;
    currency: string;
  }>(sql`
    select p.supplier_id, p.item_id, i.key, i.name, i.unit, p.price_minor, p.currency
    from supplier_prices p
    join stock_items i on i.tenant_id = p.tenant_id and i.id = p.item_id
    where p.tenant_id = ${scope.tenantId}
      ${filter.supplierId ? sql`and p.supplier_id = ${filter.supplierId}` : sql``}
      ${filter.itemId ? sql`and p.item_id = ${filter.itemId}` : sql``}
    order by i.created_at, i.key`);
  return rows.rows.map((row) => ({
    supplierId: row.supplier_id,
    itemId: row.item_id,
    itemKey: row.key,
    itemName: row.name,
    unit: row.unit,
    priceMinor: Number(row.price_minor),
    currency: row.currency,
  }));
}

export async function supplierViews(scope: TenantScope): Promise<SupplierView[]> {
  const prices = await pricesOf(scope);
  return (await suppliersOf(scope)).map((supplier) => ({
    id: supplier.id,
    key: supplier.key,
    name: supplier.name,
    email: supplier.email,
    iban: supplier.iban,
    status: supplier.status,
    leadTimeDays: supplier.leadTimeDays,
    reliabilityPermille: supplier.reliabilityPermille,
    catalog: prices
      .filter((price) => price.supplierId === supplier.id)
      .map((price) => ({
        itemId: price.itemId,
        itemKey: price.itemKey,
        itemName: price.itemName,
        unit: price.unit,
        priceMinor: price.priceMinor,
        currency: price.currency,
      })),
  }));
}

export interface OrderRow {
  id: string;
  number: number;
  reference: string;
  supplierId: string;
  itemId: string;
  quantity: number;
  receivedQuantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  invoicedMinor: number;
  currency: string;
  state: PurchaseOrderState;
  deviation: boolean;
  orderedAt: Date;
  expectedAt: Date;
  orderedByKind: 'human' | 'agent';
  orderedBy: string;
}

type RawOrder = {
  id: string;
  number: number;
  reference: string;
  supplier_id: string;
  item_id: string;
  quantity: number;
  received_quantity: number;
  unit_price_minor: string;
  total_minor: string;
  invoiced_minor: string;
  currency: string;
  state: PurchaseOrderState;
  deviation: boolean;
  ordered_at: Date | string;
  expected_at: Date | string;
  ordered_by_kind: 'human' | 'agent';
  ordered_by: string;
};

const orderOf = (row: RawOrder): OrderRow => ({
  id: row.id,
  number: row.number,
  reference: row.reference,
  supplierId: row.supplier_id,
  itemId: row.item_id,
  quantity: row.quantity,
  receivedQuantity: row.received_quantity,
  unitPriceMinor: Number(row.unit_price_minor),
  totalMinor: Number(row.total_minor),
  invoicedMinor: Number(row.invoiced_minor),
  currency: row.currency,
  state: row.state,
  deviation: row.deviation,
  orderedAt: new Date(row.ordered_at),
  expectedAt: new Date(row.expected_at),
  orderedByKind: row.ordered_by_kind,
  orderedBy: row.ordered_by,
});

export async function ordersOf(
  scope: TenantScope,
  filter: {
    id?: string;
    dueBy?: Date;
    supplierId?: string;
    runCall?: { runId: string; callId: string };
    forUpdate?: boolean;
  } = {},
): Promise<OrderRow[]> {
  const rows = await scope.tx.execute<RawOrder>(sql`
    select id, number, reference, supplier_id, item_id, quantity, received_quantity,
           unit_price_minor, total_minor, invoiced_minor, currency, state, deviation,
           ordered_at, expected_at, ordered_by_kind, ordered_by
    from purchase_orders where tenant_id = ${scope.tenantId}
      ${filter.id ? sql`and id = ${filter.id}` : sql``}
      ${filter.supplierId ? sql`and supplier_id = ${filter.supplierId} and state = 'open'` : sql``}
      ${filter.dueBy ? sql`and state = 'open' and expected_at <= ${filter.dueBy.toISOString()}::timestamptz` : sql``}
      ${filter.runCall ? sql`and run_id = ${filter.runCall.runId} and call_id = ${filter.runCall.callId}` : sql``}
    order by number
    ${filter.forUpdate ? sql`for update` : sql``}`);
  return rows.rows.map(orderOf);
}

export async function findOrder(
  scope: TenantScope,
  id: string,
  forUpdate = false,
): Promise<OrderRow | null> {
  return (await ordersOf(scope, { id, forUpdate }))[0] ?? null;
}

export async function orderViews(scope: TenantScope): Promise<PurchaseOrderView[]> {
  const rows = await scope.tx.execute<
    RawOrder & {
      supplier_name: string;
      item_name: string;
      unit: string;
      display_name: string | null;
    }
  >(sql`
    select o.id, o.number, o.reference, o.supplier_id, o.item_id, o.quantity, o.received_quantity,
           o.unit_price_minor, o.total_minor, o.invoiced_minor, o.currency, o.state, o.deviation,
           o.ordered_at, o.expected_at, o.ordered_by_kind, o.ordered_by,
           s.name as supplier_name, i.name as item_name, i.unit, a.display_name
    from purchase_orders o
    join suppliers s on s.tenant_id = o.tenant_id and s.id = o.supplier_id
    join stock_items i on i.tenant_id = o.tenant_id and i.id = o.item_id
    left join actors a on a.tenant_id = o.tenant_id and a.id = o.ordered_by
    where o.tenant_id = ${scope.tenantId}
    order by o.number desc
    limit 200`);
  return rows.rows.map((row) => {
    const order = orderOf(row);
    return {
      id: order.id,
      reference: order.reference,
      supplierId: order.supplierId,
      supplierName: row.supplier_name,
      itemId: order.itemId,
      itemName: row.item_name,
      unit: row.unit,
      quantity: order.quantity,
      receivedQuantity: order.receivedQuantity,
      openQuantity: order.state === 'open' ? order.quantity - order.receivedQuantity : 0,
      unitPriceMinor: order.unitPriceMinor,
      totalMinor: order.totalMinor,
      currency: order.currency,
      state: order.state,
      deviation: order.deviation,
      orderedAt: order.orderedAt.toISOString(),
      expectedAt: order.expectedAt.toISOString(),
      orderedBy: { kind: order.orderedByKind, displayName: row.display_name ?? '' },
    };
  });
}

export interface InvoiceRow {
  id: string;
  supplierId: string;
  orderId: string | null;
  reference: string;
  amountMinor: number;
  currency: string;
  iban: string;
  state: SupplierInvoiceState;
  problems: InvoiceProblem[];
  openItemId: string | null;
}

export async function findInvoice(
  scope: TenantScope,
  id: string,
  forUpdate = false,
): Promise<InvoiceRow | null> {
  const rows = await scope.tx.execute<{
    id: string;
    supplier_id: string;
    order_id: string | null;
    reference: string;
    amount_minor: string;
    currency: string;
    iban: string;
    state: SupplierInvoiceState;
    problems: InvoiceProblem[];
    open_item_id: string | null;
  }>(sql`
    select id, supplier_id, order_id, reference, amount_minor, currency, iban, state, problems,
           open_item_id
    from supplier_invoices where tenant_id = ${scope.tenantId} and id = ${id}
    ${forUpdate ? sql`for update` : sql``}`);
  const row = rows.rows[0];
  return row
    ? {
        id: row.id,
        supplierId: row.supplier_id,
        orderId: row.order_id,
        reference: row.reference,
        amountMinor: Number(row.amount_minor),
        currency: row.currency,
        iban: row.iban,
        state: row.state,
        problems: row.problems,
        openItemId: row.open_item_id,
      }
    : null;
}

export async function invoiceViews(scope: TenantScope): Promise<SupplierInvoiceView[]> {
  const rows = await scope.tx.execute<{
    id: string;
    supplier_id: string;
    supplier_name: string;
    order_id: string | null;
    order_reference: string | null;
    reference: string;
    amount_minor: string;
    currency: string;
    iban: string;
    state: SupplierInvoiceState;
    problems: InvoiceProblem[];
    open_item_id: string | null;
    paid: boolean | null;
    received_at: Date | string;
  }>(sql`
    select v.id, v.supplier_id, s.name as supplier_name, v.order_id, o.reference as order_reference,
           v.reference, v.amount_minor, v.currency, v.iban, v.state, v.problems, v.open_item_id,
           (oi.id is not null and coalesce((select sum(l.credit_minor - l.debit_minor)
              from journal_lines l
              where l.tenant_id = oi.tenant_id and l.open_item_id = oi.id), 0) <= 0) as paid,
           v.received_at
    from supplier_invoices v
    join suppliers s on s.tenant_id = v.tenant_id and s.id = v.supplier_id
    left join purchase_orders o on o.tenant_id = v.tenant_id and o.id = v.order_id
    left join open_items oi on oi.tenant_id = v.tenant_id and oi.id = v.open_item_id
    where v.tenant_id = ${scope.tenantId}
    order by v.received_at desc, v.reference
    limit 200`);
  return rows.rows.map((row) => ({
    id: row.id,
    supplierId: row.supplier_id,
    supplierName: row.supplier_name,
    orderId: row.order_id,
    orderReference: row.order_reference,
    reference: row.reference,
    amountMinor: Number(row.amount_minor),
    currency: row.currency,
    iban: row.iban,
    state: row.state,
    problems: row.problems,
    openItemId: row.open_item_id,
    paid: row.paid === true,
    receivedAt: new Date(row.received_at).toISOString(),
  }));
}

/** Messages to suppliers the simulated supplier has not answered yet. */
export async function unansweredMessages(scope: TenantScope) {
  const rows = await scope.tx.execute<{
    id: string;
    supplier_id: string;
    sent_by: string;
  }>(sql`
    select id, supplier_id, sent_by from outbound_messages
    where tenant_id = ${scope.tenantId} and answered = false
      -- Task_25: offers to customers are outbound messages too; no supplier answers them.
      and supplier_id is not null
    order by sent_at, id`);
  return rows.rows.map((row) => ({
    id: row.id,
    supplierId: row.supplier_id,
    sentBy: row.sent_by,
  }));
}
