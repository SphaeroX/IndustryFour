import { describe, expect, it } from 'vitest';
import type { OrgChartNodeView } from '@industryfour/core';
import {
  moduleViewsOf,
  nextViewSpot,
  portSuggestions,
  viewKey,
} from '../../../apps/web/src/lib/org-suggestions.ts';

// Task_40: suggestions at the open point below a position, and module views
// attached to a person (nodes defined by their stored place).

function node(id: string, children: OrgChartNodeView[] = [], status = 'active'): OrgChartNodeView {
  return {
    id,
    displayName: id,
    supervisorId: null,
    children,
    childCount: children.length,
    status,
  } as unknown as OrgChartNodeView;
}

// ceo > lead > (anna, ben) ; ceo > sales ; ceo > old (inactive)
const chart = node('ceo', [
  node('lead', [node('anna'), node('ben')]),
  node('sales'),
  node('old', [], 'inactive'),
]);

describe('portSuggestions', () => {
  it('offers positions that may move below, never the chain above, its own children or inactive ones', () => {
    const result = portSuggestions(chart, 'lead', {
      mayMove: () => true,
      templates: ['hr', 'market'],
      mayCreate: true,
    });
    expect(result.positions).toEqual(['sales']);
    expect(result.templates).toEqual(['hr', 'market']);
    expect(result.newPerson).toBe(true);
  });

  it('only positions the viewer may move; without the right to create no templates', () => {
    const result = portSuggestions(chart, 'sales', {
      mayMove: (id) => id === 'anna',
      templates: ['hr'],
      mayCreate: false,
    });
    expect(result.positions).toEqual(['anna']);
    expect(result.templates).toEqual([]);
    expect(result.newPerson).toBe(false);
  });
});

describe('module views', () => {
  const ids = new Set(['anna', 'ben']);
  it('a view is a stored node `view:<person>.<module>` of a known person and module', () => {
    const positions = new Map([
      [viewKey('anna', 'tasks'), { x: 10, y: 20 }],
      [viewKey('anna', 'stock'), { x: 10, y: 80 }],
      ['view:gone.tasks', { x: 0, y: 0 }],
      ['view:ben.printer', { x: 0, y: 0 }],
      ['actor:anna', { x: 0, y: 0 }],
    ]);
    expect(moduleViewsOf(positions, ids)).toEqual([
      { key: 'view:anna.tasks', actorId: 'anna', module: 'tasks', x: 10, y: 20 },
      { key: 'view:anna.stock', actorId: 'anna', module: 'stock', x: 10, y: 80 },
    ]);
  });

  it('a new view comes right of the person, below the views it already has', () => {
    const box = { id: 'anna', x: 100, y: 200, width: 220, height: 112 };
    expect(nextViewSpot(box, 0)).toEqual({ x: 360, y: 200 });
    expect(nextViewSpot(box, 2)).toEqual({ x: 360, y: 312 });
  });
});
