import { eq } from 'drizzle-orm';
import {
  FIRM_KINDS,
  s,
  SCENARIO_CODE,
  SIMULATION_HALT_REASONS,
  SIMULATION_TEMPOS,
  TICK_MS,
  type EventActor,
  type JsonObject,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionCatalog,
} from '../../actions/catalog.ts';
import { simulationRuns } from '../../db/schema.ts';
import { companyCap, companyStopped, findRun } from '../simulation-repository.ts';

/**
 * Actions of the simulation clock (Task_17, docs/research/Task_17-simulationsuhr-wiederholbarkeit.md).
 * Humans with `simulation.control` start, pause, step and set the tempo; the
 * system creates a run and moves the clock (`simulation.dispatch`). Agents
 * never steer the time of their world (AGENT_FORBIDDEN_TOOLS, humans-only).
 */

function requireHuman(actor: EventActor): string {
  if (actor.kind !== 'human') throw new ActionDeniedError('humans_only');
  return actor.id;
}

const SUBJECT = (tenantId: string) => ({ type: 'simulation_run', id: tenantId });

export const createRunAction = defineAction({
  name: 'simulation_run.create',
  description: 'Creates the simulation run of a company started from a scenario. System only.',
  input: s.object({
    scenarioCode: s.string({ pattern: SCENARIO_CODE }),
    scenarioHash: s.string({ pattern: /^[0-9a-f]{64}$/ }),
    seed: s.string({ pattern: /^(0|[1-9][0-9]{0,19})$/ }),
    baseLabel: s.string({ maxLength: 63 }),
    runNumber: s.integer({ min: 1, max: 100_000 }),
    previousTenantId: s.optional(s.uuid()),
    startTime: s.string({ maxLength: 40 }),
    // Task_28: a comparison firm and the company of the agents it belongs to.
    firmKind: s.optional(s.string({ oneOf: FIRM_KINDS })),
    comparisonOf: s.optional(s.uuid()),
  }),
  permission: 'simulation.dispatch',
  events: ['simulation_run.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const start = new Date(input.startTime);
    if (Number.isNaN(start.getTime())) throw new InvalidInputError({ startTime: 'invalid_format' });
    if (await findRun(ctx.scope)) throw new ActionDeniedError('run_exists');
    const firmKind = input.firmKind ?? 'agents';
    if ((firmKind === 'agents') !== (input.comparisonOf === undefined)) {
      throw new InvalidInputError({ comparisonOf: 'not_allowed' });
    }
    const now = ctx.clock.now();
    await ctx.scope.tx.insert(simulationRuns).values({
      tenantId: ctx.scope.tenantId,
      scenarioCode: input.scenarioCode,
      scenarioHash: input.scenarioHash,
      seed: input.seed,
      baseLabel: input.baseLabel,
      runNumber: input.runNumber,
      previousTenantId: input.previousTenantId ?? null,
      startTime: start,
      tick: 0,
      simTime: start,
      state: 'paused',
      haltReason: null,
      tempo: 'normal',
      createdAt: now,
      updatedAt: now,
      firmKind,
      comparisonOf: input.comparisonOf ?? null,
      rulesTenantId: null,
      idleTenantId: null,
    });
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: {
        scenarioCode: input.scenarioCode,
        scenarioHash: input.scenarioHash,
        seed: input.seed,
        runNumber: input.runNumber,
        previousTenantId: input.previousTenantId ?? null,
        startTime: start.toISOString(),
        firmKind,
        comparisonOf: input.comparisonOf ?? null,
      },
    });
    return { tenantId: ctx.scope.tenantId };
  },
});

/**
 * Task_28: links the company of the agents with its two comparison firms (same
 * scenario, same seed, own companies). Once; system only.
 */
export const linkComparisonAction = defineAction({
  name: 'simulation_run.link_comparison',
  description:
    'Links the company of the agents with its comparison firms (rules, nobody acts). System only.',
  input: s.object({ rulesTenantId: s.uuid(), idleTenantId: s.uuid() }),
  permission: 'simulation.dispatch',
  events: ['simulation_run.comparison_linked'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const run = await findRun(ctx.scope);
    if (!run) throw new ActionDeniedError('no_simulation_run');
    if (run.firmKind !== 'agents' || run.rulesTenantId !== null) {
      throw new ActionDeniedError('already_linked');
    }
    await ctx.scope.tx
      .update(simulationRuns)
      .set({
        rulesTenantId: input.rulesTenantId,
        idleTenantId: input.idleTenantId,
        updatedAt: ctx.clock.now(),
      })
      .where(eq(simulationRuns.tenantId, ctx.scope.tenantId));
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { rulesTenantId: input.rulesTenantId, idleTenantId: input.idleTenantId },
    });
    return { linked: true };
  },
});

