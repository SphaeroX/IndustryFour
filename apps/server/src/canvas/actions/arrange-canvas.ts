import { and, eq } from 'drizzle-orm';
import { arrangeCanvasInputSchema } from '@industryfour/core';
import { defineAction } from '../../actions/catalog.ts';
import { canvasPositions } from '../../db/schema.ts';

/**
 * Task_38: a node of the shared arrangement to a place, or the automatic
 * arrangement again (`clear`). Company-wide; it never changes the chart itself.
 */
export const arrangeCanvasAction = defineAction({
  name: 'canvas.arrange',
  description:
    'Places a node of the shared org chart canvas (company, position, goal, role, module, module ' +
    'view of a person) at x/y, removes one (remove: true) or with clear: true goes back to the ' +
    'automatic arrangement. Changes no hierarchy and no rights.',
  input: arrangeCanvasInputSchema,
  permission: 'canvas.arrange',
  events: ['canvas.arranged'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const tenantId = ctx.scope.tenantId;
    if (input.clear) {
      await ctx.scope.tx.delete(canvasPositions).where(eq(canvasPositions.tenantId, tenantId));
    } else if (input.remove) {
      await ctx.scope.tx
        .delete(canvasPositions)
        .where(
          and(eq(canvasPositions.tenantId, tenantId), eq(canvasPositions.nodeKey, input.key!)),
        );
    } else {
      const values = {
        x: input.x!,
        y: input.y!,
        movedBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
        movedAt: ctx.clock.now(),
      };
      await ctx.scope.tx
        .insert(canvasPositions)
        .values({ tenantId, nodeKey: input.key!, ...values })
        .onConflictDoUpdate({
          target: [canvasPositions.tenantId, canvasPositions.nodeKey],
          set: values,
        });
    }
    await ctx.record({
      subject: { type: 'tenant', id: tenantId },
      dataClass: 'internal',
      payload: input.clear
        ? { clear: true }
        : input.remove
          ? { key: input.key!, remove: true }
          : { key: input.key!, x: input.x!, y: input.y! },
    });
    return {};
  },
});
