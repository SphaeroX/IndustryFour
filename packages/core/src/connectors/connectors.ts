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

export type BankConnector = Connector<'bank'>;
export type MessagingConnector = Connector<'messaging'>;
export type SupplierConnector = Connector<'suppliers'>;
export type MachineConnector = Connector<'machines'>;
export type MarketConnector = Connector<'market'>;

/** The company as the registry sees it: only its operating mode counts. */
export interface ConnectorCompany {
  operatingMode: OperatingMode;
}
