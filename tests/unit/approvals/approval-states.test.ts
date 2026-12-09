import { describe, expect, it } from 'vitest';
import {
  APPROVAL_CLASSES,
  APPROVAL_STATES,
  APPROVAL_STEPS,
  approvalChecksumMaterial,
  nextApprovalState,
} from '@industryfour/core';

// Approval as an object (Task_08, concept 5.5): three outcomes; "revision" is
// not a rejection, the request comes back and can be submitted again.

const ALLOWED: Record<string, Record<string, string>> = {
  pending: {
    approve: 'approved',
    reject: 'rejected',
    request_revision: 'revision_requested',
    escalate: 'pending',
  },
  revision_requested: { resubmit: 'pending' },
};

describe('states of an approval', () => {
  it('knows exactly the classes of the concept plus the restricted permission', () => {
    expect([...APPROVAL_CLASSES]).toEqual([
      'money',
      'personnel',
      'permissions',
      'external_message',
      'production_release',
      'restricted_permission',
    ]);
  });

  for (const state of APPROVAL_STATES) {
    for (const step of APPROVAL_STEPS) {
      const expected = ALLOWED[state]?.[step] ?? null;
      it(`${state} --${step}--> ${expected ?? 'refused'}`, () => {
        expect(nextApprovalState(state, step)).toBe(expected);
      });
    }
  }
});

describe('check value of the frozen values', () => {
  it('does not depend on the order of keys', () => {
    const a = approvalChecksumMaterial('actor.create', { b: 1, a: 'x' }, { p: 'h' });
    const b = approvalChecksumMaterial('actor.create', { a: 'x', b: 1 }, { p: 'h' });
    expect(a).toBe(b);
  });

  it('changes with every value, the action and the sealed values', () => {
    const base = approvalChecksumMaterial('test_purchase.place', { amountMinor: 20000 }, {});
    expect(approvalChecksumMaterial('test_purchase.place', { amountMinor: 200000 }, {})).not.toBe(
      base,
    );
    expect(approvalChecksumMaterial('other.place', { amountMinor: 20000 }, {})).not.toBe(base);
    expect(
      approvalChecksumMaterial('test_purchase.place', { amountMinor: 20000 }, { x: 'y' }),
    ).not.toBe(base);
  });
});
