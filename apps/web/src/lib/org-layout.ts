import type { OrgChartNodeView } from '@industryfour/core';

/**
 * Automatic placement of the org chart nodes (Task_32): from top to bottom,
 * every level in its own row, parents centred above their children, the
 * company above the top. A pure function, so the canvas only draws.
 */

/** The part of the chart that is shown: collapsed or unloaded branches have no children. */
export interface LayoutTree {
  id: string;
  children: LayoutTree[];
}

export interface LayoutOptions {
  nodeWidth: number;
  /** Space between neighbouring nodes. */
  gapX: number;
  /** Space between the rows. */
  gapY: number;
  /** Height of a node (measured on the page). */
  height: (id: string) => number;
  /** Height of the company node; without it no company node is placed. */
  companyHeight?: number;
  /** Width of the company node (default: nodeWidth). */
  companyWidth?: number;
}

export interface Placed {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LayoutEdge {
  from: string;
  to: string;
}

export interface ChartLayout {
  nodes: Map<string, Placed>;
  company?: Placed;
  edges: LayoutEdge[];
  width: number;
  height: number;
}

export const COMPANY_NODE = 'company';

/** The tree as shown: collapsed and not loaded branches without children. */
export function visibleTree(node: OrgChartNodeView, collapsed: ReadonlySet<string>): LayoutTree {
  const open = node.children !== null && !collapsed.has(node.id);
  return {
    id: node.id,
    children: open ? node.children!.map((child) => visibleTree(child, collapsed)) : [],
  };
}

export function layoutChart(root: LayoutTree, options: LayoutOptions): ChartLayout {
  const { nodeWidth, gapX, gapY } = options;
  const companyWidth = options.companyWidth ?? nodeWidth;

  // Row heights: the tallest node of each level.
  const rows: number[] = [];
  (function measure(node: LayoutTree, depth: number) {
    rows[depth] = Math.max(rows[depth] ?? 0, options.height(node.id));
    for (const child of node.children) measure(child, depth + 1);
  })(root, 0);
  const top = options.companyHeight === undefined ? 0 : options.companyHeight + gapY;
  const rowY: number[] = [];
  rows.reduce((y, height, depth) => {
    rowY[depth] = y;
    return y + height + gapY;
  }, top);

  // Width of every subtree.
  const span = new Map<string, number>();
  (function width(node: LayoutTree): number {
    const children = node.children.map(width);
    const sum = children.reduce((total, value) => total + value, 0) + gapX * (children.length - 1);
    const value = Math.max(nodeWidth, children.length ? sum : 0);
    span.set(node.id, value);
    return value;
  })(root);

  const nodes = new Map<string, Placed>();
  const edges: LayoutEdge[] = [];
  (function place(node: LayoutTree, left: number, depth: number) {
    const total = span.get(node.id)!;
    const childrenWidth =
      node.children.reduce((sum, child) => sum + span.get(child.id)!, 0) +
      gapX * (node.children.length - 1);
    let x = left + (total - Math.max(childrenWidth, 0)) / 2;
    for (const child of node.children) {
      place(child, x, depth + 1);
      edges.push({ from: node.id, to: child.id });
      x += span.get(child.id)! + gapX;
    }
    let centre = left + total / 2;
    if (node.children.length) {
      const first = nodes.get(node.children[0]!.id)!;
      const last = nodes.get(node.children[node.children.length - 1]!.id)!;
      centre = (first.x + first.width / 2 + last.x + last.width / 2) / 2;
    }
    nodes.set(node.id, {
      id: node.id,
      x: centre - nodeWidth / 2,
      y: rowY[depth]!,
      width: nodeWidth,
      height: options.height(node.id),
    });
  })(root, 0, 0);

  let company: Placed | undefined;
  if (options.companyHeight !== undefined) {
    const head = nodes.get(root.id)!;
    company = {
      id: COMPANY_NODE,
      x: head.x + head.width / 2 - companyWidth / 2,
      y: 0,
      width: companyWidth,
      height: options.companyHeight,
    };
    edges.unshift({ from: COMPANY_NODE, to: root.id });
  }

  // Shift everything to start at x = 0 (the company may be wider than the tree).
  const all = [...nodes.values(), ...(company ? [company] : [])];
  const minX = Math.min(...all.map((node) => node.x));
  for (const node of all) node.x -= minX;
  const width = Math.max(...all.map((node) => node.x + node.width));
  const height = Math.max(...all.map((node) => node.y + node.height));
  return { nodes, ...(company ? { company } : {}), edges, width, height };
}

/**
 * Where a line from the point below `supervisorId` may end (Task_32): the
 * positions that may then report to it. Not the position itself, not its own
 * supervisors (that would be a circle), not its direct subordinates (nothing
 * would change) and never the top.
 */
export function moveTargets(root: OrgChartNodeView, supervisorId: string): string[] {
  const path: string[] = [];
  (function find(node: OrgChartNodeView, trail: string[]): boolean {
    if (node.id === supervisorId) {
      path.push(...trail, node.id);
      return true;
    }
    return (node.children ?? []).some((child) => find(child, [...trail, node.id]));
  })(root, []);
  const excluded = new Set(path);
  const targets: string[] = [];
  (function walk(node: OrgChartNodeView, parent: string | null) {
    if (!excluded.has(node.id) && parent !== supervisorId && parent !== null) targets.push(node.id);
    for (const child of node.children ?? []) walk(child, node.id);
  })(root, null);
  return targets;
}
