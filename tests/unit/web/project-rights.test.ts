import { describe, expect, it } from 'vitest';
import { scopeText } from '../../../apps/web/src/lib/rights.ts';

// Task_16: a right in a project reads with the name of the project.

const HALLE1 = '10000000-0000-4000-8000-000000000001';
const P1 = '20000000-0000-4000-8000-000000000001';
const units = [{ id: HALLE1, name: 'Halle 1', parentId: null }];

describe('scopeText of a project', () => {
  it('names the project, or its id when the viewer does not know it', () => {
    expect(
      scopeText({ type: 'project', id: P1 }, units, [{ id: P1, name: 'Neuer Greifer' }]),
    ).toEqual({ key: 'rights.scope.project', name: 'Neuer Greifer' });
    expect(scopeText({ type: 'project', id: P1 }, units)).toEqual({
      key: 'rights.scope.project',
      name: P1,
    });
  });
});
