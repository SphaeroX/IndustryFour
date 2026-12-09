import { describe, expect, it } from 'vitest';
import {
  checkHelperPermission,
  checkHelperTools,
  HELPER_LIMITS,
  helperGrants,
  type Grant,
  type Holder,
  type Scope,
  type UnitNode,
} from '@industryfour/core';
import {
  HELPER_CASES,
  type HelperOracleGrant,
} from '../../fixtures/agents/helper-decision-table.ts';

// Task_15: the rights of a helper are the intersection with its creator's
// (principle 5), checked against the helper decision table.

const UNITS: UnitNode[] = [
  { id: 'Werk', parentId: null },
  { id: 'Halle 1', parentId: 'Werk' },
  { id: 'Linie A', parentId: 'Halle 1' },
  { id: 'Halle 2', parentId: 'Werk' },
];
const scopeOf = (at: string): Scope =>
  at === 'company' ? { type: 'tenant' } : { type: 'org_unit', id: at };
const grantsOf = (list: HelperOracleGrant[]): Grant[] =>
  list.map((grant) => ({
    permission: grant.permission,
    scope: scopeOf(grant.at),
    ...(grant.withApproval ? { level: 'with_approval' as const } : {}),
  }));

describe('helper decision table', () => {
  for (const row of HELPER_CASES) {
    it(`${row.id}: ${row.why}`, () => {
      const creator: Holder = {
        id: 'creator',
        active: row.creatorActive ?? true,
        grants: grantsOf(row.creator),
      };
      const helper: Holder = { id: 'helper', active: true, grants: grantsOf(row.helper) };
      const decision = checkHelperPermission(
        helper,
        creator,
        row.permission,
        row.locations.map(scopeOf),
        UNITS,
      );
      const got = !decision.allowed
        ? 'deny'
        : decision.withApproval
          ? 'allow_with_approval'
          : 'allow';
      expect(got).toBe(row.expected);
    });
  }
});

describe('helper grants', () => {
  const creator: Holder = {
    id: 'c',
    active: true,
    grants: [
      { permission: 'task.work', scope: { type: 'org_unit', id: 'Halle 1' } },
      { permission: 'message.send', scope: { type: 'tenant' } },
      { permission: 'helper.create', scope: { type: 'tenant' } },
      { permission: 'test_purchase.place', scope: { type: 'tenant' }, level: 'with_approval' },
    ],
  };

  it('copy the creator grants of the passed permissions, same scope, nothing else', () => {
    expect(helperGrants(creator, ['task.work', 'message.send'])).toEqual({
      ok: true,
      grants: [
        { permission: 'task.work', scope: { type: 'org_unit', id: 'Halle 1' } },
        { permission: 'message.send', scope: { type: 'tenant' } },
      ],
    });
  });

  it('refuse a permission the creator does not hold (passing more is refused)', () => {
    expect(helperGrants(creator, ['task.work', 'actor.create'])).toEqual({
      ok: false,
      reason: 'permission_not_held',
      permission: 'actor.create',
    });
    // Held only with approval: not passed on (like the delegation rule).
    expect(helperGrants(creator, ['test_purchase.place'])).toMatchObject({
      ok: false,
      reason: 'permission_not_held',
    });
  });

  it('never pass on the helper tool or what is reserved for humans', () => {
    expect(helperGrants(creator, ['helper.create'])).toMatchObject({
      ok: false,
      reason: 'permission_not_passable',
    });
    expect(helperGrants(creator, ['agent.configure'])).toMatchObject({
      ok: false,
      reason: 'permission_not_passable',
    });
  });

  it('take tools only from the creator list and never the helper tool', () => {
    expect(checkHelperTools(['task.view', 'message.send'], ['message.send'])).toEqual({ ok: true });
    expect(checkHelperTools(['task.view'], ['message.send'])).toEqual({
      ok: false,
      tool: 'message.send',
    });
    expect(checkHelperTools(['helper.create'], ['helper.create'])).toEqual({
      ok: false,
      tool: 'helper.create',
    });
  });

  it('have hard limits: three at once by default, a bounded lifetime', () => {
    expect(HELPER_LIMITS.defaultMaxHelpers).toBe(3);
    expect(HELPER_LIMITS.maxLifetimeMinutes).toBeLessThanOrEqual(24 * 60);
  });
});
