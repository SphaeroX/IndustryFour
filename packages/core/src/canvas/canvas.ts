import { s, type Infer } from '../validation/schema.ts';

/**
 * Task_38: the free arrangement of the canvas (docs/research is not needed;
 * decisions in Roadmap/Archiv/Task_38.md). Every node has a key of kind and
 * id; a stored position overrides the automatic one. The company keeps one
 * shared arrangement (changed only with `canvas.arrange`); on top of it every
 * person may keep an own view in the browser. Moving a node never changes the hierarchy.
 */

/** Task_40: `view` is a module view attached to a person (`view:<actor>.<module>`). */
export const CANVAS_NODE_KINDS = ['actor', 'goal', 'role', 'module', 'view', 'setting'] as const;
export type CanvasNodeKind = (typeof CANVAS_NODE_KINDS)[number] | 'company';

/** Raster the positions snap to, in canvas pixels. */
export const CANVAS_GRID = 8;
/** Largest coordinate (keeps stored values sane). */
export const CANVAS_MAX = 100_000;

const KEY_PATTERN =
  /^(company|(actor|goal|role|module):[A-Za-z0-9_.-]{1,64}|view:[A-Za-z0-9-]{1,64}\.[a-z_]{1,32}|setting:[a-z_]{1,32})$/;

export function canvasNodeKey(kind: CanvasNodeKind, id?: string): string {
  return kind === 'company' ? 'company' : `${kind}:${id}`;
}

export interface CanvasPoint {
  x: number;
  y: number;
}

/** The positions in force for one person: the own view wins over the shared arrangement. */
export function effectivePositions(
  shared: Readonly<Record<string, CanvasPoint>>,
  own: Readonly<Record<string, CanvasPoint>>,
): Map<string, CanvasPoint> {
  const result = new Map<string, CanvasPoint>(Object.entries(shared));
  for (const [key, point] of Object.entries(own)) result.set(key, point);
  return result;
}

export function snapToGrid(point: CanvasPoint): CanvasPoint {
  const snap = (value: number) =>
    Math.min(CANVAS_MAX, Math.max(0, Math.round(value / CANVAS_GRID) * CANVAS_GRID));
  return { x: snap(point.x), y: snap(point.y) };
}

/**
 * Input of `canvas.arrange` and of the own view in the browser: one node to a place,
 * or `clear` for the automatic arrangement again.
 */
export const arrangeCanvasInputSchema = s.object(
  {
    key: s.optional(
      s.string({ pattern: KEY_PATTERN, maxLength: 80, description: 'Node, e.g. actor:<id>' }),
    ),
    x: s.optional(s.integer({ min: 0, max: CANVAS_MAX, description: 'Left edge in pixels' })),
    y: s.optional(s.integer({ min: 0, max: CANVAS_MAX, description: 'Top edge in pixels' })),
    clear: s.optional(
      s.boolean({ description: 'true: forget all positions (automatic arrangement)' }),
    ),
    remove: s.optional(
      s.boolean({ description: 'true: forget the position of `key` (a module view goes away)' }),
    ),
  },
  {
    rules(value) {
      if (value.clear) return {};
      if (value.remove) return value.key === undefined ? { key: 'required' as const } : {};
      return {
        ...(value.key === undefined ? { key: 'required' as const } : {}),
        ...(value.x === undefined ? { x: 'required' as const } : {}),
        ...(value.y === undefined ? { y: 'required' as const } : {}),
      };
    },
  },
);
export type ArrangeCanvasInput = Infer<typeof arrangeCanvasInputSchema>;

/** GET /api/canvas: the shared arrangement and whether the viewer may change it. */
export interface CanvasLayoutView {
  shared: Record<string, CanvasPoint>;
  mayArrange: boolean;
}
