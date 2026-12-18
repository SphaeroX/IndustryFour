import {
  fixedClock,
  isEventName,
  type ApprovalReason,
  type Clock,
  type Connector,
  type ConnectorKind,
  type DataClass,
  type EventActor,
  type FieldErrorCode,
  type JsonObject,
  type JsonSchema,
  type Scope,
  type ValidationResult,
} from '@industryfour/core';
import { sql } from 'drizzle-orm';
import type { ConnectorRegistry } from '../connectors/connector-registry.ts';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';
import { appendEvent, type StoredEvent } from '../events/event-store.ts';

/**
 * Action catalog (Roadmap/README.md, rule 15): the only way to write business
 * data. One action is the operation of the UI, the tool of an agent (Task_12) and
 * the boundary of permissions (Task_06). Executing an action means: check the
 * input against its schema, ask the permission check, stop at the approval gate
 * (Task_08), then let the handler change the data and record its event, all in
 * the transaction of the caller.
 */

/** Whether an action only reads, changes data, or does something that cannot be undone. */
export type ActionEffect = 'read' | 'write' | 'irreversible';
/**
 * Approval of an action (Task_08):
 * - `none`: runs directly (unless the actor holds the permission only "with
 *   approval" or the company marked the action with a rule);
 * - `possible`: belongs to an approval class; a human other than the requester
 *   decides each run, unless the requester is the top of the company (decided by
 *   itself, only recorded) or a standing approval covers it;
 * - `for_agents`: humans with the full permission act directly, agents ask.
 */
export type ApprovalMode = 'none' | 'possible' | 'for_agents';

/** What an action spends, for the check against standing approvals (class `money`). */
export interface Spending {
  amountMinor: number;
  currency: string;
  counterparty: string;
  purpose: string;
  /**
   * Task_25: false when no standing approval may cover this run (an offer below
   * the offer price of its product kind); it then needs a single approval.
   */
  coverable?: boolean;
}

export interface InputSchema<Input> {
  parse(raw: unknown): ValidationResult<Input, string>;
  toJsonSchema(): JsonSchema;
  sensitiveFields(): string[];
}

export interface ActionDefinition<Input = unknown, Result = unknown> {
  /** Object and verb, like a permission: `tenant.create`. */
  name: string;
  /** English, one or two sentences; becomes the tool description for agents (Task_12). */
  description: string;
  input: InputSchema<Input>;
  /** Single permission the actor needs (Task_06; must be listed in `PERMISSIONS` of packages/core). */
  permission: string;
  /**
   * Places the action touches (target, new place, new supervisor): the actor's
   * permission must cover every one of them. Without it the action lies on the
   * company level, so only a company-wide permission allows it (stricter is safer).
   */
  locate?(scope: TenantScope, input: Input, actor: EventActor): Promise<Scope[]>;
  /** Events the action may record; the first is its main event. */
  events: readonly [string, ...string[]];
  effect: ActionEffect;
  /** Effect outside the company: money, messages to outsiders, sensitive master data. */
  external: boolean;
  approval: ApprovalMode;
  /** Approval class (Task_08), e.g. `personnel`, `money`; required with approval other than `none`. */
  approvalClass?: string;
  /**
   * Turns the input into the form frozen in an approval request: secrets
   * (sensitive fields) are replaced by sealed values (e.g. a password hash) the
   * handler then finds in `ctx.sealed`. Required for approval actions with
   * sensitive fields: plain secrets are never stored.
   */
  seal?(input: Input): Promise<{ input: Input; sealed: Record<string, string> }>;
  /**
   * What the action spends (class `money`), checked against standing approvals.
   * Task_19: may read the company's data (an order costs the catalog price).
   */
  spending?(input: Input, scope: TenantScope): Spending | Promise<Spending>;
  handler(ctx: ActionContext, input: Input): Promise<Result>;
}

