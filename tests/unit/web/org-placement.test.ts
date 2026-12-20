import { describe, expect, it } from 'vitest';
import {
  applyPositions,
  edgePath,
  goalLink,
  layoutChart,
  type LayoutTree,
} from '../../../apps/web/src/lib/org-layout.ts';
import { readOwnView, writeOwnView } from '../../../apps/web/src/lib/canvas-own-view.ts';

// Task_38: stored positions override the automatic arrangement; lines follow.

const tree = (id: string, children: LayoutTree[] = []): LayoutTree => ({ id, children });
const OPTIONS = { nodeWidth: 200, gapX: 20, gapY: 40, height: () => 100, companyHeight: 80 };
const chart = tree('top', [tree('a'), tree('b')]);

describe('applyPositions', () => {
  it('without stored positions the automatic arrangement stays as it is', () => {
    const auto = layoutChart(chart, OPTIONS);
    expect(applyPositions(auto, new Map())).toBe(auto);
  });

  it('a stored position moves exactly that node (positions and company)', () => {
    const auto = layoutChart(chart, OPTIONS);
    const moved = applyPositions(
      auto,
      new Map([
        ['actor:a', { x: 1000, y: 600 }],
        ['company', { x: 40, y: 16 }],
      ]),
    );
    expect(moved.nodes.get('a')).toMatchObject({ x: 1000, y: 600, width: 200, height: 100 });
    expect(moved.nodes.get('b')).toEqual(auto.nodes.get('b'));
    expect(moved.company).toMatchObject({ x: 40, y: 16 });
    // The hierarchy stays: the same lines.
    expect(moved.edges).toEqual(auto.edges);
    // The world grows with the node.
    expect(moved.width).toBeGreaterThanOrEqual(1200);
    expect(moved.height).toBeGreaterThanOrEqual(700);
  });

  it('positions of nodes that are not in the chart are ignored', () => {
    const auto = layoutChart(chart, OPTIONS);
    const moved = applyPositions(auto, new Map([['actor:gone', { x: 5000, y: 5000 }]]));
    expect(moved.width).toBe(auto.width);
  });
});

describe('edgePath', () => {
  const box = (x: number, y: number) => ({ id: 'n', x, y, width: 200, height: 100 });

  it('starts at the bottom middle of the upper node and ends at the top middle of the lower one', () => {
    const d = edgePath(box(0, 0), box(300, 200));
    expect(d.startsWith('M 100 100')).toBe(true);
    expect(d.endsWith('V 200')).toBe(true);
  });

  it('a subordinate placed above its supervisor still gets a line between the two points', () => {
    const d = edgePath(box(0, 400), box(300, 0));
    expect(d.startsWith('M 100 500')).toBe(true);
    expect(d.endsWith('400 0')).toBe(true);
    expect(d).toContain('C');
  });
});

describe('goalLink', () => {
  it('a sub-goal below and right of its goal gets an angled line', () => {
    expect(goalLink({ x: 10, y: 52 }, { x: 20, y: 86 })).toBe('M 10 52 V 86 H 20');
  });
  it('elsewhere a curve', () => {
    expect(goalLink({ x: 10, y: 52 }, { x: 400, y: 10 })).toContain('C');
  });
});

describe('own view in the browser', () => {
  function memory(): Storage {
    const data = new Map<string, string>();
    return {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
      clear: () => data.clear(),
      key: () => null,
      get length() {
        return data.size;
      },
    };
  }

  it('is kept per company and person', () => {
    const storage = memory();
    writeOwnView(storage, 't1', 'a1', { 'actor:x': { x: 8, y: 16 } });
    expect(readOwnView(storage, 't1', 'a1')).toEqual({ 'actor:x': { x: 8, y: 16 } });
    expect(readOwnView(storage, 't1', 'a2')).toEqual({});
    expect(readOwnView(storage, 't2', 'a1')).toEqual({});
  });

  it('broken or foreign data counts as no own view', () => {
    const storage = memory();
    storage.setItem('i4.canvas.own.t1.a1', '{not json');
    expect(readOwnView(storage, 't1', 'a1')).toEqual({});
    storage.setItem('i4.canvas.own.t1.a1', JSON.stringify({ 'actor:x': { x: 'a', y: 1 } }));
    expect(readOwnView(storage, 't1', 'a1')).toEqual({});
  });

  it('an empty view removes the entry', () => {
    const storage = memory();
    writeOwnView(storage, 't1', 'a1', { company: { x: 0, y: 0 } });
    writeOwnView(storage, 't1', 'a1', {});
    expect(storage.length).toBe(0);
  });
});
