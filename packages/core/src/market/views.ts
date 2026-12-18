/**
 * Task_20: the tile "Auftragsbestand" of the control room: what customers
 * asked for and is still open (pieces of all product kinds), as inquiries and
 * as orders. Offers, orders and turnover: `SalesBookTileView` (Task_26).
 */
export interface OrderBookTileView {
  openPieces: number;
  openInquiries: number;
  openOrders: number;
}

/**
 * Task_26: the rest of the tile "Auftragsbestand": offers that wait for the
 * customer, orders not yet delivered, turnover so far (invoices to customers).
 */
export interface SalesBookTileView {
  openOffers: number;
  openSalesOrders: number;
  revenueMinor: number;
  currency: string;
}
