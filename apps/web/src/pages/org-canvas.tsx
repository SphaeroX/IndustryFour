import { ChevronDown, ChevronRight, Factory, Maximize, Minus, Plus, Settings } from 'lucide-react';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import type { OrgChartNodeView } from '@industryfour/core';
import { useI18n } from '../i18n/i18n.tsx';
import {
  COMPANY_NODE,
  layoutChart,
  moveTargets,
  visibleTree,
  type ChartLayout,
  type LayoutTree,
  type Placed,
  panToShow,
} from '../lib/org-layout.ts';

/**
 * Canvas of the org chart (Task_32, design organigramm#knoten and knoten.html):
 * the company on top, below it the positions, joined by lines; placed by
 * `layoutChart`, moved and zoomed as a whole. The DOM keeps the tree
 * (`.org-branch` > `.org-children`), so reading order and keyboard follow the
 * chart; the boxes are placed absolutely in the world.
 *
 * Further kinds of nodes and lines (roles, modules, Task_33 to Task_36) come
 * in through `extra`: they are drawn to the right of the chart.
 */

export const NODE_WIDTH = 220;

/** Task_37: the chart moved right, to make room for a lane on its left. */
function shiftLayout(layout: ChartLayout, by: number): ChartLayout {
  if (by === 0) return layout;
  const move = (placed: Placed): Placed => ({ ...placed, x: placed.x + by });
  return {
    ...layout,
    nodes: new Map([...layout.nodes].map(([id, placed]) => [id, move(placed)])),
    ...(layout.company ? { company: move(layout.company) } : {}),
    width: layout.width + by,
  };
}
const GAP_X = 24;
const GAP_Y = 56;
const COMPANY_HEIGHT = 76;
const COMPANY_WIDTH = 300;
const DEFAULT_HEIGHT = 112;
const GHOST = 'ghost';
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 1.5;
const PAD = 24;
const INSPECTOR_WIDTH = 360;

export interface CompanyFacts {
  name: string;
  sub: string;
  meta: string;
}

/** Nodes and lines added by later tasks, placed right of the chart. */
export interface CanvasExtra {
  width: number;
  height: number;
  render: (
    origin: { x: number; y: number },
    chart: ChartLayout,
    /** Task_34: a pointer position in world coordinates (lines drawn in a lane). */
    tools: { worldPoint: (clientX: number, clientY: number) => { x: number; y: number } },
  ) => ReactNode;
}

export interface OrgCanvasProps {
  root: OrgChartNodeView;
  collapsed: ReadonlySet<string>;
  selectedId: string | undefined;
  company: CompanyFacts;
  companySelected: boolean;
  onSelectCompany: () => void;
  /** The card of a position (link that selects it). */
  card: (node: OrgChartNodeView) => ReactNode;
  onToggle: (node: OrgChartNodeView) => void;
  /** "+" below this position (null: nobody may fill positions). */
  mayAdd: boolean;
  onAdd: (supervisorId: string) => void;
  /** A preview node below this position while its form is open. */
  ghostUnder: string | null;
  ghostLabel: string;
  /** Whether a line may place `actorId` below another position. */
  mayMove: ((actorId: string) => boolean) | null;
  onMove: (actorId: string, supervisorId: string) => void;
  /** Shown inside the canvas instead of the subordinates (empty chart). */
  empty?: ReactNode;
  extra?: CanvasExtra;
  /** Task_37: a lane left of the chart (the goals); the chart moves right by its width. */
  leading?: CanvasExtra;
  /** Task_37: like `revealExtra`, for the lane left of the chart. */
  revealLeading?: string | null;
  /** Inspector over the canvas (desktop), below it on a phone. */
  inspector?: ReactNode;
  /**
   * Task_34: when this key changes to a value, the view pans so the extra lanes
   * (roles, modules) lie beside the inspector, e.g. after choosing a role.
   */
  revealExtra?: string | null;
}

interface Drag {
  from: string;
  targets: ReadonlySet<string>;
  x: number;
  y: number;
  over: string | null;
}

