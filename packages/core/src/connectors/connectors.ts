import type { MarketResearchReport } from '../market/market.ts';
import type { OperatingMode } from '../tenants/operating-mode.ts';

/**
 * Connections of a company to the outside world (Task_17, Konzept section 4).
 * Each one has a simulated variant (built in Tasks 18 to 21) and, in a later
 * stage, a real one. Which variant a company gets is decided by its operating
 * mode alone (`ConnectorRegistry`, apps/server/src/connectors): a simulated
 * company never gets a real variant, and there is no setting to change that.
 */
export const CONNECTOR_KINDS = ['bank', 'messaging', 'suppliers', 'machines', 'market'] as const;
export type ConnectorKind = (typeof CONNECTOR_KINDS)[number];

export type ConnectorVariant = 'simulated' | 'real';

/** What every connection says about itself; the tasks of the outside world add their methods. */
export interface Connector<K extends ConnectorKind = ConnectorKind> {
  kind: K;
  variant: ConnectorVariant;
}

export type MachineConnector = Connector<'machines'>;
/**
 * The market of a company (Task_20): estimates of market research. The
 * simulated variant answers from the rule set of the scenario, within the
 * uncertainty of the scenario; it never shows the true parameters. Null: no
 * market known for this company.
 */
export interface MarketConnector<S = unknown> extends Connector<'market'> {
  research(session: S, at: Date): Promise<MarketResearchReport | null>;
}

/** The company as the registry sees it: only its operating mode counts. */
export interface ConnectorCompany {
  operatingMode: OperatingMode;
}

/** An order to the bank: money leaves the account (Task_18). */
export interface BankOrder {
  /** `transfer`: to a supplier, the bank adds its transfer fee (cover includes it). */
  kind: 'transfer' | 'payroll' | 'fee' | 'direct_debit';
  amountMinor: number;
  counterparty: string;
  purpose: string;
  /** The same key a second time returns the first outcome and moves nothing. */
  idempotencyKey: string;
}

export type BankOrderResult =
  | {
      status: 'executed';
      transactionId: string;
      balanceAfterMinor: number;
      /** Fee the bank charged for this order (0: none). */
      feeMinor: number;
      repeated: boolean;
    }
  | {
      status: 'rejected';
      reason: 'insufficient_funds';
      transactionId: string;
      balanceMinor: number;
      repeated: boolean;
    };

/**
 * The bank of a company (Task_18). It belongs to the outside world and carries
 * out; the ledger of the company books. `S` is the server's database session of
 * the company (the bank writes in the same step as the booking).
 */
export interface BankConnector<S = unknown> extends Connector<'bank'> {
  /** Opens the account with the start capital; a second call changes nothing. */
  open(
    session: S,
    input: { capitalMinor: number; currency: string; transferFeeMinor: number; at: Date },
  ): Promise<{ opened: boolean; balanceMinor: number }>;
  /** Carries out an order if the balance covers it, else rejects it (nothing moves). */
  pay(session: S, order: BankOrder, at: Date): Promise<BankOrderResult>;
  /** Money comes in (a customer pays). */
  receive(
    session: S,
    input: { amountMinor: number; counterparty: string; purpose: string; idempotencyKey: string },
    at: Date,
  ): Promise<{ transactionId: string; balanceAfterMinor: number; repeated: boolean }>;
  /** Balance of the account; null before it is opened. */
  balance(session: S): Promise<number | null>;
}

/** An order to a supplier (Task_19): what and how much; price and date come from its catalog. */
export interface SupplierOrder {
  supplierKey: string;
  itemKey: string;
  quantity: number;
  /** Our order number (B-0001), also the key: the same order is taken once. */
  reference: string;
  /** The unit price our catalog shows; the supplier refuses if it no longer holds. */
  unitPriceMinor: number;
}

export type SupplierOrderResult =
  | { status: 'accepted'; expectedAt: Date }
  | { status: 'refused'; reason: 'supplier_failed' | 'not_in_catalog' | 'price_changed' };

/**
 * The suppliers of a company (Task_19). The simulated variant answers from the
 * world of the scenario; deliveries, invoices and disruptions come from the
 * supplier module of the simulation step.
 */
export interface SupplierConnector<S = unknown> extends Connector<'suppliers'> {
  placeOrder(session: S, order: SupplierOrder, at: Date): Promise<SupplierOrderResult>;
}

/** A message to someone outside the company (Task_19: suppliers; Task_25: customers). */
export interface OutboundMessage {
  to: string;
  body: string;
}

/**
 * Sending to the outside world (Task_19). The text is final when it gets here:
 * the AI notice is already added. The simulated variant only takes it in; the
 * supplier module answers in the next step.
 */
export interface MessagingConnector<S = unknown> extends Connector<'messaging'> {
  send(session: S, message: OutboundMessage, at: Date): Promise<{ delivered: boolean }>;
}
