import { describe, expect, it } from 'vitest';
import {
  checkDelegation,
  checkHelperPermission,
  checkPermission,
  participationGrants,
  withProjects,
  type Grant,
  type Holder,
  type Scope,
  type UnitNode,
} from '@industryfour/core';
import {
  ACTORS,
  CASES,
  PROJECTS,
  UNITS,
  type OracleGrant,
  type ProjectCase,
} from '../../fixtures/permissions/project-decision-table.ts';

// Runs every row of the project decision table (Task_16) against the pure rights
// model: names stand in for ids, the model only compares them.

function tree(): UnitNode[] {
  const units = Object.entries(UNITS).map(([id, parentId]) => ({ id, parentId }));
  return withProjects(
    units,
    Object.entries(PROJECTS).map(([id, orgUnitId]) => ({ id, orgUnitId })),
  );
}

function scopeOf(at: string | null): Scope {
  if (at === null || at === 'company') return { type: 'tenant' };
  if (at in PROJECTS) return { type: 'project', id: at };
  return { type: 'org_unit', id: at };
}

const grantOf = (grant: OracleGrant): Grant => ({
  permission: grant.permission,
  scope: scopeOf(grant.at),
});

function holder(name: string): Holder {
  const actor = ACTORS[name]!;
  return {
    id: name,
    active: true,
    grants: [
      ...actor.grants.map(grantOf),
      ...participationGrants(
        actor.participates.map((entry) => ({
          projectId: entry.project,
          lead: entry.lead === true,
        })),
      ),
    ],
  };
}

function decide(row: ProjectCase): boolean {
  const units = tree();
  const actor = holder(row.actor);
  if (row.kind === 'grant') {
    const target = ACTORS[row.target]!;
    return checkDelegation({
      mode: 'grant',
      actor,
      target: { id: row.target, location: scopeOf(target.unit), isTop: false },
      grant: grantOf(row.grant),
      units,
    }).allowed;
  }
  const creator = ACTORS[row.actor]!.creator;
  const places = [scopeOf(row.at)];
  return creator
    ? checkHelperPermission(actor, holder(creator), row.permission, places, units).allowed
    : checkPermission(actor, row.permission, places, units).allowed;
}

describe('decision table of the scope "project"', () => {
  it.each(CASES.map((row) => [row.id, row] as const))('%s', (_id, row) => {
    expect(decide(row) ? 'allow' : 'deny').toBe(row.expected);
  });

  it('gives participants the permissions of a participant, the lead also manages', () => {
    expect(participationGrants([{ projectId: 'P1', lead: false }])).toEqual([
      { permission: 'project.read', scope: { type: 'project', id: 'P1' } },
      { permission: 'project.post', scope: { type: 'project', id: 'P1' } },
      { permission: 'document.write', scope: { type: 'project', id: 'P1' } },
      { permission: 'task.create', scope: { type: 'project', id: 'P1' } },
    ]);
    expect(
      participationGrants([{ projectId: 'P1', lead: true }]).map((grant) => grant.permission),
    ).toContain('project.manage');
  });

  it('never lets a unit cover a project that is not in the tree (unknown project)', () => {
    const units = Object.entries(UNITS).map(([id, parentId]) => ({ id, parentId }));
    const head = holder('bereichsleitung');
    expect(
      checkPermission(head, 'project.read', [{ type: 'project', id: 'P1' }], units).allowed,
    ).toBe(false);
  });
});
