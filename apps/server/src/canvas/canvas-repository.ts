import { eq } from 'drizzle-orm';
import { checkPermission, type CanvasLayoutView, type CanvasPoint } from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { canvasPositions } from '../db/schema.ts';
import { loadHolder, listUnitNodes } from '../permissions/permission-repository.ts';

/**
 * Task_38: the stored positions of the canvas. Nodes without a position keep
 * the automatic arrangement; positions of nodes that are gone are ignored by
 * the page (they cost nothing and come back with an undo of a deactivation).
 * The own view of a person lies in the browser (`apps/web/src/lib/canvas-own-view.ts`).
 */

function toRecord(rows: { nodeKey: string; x: number; y: number }[]): Record<string, CanvasPoint> {
  return Object.fromEntries(rows.map((row) => [row.nodeKey, { x: row.x, y: row.y }]));
}

export async function canvasLayoutView(
  scope: TenantScope,
  viewerId: string,
): Promise<CanvasLayoutView> {
  const shared = await scope.tx
    .select({ nodeKey: canvasPositions.nodeKey, x: canvasPositions.x, y: canvasPositions.y })
    .from(canvasPositions)
    .where(eq(canvasPositions.tenantId, scope.tenantId));
  const viewer = await loadHolder(scope, { kind: 'human', id: viewerId });
  const units = await listUnitNodes(scope);
  return {
    shared: toRecord(shared),
    mayArrange:
      !!viewer && checkPermission(viewer, 'canvas.arrange', [{ type: 'tenant' }], units).allowed,
  };
}
