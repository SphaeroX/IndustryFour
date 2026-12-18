import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { sql } from 'drizzle-orm';
import {
  agentActivityTile,
  onTimePermille,
  simulationDay,
  type ComparisonFirmView,
  type ComparisonView,
  type FirmKind,
  type ApiError,
  type FieldErrorCode,
  type SessionView,
  type SimulationScenarioView,
  type SimulationView,
  type MachinesTileView,
  type OeeTileView,
  type OrderBookTileView,
  type SalesBookTileView,
  type StockTileView,
} from '@industryfour/core';
import { agentStates } from '../agents/agent-repository.ts';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';
import { salesBookTile } from '../market/market-repository.ts';
import { companyOee } from '../production/production-repository.ts';
import { bankTile, companyCap, companyStop, runCosts, findRun } from './simulation-repository.ts';
import type { Simulation } from './simulation-service.ts';

/**
 * Routes of the simulation clock (Task_17). Reading needs a session; every
 * change runs an action of the catalog with the permission `simulation.control`
 * (humans only). The step by hand first records who asked, then steps.
 */
export interface SimulationRouteContext {
  db: Database;
  simulation: Simulation;
  anyone: { config: { access: 'authenticated' } };
  action(name: string): { config: { access: { action: string } } };
  inRequest<T>(request: FastifyRequest, fn: (scope: TenantScope) => Promise<T>): Promise<T>;
  identityOf(request: FastifyRequest): { tenantId: string; actorId: string };
  runAction<Result>(
    request: FastifyRequest,
    reply: FastifyReply,
    name: string,
    input: unknown,
  ): Promise<Result | null>;
  setSession(reply: FastifyReply, token: string): void;
  sessionView(tenantId: string, actorId: string): Promise<SessionView | null>;
  validationError(reply: FastifyReply, fields: Record<string, FieldErrorCode>): FastifyReply;
  error(reply: FastifyReply, status: number, body: ApiError): FastifyReply;
  /** Task_18: whether the viewer may see the books (tile "Kontostand"). */
  mayReadLedger(scope: TenantScope, actorId: string): Promise<boolean>;
  /** Task_19: the tile "Lager" for this viewer (null: nothing yet or no `stock.read`). */
  stockTile(scope: TenantScope, actorId: string): Promise<StockTileView | null>;
  /** Task_20: the tile "Auftragsbestand" (null: no market yet or no `customer_request.read`). */
  orderBookTile(scope: TenantScope, actorId: string): Promise<OrderBookTileView | null>;
  salesBookTile(scope: TenantScope, actorId: string): Promise<SalesBookTileView | null>;
  /** Task_21: the tiles "Maschinen" and OEE (null: no machine the viewer may read). */
  machineTiles(
    scope: TenantScope,
    actorId: string,
    now: Date,
    timeZone: string,
  ): Promise<{ machines: MachinesTileView | null; oee: OeeTileView | null }>;
}

/** Task_28: the figures of one firm for the tile "Vergleichsfirma". */
async function firmFigures(
  scope: TenantScope,
  kind: FirmKind,
  now: Date,
  timeZone: string,
): Promise<ComparisonFirmView & { currency: string | null }> {
  const bank = await bankTile(scope, now, timeZone);
  const sales = await salesBookTile(scope);
  const oee = await companyOee(scope);
  const delivered = await scope.tx.execute<{ deliveries: number; on_time: number }>(sql`
    select count(*)::int as deliveries, count(*) filter (where late_days = 0)::int as on_time
    from deliveries where tenant_id = ${scope.tenantId}`);
  const row = delivered.rows[0] ?? { deliveries: 0, on_time: 0 };
  return {
    kind,
    bankMinor: bank?.balanceMinor ?? 0,
    revenueMinor: sales?.revenueMinor ?? 0,
    oeePermille: oee === null ? null : Math.round(oee * 1000),
    onTimePermille: onTimePermille(row.deliveries, row.on_time),
    currency: bank?.currency ?? sales?.currency ?? null,
  };
}

