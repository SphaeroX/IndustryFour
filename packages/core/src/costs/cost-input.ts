import { MAX_AMOUNT_MINOR } from '../money/money.ts';
import { MODEL_CONNECTORS } from '../models/model-call.ts';
import { s, type Infer } from '../validation/schema.ts';
import { COST_CURRENCIES } from './costs.ts';

/**
 * Input of `operating_budget.set` (Task_11): the monthly budget of an agent, or
 * without `actorId` the cap of the whole company. Entered in cent like every
 * amount people type; stored in micro units.
 */
export const operatingBudgetInputSchema = s.object({
  actorId: s.optional(s.uuid({ description: 'The agent; leave out for the company cap.' })),
  amountMinor: s.integer({
    min: 0,
    max: MAX_AMOUNT_MINOR,
    description: 'Budget per calendar month in cent.',
  }),
  currency: s.string({ oneOf: COST_CURRENCIES, description: 'Currency of model costs.' }),
});
export type OperatingBudgetInput = Infer<typeof operatingBudgetInputSchema>;

/** A price as published, e.g. "4" or "0.10" (currency per million tokens). */
export const PRICE_TEXT_PATTERN = /^\d{1,9}([.,]\d{1,6})?$/;
const DAY_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

const price = (description: string) =>
  s.string({ pattern: PRICE_TEXT_PATTERN, maxLength: 20, description });

/**
 * Input of `model_price.set`: a new entry of the price list, valid from a point
 * in time (default: now). Entries are only added, never changed.
 */
export const modelPriceInputSchema = s.object({
  connector: s.string({ oneOf: MODEL_CONNECTORS, description: 'Connector of the model.' }),
  model: s.string({ maxLength: 200, description: 'Model name as in the model settings.' }),
  validFrom: s.optional(
    s.string({ pattern: INSTANT_PATTERN, description: 'Valid from (ISO 8601); default now.' }),
  ),
  input: price('Dollar per million input tokens.'),
  output: price('Dollar per million output tokens.'),
  cacheWrite5m: s.optional(price('Dollar per million tokens written to the cache (5 minutes).')),
  cacheWrite1h: s.optional(price('Dollar per million tokens written to the cache (1 hour).')),
  cacheRead: s.optional(price('Dollar per million tokens read from the cache.')),
  checkedOn: s.string({
    pattern: DAY_PATTERN,
    description: 'Day the price was last checked against the provider (YYYY-MM-DD).',
  }),
  note: s.optional(s.string({ maxLength: 500, description: 'Source or remark.' })),
});
export type ModelPriceInput = Infer<typeof modelPriceInputSchema>;
