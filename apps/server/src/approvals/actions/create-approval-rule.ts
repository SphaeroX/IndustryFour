import { and, eq } from 'drizzle-orm';
import { approvalRuleInputSchema } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { approvalRules } from '../../db/schema.ts';

/** Actions that can never be made to need an approval (deciding itself, the company). */
const NOT_SELECTABLE = /^(approval|approval_rule|standing_approval|tenant)\./;

/**
 * Action "Freigabepflicht festlegen" (Task_08, concept 5.5: the classes can be
 * extended per company): from now on every run of the action needs a human
 * decision in the given class.
 */
export const createApprovalRuleAction = defineAction({
  name: 'approval_rule.create',
  description:
    'Marks an action of the company as needing a human approval in a class (built in or own).',
  input: approvalRuleInputSchema,
  permission: 'approval_rule.create',
  events: ['approval_rule.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (NOT_SELECTABLE.test(input.actionName)) {
      throw new InvalidInputError({ actionName: 'not_selectable' });
    }
    const [existing] = await ctx.scope.tx
      .select({ actionName: approvalRules.actionName })
      .from(approvalRules)
      .where(
        and(
          eq(approvalRules.tenantId, ctx.scope.tenantId),
          eq(approvalRules.actionName, input.actionName),
        ),
      );
    if (existing) throw new InvalidInputError({ actionName: 'taken' });
    if (ctx.actor.kind === 'system') throw new InvalidInputError({ actionName: 'not_allowed' });
    await ctx.scope.tx.insert(approvalRules).values({
      tenantId: ctx.scope.tenantId,
      actionName: input.actionName,
      approvalClass: input.approvalClass,
      decisionHours: input.decisionHours ?? null,
      createdBy: ctx.actor.id,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'approval_rule', id: input.actionName },
      payload: {
        actionName: input.actionName,
        approvalClass: input.approvalClass,
        decisionHours: input.decisionHours ?? null,
      },
    });
    return { actionName: input.actionName };
  },
});
