import { randomUUID } from 'node:crypto';
import { modelPriceInputSchema, parseMicrosPerMTok } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { modelPrices } from '../../db/schema.ts';

/**
 * Action "Preis eintragen" (Task_11): a new entry of the price list of AI
 * models, valid from a point in time (default now). Entries are only added;
 * a booked call keeps the rates it used. Company-wide; agents ask for an
 * approval (class money), because a price decides how fast a budget runs out.
 */
export const setModelPriceAction = defineAction({
  name: 'model_price.set',
  description:
    'Adds a price of an AI model (dollar per million tokens) to the price list, valid from a ' +
    'point in time (default now), with the day it was last checked.',
  input: modelPriceInputSchema,
  permission: 'model_price.set',
  events: ['model_price.added'],
  effect: 'write',
  external: false,
  approval: 'for_agents',
  approvalClass: 'money',
  async handler(ctx, input) {
    const rate = (field: 'input' | 'output' | 'cacheWrite5m' | 'cacheWrite1h' | 'cacheRead') => {
      const value = parseMicrosPerMTok(input[field] ?? '0');
      if (value === null) throw new InvalidInputError({ [field]: 'invalid_format' });
      return value;
    };
    const rates = {
      inputMicrosPerMTok: rate('input'),
      outputMicrosPerMTok: rate('output'),
      cacheWrite5mMicrosPerMTok: rate('cacheWrite5m'),
      cacheWrite1hMicrosPerMTok: rate('cacheWrite1h'),
      cacheReadMicrosPerMTok: rate('cacheRead'),
    };
    const validFrom = input.validFrom ? new Date(input.validFrom) : ctx.clock.now();
    if (Number.isNaN(validFrom.getTime())) {
      throw new InvalidInputError({ validFrom: 'invalid_format' });
    }
    const id = randomUUID();
    await ctx.scope.tx.insert(modelPrices).values({
      tenantId: ctx.scope.tenantId,
      id,
      connector: input.connector,
      model: input.model,
      validFrom,
      currency: 'USD',
      ...rates,
      checkedOn: input.checkedOn,
      note: input.note ?? null,
      createdBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'model_price', id },
      payload: {
        priceId: id,
        connector: input.connector,
        validFrom: validFrom.toISOString(),
        currency: 'USD',
        ...rates,
        checkedOn: input.checkedOn,
      },
      // Model names may contain `/`, which the payload does not allow.
      details: { model: input.model, note: input.note ?? null },
    });
    return { priceId: id };
  },
});
