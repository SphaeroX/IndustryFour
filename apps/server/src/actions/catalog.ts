import {
  isEventName,
  type Clock,
  type DataClass,
  type EventActor,
  type FieldErrorCode,
  type JsonObject,
  type JsonSchema,
  type Scope,
  type ValidationResult,
} from '@industryfour/core';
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
/** `possible`: the action may need a human approval (Task_08 decides when). */
export type ApprovalMode = 'none' | 'possible';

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
  locate?(scope: TenantScope, input: Input): Promise<Scope[]>;
  /** Events the action may record; the first is its main event. */
  events: readonly [string, ...string[]];
  effect: ActionEffect;
  /** Effect outside the company: money, messages to outsiders, sensitive master data. */
  external: boolean;
  approval: ApprovalMode;
  handler(ctx: ActionContext, input: Input): Promise<Result>;
}

/** Who runs the action and why. The tenant comes from the scope, never from the input. */
export interface Invocation {
  actor: EventActor;
  /** Triggering event (later: of a task, an agent run, an approval). */
  causedBy?: string | null;
}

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
  /** Records an event of this action in the same transaction. */
  record(event: RecordInput): Promise<StoredEvent>;
  /**
   * Asks for a follow-up action that the system runs after the handler, in the
   * same transaction, caused by the first event of this action (Task_07: a
   * rejected task goes to the next candidate, whoever rejected it). If the
   * follow-up does not succeed, the whole action is undone.
   */
  followUp(name: string, input: unknown): void;
}

export interface AuthorizationRequest {
  tenantId: string;
  actor: EventActor;
  action: string;
  permission: string;
  input: unknown;
}

export type AuthorizationDecision = { allowed: true } | { allowed: false; reason: string };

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

/**
 * Hook for approvals. Until Task_08 every action that may need an approval is
 * stopped: nothing that needs a human decision runs without one.
 */
export type ApprovalGate = (
  action: ActionDefinition,
  request: AuthorizationRequest,
) => Promise<'proceed' | 'approval_required'>;

export const stopWhenApprovalPossible: ApprovalGate = async (action) =>
  action.approval === 'none' ? 'proceed' : 'approval_required';

export type ActionOutcome<Result = unknown> =
  | { status: 'done'; result: Result; events: StoredEvent[] }
  | { status: 'invalid'; errors: Record<string, FieldErrorCode> }
  | { status: 'denied'; reason: string }
  | { status: 'approval_required' };

export interface ActionDescription {
  name: string;
  description: string;
  permission: string;
  events: readonly string[];
  effect: ActionEffect;
  external: boolean;
  approval: ApprovalMode;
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
  clock: Clock;
  authorize: Authorizer;
  approvalGate?: ApprovalGate;
}

export function createActionCatalog(options: CatalogOptions): ActionCatalog {
  const actions = new Map<string, ActionDefinition>();
  const approvalGate = options.approvalGate ?? stopWhenApprovalPossible;

  async function execute(
    scope: TenantScope,
    invocation: Invocation,
    name: string,
    rawInput: unknown,
  ): Promise<ActionOutcome> {
    const action = actions.get(name);
    if (!action) throw new UnknownActionError(name);

    const parsed = action.input.parse(rawInput);
    if (!parsed.ok)
      return { status: 'invalid', errors: parsed.errors as Record<string, FieldErrorCode> };

    const request: AuthorizationRequest = {
      tenantId: scope.tenantId,
      actor: invocation.actor,
      action: action.name,
      permission: action.permission,
      input: parsed.value,
    };
    const decision = await options.authorize(request, {
      scope,
      locations: async () =>
        action.locate ? action.locate(scope, parsed.value) : [{ type: 'tenant' }],
    });
    if (!decision.allowed) return { status: 'denied', reason: decision.reason };
    if ((await approvalGate(action, request)) === 'approval_required') {
      return { status: 'approval_required' };
    }

    const secrets = sensitiveValues(action, parsed.value);
    const recorded: StoredEvent[] = [];
    const followUps: { name: string; input: unknown }[] = [];
    let result: unknown;
    try {
      // A savepoint: a rejected input leaves no half change in a shared transaction.
      result = await scope.tx.transaction(async (tx) => {
        const inner: TenantScope = { tenantId: scope.tenantId, tx };
        const ctx: ActionContext = {
          scope: inner,
          actor: invocation.actor,
          clock: options.clock,
          async record(event) {
            const eventName = event.name ?? action.events[0];
            if (!action.events.includes(eventName)) {
              throw new Error(`Action ${action.name} may not record ${eventName}`);
            }
            const payload = { action: action.name, ...event.payload };
            const details = event.details ?? {};
            const text = JSON.stringify([payload, details]);
            if (secrets.some((secret) => text.includes(secret))) {
              throw new Error(
                `Action ${action.name} tried to record the value of a sensitive field`,
              );
            }
            const stored = await appendEvent(inner, options.clock, {
              name: eventName,
              actor: invocation.actor,
              subject: event.subject,
              // Follow-up events of the same action hang on its first event.
              causedBy: recorded[0]?.id ?? invocation.causedBy ?? null,
              dataClass: event.dataClass,
              payload,
              details,
            });
            recorded.push(stored);
            return stored;
          },
          followUp(followUpName, followUpInput) {
            followUps.push({ name: followUpName, input: followUpInput });
          },
        };
        const value = await action.handler(ctx, parsed.value);
        // Throwing rolls back the change (and the transaction of the caller).
        if (recorded.length === 0) throw new ActionWithoutEventError(action.name);
        const cause = recorded[0]!.id;
        for (const next of followUps) {
          const outcome = await execute(
            inner,
            { actor: { kind: 'system' }, causedBy: cause },
            next.name,
            next.input,
          );
          if (outcome.status !== 'done') {
            throw new FollowUpFailedError(action.name, next.name, outcome.status);
          }
          recorded.push(...outcome.events);
        }
        return value;
      });
    } catch (error) {
      if (error instanceof InvalidInputError) return { status: 'invalid', errors: error.errors };
      if (error instanceof ActionDeniedError) return { status: 'denied', reason: error.reason };
      throw error;
    }
    return { status: 'done', result, events: recorded };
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