/** Who runs the action and why. The tenant comes from the scope, never from the input. */
export interface Invocation {
  actor: EventActor;
  /** Triggering event (later: of a task, an agent run, an approval). */
  causedBy?: string | null;
  /**
   * Run the frozen action of this approved request (Task_08). The input comes
   * from the request, checked against its check value; set only by the action
   * `approval.approve`, and only once per request.
   */
  approvalId?: string;
  /** Submit a new version of this request after a revision was asked for. */
  revises?: string;
  /** Task_12: the agent run that called the action as a tool. */
  run?: RunContext;
  /**
   * Task_14: the decision AI rated this call of an agent as risky (or could not
   * rate it). Set only by the agent runtime. It can only add a need for an
   * approval, never take one away: there is no value that lowers anything.
   */
  risk?: RiskRating;
}

/** A rating of the decision AI that asks for a human decision on top. */
export interface RiskRating {
  level: 'high';
  /** One line from the model, or the code why there is no usable rating. */
  reason: string;
  callId: string | null;
  model: string | null;
}

/** The agent run behind a tool call (Task_12). */
export interface RunContext {
  runId: string;
  /** Length of the chain of agent messages that woke the run (0: a human started it). */
  chainDepth: number;
  /**
   * Task_19: the id of the tool call in the run. An action that must not happen
   * twice (an order) keeps it: a repeated call with the same id does nothing.
   */
  callId?: string;
}

export type FollowUpOptions =
  | {
      /** The requester of an approved request runs its frozen action. */
      actor: EventActor;
      approvalId: string;
    }
  | {
      /**
       * Task_16: the same actor runs the follow-up with its own rights (e.g.
       * submitting a document files the request to approve it). It may end as
       * a filed request; a refusal undoes the whole action.
       */
      asCaller: true;
    };

export interface RecordInput {
  /** Defaults to the main event of the action. Must be one of `events`. */
  name?: string;
  subject: { type: string; id: string };
  payload?: JsonObject;
  details?: JsonObject;
  dataClass?: DataClass;
}

export interface ActionContext {
  readonly scope: TenantScope;
  readonly actor: EventActor;
  readonly clock: Clock;
  /** Sealed values of an approved run (see `seal`); empty otherwise. */
  readonly sealed: Readonly<Record<string, string>>;
  /** The agent run that called the action as a tool, if any (Task_12). */
  readonly run?: RunContext;
  /** Task_16: the approved request this run carries out, if any (who decided it). */
  readonly approvalId?: string;
  /** Records an event of this action in the same transaction. */
  record(event: RecordInput): Promise<StoredEvent>;
  /**
   * Task_18: the connection of this company to the outside world of a kind
   * (simulated company: simulated variant only; Task_17 lock), or null.
   */
  connector(kind: ConnectorKind): Promise<Connector | null>;
  /**
   * Asks for a follow-up action that the system runs after the handler, in the
   * same transaction, caused by the first event of this action (Task_07: a
   * rejected task goes to the next candidate, whoever rejected it). If the
   * follow-up does not succeed, the whole action is undone.
   */
  followUp(name: string, input: unknown, options?: FollowUpOptions): void;
}

export interface AuthorizationRequest {
  tenantId: string;
  actor: EventActor;
  action: string;
  permission: string;
  input: unknown;
}

export type AuthorizationDecision =
  { allowed: true; withApproval?: boolean } | { allowed: false; reason: string };

/** Where the check runs: the open transaction of the tenant, for checks that read data. */
export interface AuthorizationContext {
  scope: TenantScope;
  /**
   * Places the action touches (from `locate` of the action, otherwise the company
   * level). Empty for `check()`: whether the actor may run the action anywhere.
   */
  locations(): Promise<Scope[]>;
}

/** Hook for the permission check; the application uses `rightsAuthorizer` (Task_06). */
export type Authorizer = (
  request: AuthorizationRequest,
  context: AuthorizationContext,
) => Promise<AuthorizationDecision>;

/**
 * Allows everything. For tests of the catalog itself only; the application
 * always runs with `rightsAuthorizer` (permissions/authorizer.ts).
 */
export const allowAll: Authorizer = async () => ({ allowed: true });

/** Why and how a run needs a human decision. */
export interface ApprovalNeed {
  approvalClass: string;
  reason: ApprovalReason;
  /** Hours to decide before the request goes one level up (default of the desk). */
  decisionHours?: number;
}