export const startClockAction = defineAction({
  name: 'simulation_clock.start',
  description:
    'Starts (or continues) the simulation clock. Needs an upper limit of model costs for the ' +
    'company; not while an emergency stop of the company is active. Humans only.',
  input: s.object({ tempo: s.optional(s.string({ oneOf: SIMULATION_TEMPOS })) }),
  permission: 'simulation.control',
  events: ['simulation_clock.started'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    requireHuman(ctx.actor);
    const run = await lockedRun(ctx.scope);
    if (await companyStopped(ctx.scope)) throw new ActionDeniedError('emergency_stop');
    const cap = await companyCap(ctx.scope, run.simTime);
    if (!cap) throw new ActionDeniedError('no_company_budget');
    if (cap.exhausted) throw new ActionDeniedError('budget_exhausted');
    if (run.state === 'running' && (!input.tempo || input.tempo === run.tempo)) {
      throw new ActionDeniedError('already_running');
    }
    const tempo = input.tempo ?? run.tempo;
    await ctx.scope.tx
      .update(simulationRuns)
      .set({ state: 'running', haltReason: null, tempo, updatedAt: ctx.clock.now() })
      .where(eq(simulationRuns.tenantId, ctx.scope.tenantId));
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick: run.tick, tempo },
    });
    return { state: 'running', tempo };
  },
});

export const pauseClockAction = defineAction({
  name: 'simulation_clock.pause',
  description: 'Pauses the simulation clock: the outside world stands still. Humans only.',
  input: s.object({}),
  permission: 'simulation.control',
  events: ['simulation_clock.paused'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx) {
    requireHuman(ctx.actor);
    const run = await lockedRun(ctx.scope);
    if (run.state !== 'running') throw new ActionDeniedError('not_running');
    await ctx.scope.tx
      .update(simulationRuns)
      .set({ state: 'paused', updatedAt: ctx.clock.now() })
      .where(eq(simulationRuns.tenantId, ctx.scope.tenantId));
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick: run.tick },
    });
    return { state: 'paused' };
  },
});

export const setTempoAction = defineAction({
  name: 'simulation_clock.set_tempo',
  description: 'Sets the tempo of the simulation clock; changes the speed, never the outcome.',
  input: s.object({ tempo: s.string({ oneOf: SIMULATION_TEMPOS }) }),
  permission: 'simulation.control',
  events: ['simulation_clock.tempo_set'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    requireHuman(ctx.actor);
    const run = await lockedRun(ctx.scope);
    await ctx.scope.tx
      .update(simulationRuns)
      .set({ tempo: input.tempo, updatedAt: ctx.clock.now() })
      .where(eq(simulationRuns.tenantId, ctx.scope.tenantId));
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick: run.tick, tempo: input.tempo },
    });
    return { tempo: input.tempo };
  },
});

/**
 * A step by hand ("Ein Schritt"): only checks and records who asked; the step
 * itself runs right after through the system (simulation service). Allowed
 * while the clock is paused, not while it runs or stands by a halt.
 */
export const stepClockAction = defineAction({
  name: 'simulation_clock.step',
  description: 'Asks for exactly one step of the simulation clock while it is paused. Humans only.',
  input: s.object({}),
  permission: 'simulation.control',
  events: ['simulation_clock.step_requested'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx) {
    requireHuman(ctx.actor);
    const run = await lockedRun(ctx.scope);
    if (run.state === 'running') throw new ActionDeniedError('already_running');
    if (await companyStopped(ctx.scope)) throw new ActionDeniedError('emergency_stop');
    const cap = await companyCap(ctx.scope, run.simTime);
    if (!cap) throw new ActionDeniedError('no_company_budget');
    if (cap.exhausted) throw new ActionDeniedError('budget_exhausted');
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick: run.tick },
    });
    return { tick: run.tick };
  },
});

