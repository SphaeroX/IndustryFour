import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import {
  fixedClock,
  parseScenario,
  parseSeed,
  staffedSupervisor,
  streamFor,
  tempoIntervalMs,
  TENANT_NAME_MAX_LENGTH,
  TICK_PHASES,
  type Clock,
  type FieldErrorCode,
  type FirmKind,
  type JsonObject,
  type Random,
  type Scenario,
  type SimulationSubsystem,
  type SimulationTempo,
  type TickPhase,
} from '@industryfour/core';
import type { ActionCatalog, ActionOutcome } from '../actions/catalog.ts';
import type { HiringService } from '../agent-catalog/hiring.ts';
import { loadAgentCatalog } from '../agent-catalog/template-files.ts';
import type { AgentRuntime } from '../agents/agent-runtime.ts';
import { sweepApprovalDeadlines } from '../approvals/approval-sweep.ts';
import { withTenant, type Database } from '../db/database.ts';
import type { InboxService } from '../inbox/inbox-service.ts';
import type { ModelLayer } from '../models/model-layer.ts';
import { sweepTaskDeadlines } from '../tasks/deadline-sweep.ts';
import { hiddenPassword } from '../tenants/hidden-password.ts';
import { signUp } from '../tenants/sign-up.ts';
import { runRules } from './rule-firm.ts';
import {
  companyCap,
  companyStopped,
  findRun,
  type SimulationRunRow,
} from './simulation-repository.ts';

/**
 * The simulation mode (Task_17, docs/research/Task_17-simulationsuhr-wiederholbarkeit.md):
 * scenarios from files, companies built from a scenario through the regular
 * write path, the step of the simulation clock in a fixed order, the driver
 * that steps running companies at their tempo, and the reset into a new run.
 */

/** Folder of the scenario files (one JSON file per scenario). */
export const SCENARIOS_DIR = join(import.meta.dirname, '../../scenarios');

/** The only time zone of companies in V1 (the company has no other clock). */
const COMPANY_TIME_ZONE = 'Europe/Berlin';

/** At most this many rounds of agent runs inside one step (lockstep, research section 5). */
export const AGENT_ROUNDS_PER_STEP = 3;

/** How often the driver looks for companies whose next step is due (real time). */
const DRIVER_POLL_MS = 250;

export interface LoadedScenario {
  scenario: Scenario;
  /** SHA-256 of the file content: a run names exactly the scenario it started from. */
  hash: string;
  file: string;
}

export class ScenarioLoadError extends Error {
  readonly file: string;
  readonly path: string;
  constructor(file: string, path: string, message: string) {
    super(message);
    this.name = 'ScenarioLoadError';
    this.file = file;
    this.path = path;
  }
}

/**
 * Reads all scenarios of the folder. A faulty file stops the load with the
 * file and the place named, so a broken scenario never starts half-read.
 */
export function loadScenarios(dir: string = SCENARIOS_DIR): Map<string, LoadedScenario> {
  const found = new Map<string, LoadedScenario>();
  const files = readdirSync(dir)
    .filter((name) => name.endsWith('.json') && name !== 'scenario.schema.json')
    .sort();
  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8');
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (error) {
      throw new ScenarioLoadError(
        file,
        '',
        `${file}: not valid JSON (${(error as Error).message})`,
      );
    }
    const parsed = parseScenario(raw, file);
    if (!parsed.ok) throw new ScenarioLoadError(file, parsed.path, parsed.message);
    const { scenario } = parsed;
    if (scenario.start.timeZone !== COMPANY_TIME_ZONE) {
      throw new ScenarioLoadError(
        file,
        'start.timeZone',
        `${file}: "start.timeZone" must be ${COMPANY_TIME_ZONE} in this version`,
      );
    }
    if (found.has(scenario.code)) {
      throw new ScenarioLoadError(file, 'code', `${file}: "code" ${scenario.code} is used twice`);
    }
    found.set(scenario.code, {
      scenario,
      hash: createHash('sha256').update(text).digest('hex'),
      file,
    });
  }
  return found;
}

