/**
 * Task_20: the tile "Auftragsbestand" of the control room: what customers
 * asked for and is still open (pieces of all product kinds), as inquiries and
 * as orders. Offers and turnover follow with Tasks 22 and 24.
 */
export interface OrderBookTileView {
  openPieces: number;
  openInquiries: number;
  openOrders: number;
}
