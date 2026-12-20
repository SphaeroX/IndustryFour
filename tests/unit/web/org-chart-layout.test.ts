import { describe, expect, it } from 'vitest';
import type { OrgChartNodeView } from '@industryfour/core';
import {
  layoutChart,
  moveTargets,
  panToShow,
  visibleTree,
  type LayoutTree,
  type Placed,
} from '../../../apps/web/src/lib/org-layout.ts';

// Task_32: the nodes of the org chart are placed automatically from top to bottom.

function tree(id: string, children: LayoutTree[] = []): LayoutTree {
  return { id, children };
}

const OPTIONS = { nodeWidth: 200, gapX: 20, gapY: 40, height: () => 100, companyHeight: 80 };

function overlaps(a: Placed, b: Placed): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

const center = (node: Placed) => node.x + node.width / 2;

describe('layoutChart', () => {
  const chart = tree('top', [
    tree('a', [tree('a1'), tree('a2'), tree('a3')]),
    tree('b'),
    tree('c', [tree('c1')]),
  ]);

  it('places the nodes without overlap', () => {
    const { nodes } = layoutChart(chart, OPTIONS);
    const all = [...nodes.values()];
    expect(all).toHaveLength(8);
    for (const a of all)
      for (const b of all) if (a !== b) expect(overlaps(a, b), `${a.id} ${b.id}`).toBe(false);
  });

  it('centres every parent above its children and keeps levels in rows', () => {
    const { nodes } = layoutChart(chart, OPTIONS);
    const a = nodes.get('a')!;
    expect(center(a)).toBe((center(nodes.get('a1')!) + center(nodes.get('a3')!)) / 2);
    expect(center(nodes.get('top')!)).toBe((center(a) + center(nodes.get('c')!)) / 2);
    expect(center(nodes.get('c')!)).toBe(center(nodes.get('c1')!));
    expect(nodes.get('a1')!.y).toBe(nodes.get('c1')!.y);
    expect(nodes.get('a')!.y).toBeGreaterThan(nodes.get('top')!.y + 100);
  });

  it('puts the company above the top, centred over it', () => {
    const { nodes, company } = layoutChart(chart, OPTIONS);
    const top = nodes.get('top')!;
    expect(company).toBeDefined();
    expect(center(company!)).toBe(center(top));
    expect(company!.y + company!.height).toBeLessThan(top.y);
    expect(company!.y).toBeGreaterThanOrEqual(0);
  });

  it('lists one edge per supervisor and subordinate, and one from the company', () => {
    const { edges } = layoutChart(chart, OPTIONS);
    expect(edges).toContainEqual({ from: 'company', to: 'top' });
    expect(edges).toContainEqual({ from: 'a', to: 'a2' });
    expect(edges).toHaveLength(8);
  });

  it('gives a collapsed branch no room', () => {
    const open = layoutChart(chart, OPTIONS);
    const closed = layoutChart(
      tree('top', [tree('a'), tree('b'), tree('c', [tree('c1')])]),
      OPTIONS,
    );
    expect(closed.width).toBeLessThan(open.width);
    expect(closed.nodes.has('a1')).toBe(false);
  });

  it('starts at the origin and reports its size', () => {
    const { nodes, width, height } = layoutChart(chart, OPTIONS);
    const all = [...nodes.values()];
    expect(Math.min(...all.map((node) => node.x))).toBe(0);
    expect(Math.max(...all.map((node) => node.x + node.width))).toBe(width);
    expect(Math.max(...all.map((node) => node.y + node.height))).toBe(height);
  });

  it('uses the measured height of each node for its row', () => {
    const { nodes } = layoutChart(tree('top', [tree('a', [tree('a1')]), tree('b')]), {
      ...OPTIONS,
      height: (id) => (id === 'a' ? 160 : 100),
    });
    expect(nodes.get('a1')!.y).toBe(nodes.get('a')!.y + 160 + OPTIONS.gapY);
  });
});

function node(id: string, children: OrgChartNodeView[] | null, childCount = 0): OrgChartNodeView {
  return {
    id,
    kind: 'human',
    status: 'active',
    displayName: id,
    email: `${id}@firma.sim`,
    roleTitle: 'Rolle',
    supervisorId: null,
    orgUnitId: null,
    childCount: children?.length ?? childCount,
    children,
  };
}

describe('visibleTree', () => {
  it('leaves out collapsed and not loaded branches', () => {
    const chart = node('top', [node('a', [node('a1', [])]), node('b', null, 2)]);
    expect(visibleTree(chart, new Set(['a']))).toEqual(tree('top', [tree('a'), tree('b')]));
    expect(visibleTree(chart, new Set())).toEqual(
      tree('top', [tree('a', [tree('a1')]), tree('b')]),
    );
  });
});

describe('moveTargets', () => {
  // A line from the point below a position (the new supervisor) to another one.
  const chart = node('top', [node('a', [node('a1', [])]), node('b', [])]);

  it('offers positions that may go below the start of the line', () => {
    expect(moveTargets(chart, 'b').sort()).toEqual(['a', 'a1']);
    expect(moveTargets(chart, 'top')).toEqual(['a1']);
  });

  it('never offers the position itself, its supervisors (a circle) or the top', () => {
    expect(moveTargets(chart, 'a1')).toEqual(['b']);
  });

  it('leaves out direct subordinates: the line would change nothing', () => {
    expect(moveTargets(chart, 'a')).toEqual(['b']);
  });
});

// Task_33: a node reached by keyboard that lies outside the visible part of the
// canvas (or under the inspector) pans into view.
describe('panToShow', () => {
  const visible = { width: 600, height: 400, pad: 24 };
  it('leaves the view alone when the box is visible', () => {
    const view = { x: 10, y: 20, zoom: 1 };
    expect(panToShow(view, { left: 100, top: 100, right: 200, bottom: 140 }, visible)).toBe(view);
  });
  it('pans left when the box lies beyond the right edge', () => {
    const next = panToShow(
      { x: 0, y: 0, zoom: 0.8 },
      { left: 700, top: 50, right: 800, bottom: 90 },
      visible,
    );
    expect(next).toEqual({ x: -224, y: 0, zoom: 0.8 });
  });
  it('pans right and down when the box lies above and left', () => {
    const next = panToShow(
      { x: 0, y: 0, zoom: 1 },
      { left: -50, top: -30, right: 50, bottom: 10 },
      visible,
    );
    expect(next).toEqual({ x: 74, y: 54, zoom: 1 });
  });
});