/** What a module of the outside world gets for one step. */
export interface SimulationModuleContext {
  tenantId: string;
  tick: number;
  /** Simulation time of this step; it stands still inside the step. */
  now: Date;
  scenario: Scenario;
  /** The random stream of this module for this step (seed, subsystem, tick). */
  random: Random;
  /** Runs an action of the catalog as the system (the only write path). */
  act(name: string, input: unknown): Promise<ActionOutcome>;
  /**
   * Task_20: the wording of a text of the outside world (a customer mail) from
   * the small model of the company, through the model layer (placeholders,
   * budgets, log). Null when no model answered: the module writes its own
   * plain text then. Never a number the rule set relies on.
   */
  write(request: ModuleWriteRequest): Promise<string | null>;
}

export interface ModuleWriteRequest {
  /** Code of the reason in the log of model calls, e.g. `market.customer_mail`. */
  reason: string;
  instructions: string;
  prompt: string;
  maxOutputTokens: number;
}

/**
 * A module of the outside world (bank, market, suppliers, production; Tasks
 * 18 to 21). It runs once per step in its phase and returns a short summary
 * for the event `simulation_clock.ticked`.
 */
export interface SimulationModule {
  subsystem: SimulationSubsystem;
  phase: TickPhase;
  run(ctx: SimulationModuleContext): Promise<JsonObject | void>;
}

export type StepResult =
  | { status: 'stepped'; tick: number; agentRuns: number }
  | { status: 'halted'; reason: 'budget_exhausted' | 'emergency_stop' }
  | { status: 'skipped'; reason: string };

export interface StartFromScenarioInput {
  scenarioCode: string;
  /** Another seed than the scenario's (decimal text). */
  seed?: string;
  /** The fields of the signup (company, address, first person); the signup checks them. */
  account: Record<string, unknown>;
  /**
   * Task_28: start a rule firm and a firm where nobody acts with it (same
   * scenario, same seed, own companies), stepped with it for the comparison.
   */
  comparison?: boolean;
}

export type StartOutcome =
  | { status: 'done'; tenantId: string; actorId: string; token: string }
  | { status: 'invalid'; errors: Record<string, FieldErrorCode> }
  | { status: 'denied'; reason: string };

export interface ResetInput {
  password: string;
  /** Default: the same seed as the run before. */
  seed?: string;
}

export interface Simulation {
  scenarios(): LoadedScenario[];
  /** A new company from a scenario: signup, run, units, agents, upper limit of costs. */
  startFromScenario(input: StartFromScenarioInput): Promise<StartOutcome>;
  /** One step of the simulation clock in the fixed order (research section 6). */
  step(tenantId: string): Promise<StepResult>;
  /** Next run of the scenario as a new company; this run stays readable, paused. */
  reset(tenantId: string, actorId: string, input: ResetInput): Promise<StartOutcome>;
  /** Steps running companies at their tempo; returns the function that stops it. */
  startDriver(): () => void;
}

export interface SimulationDeps {
  db: Database;
  catalog: ActionCatalog;
  /** Real time: signup, sessions and the tempo of the driver. */
  clock: Clock;
  hiring: HiringService;
  inbox: InboxService;
  agents: AgentRuntime;
  /** Task_20: the model layer for the wording of texts of the outside world. */
  models?: ModelLayer;
  modules?: readonly SimulationModule[];
  scenariosDir?: string;
  agentTemplatesDir?: string;
  onError?: (error: unknown) => void;
}

class BuildFailed extends Error {
  constructor(what: string, outcome: unknown) {
    super(`simulation build: ${what} ended with ${JSON.stringify(outcome)}`);
  }
}

