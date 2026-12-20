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

export interface CanvasView {
  x: number;
  y: number;
  zoom: number;
}

/** A box in canvas pixels; the visible part is `width` × `height` from the top left. */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Pans the view just enough that the box lies inside the visible part of the
 * canvas, `pad` away from its edges. Returns the same view when it already does.
 */
export function panToShow(
  view: CanvasView,
  box: ScreenBox,
  visible: { width: number; height: number; pad: number },
): CanvasView {
  const shift = (low: number, high: number, size: number): number => {
    if (low < visible.pad) return visible.pad - low;
    if (high > size - visible.pad) return Math.max(visible.pad - low, size - visible.pad - high);
    return 0;
  };
  const dx = shift(box.left, box.right, visible.width);
  const dy = shift(box.top, box.bottom, visible.height);
  if (dx === 0 && dy === 0) return view;
  return { x: view.x + dx, y: view.y + dy, zoom: view.zoom };
}

/**
 * Task_38: stored positions (key `actor:<id>`, `company`) override the
 * automatic places of the chart. The hierarchy (the lines) stays as it is;
 * positions of nodes that are not shown are ignored.
 */
export function applyPositions(
  layout: ChartLayout,
  positions: ReadonlyMap<string, { x: number; y: number }>,
): ChartLayout {
  if (positions.size === 0) return layout;
  let changed = false;
  const nodes = new Map<string, Placed>();
  for (const [id, placed] of layout.nodes) {
    const point = positions.get(`actor:${id}`);
    if (point) changed = true;
    nodes.set(id, point ? { ...placed, x: point.x, y: point.y } : placed);
  }
  const point = positions.get(COMPANY_NODE);
  const company =
    layout.company && point ? { ...layout.company, x: point.x, y: point.y } : layout.company;
  if (!changed && company === layout.company) return layout;
  const all = [...nodes.values(), ...(company ? [company] : [])];
  return {
    ...layout,
    nodes,
    ...(company ? { company } : {}),
    width: Math.max(layout.width, ...all.map((node) => node.x + node.width)),
    height: Math.max(layout.height, ...all.map((node) => node.y + node.height)),
  };
}

/**
 * Task_38: the line from a supervisor to a subordinate. Below it: from the
 * bottom middle to the top middle with a bend halfway (as Task_32); placed
 * freely elsewhere: a curve between the same two points.
 */
export function edgePath(from: Placed, to: Placed): string {
  const x1 = from.x + from.width / 2;
  const y1 = from.y + from.height;
  const x2 = to.x + to.width / 2;
  const y2 = to.y;
  if (y2 - y1 >= 16) {
    const mid = y1 + (y2 - y1) / 2;
    if (x1 === x2) return `M ${x1} ${y1} V ${y2}`;
    const r = Math.min(8, Math.abs(x2 - x1) / 2, (y2 - y1) / 2);
    const dir = x2 > x1 ? 1 : -1;
    return [
      `M ${x1} ${y1}`,
      `V ${mid - r}`,
      `Q ${x1} ${mid} ${x1 + dir * r} ${mid}`,
      `H ${x2 - dir * r}`,
      `Q ${x2} ${mid} ${x2} ${mid + r}`,
      `V ${y2}`,
    ].join(' ');
  }
  const bend = Math.max(40, Math.abs(y2 - y1) / 2);
  return `M ${x1} ${y1} C ${x1} ${y1 + bend}, ${x2} ${y2 - bend}, ${x2} ${y2}`;
}

/** Task_38: line from a goal (point at its bottom left) to a sub-goal (middle of its left edge). */
export function goalLink(from: { x: number; y: number }, to: { x: number; y: number }): string {
  if (to.y > from.y && to.x >= from.x) return `M ${from.x} ${from.y} V ${to.y} H ${to.x}`;
  const bend = Math.max(30, Math.abs(to.y - from.y) / 2);
  return `M ${from.x} ${from.y} C ${from.x} ${from.y + bend}, ${to.x - bend} ${to.y}, ${to.x} ${to.y}`;
}