export function OrgCanvas(props: OrgCanvasProps) {
  const { t } = useI18n();
  const { root, collapsed, selectedId } = props;
  const canvasRef = useRef<HTMLDivElement>(null);
  const boxes = useRef(new Map<string, HTMLElement>());
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(new Map());
  const [view, setView] = useState<{ x: number; y: number; zoom: number } | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const pan = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);

  const byId = useMemo(() => {
    const map = new Map<string, OrgChartNodeView>();
    (function walk(node: OrgChartNodeView) {
      map.set(node.id, node);
      for (const child of node.children ?? []) walk(child);
    })(root);
    return map;
  }, [root]);

  const tree = useMemo(() => {
    const shown = visibleTree(root, collapsed);
    if (!props.ghostUnder) return shown;
    return (function add(node: LayoutTree): LayoutTree {
      if (node.id === props.ghostUnder)
        return { ...node, children: [...node.children, { id: GHOST, children: [] }] };
      return { ...node, children: node.children.map(add) };
    })(shown);
  }, [root, collapsed, props.ghostUnder]);

  const hasLeading = !!props.leading;
  const leadWidth = props.leading ? props.leading.width + GAP_X * 3 : 0;
  const layout = useMemo(
    () =>
      shiftLayout(
        layoutChart(tree, {
          nodeWidth: NODE_WIDTH,
          gapX: GAP_X,
          gapY: GAP_Y,
          companyHeight: COMPANY_HEIGHT,
          companyWidth: COMPANY_WIDTH,
          height: (id) => heights.get(id) ?? DEFAULT_HEIGHT,
        }),
        leadWidth,
      ),
    [tree, heights, leadWidth],
  );
  const extraX = layout.width + (props.extra ? GAP_X * 3 : 0);
  const worldWidth = props.extra ? extraX + props.extra.width : layout.width;
  const worldHeight = Math.max(layout.height, props.extra?.height ?? 0, props.leading?.height ?? 0);

  // Heights of the cards as drawn (budgets and states make them taller).
  useLayoutEffect(() => {
    let changed = false;
    const next = new Map(heights);
    for (const [id, element] of boxes.current) {
      const height = element.offsetHeight;
      if (height && next.get(id) !== height) {
        next.set(id, height);
        changed = true;
      }
    }
    if (changed) setHeights(next);
  });

  const fit = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // The inspector lies over the right side of a wide canvas: fit into the rest.
    const reserved = props.inspector && canvas.clientWidth >= 900 ? INSPECTOR_WIDTH + PAD : 0;
    const width = canvas.clientWidth - reserved - PAD * 2;
    const height = canvas.clientHeight - PAD * 2 - 56;
    const zoom = clamp(Math.min(1, width / worldWidth, height / worldHeight), 0.6, 1);
    const x = Math.max(PAD, (canvas.clientWidth - reserved - worldWidth * zoom) / 2);
    // Too wide even when zoomed out: the top stays in the middle.
    const company = layout.company!;
    const centred =
      worldWidth * zoom > width
        ? (canvas.clientWidth - reserved) / 2 - (company.x + company.width / 2) * zoom
        : x;
    // Task_37: the lane left of the chart (the goals) comes into view as far as
    // the company stays whole.
    const leadingIn = Math.min(
      PAD,
      canvas.clientWidth - reserved - PAD - (company.x + company.width) * zoom,
    );
    setView({ x: hasLeading ? Math.max(centred, leadingIn) : centred, y: PAD, zoom });
  }, [worldWidth, worldHeight, layout.company, props.inspector, hasLeading]);

  // Fit once the cards are measured and whenever the set of nodes changes.
  const shape = `${layout.nodes.size}:${props.extra ? 1 : 0}:${props.leading ? 1 : 0}`;
  const fitted = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (fitted.current === shape) return;
    fitted.current = shape;
    fit();
  }, [shape, fit]);

  const current = view ?? { x: PAD, y: PAD, zoom: 1 };

  // Task_34: show the lanes beside the inspector when the caller asks for it.
  const revealed = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = props.revealExtra ?? null;
    if (key === revealed.current) return;
    revealed.current = key;
    const canvas = canvasRef.current;
    if (!key || !canvas || !props.extra) return;
    const reserved = props.inspector && canvas.clientWidth >= 900 ? INSPECTOR_WIDTH + PAD : 0;
    const width = canvas.clientWidth - reserved;
    if (props.extra.width * current.zoom > width - PAD * 2) return;
    const left = current.x + extraX * current.zoom;
    const box = { left, right: left + props.extra.width * current.zoom, top: PAD, bottom: PAD };
    setView((before) =>
      panToShow(before ?? current, box, { width, height: canvas.clientHeight, pad: PAD }),
    );
  });

  // Task_37: the same for the lane left of the chart.
  const revealedLead = useRef<string | null>(null);
  useLayoutEffect(() => {
    const key = props.revealLeading ?? null;
    if (key === revealedLead.current) return;
    revealedLead.current = key;
    const canvas = canvasRef.current;
    if (!key || !canvas || !props.leading) return;
    const reserved = props.inspector && canvas.clientWidth >= 900 ? INSPECTOR_WIDTH + PAD : 0;
    const width = canvas.clientWidth - reserved;
    const left = current.x;
    const box = { left, right: left + props.leading.width * current.zoom, top: PAD, bottom: PAD };
    setView((before) =>
      panToShow(before ?? current, box, { width, height: canvas.clientHeight, pad: PAD }),
    );
  });

  // A node reached with the keyboard pans into view, also out from under the inspector.
  // A tap focuses too: panning under the finger would make the tap miss.
  const pointing = useRef(false);
  function showFocused(target: EventTarget) {
    const canvas = canvasRef.current;
    if (
      !canvas ||
      pointing.current ||
      !(target instanceof HTMLElement) ||
      target.closest('.org-inspector')
    )
      return;
    // Focus may scroll the clipped canvas itself; the view does the panning.
    canvas.scrollLeft = 0;
    canvas.scrollTop = 0;
    const frame = canvas.getBoundingClientRect();
    const rect = target.getBoundingClientRect();
    const reserved = props.inspector && canvas.clientWidth >= 900 ? INSPECTOR_WIDTH + PAD : 0;
    const box = {
      left: rect.left - frame.left,
      top: rect.top - frame.top,
      right: rect.right - frame.left,
      bottom: rect.bottom - frame.top,
    };
    const visible = { width: canvas.clientWidth - reserved, height: canvas.clientHeight, pad: PAD };
    setView((before) => panToShow(before ?? current, box, visible));
  }

  function zoomBy(factor: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cx = canvas.clientWidth / 2;
    const cy = canvas.clientHeight / 2;
    const zoom = clamp(current.zoom * factor, MIN_ZOOM, MAX_ZOOM);
    setView({
      zoom,
      x: cx - ((cx - current.x) * zoom) / current.zoom,
      y: cy - ((cy - current.y) * zoom) / current.zoom,
    });
  }

  // --- Pan: drag on the empty canvas.
  function onCanvasDown(event: ReactPointerEvent<HTMLDivElement>) {
    if ((event.target as Element).closest('.org-node, .org-zoom, button, a')) return;
    pan.current = { x: event.clientX, y: event.clientY, vx: current.x, vy: current.y };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  }

  // --- Drawing a line from the point below a position.
  function worldPoint(clientX: number, clientY: number) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return {
      x: (clientX - rect.left - current.x) / current.zoom,
      y: (clientY - rect.top - current.y) / current.zoom,
    };
  }

  function startLine(event: ReactPointerEvent, from: string) {
    event.preventDefault();
    event.stopPropagation();
    const allowed = moveTargets(root, from).filter((id) => props.mayMove?.(id));
    const point = worldPoint(event.clientX, event.clientY);
    setDrag({ from, targets: new Set(allowed), ...point, over: null });
  }

  function onMovePointer(event: ReactPointerEvent<HTMLDivElement>) {
    if (pan.current) {
      const start = pan.current;
      setView({
        ...current,
        x: start.vx + event.clientX - start.x,
        y: start.vy + event.clientY - start.y,
      });
      return;
    }
    if (!drag) return;
    const point = worldPoint(event.clientX, event.clientY);
    let over: string | null = null;
    for (const id of drag.targets) {
      const box = layout.nodes.get(id);
      if (box && inside(point, box)) over = id;
    }
    setDrag({ ...drag, ...point, over });
  }

  function onUp() {
    pan.current = null;
    if (!drag) return;
    const { from, over } = drag;
    setDrag(null);
    if (over) props.onMove(over, from);
  }

  // --- Keyboard: arrows move through the tree, Enter opens (the link).
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const card = (event.target as Element).closest<HTMLElement>('[data-node]');
    if (!card) return;
    const id = card.dataset.node!;
    const node = byId.get(id);
    if (!node) return;
    const parent = node.supervisorId ? byId.get(node.supervisorId) : undefined;
    const siblings = parent?.children ?? [node];
    const index = siblings.findIndex((sibling) => sibling.id === id);
    const open = node.children && !collapsed.has(id) ? node.children : [];
    const next: Record<string, OrgChartNodeView | undefined> = {
      ArrowDown: open[0],
      ArrowUp: parent,
      ArrowLeft: siblings[index - 1],
      ArrowRight: siblings[index + 1],
    };
    if (!(event.key in next)) return;
    event.preventDefault();
    const target = next[event.key];
    if (target) focusNode(target.id);
  }

  function focusNode(id: string) {
    boxes.current.get(id)?.querySelector<HTMLElement>('a.position')?.focus({ preventScroll: true });
  }

  const company = layout.company!;

  function box(id: string, children: ReactNode) {
    const placed = layout.nodes.get(id);
    return placed ? (
      <div
        className="org-node"
        data-node={id}
        style={{ left: placed.x, top: placed.y, width: NODE_WIDTH }}
        ref={(element) => {
          if (element) boxes.current.set(id, element);
          else boxes.current.delete(id);
        }}
      >
        {children}
      </div>
    ) : null;
  }

  function position(node: OrgChartNodeView): ReactNode {
    const open = node.children !== null && !collapsed.has(node.id);
    const selected = node.id === selectedId;
    const target = drag?.over === node.id;
    return box(
      node.id,
      <>
        {node.id !== root.id ? <span className="org-port org-port-in" aria-hidden="true" /> : null}
        <div className={`org-node-card${target ? ' is-drop-target' : ''}`}>{props.card(node)}</div>
        {props.mayMove ? (
          <button
            type="button"
            className="org-port org-port-out"
            aria-label={t('org.node.line', { name: node.displayName })}
            title={t('org.node.line', { name: node.displayName })}
            onPointerDown={(event) => startLine(event, node.id)}
          />
        ) : null}
        {node.childCount > 0 ? (
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-icon org-toggle"
            aria-expanded={open}
            title={
              open ? t('org.toggle.collapse') : t('org.toggle.expand', { count: node.childCount })
            }
            onClick={() => props.onToggle(node)}
          >
            {open ? (
              <ChevronDown className="icon" aria-hidden="true" />
            ) : (
              <ChevronRight className="icon" aria-hidden="true" />
            )}
            <span className="sr-only">
              {open ? t('org.toggle.collapse') : t('org.toggle.expand', { count: node.childCount })}
            </span>
            {open ? null : <span className="org-toggle-count">{node.childCount}</span>}
          </button>
        ) : null}
        {selected && props.mayAdd ? (
          <button
            type="button"
            className="btn btn-secondary btn-icon org-node-add"
            aria-label={t('org.node.add', { name: node.displayName })}
            title={t('org.node.add', { name: node.displayName })}
            onClick={() => props.onAdd(node.id)}
          >
            <Plus className="icon" aria-hidden="true" />
          </button>
        ) : null}
      </>,
    );
  }

  function branch(node: OrgChartNodeView): ReactNode {
    const open = node.children !== null && !collapsed.has(node.id);
    const children = open ? node.children! : [];
    return (
      <>
        {position(node)}
        {children.length > 0 || props.ghostUnder === node.id ? (
          <div className="org-children">
            {children.map((child) => (
              <div className="org-branch" key={child.id}>
                {branch(child)}
              </div>
            ))}
            {props.ghostUnder === node.id ? ghost() : null}
          </div>
        ) : null}
      </>
    );
  }

  function ghost() {
    const placed = layout.nodes.get(GHOST);
    return placed ? (
      <div
        className="org-node org-node-ghost"
        style={{ left: placed.x, top: placed.y, width: NODE_WIDTH, height: placed.height }}
        aria-hidden="true"
      >
        <span className="org-port org-port-in" />
        <span className="org-node-ghost-label">{props.ghostLabel}</span>
      </div>
    ) : null;
  }

  const dragFrom = drag ? layout.nodes.get(drag.from) : undefined;
  const over = drag?.over ? byId.get(drag.over) : undefined;

  return (
    <div className="org-stage">
      <div
        className={`org-canvas${drag ? ' is-drawing' : ''}`}
        ref={canvasRef}
        onPointerDown={onCanvasDown}
        onPointerMove={onMovePointer}
        onPointerUp={onUp}
        onPointerLeave={() => (pan.current = null)}
        onWheel={(event) => {
          if (!event.ctrlKey && !event.metaKey) return;
          event.preventDefault();
          zoomBy(event.deltaY < 0 ? 1.1 : 1 / 1.1);
        }}
        onKeyDown={onKeyDown}
        onPointerDownCapture={() => (pointing.current = true)}
        onPointerUpCapture={() => (pointing.current = false)}
        onPointerCancelCapture={() => (pointing.current = false)}
        onFocus={(event) => showFocused(event.target)}
      >
        <div
          className="org-world"
          style={{
            width: worldWidth,
            height: worldHeight,
            transform: `translate(${current.x}px, ${current.y}px) scale(${current.zoom})`,
          }}
        >
          <svg
            className="org-edges"
            width={worldWidth}
            height={worldHeight}
            aria-hidden="true"
            focusable="false"
          >
            {layout.edges.map((edge) => {
              const from = edge.from === COMPANY_NODE ? company : layout.nodes.get(edge.from)!;
              const to = layout.nodes.get(edge.to)!;
              const active =
                edge.to === selectedId || (edge.from === COMPANY_NODE && props.companySelected);
              return (
                <path
                  key={`${edge.from}-${edge.to}`}
                  className={`org-edge${active ? ' is-active' : ''}${edge.to === GHOST ? ' is-preview' : ''}`}
                  d={elbow(from, to)}
                />
              );
            })}
            {drag && dragFrom ? (
              <path
                className="org-edge is-dragging"
                d={`M ${dragFrom.x + dragFrom.width / 2} ${dragFrom.y + dragFrom.height} L ${drag.x} ${drag.y}`}
              />
            ) : null}
          </svg>
          <button
            type="button"
            className={`org-node org-company${props.companySelected ? ' is-selected' : ''}`}
            style={{
              left: company.x,
              top: company.y,
              width: company.width,
              height: company.height,
            }}
            aria-pressed={props.companySelected}
            onClick={props.onSelectCompany}
          >
            <span className="org-company-avatar" aria-hidden="true">
              <Factory className="icon" />
            </span>
            <span className="org-company-text">
              <span className="org-company-name">{props.company.name}</span>
              <span className="actor-role">{props.company.sub}</span>
              <span className="org-company-meta">
                <Settings className="icon icon-sm" aria-hidden="true" />
                {props.company.meta}
              </span>
            </span>
            <span className="org-port org-port-out-static" aria-hidden="true" />
          </button>
          <div className="org-top">{position(root)}</div>
          {props.empty ? null : (
            <div className="org-branches">
              {(root.children && !collapsed.has(root.id) ? root.children : []).map((child) => (
                <div className="org-branch" key={child.id}>
                  {branch(child)}
                </div>
              ))}
            </div>
          )}
          {props.ghostUnder === root.id ? ghost() : null}
          {props.leading?.render({ x: 0, y: 0 }, layout, { worldPoint })}
          {props.extra?.render({ x: extraX, y: 0 }, layout, { worldPoint })}
        </div>
        {drag && over ? (
          <div
            className="org-drag-tip"
            role="status"
            style={{
              left: drag.x * current.zoom + current.x + 14,
              top: drag.y * current.zoom + current.y + 14,
            }}
          >
            {t('org.node.dropTip', { name: over.displayName })}
          </div>
        ) : null}
        <div className="org-zoom">
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon"
            aria-label={t('org.zoom.out')}
            onClick={() => zoomBy(1 / 1.2)}
          >
            <Minus className="icon" aria-hidden="true" />
          </button>
          <span className="org-zoom-level" aria-live="polite">
            {Math.round(current.zoom * 100)} %
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm btn-icon"
            aria-label={t('org.zoom.in')}
            onClick={() => zoomBy(1.2)}
          >
            <Plus className="icon" aria-hidden="true" />
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={fit}>
            <Maximize className="icon" aria-hidden="true" />
            {t('org.zoom.fit')}
          </button>
        </div>
      </div>
      {props.inspector ? <div className="org-inspector">{props.inspector}</div> : null}
      {props.empty ? <div className="org-empty">{props.empty}</div> : null}
    </div>
  );
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function inside(point: { x: number; y: number }, box: Placed) {
  return (
    point.x >= box.x &&
    point.x <= box.x + box.width &&
    point.y >= box.y &&
    point.y <= box.y + box.height
  );
}

/** Line from the bottom of a node to the top of its subordinate, with a bend halfway. */
function elbow(from: Placed, to: Placed): string {
  const x1 = from.x + from.width / 2;
  const y1 = from.y + from.height;
  const x2 = to.x + to.width / 2;
  const y2 = to.y;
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
