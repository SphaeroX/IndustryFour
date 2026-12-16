import type { Connector, ConnectorCompany, ConnectorKind } from '@industryfour/core';

/**
 * The only place a connection to the outside world comes from (Task_17). The
 * lock is built in: a simulated company is answered from the simulated
 * variants only, a live company from the real ones. The caller names the
 * company and the kind of connection, nothing else; there is no parameter to
 * pick a variant and no switch to lift the lock. Version 1 has no real
 * variants and keeps no credentials at all (Grundregel 11).
 */
export interface ConnectorRegistry {
  forCompany(company: ConnectorCompany, kind: ConnectorKind): Connector | null;
}

type Variants = Partial<Record<ConnectorKind, Connector>>;

export function createConnectorRegistry(variants: {
  simulated?: Variants;
  real?: Variants;
}): ConnectorRegistry {
  const simulated = checked(variants.simulated ?? {}, 'simulated');
  const real = checked(variants.real ?? {}, 'real');
  return {
    forCompany(company, kind) {
      const source = company.operatingMode === 'simulation' ? simulated : real;
      return source.get(kind) ?? null;
    },
  };
}

function checked(variants: Variants, variant: Connector['variant']): Map<ConnectorKind, Connector> {
  const found = new Map<ConnectorKind, Connector>();
  for (const [kind, connector] of Object.entries(variants) as [ConnectorKind, Connector][]) {
    if (connector.variant !== variant) {
      throw new Error(`connector ${kind}: a ${connector.variant} variant is no ${variant} variant`);
    }
    if (connector.kind !== kind) {
      throw new Error(`connector ${kind}: registered as ${kind} but is ${connector.kind}`);
    }
    found.set(kind, connector);
  }
  return found;
}
