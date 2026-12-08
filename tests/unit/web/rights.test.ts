import { describe, expect, it } from 'vitest';
import { PERMISSIONS, ROLE_TEMPLATE_CODES, type ActorView } from '@industryfour/core';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';
import { EVENT_NAMES } from '../../../apps/web/src/lib/event-text.ts';
import { mayOpenRights, scopeText } from '../../../apps/web/src/lib/rights.ts';

// Rights in the web UI (Task_06): when the "Rechte" button shows, how a scope reads.

const HALLE1 = '10000000-0000-4000-8000-000000000001';
const LINIE_A = '10000000-0000-4000-8000-000000000002';
const EINKAUF = '10000000-0000-4000-8000-000000000003';
const units = [
  { id: HALLE1, name: 'Halle 1', parentId: null },
  { id: LINIE_A, name: 'Linie A', parentId: HALLE1 },
  { id: EINKAUF, name: 'Einkauf', parentId: null },
];

function actor(id: string, orgUnitId: string | null): ActorView {
  return {
    id,
    kind: 'human',
    displayName: id,
    roleTitle: 'Meister',
    email: `${id}@firma.sim`,
    supervisorId: null,
    orgUnitId,
    status: 'active',
  } as ActorView;
}

const readHalle1 = {
  grants: [{ permission: 'permission.read', scope: { type: 'org_unit' as const, id: HALLE1 } }],
};

describe('mayOpenRights', () => {
  it('lets everybody see his own rights', () => {
    expect(mayOpenRights({ grants: [] }, 'me', actor('me', null), units)).toBe(true);
  });

  it('needs permission.read covering the place of somebody else', () => {
    expect(mayOpenRights(readHalle1, 'me', actor('w', LINIE_A), units)).toBe(true);
    expect(mayOpenRights(readHalle1, 'me', actor('w', EINKAUF), units)).toBe(false);
    expect(mayOpenRights(readHalle1, 'me', actor('w', null), units)).toBe(false);
    expect(mayOpenRights({ grants: [] }, 'me', actor('w', LINIE_A), units)).toBe(false);
  });

  it('reads tenant-wide permission.read everywhere', () => {
    const all = { grants: [{ permission: 'permission.read', scope: { type: 'tenant' as const } }] };
    expect(mayOpenRights(all, 'me', actor('w', null), units)).toBe(true);
  });
});

describe('scopeText', () => {
  it('names the whole company or the unit', () => {
    expect(scopeText({ type: 'tenant' }, units)).toEqual({ key: 'rights.scope.tenant', name: '' });
    expect(scopeText({ type: 'org_unit', id: LINIE_A }, units)).toEqual({
      key: 'rights.scope.unit',
      name: 'Linie A',
    });
  });
});

describe('texts of the rights model', () => {
  it('has a label for every permission and every role template', () => {
    for (const permission of PERMISSIONS)
      expect(Object.keys(de)).toContain(`permission.${permission}`);
    for (const code of ROLE_TEMPLATE_CODES) expect(Object.keys(de)).toContain(`roleTitle.${code}`);
  });

  it('knows the events and actions of permission changes', () => {
    expect(EVENT_NAMES).toContain('permission.granted');
    expect(EVENT_NAMES).toContain('permission.revoked');
    for (const key of ['action.permission.grant', 'action.permission.revoke'])
      expect(Object.keys(de)).toContain(key);
  });

  it('no longer speaks of the master user as the only one with rights', () => {
    const texts = Object.values(de).join('\n');
    expect(texts).not.toMatch(/nur der Master-User|Bis die Rechteverwaltung kommt/);
  });
});