function body(request: FastifyRequest): Record<string, unknown> {
  const value = request.body;
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function registerSimulationRoutes(app: FastifyInstance, ctx: SimulationRouteContext): void {
  const { simulation, anyone, action, inRequest, runAction } = ctx;

  const scenarioViews = (): SimulationScenarioView[] =>
    simulation.scenarios().map(({ scenario }) => ({
      code: scenario.code,
      name: scenario.name,
      summary: scenario.summary,
      seed: scenario.seed,
      startAt: scenario.start.at,
      capital: scenario.capital,
    }));

  async function view(scope: TenantScope, actorId: string): Promise<SimulationView> {
    const run = await findRun(scope);
    if (!run) return { simulated: false };
    const entry = simulation.scenarios().find((item) => item.scenario.code === run.scenarioCode);
    const cap = await companyCap(scope, run.simTime);
    const stop = await companyStop(scope);
    const timeZone = entry?.scenario.start.timeZone ?? 'Europe/Berlin';
    const day = simulationDay(run.startTime, run.simTime, timeZone);
    const mayReadLedger = await ctx.mayReadLedger(scope, actorId);
    let comparison: ComparisonView | null = null;
    if (mayReadLedger && run.rulesTenantId && run.idleTenantId) {
      const own = await firmFigures(scope, 'agents', run.simTime, timeZone);
      const other = (tenantId: string, kind: FirmKind) =>
        withTenant(ctx.db, tenantId, async (sibling) => {
          const siblingRun = await findRun(sibling);
          return firmFigures(sibling, kind, siblingRun?.simTime ?? run.simTime, timeZone);
        });
      const firms = [
        own,
        await other(run.rulesTenantId, 'rules'),
        await other(run.idleTenantId, 'idle'),
      ];
      comparison = {
        day,
        seed: run.seed,
        currency: own.currency ?? entry?.scenario.capital.currency ?? 'EUR',
        firms: firms.map((firm) => ({
          kind: firm.kind,
          bankMinor: firm.bankMinor,
          revenueMinor: firm.revenueMinor,
          oeePermille: firm.oeePermille,
          onTimePermille: firm.onTimePermille,
        })),
      };
    }
    return {
      simulated: true,
      state: run.state as 'paused' | 'running' | 'halted',
      haltReason: run.haltReason as 'budget_exhausted' | 'emergency_stop' | null,
      tick: run.tick,
      simTime: run.simTime.toISOString(),
      day,
      timeZone,
      tempo: run.tempo as 'slow' | 'normal' | 'fast',
      seed: run.seed,
      runNumber: run.runNumber,
      previousTenantId: run.previousTenantId,
      scenario: entry
        ? { code: entry.scenario.code, name: entry.scenario.name, capital: entry.scenario.capital }
        : { code: run.scenarioCode, name: null, capital: null },
      emergencyStop: stop ? { since: stop.stoppedAt.toISOString(), byName: stop.byName } : null,
      cap: cap ? { limitMicros: cap.limitMicros, spentMicros: cap.spentMicros } : null,
      costs: await runCosts(scope, run.simTime, timeZone),
      bank: mayReadLedger ? await bankTile(scope, run.simTime, timeZone) : null,
      stock: await ctx.stockTile(scope, actorId),
      orderBook: await ctx.orderBookTile(scope, actorId),
      salesBook: await ctx.salesBookTile(scope, actorId),
      ...(await ctx.machineTiles(scope, actorId, run.simTime, timeZone)),
      agents: agentActivityTile([...(await agentStates(scope)).values()].map((s) => s.status)),
      comparison,
    };
  }

  // The scenarios a company can start from (control room, reset).
  app.get('/api/scenarios', anyone, async () => scenarioViews());

  app.get('/api/simulation', anyone, async (request) =>
    inRequest(request, (scope) => view(scope, ctx.identityOf(request).actorId)),
  );

  app.post('/api/simulation/start', action('simulation_clock.start'), async (request, reply) => {
    const outcome = await runAction(request, reply, 'simulation_clock.start', body(request));
    if (!outcome) return reply;
    return inRequest(request, (scope) => view(scope, ctx.identityOf(request).actorId));
  });

  app.post('/api/simulation/pause', action('simulation_clock.pause'), async (request, reply) => {
    const outcome = await runAction(request, reply, 'simulation_clock.pause', {});
    if (!outcome) return reply;
    return inRequest(request, (scope) => view(scope, ctx.identityOf(request).actorId));
  });

  app.post(
    '/api/simulation/tempo',
    action('simulation_clock.set_tempo'),
    async (request, reply) => {
      const outcome = await runAction(request, reply, 'simulation_clock.set_tempo', body(request));
      if (!outcome) return reply;
      return inRequest(request, (scope) => view(scope, ctx.identityOf(request).actorId));
    },
  );

  app.post('/api/simulation/step', action('simulation_clock.step'), async (request, reply) => {
    const outcome = await runAction(request, reply, 'simulation_clock.step', {});
    if (!outcome) return reply;
    const tenantId = ctx.identityOf(request).tenantId;
    // A tick of the clock may still run after the pause: the step by hand waits
    // for it and then makes its own step (Task_26).
    const result = await simulation.step(tenantId);
    if (result.status === 'skipped' && result.reason === 'step_running') {
      await simulation.step(tenantId);
    }
    return inRequest(request, (scope) => view(scope, ctx.identityOf(request).actorId));
  });

  app.post('/api/simulation/reset', action('simulation_run.reset'), async (request, reply) => {
    const identity = ctx.identityOf(request);
    const input = body(request);
    const password = typeof input.password === 'string' ? input.password : '';
    if (password === '') return ctx.validationError(reply, { password: 'required' });
    const seed =
      typeof input.seed === 'string' && input.seed.trim() !== '' ? input.seed.trim() : undefined;
    const outcome = await simulation.reset(identity.tenantId, identity.actorId, { password, seed });
    if (outcome.status === 'invalid') return ctx.validationError(reply, outcome.errors);
    if (outcome.status !== 'done') {
      return ctx.error(reply, 403, { error: 'forbidden', reason: outcome.reason });
    }
    // The session moves into the new run; the old one stays readable with its login.
    ctx.setSession(reply, outcome.token);
    return reply.code(201).send(await ctx.sessionView(outcome.tenantId, outcome.actorId));
  });
}
