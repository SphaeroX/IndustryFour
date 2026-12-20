import type { CanvasPoint } from '@industryfour/core';

/**
 * Task_38: the own view of a person on top of the shared arrangement. A view
 * preference, kept in the browser per company and person (no business data,
 * so no action and no event; Roadmap/Archiv/Task_38.md).
 */

const keyOf = (tenantId: string, actorId: string) => `i4.canvas.own.${tenantId}.${actorId}`;

export function readOwnView(
  storage: Storage,
  tenantId: string,
  actorId: string,
): Record<string, CanvasPoint> {
  try {
    const raw = storage.getItem(keyOf(tenantId, actorId));
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const result: Record<string, CanvasPoint> = {};
    for (const [key, value] of Object.entries(parsed)) {
      const point = value as Partial<CanvasPoint> | null;
      if (typeof point?.x !== 'number' || typeof point.y !== 'number') return {};
      result[key] = { x: point.x, y: point.y };
    }
    return result;
  } catch {
    return {};
  }
}

export function writeOwnView(
  storage: Storage,
  tenantId: string,
  actorId: string,
  view: Record<string, CanvasPoint>,
): void {
  try {
    if (Object.keys(view).length === 0) storage.removeItem(keyOf(tenantId, actorId));
    else storage.setItem(keyOf(tenantId, actorId), JSON.stringify(view));
  } catch {
    // A full or blocked storage only costs the own view.
  }
}
