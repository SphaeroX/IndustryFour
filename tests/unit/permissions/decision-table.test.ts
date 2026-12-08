import { describe, expect, it } from 'vitest';
import {
  checkDelegation,
  checkPermission,
  checkTemplate,
  resolveRoleTemplate,
  type Grant,
  type Holder,
  type Scope,
  type UnitNode,
} from '@industryfour/core';
import {
  ACTORS,
  CASES,
  TOP,
  UNITS,
  type OracleCase,
  type OracleGrant,
  type Setup,
} from '../../fixtures/permissions/decision-table.ts';

// Runs every row of the decision table (docs/research/Task_06-rechtemodell.md,
// section 9) against the pure rights model of packages/core.

/** Unit names stand in for ids; the model only compares them. */
function units(setup?: Setup): UnitNode[] {
  return Object.entries(UNITS).map(([id, parent]) => ({
    id,
    parentId: setup?.moveUnit?.unit === id ? setup.moveUnit.to : parent,
  }));
}

function scopeOf(at: string | null): Scope {
  return at === null || at === 'company' ? { type: 'tenant' } : { type: 'org_unit', id: at };
}

function grantOf(grant: OracleGrant): Grant {
  return { permission: grant.permission, scope: scopeOf(grant.at) };
}

function sameGrant(a: OracleGrant, b: OracleGrant): boolean {
  return a.permission === b.permission && a.at === b.at;
}

function holder(name: string, setup?: Setup): Holder {
  const actor = ACTORS[name]!;
  let grants = [...actor.grants];
  for (const given of setup?.give ?? []) if (given.actor === name) grants.push(given.grant);
  for (const taken of setup?.take ?? [])
    if (taken.actor === name) grants = grants.filter((grant) => !sameGrant(grant, taken.grant));
  return { id: name, active: actor.active, grants: grants.map(grantOf) };
}

function decide(row: OracleCase): boolean {
  const setup = row.kind === 'template' ? undefined : row.setup;
  const tree = units(setup);
  const actor = holder(row.actor, setup);
  switch (row.kind) {
    case 'check':
      return checkPermission(actor, row.permission, row.locations.map(scopeOf), tree).allowed;
    case 'grant':
    case 'revoke': {
      const target = ACTORS[row.target]!;
      return checkDelegation({
        mode: row.kind,
        actor,
        target: { id: row.target, location: scopeOf(target.unit), isTop: row.target === TOP },
        grant: grantOf(row.grant),
        units: tree,
      }).allowed;
    }
    case 'template': {
      const resolved = resolveRoleTemplate(row.template, row.unit);
      if (!resolved.ok) throw new Error(`template ${row.template} needs a unit`);
      return checkTemplate(actor, resolved.grants, tree).allowed;
    }
  }
}

describe('decision table of the rights model', () => {
  it.each(CASES.map((row) => [row.id, row] as const))('%s', (_id, row) => {
    expect(decide(row) ? 'allow' : 'deny').toBe(row.expected);
  });

  it('covers every row of the research document (O-01 to O-38)', () => {
    expect(CASES.map((row) => row.id)).toEqual(
      Array.from({ length: 38 }, (_, index) => `O-${String(index + 1).padStart(2, '0')}`),
    );
  });
});
