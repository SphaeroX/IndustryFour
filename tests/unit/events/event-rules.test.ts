import { describe, expect, it } from 'vitest';
import {
  DATA_CLASSES,
  DEFAULT_DATA_CLASS,
  checkEventDetails,
  checkEventPayload,
  isEventName,
} from '@industryfour/core';

describe('event names', () => {
  it('follow the pattern object.verb in lower case', () => {
    for (const name of ['tenant.created', 'actor.login_failed', 'task.step.accepted']) {
      expect(isEventName(name), name).toBe(true);
    }
    for (const name of ['tenant', 'Tenant.created', 'tenant.', '.created', 'tenant created', '']) {
      expect(isEventName(name), name).toBe(false);
    }
  });
});

describe('data class', () => {
  it('has the four classes of the concept and a cautious default', () => {
    expect(DATA_CLASSES).toEqual(['public', 'internal', 'confidential', 'strictly_confidential']);
    expect(DEFAULT_DATA_CLASS).toBe('confidential');
  });
});

describe('hashed payload', () => {
  it('accepts references, codes, safe integers, booleans and null', () => {
    expect(
      checkEventPayload({
        actorId: '0e9c6f0b-1b7a-4c1f-9e77-6d7d2c4a1b2c',
        operatingMode: 'simulation',
        amountCents: 1_248_000,
        nested: { list: [1, 2, 'a:b'], flag: true, none: null },
      }),
    ).toEqual({ ok: true });
  });

  it('rejects free text, names and e-mail addresses (they belong into the details)', () => {
    for (const value of ['Petra Lang', 'petra.lang@lindner.sim', 'Schraubenwerk Lindner GmbH']) {
      expect(checkEventPayload({ value }), value).toEqual({
        ok: false,
        problem: 'free_text',
        path: 'value',
      });
    }
  });

  it('rejects numbers that do not survive storage unchanged', () => {
    expect(checkEventPayload({ amount: 12.5 })).toEqual({
      ok: false,
      problem: 'unsafe_number',
      path: 'amount',
    });
    expect(checkEventPayload({ big: [2 ** 60] })).toMatchObject({ ok: false, path: 'big.0' });
  });

  it('rejects secrets by field name in payload and details', () => {
    for (const key of ['password', 'sessionToken', 'apiKey', 'secret', 'credential', 'sessionId']) {
      expect(checkEventPayload({ [key]: 'x' }), key).toMatchObject({
        ok: false,
        problem: 'secret',
      });
      expect(checkEventDetails({ nested: { [key]: 'x' } }), key).toMatchObject({
        ok: false,
        problem: 'secret',
      });
    }
  });

  it('allows free text in the details, which are not hashed', () => {
    expect(checkEventDetails({ displayName: 'Petra Lang', email: 'petra@lindner.sim' })).toEqual({
      ok: true,
    });
  });
});
