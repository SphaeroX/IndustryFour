import { sql } from 'drizzle-orm';
import {
  marketResearch,
  simulationDay,
  type MarketConnector,
  type MarketCustomer,
  type MarketKnobs,
  type MarketProductKind,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { campaignsOf } from './actions/market-actions.ts';

/**
 * The simulated market of a company (Task_20). Market research answers from
 * the rule set the first step took over from the scenario (`market_worlds`),
 * with the uncertainty of the scenario: estimates, never the true parameters
 * (docs/research/Task_20-markt-nachfrage.md, section 2.7). Reads only.
 */
export const simulatedMarket: MarketConnector<TenantScope> = {
  kind: 'market',
  variant: 'simulated',
  async research(scope, at) {
    const rows = await scope.tx.execute<{
      seed: string;
      model: {
        startAt: string;
        timeZone: string;
        kinds: MarketProductKind[];
        customers: MarketCustomer[];
        knobs: MarketKnobs;
      };
    }>(sql`select seed, model from market_worlds where tenant_id = ${scope.tenantId}`);
    const world = rows.rows[0];
    if (!world) return null;
    const { model } = world;
    const day = Math.max(0, simulationDay(new Date(model.startAt), at, model.timeZone));
    return marketResearch({
      seed: BigInt(world.seed),
      day,
      kinds: model.kinds,
      customers: model.customers,
      knobs: model.knobs,
      campaigns: await campaignsOf(scope),
    });
  },
};