export const advanceClockAction = defineAction({
  name: 'simulation_clock.advance',
  description: 'Moves the simulation clock exactly one step (one simulated hour). System only.',
  input: s.object({ fromTick: s.integer({ min: 0 }) }),
  permission: 'simulation.dispatch',
  events: ['simulation_clock.advanced'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const run = await lockedRun(ctx.scope);
    // Two steps for the same moment: the second one changes nothing.
    if (run.tick !== input.fromTick) throw new ActionDeniedError('tick_moved');
    const tick = run.tick + 1;
    const simTime = new Date(run.startTime.getTime() + tick * TICK_MS);
    await ctx.scope.tx
      .update(simulationRuns)
      .set({ tick, simTime, updatedAt: ctx.clock.now() })
      .where(eq(simulationRuns.tenantId, ctx.scope.tenantId));
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick },
    });
    return { tick, simTime: simTime.toISOString() };
  },
});

export const completeTickAction = defineAction({
  name: 'simulation_clock.complete_tick',
  description:
    'Records the end of a step with the short results of the outside world. System only.',
  input: s.object({
    tick: s.integer({ min: 1 }),
    results: s.record({ maxLength: 4000 }),
  }),
  permission: 'simulation.dispatch',
  events: ['simulation_clock.ticked'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick: input.tick, results: input.results as JsonObject },
    });
    return { tick: input.tick };
  },
});

export const haltClockAction = defineAction({
  name: 'simulation_clock.halt',
  description:
    'Stops the simulation clock by itself: the upper limit of costs is used up or an ' +
    'emergency stop of the company is active. System only.',
  input: s.object({ reason: s.string({ oneOf: SIMULATION_HALT_REASONS }) }),
  permission: 'simulation.dispatch',
  events: ['simulation_clock.halted'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const run = await lockedRun(ctx.scope);
    if (run.state === 'halted' && run.haltReason === input.reason) {
      throw new ActionDeniedError('already_halted');
    }
    await ctx.scope.tx
      .update(simulationRuns)
      .set({ state: 'halted', haltReason: input.reason, updatedAt: ctx.clock.now() })
      .where(eq(simulationRuns.tenantId, ctx.scope.tenantId));
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick: run.tick, reason: input.reason },
    });
    return { state: 'halted', reason: input.reason };
  },
});

export const resetRunAction = defineAction({
  name: 'simulation_run.reset',
  description:
    'Records that a run was reset: the next run is a new company from the same scenario; ' +
    'this run is paused and stays readable. Humans only.',
  input: s.object({
    nextTenantId: s.uuid(),
    seed: s.string({ pattern: /^(0|[1-9][0-9]{0,19})$/ }),
  }),
  permission: 'simulation.control',
  events: ['simulation_run.reset'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    requireHuman(ctx.actor);
    const run = await lockedRun(ctx.scope);
    await ctx.scope.tx
      .update(simulationRuns)
      .set({
        state: run.state === 'running' ? 'paused' : run.state,
        updatedAt: ctx.clock.now(),
      })
      .where(eq(simulationRuns.tenantId, ctx.scope.tenantId));
    await ctx.record({
      subject: SUBJECT(ctx.scope.tenantId),
      dataClass: 'internal',
      payload: { tick: run.tick, nextTenantId: input.nextTenantId, seed: input.seed },
    });
    return { nextTenantId: input.nextTenantId };
  },
});

async function lockedRun(scope: Parameters<typeof findRun>[0]) {
  const [run] = await scope.tx
    .select()
    .from(simulationRuns)
    .where(eq(simulationRuns.tenantId, scope.tenantId))
    .for('update');
  if (!run) throw new ActionDeniedError('no_simulation_run');
  return run;
}

/** Registers the simulation actions (generic per action, so no shared list type). */
export function registerSimulationActions(catalog: ActionCatalog): void {
  catalog.register(createRunAction);
  catalog.register(linkComparisonAction);
  catalog.register(startClockAction);
  catalog.register(pauseClockAction);
  catalog.register(setTempoAction);
  catalog.register(stepClockAction);
  catalog.register(advanceClockAction);
  catalog.register(completeTickAction);
  catalog.register(haltClockAction);
  catalog.register(resetRunAction);
}