export function createSimulation(deps: SimulationDeps): Simulation {
  const { db, catalog, clock } = deps;
  const modules = [...(deps.modules ?? [])].sort(
    (a, b) => TICK_PHASES.indexOf(a.phase) - TICK_PHASES.indexOf(b.phase),
  );
  let loaded: Map<string, LoadedScenario> | null = null;
  const scenarios = () => (loaded ??= loadScenarios(deps.scenariosDir));
  /** One step per company at a time on this server (the tick check covers others). */
  const busy = new Map<string, Promise<StepResult>>();
  const system = { actor: { kind: 'system' as const } };

  const systemRun = (tenantId: string, name: string, input: unknown) =>
    catalog.run(db, tenantId, system, name, input);

  async function must<T>(what: string, outcome: Promise<ActionOutcome>): Promise<T> {
    const result = await outcome;
    if (result.status !== 'done') throw new BuildFailed(what, result);
    return result.result as T;
  }

  async function build(
    tenantId: string,
    ceoId: string,
    entry: LoadedScenario,
    run: {
      seed: string;
      baseLabel: string;
      runNumber: number;
      previousTenantId?: string;
      firmKind?: FirmKind;
      comparisonOf?: string;
    },
  ) {
    const { scenario } = entry;
    // The run first: everything after it already happens on the simulation clock.
    await must(
      'simulation_run.create',
      systemRun(tenantId, 'simulation_run.create', {
        scenarioCode: scenario.code,
        scenarioHash: entry.hash,
        seed: run.seed,
        baseLabel: run.baseLabel,
        runNumber: run.runNumber,
        previousTenantId: run.previousTenantId,
        startTime: scenario.start.at,
        ...(run.firmKind && run.firmKind !== 'agents'
          ? { firmKind: run.firmKind, comparisonOf: run.comparisonOf }
          : {}),
      }),
    );
    const asCeo = (name: string, input: unknown) =>
      catalog.run(db, tenantId, { actor: { kind: 'human', id: ceoId } }, name, input);
    const ids = new Map<string, string>([['ceo', ceoId]]);
    for (const unit of scenario.units) {
      const { orgUnitId } = await must<{ orgUnitId: string }>(
        `unit ${unit.key}`,
        asCeo('org_unit.create', {
          name: unit.name,
          ...(unit.parent ? { parentId: ids.get(`unit:${unit.parent}`) } : {}),
        }),
      );
      ids.set(`unit:${unit.key}`, orgUnitId);
    }
    await must(
      'ceo place',
      asCeo('actor.move', { actorId: ceoId, orgUnitId: ids.get(`unit:${scenario.ceo.unit}`) }),
    );
    // Before the agents: their budgets are filed under the upper limit of the company.
    await must(
      'company budget',
      asCeo('operating_budget.set', {
        amountMinor: scenario.companyBudget.amountMinor,
        currency: scenario.companyBudget.currency,
      }),
    );
    // A player run leaves the human positions vacant: agents report to the
    // nearest staffed position above, at the latest to the top.
    for (const position of scenario.staff) {
      if (position.kind !== 'agent') continue;
      const supervisorKey = staffedSupervisor(scenario, position.key, (p) => p.kind === 'agent');
      const result = await deps.hiring.hire(tenantId, ceoId, {
        templateCode: position.templateCode,
        displayName: position.displayName,
        supervisorId: ids.get(supervisorKey),
        orgUnitId: ids.get(`unit:${position.unit}`),
        mission: position.mission,
        tools: await toolsOf(position.templateCode),
        budgetMinor: position.budgetMinor,
        ...(position.subscriptions.length ? { subscriptions: position.subscriptions } : {}),
      });
      if (result.status !== 'filed' || result.hiring.state !== 'ready' || !result.hiring.actorId) {
        throw new BuildFailed(`hiring ${position.key}`, result);
      }
      ids.set(position.key, result.hiring.actorId);
    }
    // Task_20: the sales address with its goal, task type and categories (Task_14).
    if (scenario.sales) {
      const sales = scenario.sales;
      const orgUnitId = ids.get(`unit:${sales.unit}`);
      const { goalId } = await must<{ goalId: string }>(
        'sales goal',
        asCeo('goal.create', { title: sales.goal }),
      );
      await must(
        'sales task type',
        asCeo('task_type.create', {
          code: sales.taskType.code,
          name: sales.taskType.name,
          orgUnitId,
          ...(sales.taskType.acceptHours ? { acceptHours: sales.taskType.acceptHours } : {}),
        }),
      );
      const { groupId } = await must<{ groupId: string }>(
        'sales address',
        asCeo('mail_group.create', {
          name: sales.name,
          localPart: sales.localPart,
          orgUnitId,
          goalId,
        }),
      );
      for (const category of sales.categories) {
        await must(
          `sales category ${category.code}`,
          asCeo('message_category.create', {
            groupId,
            code: category.code,
            name: category.name,
            description: category.description,
            typeCode: sales.taskType.code,
          }),
        );
      }
    }
    // Task_21: machines, bills of materials, the task types of faults and
    // maintenance (by workload in the maintenance unit) and the right to read
    // the machines for the staff of maintenance. No right changes a machine.
    if (scenario.factory) {
      const factory = scenario.factory;
      const unitId = ids.get(`unit:${factory.unit}`);
      const maintenanceUnitId = ids.get(`unit:${factory.maintenanceUnit}`);
      const { goalId } = await must<{ goalId: string }>(
        'factory goal',
        asCeo('goal.create', { title: factory.goal }),
      );
      for (const spec of [factory.faultTaskType, factory.maintenanceTaskType]) {
        await must(
          `task type ${spec.code}`,
          asCeo('task_type.create', {
            code: spec.code,
            name: spec.name,
            orgUnitId: maintenanceUnitId,
            rule: 'by_workload',
            ...(spec.acceptHours ? { acceptHours: spec.acceptHours } : {}),
          }),
        );
      }
      await must(
        'production setup',
        systemRun(tenantId, 'production.setup', {
          orgUnitId: unitId,
          goalId,
          faultTaskType: factory.faultTaskType.code,
          maintenanceTaskType: factory.maintenanceTaskType.code,
          oeeTargetPermille: factory.oeeTargetPermille,
          machines: scenario.machines.map((machine) => ({
            key: machine.key,
            name: machine.name,
            kind: machine.kind,
            capacityPerHour: machine.capacityPerHour,
            mtbfHours: machine.mtbfHours,
            mttrHours: machine.mttrHours,
            scrapRatePermille: machine.scrapRatePermille,
            speedLossPermille: machine.speedLossPermille,
            wearScrapPermille: machine.wearScrapPermille,
            maintenanceHours: machine.maintenanceHours,
          })),
          bills: factory.billOfMaterials.map((bill) => ({
            productKind: bill.productKind,
            materials: bill.materials,
          })),
        }),
      );
      for (const position of scenario.staff) {
        if (position.kind !== 'agent' || position.unit !== factory.maintenanceUnit) continue;
        await must(
          `machine rights ${position.key}`,
          asCeo('permission.grant', {
            actorId: ids.get(position.key),
            permission: 'machine.read',
            scopeType: 'org_unit',
            scopeId: unitId,
          }),
        );
      }
    }
    // Task_22: ventures of product development: their goal, the task types of
    // the stages (candidates by role title) and the settings.
    if (scenario.ventures) {
      const ventures = scenario.ventures;
      const { goalId } = await must<{ goalId: string }>(
        'venture goal',
        asCeo('goal.create', { title: ventures.goal }),
      );
      for (const spec of ventures.taskTypes) {
        await must(
          `task type ${spec.code}`,
          asCeo('task_type.create', {
            code: spec.code,
            name: spec.name,
            roleTitle: spec.roleTitle,
            rule: spec.rule,
            ...(spec.acceptHours ? { acceptHours: spec.acceptHours } : {}),
          }),
        );
      }
      await must(
        'venture setup',
        systemRun(tenantId, 'venture.setup', {
          goalId,
          proposalsPerMonth: ventures.proposalsPerMonth,
          properties: Object.fromEntries(
            ventures.properties.map((property) => [
              property.key,
              { name: property.name, options: property.options },
            ]),
          ),
          regulations: Object.fromEntries(
            ventures.regulations.map(({ key, ...entry }) => [key, entry]),
          ),
          costing: { ...ventures.costing },
          agency: ventures.agency,
        }),
      );
    }
  }

  async function toolsOf(templateCode: string): Promise<string[]> {
    const view = await loadAgentCatalog(deps.agentTemplatesDir);
    const template = view.templates.find((item) => item.code === templateCode);
    if (!template) throw new BuildFailed(`template ${templateCode}`, 'not found');
    return [...template.tools];
  }

  async function startCompany(
    input: StartFromScenarioInput,
    run: { baseLabel: string; runNumber: number; previousTenantId?: string },
  ): Promise<StartOutcome> {
    const entry = scenarios().get(input.scenarioCode);
    if (!entry) return { status: 'invalid', errors: { scenario: 'not_found' } };
    const seed = input.seed ?? entry.scenario.seed;
    if (parseSeed(seed) === null) return { status: 'invalid', errors: { seed: 'invalid_format' } };
    const outcome = await signUp(db, catalog, clock, {
      ...input.account,
      operatingMode: 'simulation',
    });
    if (outcome.status === 'invalid') return outcome;
    if (outcome.status !== 'done') return { status: 'denied', reason: outcome.status };
    await build(outcome.tenantId, outcome.actorId, entry, { seed, ...run });
    if (input.comparison) await startComparison(outcome.tenantId, input, entry, { seed, ...run });
    return outcome;
  }

  /**
   * Task_28: the rule firm and the firm where nobody acts, each a company of
   * its own from the same scenario and seed. Nobody signs in to them: the
   * control room of the company of the agents reads their figures.
   */
  async function startComparison(
    tenantId: string,
    input: StartFromScenarioInput,
    entry: LoadedScenario,
    run: { seed: string; baseLabel: string; runNumber: number },
  ) {
    const label = String(input.account.mailDomainLabel ?? run.baseLabel)
      .trim()
      .toLowerCase();
    const name = String(input.account.tenantName ?? '').trim();
    const sibling = async (firmKind: 'rules' | 'idle') => {
      const suffix = firmKind === 'rules' ? 'regeln' : 'niemand';
      for (let attempt = 0; attempt < 20; attempt++) {
        const mailDomainLabel = `${label.slice(0, 40)}-${suffix}${attempt ? `-${attempt}` : ''}`;
        const outcome = await signUp(db, catalog, clock, {
          ...input.account,
          tenantName: `${name} · ${firmKind === 'rules' ? 'Regel-Firma' : 'Niemand handelt'}`.slice(
            0,
            TENANT_NAME_MAX_LENGTH,
          ),
          mailDomainLabel,
          // Nobody signs in here; the password is never shown.
          password: hiddenPassword(),
          operatingMode: 'simulation',
        });
        if (outcome.status === 'invalid' && outcome.errors.mailDomainLabel === 'taken') continue;
        if (outcome.status !== 'done') throw new BuildFailed(`comparison ${firmKind}`, outcome);
        await build(outcome.tenantId, outcome.actorId, entry, {
          ...run,
          firmKind,
          comparisonOf: tenantId,
        });
        return outcome.tenantId;
      }
      throw new BuildFailed(`comparison ${firmKind}`, 'no free mail domain');
    };
    const rulesTenantId = await sibling('rules');
    const idleTenantId = await sibling('idle');
    await must(
      'comparison link',
      systemRun(tenantId, 'simulation_run.link_comparison', { rulesTenantId, idleTenantId }),
    );
  }

  async function haltWith(tenantId: string, reason: 'budget_exhausted' | 'emergency_stop') {
    await systemRun(tenantId, 'simulation_clock.halt', { reason });
    return { status: 'halted' as const, reason };
  }

  async function write(tenantId: string, request: ModuleWriteRequest): Promise<string | null> {
    if (!deps.models) return null;
    const result = await deps.models.call(tenantId, {
      purpose: 'decision',
      caller: { kind: 'system' },
      reason: { code: request.reason },
      instructions: { type: 'text', text: request.instructions, dataClass: 'internal' },
      messages: [
        { role: 'user', content: [{ type: 'text', text: request.prompt, dataClass: 'internal' }] },
      ],
      maxOutputTokens: request.maxOutputTokens,
    });
    if (result.status !== 'completed') return null;
    const text = result.text.trim();
    return text.length > 0 ? text : null;
  }

  async function stepOnce(tenantId: string): Promise<StepResult> {
    // 0. Emergency stop and upper limit of costs: a stopped company does not go on.
    const before = await withTenant(db, tenantId, async (scope) => {
      const run = await findRun(scope);
      if (!run) return null;
      return {
        run,
        stopped: await companyStopped(scope),
        cap: await companyCap(scope, run.simTime),
      };
    });
    if (!before) return { status: 'skipped', reason: 'no_simulation_run' };
    // Task_28: a comparison firm calls no model; it follows the company of the agents.
    const firmKind = before.run.firmKind;
    const agentsFirm = firmKind === 'agents';
    if (before.stopped) return haltWith(tenantId, 'emergency_stop');
    if (agentsFirm && (!before.cap || before.cap.exhausted)) {
      return haltWith(tenantId, 'budget_exhausted');
    }
    const entry = scenarios().get(before.run.scenarioCode);
    if (!entry) return { status: 'skipped', reason: 'scenario_missing' };

    // 1. The clock moves one simulated hour; two steps for one moment: one wins.
    const advanced = await systemRun(tenantId, 'simulation_clock.advance', {
      fromTick: before.run.tick,
    });
    if (advanced.status !== 'done') {
      return {
        status: 'skipped',
        reason: advanced.status === 'denied' ? advanced.reason : 'advance_failed',
      };
    }
    const { tick } = advanced.result as { tick: number };
    const now = new Date((advanced.result as { simTime: string }).simTime);
    const seed = parseSeed(before.run.seed)!;

    // 2-5. The outside world, in the fixed order of its phases.
    const results: Record<string, JsonObject> = {};
    for (const module of modules) {
      const summary = await module.run({
        tenantId,
        tick,
        now,
        scenario: entry.scenario,
        random: streamFor(seed, module.subsystem, tick),
        act: (name, input) => systemRun(tenantId, name, input),
        // A comparison firm gets the plain texts of the outside world.
        write: (request) => (agentsFirm ? write(tenantId, request) : Promise.resolve(null)),
      });
      if (summary) results[module.subsystem] = summary;
    }

    // 6. Deadlines on the simulation clock.
    const simClock = fixedClock(now);
    await sweepTaskDeadlines(db, catalog, simClock, tenantId);
    await sweepApprovalDeadlines(db, catalog, simClock, tenantId);

    // 7. Inbox: routing and the fixed anomaly rules (the rule firm sorts by rule in 8).
    if (agentsFirm) await deps.inbox.classifyPending(tenantId);
    await deps.inbox.sweepAnomalies(tenantId);

    // 8. Agents: the step waits for their runs, at most a few rounds. In the
    // rule firm the rules do their jobs instead; where nobody acts, nobody does.
    let agentRuns = 0;
    if (agentsFirm) {
      for (let round = 0; round < AGENT_ROUNDS_PER_STEP; round++) {
        const started = await deps.agents.tickSimulated(tenantId, now);
        agentRuns += started;
        if (started === 0) break;
      }
    } else if (firmKind === 'rules') {
      results.rules = {
        actions: await runRules({ db, catalog, tenantId, scenario: entry.scenario }),
      };
    }

    // 9. Completion with the summaries, then the upper limit again.
    await systemRun(tenantId, 'simulation_clock.complete_tick', { tick, results });
    if (agentsFirm) {
      const cap = await withTenant(db, tenantId, (scope) => companyCap(scope, now));
      if (!cap || cap.exhausted) await haltWith(tenantId, 'budget_exhausted');
    }
    return { status: 'stepped', tick, agentRuns };
  }

  /**
   * Task_28: the comparison firms follow the company of the agents step by step
   * (same tick), never ahead of it; the clock drives only the company itself.
   */
  async function followUp(tenantId: string, tick: number) {
    const siblings = await withTenant(db, tenantId, async (scope) => {
      const run = await findRun(scope);
      return run?.rulesTenantId && run.idleTenantId ? [run.rulesTenantId, run.idleTenantId] : [];
    });
    for (const sibling of siblings) {
      for (let guard = 0; guard < 24; guard++) {
        const current = await withTenant(
          db,
          sibling,
          async (scope) => (await findRun(scope))?.tick,
        );
        if (current === undefined || current >= tick) break;
        const result = await stepOnce(sibling);
        if (result.status !== 'stepped') break;
      }
    }
  }

  function step(tenantId: string): Promise<StepResult> {
    const running = busy.get(tenantId);
    if (running) return running.then(() => ({ status: 'skipped', reason: 'step_running' }));
    const next = stepOnce(tenantId)
      .then(async (result) => {
        if (result.status === 'stepped') await followUp(tenantId, result.tick);
        return result;
      })
      .finally(() => busy.delete(tenantId));
    busy.set(tenantId, next);
    return next;
  }

  async function reset(
    tenantId: string,
    actorId: string,
    input: ResetInput,
  ): Promise<StartOutcome> {
    const allowed = await withTenant(db, tenantId, (scope) =>
      catalog.check(scope, { actor: { kind: 'human', id: actorId } }, 'simulation_run.reset'),
    );
    if (!allowed.allowed) return { status: 'denied', reason: 'forbidden' };
    const current = await withTenant(db, tenantId, async (scope) => {
      const run = await findRun(scope);
      const rows = await scope.tx.execute<{
        tenant_name: string;
        display_name: string;
        email: string | null;
      }>(sql`select t.name as tenant_name, a.display_name, a.email
             from tenants t join actors a on a.tenant_id = t.id
             where t.id = ${tenantId} and a.id = ${actorId}`);
      return run && rows.rows[0] ? { run, person: rows.rows[0] } : null;
    });
    if (!current) return { status: 'denied', reason: 'no_simulation_run' };
    const loginName = current.person.email?.split('@')[0];
    if (!loginName) return { status: 'denied', reason: 'forbidden' };
    const seed = input.seed ?? current.run.seed;
    let outcome: StartOutcome = { status: 'invalid', errors: { mailDomainLabel: 'taken' } };
    for (let attempt = 0; attempt < 20; attempt++) {
      const runNumber = current.run.runNumber + 1 + attempt;
      outcome = await startCompany(
        {
          scenarioCode: current.run.scenarioCode,
          seed,
          account: {
            tenantName: tenantNameOf(current.person.tenant_name, runNumber),
            mailDomainLabel: `${current.run.baseLabel}-${runNumber}`,
            displayName: current.person.display_name,
            loginName,
            password: input.password,
          },
          comparison: current.run.rulesTenantId !== null,
        },
        { baseLabel: current.run.baseLabel, runNumber, previousTenantId: tenantId },
      );
      if (outcome.status !== 'invalid' || outcome.errors.mailDomainLabel !== 'taken') break;
    }
    if (outcome.status !== 'done') return outcome;
    // The old run records who reset it and stays readable, paused.
    await catalog.run(
      db,
      tenantId,
      { actor: { kind: 'human', id: actorId } },
      'simulation_run.reset',
      { nextTenantId: outcome.tenantId, seed },
    );
    return outcome;
  }

  function startDriver(): () => void {
    const lastStep = new Map<string, number>();
    let looking = false;
    const timer = setInterval(() => {
      if (looking) return;
      looking = true;
      void due()
        .catch((error: unknown) => deps.onError?.(error))
        .finally(() => {
          looking = false;
        });
    }, DRIVER_POLL_MS);
    timer.unref();

    async function due() {
      const rows = await db.execute<{ tenant_id: string; tempo: SimulationTempo }>(
        sql`select tenant_id, tempo from simulation_running_tenants()`,
      );
      const now = clock.now().getTime();
      for (const { tenant_id: tenantId, tempo } of rows.rows) {
        if (busy.has(tenantId)) continue;
        const last = lastStep.get(tenantId);
        if (last === undefined) {
          // Just started: the first step follows one interval later.
          lastStep.set(tenantId, now);
          continue;
        }
        if (now - last < tempoIntervalMs(tempo)) continue;
        lastStep.set(tenantId, now);
        void step(tenantId).catch((error: unknown) => deps.onError?.(error));
      }
    }
    return () => clearInterval(timer);
  }

  return {
    scenarios: () => [...scenarios().values()],
    startFromScenario: (input) => {
      const label = input.account.mailDomainLabel;
      const baseLabel = typeof label === 'string' ? label.trim().toLowerCase() : '';
      return startCompany(input, { baseLabel, runNumber: 1 });
    },
    step,
    reset,
    startDriver,
  };
}

function tenantNameOf(name: string, runNumber: number): string {
  const base = name.replace(/ · Lauf \d+$/, '');
  return `${base} · Lauf ${runNumber}`.slice(0, TENANT_NAME_MAX_LENGTH);
}

export type { SimulationRunRow };