/** A run that needs an approval, as the approval desk sees it. */
export interface GateRun {
  scope: TenantScope;
  clock: Clock;
  invocation: Invocation;
  action: ActionDefinition;
  /** Checked input (for `file`: in its frozen form, secrets sealed). */
  input: unknown;
  sealed: Record<string, string>;
  need: ApprovalNeed;
}

/** Why a run needs no single approval after all. */
export type ApprovalBasis =
  { kind: 'top' } | { kind: 'standing'; standingApprovalId: string; event: StoredEvent };

/**
 * The approval desk (Task_08, apps/server/src/approvals): files requests with
 * the frozen action, lifts the need for the top and inside standing approvals,
 * and hands out the frozen values of an approved request exactly once. Without
 * a desk every action that needs an approval stops (`approval_required`):
 * nothing that needs a human decision runs without one.
 */
export interface ApprovalDesk {
  /** A rule of the company that marks the action as needing an approval. */
  rule(scope: TenantScope, actionName: string): Promise<ApprovalNeed | null>;
  lift(run: GateRun): Promise<{ basis: ApprovalBasis } | { miss: string | null }>;
  file(run: GateRun & { standingMiss: string | null }): Promise<FiledRequest>;
  claim(
    scope: TenantScope,
    approvalId: string,
    actionName: string,
    actor: EventActor,
  ): Promise<
    { ok: true; input: unknown; sealed: Record<string, string> } | { ok: false; reason: string }
  >;
}

export interface FiledRequest {
  approvalId: string;
  events: StoredEvent[];
}

export type ActionOutcome<Result = unknown> =
  | { status: 'done'; result: Result; events: StoredEvent[] }
  | { status: 'invalid'; errors: Record<string, FieldErrorCode> }
  | { status: 'denied'; reason: string }
  /** No approval desk: the action needs a human decision and does not run. */
  | { status: 'approval_required' }
  /** Filed as an approval request; runs once a human approved it. */
  | { status: 'pending_approval'; approvalId: string; events: StoredEvent[] };

export interface ActionDescription {
  name: string;
  description: string;
  permission: string;
  events: readonly string[];
  effect: ActionEffect;
  external: boolean;
  approval: ApprovalMode;
  approvalClass?: string;
  inputSchema: JsonSchema;
}

export interface ActionCatalog {
  register<Input, Result>(action: ActionDefinition<Input, Result>): void;
  get(name: string): ActionDefinition | undefined;
  describe(): ActionDescription[];
  /** Runs an action inside an open tenant transaction (several actions can share one). */
  execute(
    scope: TenantScope,
    invocation: Invocation,
    name: string,
    input: unknown,
  ): Promise<ActionOutcome>;
  /**
   * Asks the permission check whether the actor may run the action at all
   * (without a concrete input), e.g. to show or lock a button.
   */
  check(scope: TenantScope, invocation: Invocation, name: string): Promise<AuthorizationDecision>;
  /** Opens a tenant transaction and runs one action in it. */
  run(
    db: Database,
    tenantId: string,
    invocation: Invocation,
    name: string,
    input: unknown,
  ): Promise<ActionOutcome>;
}

export class UnknownActionError extends Error {
  constructor(name: string) {
    super(`Unknown action: ${name}`);
    this.name = 'UnknownActionError';
  }
}

/**
 * Thrown by a handler when the input breaks a business rule that only the
 * data can tell (unknown supervisor, a cycle in the org chart). The catalog
 * undoes the changes of the handler and answers `invalid` with these codes.
 */
export class InvalidInputError extends Error {
  readonly errors: Record<string, FieldErrorCode>;
  constructor(errors: Record<string, FieldErrorCode>) {
    super(`Invalid input: ${JSON.stringify(errors)}`);
    this.name = 'InvalidInputError';
    this.errors = errors;
  }
}

/**
 * Thrown by a handler when a permission rule that needs the data refuses the
 * action (delegation rule: nobody gives more than he holds). The catalog undoes
 * the changes of the handler and answers `denied` with this reason.
 */
export class ActionDeniedError extends Error {
  readonly reason: string;
  constructor(reason: string) {
    super(`Action denied: ${reason}`);
    this.name = 'ActionDeniedError';
    this.reason = reason;
  }
}

