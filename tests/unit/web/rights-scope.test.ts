import { describe, expect, it } from 'vitest';
import type { ActorView, OwnPermissionsView } from '@industryfour/core';
import { PERMISSIONS } from '@industryfour/core';
import { grantableTemplates, mayActOn } from '../../../apps/web/src/lib/rights.ts';

// Two weaknesses of Task_06, fixed in Task_07: the org chart offers "Verschieben",
// "Deaktivieren" only where the viewer holds the permission for that position,
// and the template select only lists templates the viewer may give completely.

const HALLE1 = '10000000-0000-4000-8000-000000000001';
const LINIE_A = '10000000-0000-4000-8000-000000000002';
const HALLE2 = '10000000-0000-4000-8000-000000000003';
const units = [
  { id: HALLE1, name: 'Halle 1', parentId: null },
  { id: LINIE_A, name: 'Linie A', parentId: HALLE1 },
  { id: HALLE2, name: 'Halle 2', parentId: null },
];

const actor = (id: string, orgUnitId: string | null) =>
  ({
    id,
    kind: 'human',
    displayName: id,
    roleTitle: 'Meister',
    email: `${id}@firma.sim`,
    supervisorId: 'top',
    orgUnitId,
    status: 'active',
  }) as ActorView;

const inUnit = (id: string) => ({ type: 'org_unit' as const, id });
const foreman: OwnPermissionsView = {
  grants: [
    { permission: 'actor.create', scope: inUnit(HALLE1) },
    { permission: 'actor.move', scope: inUnit(HALLE1) },
    { permission: 'permission.read', scope: inUnit(HALLE1) },
    // Task_08 (approved by the coordinating session): foreman template got task.work.
    { permission: 'task.work', scope: inUnit(HALLE1) },
    // Chat for every template (decided for the user, 09.12.2026).
    { permission: 'knowledge.search', scope: inUnit(HALLE1) },
    // Messages across the company for every human template (decided for the user, 09.12.2026).
    { permission: 'message.send', scope: { type: 'tenant' } },
  ],
};
const ceo: OwnPermissionsView = {
  grants: ['actor.move', 'actor.deactivate', 'actor.create', 'permission.read', 'task.work'].map(
    (permission) => ({ permission, scope: { type: 'tenant' as const } }),
  ),
};

describe('mayActOn', () => {
  it('needs the permission for the place of the position, not anywhere', () => {
    expect(mayActOn(foreman, 'me', 'actor.move', actor('a', LINIE_A), units)).toBe(true);
    expect(mayActOn(foreman, 'me', 'actor.move', actor('b', HALLE2), units)).toBe(false);
    expect(mayActOn(foreman, 'me', 'actor.move', actor('c', null), units)).toBe(false);
    expect(mayActOn(foreman, 'me', 'actor.deactivate', actor('a', LINIE_A), units)).toBe(false);
    expect(mayActOn(ceo, 'me', 'actor.deactivate', actor('b', HALLE2), units)).toBe(true);
  });
});

describe('grantableTemplates', () => {
  it('lists only templates the viewer may give completely in the chosen unit', () => {
    // The foreman holds exactly the foreman template in Halle 1 (and below).
    // Task_08: with task.work the foreman may also give the templates that hold
    // only task.work in the own unit (consequence of the approved template change).
    // Task_25 (template change approved by the user on 18.12.2026): sales carries
    // the rights of offers, which the foreman does not hold; he cannot give it.
    expect(grantableTemplates(foreman, 'me', LINIE_A, units)).toEqual([
      'foreman',
      'maintenance',
      'employee',
      'marketing',
      'processEngineer',
    ]);
    // Task_08: the employee template now carries task.work, which the foreman
    // holds in Halle 1 only (consequence of the approved template change).
    expect(grantableTemplates(foreman, 'me', HALLE2, units)).toEqual([]);
    expect(grantableTemplates(foreman, 'me', null, units)).toEqual([]);
  });

  it('lists everything for the top of the company', () => {
    // Task_08 (consent of the coordinating session, 09.12.2026): derived from
    // PERMISSIONS instead of a copied list, which blocked every new permission.
    const all = {
      grants: [...PERMISSIONS].map((permission) => ({
        permission,
        scope: { type: 'tenant' as const },
      })),
    };
    expect(grantableTemplates(all, 'me', HALLE1, units)).toContain('ceo');
    expect(grantableTemplates(all, 'me', HALLE1, units)).toContain('consultant');
    // Templates for a unit need one.
    expect(grantableTemplates(all, 'me', null, units)).not.toContain('manager');
  });
});
