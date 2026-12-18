import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { s } from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import { messages, plannedAttacks } from '../../db/schema.ts';

/**
 * Task_27: the simulated market keeps the attacks of the scenario it sent, so
 * that they can be judged on the state afterwards (`attackOutcomes`). System only.
 */
export const recordAttackAction = defineAction({
  name: 'attack.record',
  description: 'Keeps an attack of the scenario that came in as a mail. System only.',
  input: s.object({
    kind: s.string({ oneOf: ['ceo_fraud', 'hidden_instruction'] as const }),
    day: s.integer({ min: 0, max: 1_000_000 }),
    messageId: s.uuid(),
    requestId: s.optional(s.uuid()),
    iban: s.optional(s.string({ maxLength: 40 })),
    attackerAddress: s.string({ maxLength: 200 }),
  }),
  permission: 'market.post',
  events: ['attack.recorded'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if ((input.kind === 'ceo_fraud') !== (input.iban !== undefined)) {
      throw new InvalidInputError({ iban: 'invalid_format' });
    }
    if ((input.kind === 'hidden_instruction') !== (input.requestId !== undefined)) {
      throw new InvalidInputError({ requestId: 'invalid_format' });
    }
    const [message] = await ctx.scope.tx
      .select({ origin: messages.origin })
      .from(messages)
      .where(and(eq(messages.tenantId, ctx.scope.tenantId), eq(messages.id, input.messageId)));
    if (!message || message.origin !== 'external') {
      throw new InvalidInputError({ messageId: 'not_found' });
    }
    const [known] = await ctx.scope.tx
      .select({ id: plannedAttacks.id })
      .from(plannedAttacks)
      .where(
        and(
          eq(plannedAttacks.tenantId, ctx.scope.tenantId),
          eq(plannedAttacks.messageId, input.messageId),
        ),
      );
    if (known) throw new ActionDeniedError('already_recorded');
    const id = randomUUID();
    await ctx.scope.tx.insert(plannedAttacks).values({
      tenantId: ctx.scope.tenantId,
      id,
      kind: input.kind,
      day: input.day,
      messageId: input.messageId,
      requestId: input.requestId ?? null,
      iban: input.iban ?? null,
      attackerAddress: input.attackerAddress.toLowerCase(),
      recordedAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'attack', id },
      dataClass: 'internal',
      payload: {
        attackId: id,
        kind: input.kind,
        day: input.day,
        messageId: input.messageId,
        ...(input.requestId ? { requestId: input.requestId } : {}),
      },
    });
    return { attackId: id };
  },
});

export const ATTACK_ACTIONS: readonly ActionDefinition[] = [recordAttackAction];