export class FollowUpFailedError extends Error {
  constructor(action: string, name: string, status: string) {
    super(`Action ${action}: follow-up ${name} ended with ${status}`);
    this.name = 'FollowUpFailedError';
  }
}

export class ActionWithoutEventError extends Error {
  constructor(name: string) {
    super(`Action ${name} changed data without recording its event`);
    this.name = 'ActionWithoutEventError';
  }
}

/** Typed helper for action files: infers Input and Result. */
export function defineAction<Input, Result>(
  action: ActionDefinition<Input, Result>,
): ActionDefinition<Input, Result> {
  return action;
}

const ACTION_NAME_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

export interface CatalogOptions {
  /** Real time; also the time of every company without a simulation run. */
  clock: Clock;
  /**
   * Task_17: the simulation time of the company, if it runs on a simulation
   * clock. Then the actions see that time (`ctx.clock`) and every event carries
   * it as `simulated_at`, next to the real time in `occurred_at`.
   */
  simulationTime?: (scope: TenantScope) => Promise<Date | null>;
  authorize: Authorizer;
  /** Approval desk (the application passes it; without it approvals stop the action). */
  approvals?: ApprovalDesk;
  /** Task_18: where actions get their connections to the outside world (Task_17 registry). */
  connectors?: ConnectorRegistry;
}

/** Thrown inside the savepoint of a dry run to undo it. */
class DryRunDone extends Error {}

