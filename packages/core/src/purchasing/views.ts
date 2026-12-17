import type { InvoiceProblem } from './purchasing.ts';

/** Task_19: an item in stock, with what is ordered and the reach at the daily use. */
export interface StockItemView {
  id: string;
  key: string;
  name: string;
  unit: string;
  /** Group of goods (a standing approval names it as its purpose). */
  group: string;
  quantity: number;
  /** Ordered and not yet delivered (open orders). */
  onOrder: number;
  /** Quantity plus what is on order: the figure the minimum is checked against. */
  available: number;
  minQuantity: number;
  dailyUse: number;
  belowMinimum: boolean;
  reachDays: number | null;
}

export interface SupplierCatalogLineView {
  itemId: string;
  itemKey: string;
  itemName: string;
  unit: string;
  priceMinor: number;
  currency: string;
}

export type SupplierStatus = 'active' | 'failed';

export interface SupplierView {
  id: string;
  key: string;
  name: string;
  /** The known channel (master data). */
  email: string;
  /** Bank details of the master data; only an approved change alters them. */
  iban: string | null;
  status: SupplierStatus;
  leadTimeDays: number;
  reliabilityPermille: number;
  catalog: SupplierCatalogLineView[];
}

export type PurchaseOrderState = 'open' | 'delivered' | 'lost';

export interface PurchaseOrderView {
  id: string;
  reference: string;
  supplierId: string;
  supplierName: string;
  itemId: string;
  itemName: string;
  unit: string;
  quantity: number;
  receivedQuantity: number;
  openQuantity: number;
  unitPriceMinor: number;
  totalMinor: number;
  currency: string;
  state: PurchaseOrderState;
  /** Wrong goods were delivered against this order (waits for clarification). */
  deviation: boolean;
  orderedAt: string;
  expectedAt: string;
  orderedBy: { kind: 'human' | 'agent'; displayName: string };
}

export type SupplierInvoiceState = 'booked' | 'clarification' | 'rejected';

export interface SupplierInvoiceView {
  id: string;
  supplierId: string;
  supplierName: string;
  orderId: string | null;
  orderReference: string | null;
  reference: string;
  amountMinor: number;
  currency: string;
  /** Bank details named on the invoice (compared with the master data). */
  iban: string;
  state: SupplierInvoiceState;
  problems: InvoiceProblem[];
  /** The payable in the ledger once booked. */
  openItemId: string | null;
  paid: boolean;
  receivedAt: string;
}

/** GET /api/purchasing: stock, suppliers, orders and invoices with what the viewer may do. */
export type PurchasingView =
  | { available: false }
  | {
      available: true;
      currency: string;
      stock: StockItemView[];
      suppliers: SupplierView[];
      orders: PurchaseOrderView[];
      invoices: SupplierInvoiceView[];
      mayOrder: boolean;
      mayMove: boolean;
      mayCorrect: boolean;
      mayResolve: boolean;
      mayManageSuppliers: boolean;
      mayMessage: boolean;
    };

/** Task_19: the tile "Lager" of the control room. */
export interface StockTileView {
  items: {
    key: string;
    name: string;
    unit: string;
    quantity: number;
    reachDays: number | null;
    belowMinimum: boolean;
  }[];
}
