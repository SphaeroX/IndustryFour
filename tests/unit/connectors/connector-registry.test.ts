import { describe, expect, it } from 'vitest';
import { CONNECTOR_KINDS, type Connector } from '@industryfour/core';
import { createConnectorRegistry } from '../../../apps/server/src/connectors/connector-registry.ts';

// Task_17: the lock is built in, not a setting. A simulated company gets only
// simulated variants; there is no way to ask for another variant and no switch.

const simulated = (kind: Connector['kind']): Connector => ({ kind, variant: 'simulated' });
const real = (kind: Connector['kind']): Connector => ({ kind, variant: 'real' });

describe('connector registry', () => {
  it('knows the five connections to the outside', () => {
    expect([...CONNECTOR_KINDS].sort()).toEqual(
      ['bank', 'machines', 'market', 'messaging', 'suppliers'].sort(),
    );
  });

  it('hands a simulated company the simulated variant, a live company the real one', () => {
    const registry = createConnectorRegistry({
      simulated: { bank: simulated('bank') },
      real: { bank: real('bank') },
    });
    expect(registry.forCompany({ operatingMode: 'simulation' }, 'bank')).toEqual(simulated('bank'));
    expect(registry.forCompany({ operatingMode: 'live' }, 'bank')).toEqual(real('bank'));
  });

  it('never hands a simulated company a real variant, also when none is simulated yet', () => {
    const registry = createConnectorRegistry({ real: { market: real('market') } });
    expect(registry.forCompany({ operatingMode: 'simulation' }, 'market')).toBeNull();
  });

  it('refuses a real variant registered as simulated (and the other way round)', () => {
    expect(() => createConnectorRegistry({ simulated: { bank: real('bank') } })).toThrow(
      /simulated/,
    );
    expect(() => createConnectorRegistry({ real: { bank: simulated('bank') } })).toThrow(/real/);
    expect(() => createConnectorRegistry({ simulated: { bank: simulated('market') } })).toThrow(
      /bank/,
    );
  });

  it('offers no way to choose a variant or to switch the lock off', () => {
    const registry = createConnectorRegistry({});
    expect(Object.keys(registry)).toEqual(['forCompany']);
    // Company and kind, nothing else.
    expect(registry.forCompany.length).toBe(2);
  });
});