export function createActionCatalog(options: CatalogOptions): ActionCatalog {
  const actions = new Map<string, ActionDefinition>();
  const desk = options.approvals;

  /** Whether (and why) this run needs a human decision; null: it runs directly. */
  async function needOf(
    scope: TenantScope,
    action: ActionDefinition,
    invocation: Invocation,
    decision: AuthorizationDecision,
  ): Promise<ApprovalNeed | null> {
    if (invocation.approvalId || invocation.actor.kind === 'system') return null;
    const fixed = await fixedNeedOf(scope, action, invocation, decision);
    // Task_14: the decision AI only adds to the fixed rules; its request keeps
    // the class of a fixed need and is never lifted by a standing approval.
    if (invocation.risk?.level === 'high') {
      return {
        approvalClass: fixed?.approvalClass ?? action.approvalClass ?? 'risk',
        reason: 'decision_ai',
        ...(fixed?.decisionHours ? { decisionHours: fixed.decisionHours } : {}),
      };
    }
    return fixed;
  }

  /** The need from the fixed rules (Task_08): class, permission level, company rule. */
  async function fixedNeedOf(
    scope: TenantScope,
    action: ActionDefinition,
    invocation: Invocation,
    decision: AuthorizationDecision,
  ): Promise<ApprovalNeed | null> {
    const approvalClass = action.approvalClass ?? 'restricted_permission';
    if (decision.allowed && decision.withApproval) {
      return { approvalClass: 'restricted_permission', reason: 'permission_level' };
    }
    if (action.approval === 'possible') return { approvalClass, reason: 'action_class' };
    if (action.approval === 'for_agents' && invocation.actor.kind === 'agent') {
      return { approvalClass, reason: 'agent' };
    }
    const rule = desk ? await desk.rule(scope, action.name) : null;
    if (rule) return rule;
    // A resubmitted request stays a request, whatever changed meanwhile.
    return invocation.revises ? { approvalClass, reason: 'action_class' } : null;
  }

  async function execute(
    scope: TenantScope,
    invocation: Invocation,
    name: string,
    rawInput: unknown,
  ): Promise<ActionOutcome> {
    const action = actions.get(name);
    if (!action) throw new UnknownActionError(name);

    let value: unknown;
    let sealed: Record<string, string> = {};
    if (invocation.approvalId) {
      // The frozen values of an approved request, never the input of the caller.
      if (!desk) return { status: 'approval_required' };
      const claim = await desk.claim(scope, invocation.approvalId, action.name, invocation.actor);
      if (!claim.ok) return { status: 'denied', reason: claim.reason };
      value = claim.input;
      sealed = claim.sealed;
    } else {
      const parsed = action.input.parse(rawInput);
      if (!parsed.ok)
        return { status: 'invalid', errors: parsed.errors as Record<string, FieldErrorCode> };
      value = parsed.value;
    }

    const request: AuthorizationRequest = {
      tenantId: scope.tenantId,
      actor: invocation.actor,
      action: action.name,
      permission: action.permission,
      input: value,
    };
    const decision = await options.authorize(request, {
      scope,
      locations: async () =>
        action.locate ? action.locate(scope, value, invocation.actor) : [{ type: 'tenant' }],
    });
    if (!decision.allowed) return { status: 'denied', reason: decision.reason };
    const need = await needOf(scope, action, invocation, decision);
    if (need && !desk) return { status: 'approval_required' };

    // Task_17: the time of the company stands still inside a simulation step.
    const simulatedAt = options.simulationTime ? await options.simulationTime(scope) : null;
    const clock = simulatedAt ? fixedClock(simulatedAt) : options.clock;
    const secrets = sensitiveValues(action, value);
    const recorded: StoredEvent[] = [];
    const gateEvents: StoredEvent[] = [];
    const followUps: { name: string; input: unknown; options?: FollowUpOptions }[] = [];

    function contextFor(inner: TenantScope, basis: JsonObject, log: StoredEvent[]): ActionContext {
      return {
        scope: inner,
        actor: invocation.actor,
        clock,
        sealed,
        run: invocation.run,
        approvalId: invocation.approvalId,
        async connector(kind) {
          if (!options.connectors) return null;
          const rows = await inner.tx.execute<{ operating_mode: 'live' | 'simulation' }>(
            sql`select operating_mode from tenants where id = ${inner.tenantId}`,
          );
          const operatingMode = rows.rows[0]?.operating_mode;
          return operatingMode ? options.connectors.forCompany({ operatingMode }, kind) : null;
        },
        async record(event) {
          const eventName = event.name ?? action!.events[0];
          if (!action!.events.includes(eventName)) {
            throw new Error(`Action ${action!.name} may not record ${eventName}`);
          }
          // The first event names why it ran without (or after) a single approval.
          const payload = { action: action!.name, ...event.payload, ...(log.length ? {} : basis) };
          const details = event.details ?? {};
          const text = JSON.stringify([payload, details]);
          if (secrets.some((secret) => text.includes(secret))) {
            throw new Error(
              `Action ${action!.name} tried to record the value of a sensitive field`,
            );
          }
          const stored = await appendEvent(inner, options.clock, {
            simulatedAt,
            name: eventName,
            actor: invocation.actor,
            subject: event.subject,
            // Follow-up events of the same action hang on its first event.
            causedBy: log[0]?.id ?? invocation.causedBy ?? null,
            dataClass: event.dataClass,
            payload,
            details,
          });
          log.push(stored);
          return stored;
        },
        followUp(followUpName, followUpInput, followUpOptions) {
          followUps.push({ name: followUpName, input: followUpInput, options: followUpOptions });
        },
      };
    }

    let result: unknown;
    let filed: FiledRequest | null = null;
    try {
      // A savepoint: a rejected input leaves no half change in a shared transaction.
      result = await scope.tx.transaction(async (tx) => {
        const inner: TenantScope = { tenantId: scope.tenantId, tx };
        let basis: JsonObject = invocation.approvalId
          ? { approval: 'single', approvalId: invocation.approvalId }
          : {};
        if (need) {
          const run: GateRun = {
            scope: inner,
            clock,
            invocation,
            action: action!,
            input: value,
            sealed: {},
            need,
          };
          const lifted = invocation.revises ? { miss: null } : await desk!.lift(run);
          if ('basis' in lifted) {
            if (lifted.basis.kind === 'top') basis = { approval: 'top' };
            else {
              basis = { approval: 'standing', standingApprovalId: lifted.basis.standingApprovalId };
              gateEvents.push(lifted.basis.event);
            }
          } else {
            // Check the request like a run (data rules, delegation), then undo the trial.
            await tx
              .transaction(async (trial) => {
                const trialScope: TenantScope = { tenantId: scope.tenantId, tx: trial };
                await action!.handler(contextFor(trialScope, {}, []), value);
                throw new DryRunDone();
              })
              .catch((error: unknown) => {
                if (!(error instanceof DryRunDone)) throw error;
              });
            followUps.length = 0;
            // Plain secrets are never frozen into an approval request.
            if (secrets.length > 0 && !action!.seal) {
              throw new Error(`Action ${action!.name} needs seal() for its sensitive fields`);
            }
            const frozen = action!.seal
              ? await action!.seal(value)
              : { input: value, sealed: {} as Record<string, string> };
            filed = await desk!.file({
              ...run,
              input: frozen.input,
              sealed: frozen.sealed,
              standingMiss: lifted.miss,
            });
            return undefined;
          }
        }
        const value2 = await action!.handler(contextFor(inner, basis, recorded), value);
        // Throwing rolls back the change (and the transaction of the caller).
        // Task_12: an action that only reads changes nothing to record.
        if (recorded.length === 0 && action!.effect !== 'read') {
          throw new ActionWithoutEventError(action!.name);
        }
        const cause = recorded[0]?.id ?? invocation.causedBy ?? null;
        for (const next of followUps) {
          const options = next.options;
          const asCaller = options !== undefined && 'asCaller' in options;
          const outcome = await execute(
            inner,
            options === undefined
              ? { actor: { kind: 'system' }, causedBy: cause }
              : 'asCaller' in options
                ? { actor: invocation.actor, causedBy: cause, run: invocation.run }
                : { actor: options.actor, approvalId: options.approvalId, causedBy: cause },
            next.name,
            next.input,
          );
          if (asCaller && outcome.status === 'pending_approval') {
            recorded.push(...outcome.events);
            continue;
          }
          if (outcome.status !== 'done') {
            // The run of an approved request tells the decider why it failed.
            if (next.options && outcome.status === 'invalid')
              throw new InvalidInputError(outcome.errors);
            if (next.options && outcome.status === 'denied')
              throw new ActionDeniedError(outcome.reason);
            throw new FollowUpFailedError(action!.name, next.name, outcome.status);
          }
          recorded.push(...outcome.events);
        }
        return value2;
      });
    } catch (error) {
      if (error instanceof InvalidInputError) return { status: 'invalid', errors: error.errors };
      if (error instanceof ActionDeniedError) return { status: 'denied', reason: error.reason };
      throw error;
    }
    if (filed) {
      const request = filed as FiledRequest;
      return { status: 'pending_approval', approvalId: request.approvalId, events: request.events };
    }
    return { status: 'done', result, events: [...gateEvents, ...recorded] };
  }

  return {
    register(action) {
      if (!ACTION_NAME_PATTERN.test(action.name)) {
        throw new Error(`Invalid action name: ${action.name}`);
      }
      if (actions.has(action.name)) throw new Error(`Action ${action.name} is already registered`);
      // Default deny: an action without a single permission cannot be registered.
      if (!ACTION_NAME_PATTERN.test(action.permission ?? '')) {
        throw new Error(`Action ${action.name} names no valid permission`);
      }
      for (const event of action.events) {
        if (!isEventName(event)) throw new Error(`Invalid event name ${event} in ${action.name}`);
      }

      actions.set(action.name, action as ActionDefinition);
    },
    get: (name) => actions.get(name),
    describe: () =>
      [...actions.values()].map((action) => ({
        name: action.name,
        description: action.description,
        permission: action.permission,
        events: action.events,
        effect: action.effect,
        external: action.external,
        approval: action.approval,
        approvalClass: action.approvalClass,
        inputSchema: action.input.toJsonSchema(),
      })),
    execute,
    async check(scope, invocation, name) {
      const action = actions.get(name);
      if (!action) throw new UnknownActionError(name);
      return options.authorize(
        {
          tenantId: scope.tenantId,
          actor: invocation.actor,
          action: action.name,
          permission: action.permission,
          input: null,
        },
        { scope, locations: async () => [] },
      );
    },
    run: (db, tenantId, invocation, name, input) =>
      withTenant(db, tenantId, (scope) => execute(scope, invocation, name, input)),
  };
}

/** Values of sensitive fields (passwords) that must never show up in an event. */
function sensitiveValues(action: ActionDefinition, value: unknown): string[] {
  const input = value as Record<string, unknown>;
  return action.input
    .sensitiveFields()
    .map((field) => input[field])
    .filter((item): item is string => typeof item === 'string' && item.length > 0);
}
