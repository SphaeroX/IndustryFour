import { COST_CURRENCIES } from '../costs/costs.ts';
import { MAX_AMOUNT_MINOR } from '../money/money.ts';
import { HUMAN_ONLY_PERMISSIONS, isPermissionName } from '../permissions/permissions.ts';
import { ROLE_TEMPLATE_CODES } from '../permissions/role-templates.ts';
import { s, type Infer } from '../validation/schema.ts';
import {
  AGENT_LIMITS,
  SELECTABLE_AGENT_TOOLS,
  SUBSCRIBABLE_EVENTS,
  type SubscribableEvent,
} from './agent-runtime.ts';

/**
 * Catalog of standard agents (Task_15, concept 5.6): templates are files, not
 * code (`apps/server/agent-templates/*.json`), so a new standard agent is a new
 * file. Format and rules: Roadmap/README.md, "Vorlagen des Agenten-Katalogs".
 * A template proposes; hiring runs through the normal actions (`actor.create`,
 * `permission.grant`, `agent.configure`, `operating_budget.set`) with their
 * approvals. What an agent may not do is secured by rights and approvals, never
 * by the text of its mission.
 */

export const AGENT_TEMPLATE_FORMAT = 1;
export const AGENT_TEMPLATE_LANGUAGES = ['de', 'en'] as const;
export type AgentTemplateLanguage = (typeof AGENT_TEMPLATE_LANGUAGES)[number];
export type LocalizedText = Record<AgentTemplateLanguage, string>;

/** Model suggestion: the work or the small model of the company; data classes win. */
export const AGENT_MODEL_HINTS = ['work', 'decision'] as const;
export type AgentModelHint = (typeof AGENT_MODEL_HINTS)[number];

/** Scope of an extra permission: the place of the new agent, or the whole company. */
export const TEMPLATE_PERMISSION_SCOPES = ['own_place', 'tenant'] as const;

export interface AgentTemplatePermission {
  permission: string;
  scope: (typeof TEMPLATE_PERMISSION_SCOPES)[number];
}

export interface AgentTemplate {
  format: number;
  code: string;
  name: LocalizedText;
  summary: LocalizedText;
  roleTitle: LocalizedText;
  /** Role template whose permissions the agent gets (`actor.create`). */
  roleTemplate: string;
  /** Permissions on top of the role template (agents get no message rights from templates). */
  permissions: AgentTemplatePermission[];
  tools: string[];
  mission: LocalizedText;
  maxSteps: number;
  scheduleMinutes: number | null;
  /** Task_19: events that wake the agent (subset of SUBSCRIBABLE_EVENTS). */
  subscriptions: SubscribableEvent[];
  /** Suggested monthly operating budget in cent. */
  budget: { amountMinor: number; currency: (typeof COST_CURRENCIES)[number] };
  model: AgentModelHint;
}

export const AGENT_TEMPLATE_CODE = /^[a-z][a-z0-9-]{1,40}$/;
const MISSION_MAX = 1200;
const SHORT_MAX = 200;

/**
 * Sentences that pretend to secure something that only rights and approvals
 * can (Task_15 hint "Der Auftrag sichert nichts"). A mission says what the agent
 * does and to whom it hands over; it does not forbid.
 */
const PROMISES: readonly RegExp[] = [
  /\bdarfst\b/i,
  /\bdarf\s+(nicht|nie|kein)/i,
  /\bverboten\b/i,
  /\bkeinen?\s+zugriff\b/i,
  /\bnot\s+allowed\b/i,
  /\bnot\s+permitted\b/i,
  /\bforbidden\b/i,
  /\bno\s+access\b/i,
  /\bmust\s+never\b/i,
  /\bmay\s+not\b/i,
  /\bcannot\s+(spend|order|pay|buy|change)\b/i,
];

/** The first sentence part of a mission that promises what only rights can, if any. */
export function missionPromise(text: string): string | null {
  for (const pattern of PROMISES) {
    const match = pattern.exec(text);
    if (match) return match[0];
  }
  return null;
}

export type TemplateParseResult =
  { ok: true; template: AgentTemplate } | { ok: false; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks one template file against the format. The message names the file, the
 * field and what is wrong, in words a person writing a template understands.
 */
export function parseAgentTemplate(raw: unknown, file: string): TemplateParseResult {
  const fail = (field: string, problem: string): TemplateParseResult => ({
    ok: false,
    message: `${file}: "${field}" ${problem}`,
  });
  if (!isRecord(raw)) return { ok: false, message: `${file}: the file is not a JSON object` };
  const known = new Set([
    '$schema',
    'format',
    'code',
    'name',
    'summary',
    'roleTitle',
    'roleTemplate',
    'permissions',
    'tools',
    'mission',
    'maxSteps',
    'scheduleMinutes',
    'subscriptions',
    'budget',
    'model',
  ]);
  const unknown = Object.keys(raw).find((key) => !known.has(key));
  if (unknown) return fail(unknown, 'is not a field of the template format');
  if (raw.format !== AGENT_TEMPLATE_FORMAT) {
    return fail('format', `must be ${AGENT_TEMPLATE_FORMAT} (the format this version reads)`);
  }
  if (typeof raw.code !== 'string' || !AGENT_TEMPLATE_CODE.test(raw.code)) {
    return fail('code', 'must be 2 to 41 lower-case letters, digits or dashes, e.g. "sales"');
  }
  const texts: Record<string, LocalizedText> = {};
  for (const field of ['name', 'summary', 'roleTitle', 'mission'] as const) {
    const value = raw[field];
    const max = field === 'mission' ? MISSION_MAX : SHORT_MAX;
    if (!isRecord(value))
      return fail(field, 'must have a German ("de") and an English ("en") text');
    for (const language of AGENT_TEMPLATE_LANGUAGES) {
      const text = value[language];
      if (typeof text !== 'string' || text.trim() === '') {
        return fail(`${field}.${language}`, 'is missing or empty');
      }
      if (text.length > max)
        return fail(`${field}.${language}`, `is longer than ${max} characters`);
    }
    texts[field] = { de: String(value.de).trim(), en: String(value.en).trim() };
  }
  for (const language of AGENT_TEMPLATE_LANGUAGES) {
    const promise = missionPromise(texts.mission![language]);
    if (promise) {
      return fail(
        `mission.${language}`,
        `promises what only rights and approvals can secure ("${promise}"); ` +
          'say what the agent does and to whom it hands over instead',
      );
    }
  }
  if (
    typeof raw.roleTemplate !== 'string' ||
    !(ROLE_TEMPLATE_CODES as readonly string[]).includes(raw.roleTemplate)
  ) {
    return fail('roleTemplate', `must be one of ${ROLE_TEMPLATE_CODES.join(', ')}`);
  }
  const permissions: AgentTemplatePermission[] = [];
  if (raw.permissions !== undefined) {
    if (!Array.isArray(raw.permissions)) return fail('permissions', 'must be a list');
    for (const entry of raw.permissions) {
      if (!isRecord(entry) || typeof entry.permission !== 'string') {
        return fail(
          'permissions',
          'entries look like { "permission": "message.send", "scope": "tenant" }',
        );
      }
      if (!isPermissionName(entry.permission)) {
        return fail('permissions', `names "${entry.permission}", which is no permission`);
      }
      if ((HUMAN_ONLY_PERMISSIONS as readonly string[]).includes(entry.permission)) {
        return fail('permissions', `names "${entry.permission}", which only humans may hold`);
      }
      const scope = entry.scope ?? 'own_place';
      if (!(TEMPLATE_PERMISSION_SCOPES as readonly unknown[]).includes(scope)) {
        return fail('permissions', `scope of "${entry.permission}" must be own_place or tenant`);
      }
      permissions.push({
        permission: entry.permission,
        scope: scope as AgentTemplatePermission['scope'],
      });
    }
  }
  if (!Array.isArray(raw.tools) || raw.tools.length === 0) {
    return fail('tools', 'must be a non-empty list of tool names');
  }
  for (const tool of raw.tools) {
    if (typeof tool !== 'string' || !(SELECTABLE_AGENT_TOOLS as readonly string[]).includes(tool)) {
      return fail(
        'tools',
        `contains "${String(tool)}", which is not a selectable agent tool ` +
          `(allowed: ${SELECTABLE_AGENT_TOOLS.join(', ')})`,
      );
    }
  }
  const maxSteps = raw.maxSteps ?? AGENT_LIMITS.defaultMaxSteps;
  if (
    typeof maxSteps !== 'number' ||
    !Number.isInteger(maxSteps) ||
    maxSteps < 1 ||
    maxSteps > AGENT_LIMITS.maxStepsCeiling
  ) {
    return fail('maxSteps', `must be a whole number from 1 to ${AGENT_LIMITS.maxStepsCeiling}`);
  }
  const schedule = raw.scheduleMinutes ?? null;
  if (
    schedule !== null &&
    (typeof schedule !== 'number' ||
      !Number.isInteger(schedule) ||
      schedule < 15 ||
      schedule > 10080)
  ) {
    return fail('scheduleMinutes', 'must be empty or a whole number of minutes from 15 to 10080');
  }
  const subscriptions = raw.subscriptions ?? [];
  if (
    !Array.isArray(subscriptions) ||
    subscriptions.some((name) => !(SUBSCRIBABLE_EVENTS as readonly unknown[]).includes(name))
  ) {
    return fail('subscriptions', `must be a list of events from ${SUBSCRIBABLE_EVENTS.join(', ')}`);
  }
  const budget = raw.budget;
  if (
    !isRecord(budget) ||
    typeof budget.amountMinor !== 'number' ||
    !Number.isInteger(budget.amountMinor) ||
    budget.amountMinor < 0 ||
    budget.amountMinor > MAX_AMOUNT_MINOR ||
    !(COST_CURRENCIES as readonly unknown[]).includes(budget.currency)
  ) {
    return fail(
      'budget',
      `must look like { "amountMinor": 2000, "currency": "${COST_CURRENCIES[0]}" } (cent per month)`,
    );
  }
  const model = raw.model ?? 'work';
  if (!(AGENT_MODEL_HINTS as readonly unknown[]).includes(model)) {
    return fail('model', `must be one of ${AGENT_MODEL_HINTS.join(', ')}`);
  }
  return {
    ok: true,
    template: {
      format: AGENT_TEMPLATE_FORMAT,
      code: raw.code,
      name: texts.name!,
      summary: texts.summary!,
      roleTitle: texts.roleTitle!,
      roleTemplate: raw.roleTemplate,
      permissions,
      tools: [...new Set(raw.tools as string[])],
      mission: texts.mission!,
      maxSteps,
      scheduleMinutes: schedule as number | null,
      subscriptions: [...new Set(subscriptions as SubscribableEvent[])],
      budget: {
        amountMinor: budget.amountMinor,
        currency: budget.currency as (typeof COST_CURRENCIES)[number],
      },
      model: model as AgentModelHint,
    },
  };
}

/** A template as the catalog shows it, with what the viewer may do. */
export interface AgentCatalogView {
  templates: AgentTemplate[];
  /** Files that were rejected, with the reason (shown to whoever maintains the catalog). */
  problems: string[];
  /** Whether the viewer can file a hiring at all (else the "#ohne-recht" state). */
  canHire: boolean;
  /** Permissions a hiring needs that the viewer lacks. */
  missing: string[];
  /** The viewer's own latest hirings and where they stand. */
  hirings: HiringView[];
}

/** Input of `POST /api/agent-catalog/hire`: a template, adapted before the request. */
export const hireFromCatalogInputSchema = s.object({
  templateCode: s.string({ pattern: AGENT_TEMPLATE_CODE, maxLength: 41 }),
  displayName: s.string({ maxLength: 100 }),
  /** Default: the German role title of the template. */
  roleTitle: s.optional(s.string({ maxLength: 100 })),
  supervisorId: s.optional(s.uuid({ description: 'Default: the top of the org chart' })),
  orgUnitId: s.optional(s.uuid()),
  mission: s.string({ maxLength: 4000 }),
  tools: s.stringList({ pattern: /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, maxItems: 40 }),
  budgetMinor: s.integer({ min: 0, max: MAX_AMOUNT_MINOR }),
  /** Task_19: events that wake the agent; default: those of the template. */
  subscriptions: s.optional(
    s.stringList({ pattern: /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, maxItems: 10 }),
  ),
});
export type HireFromCatalogInput = Infer<typeof hireFromCatalogInputSchema>;

/**
 * Task_43: input of the agent tool `agent_hiring.request`: an agent proposes a
 * hiring from the catalog. Mission, tools and permissions come from the
 * template; a human decides (class personnel) and the hiring then runs with
 * the rights of that human.
 */
export const requestHiringInputSchema = s.object({
  templateCode: s.string({ pattern: AGENT_TEMPLATE_CODE, maxLength: 41 }),
  displayName: s.string({ maxLength: 100 }),
  /** Default: the German role title of the template. */
  roleTitle: s.optional(s.string({ maxLength: 100 })),
  /** Default: the agent that proposes the hiring. */
  supervisorId: s.optional(s.uuid({ description: 'Default: you, the agent that proposes it' })),
  orgUnitId: s.optional(s.uuid()),
  /** Monthly operating budget in cent; default: the budget of the template. */
  budgetMinor: s.optional(s.integer({ min: 0, max: MAX_AMOUNT_MINOR })),
  /** Why the position is needed (shown to the human who decides). */
  reason: s.optional(s.string({ maxLength: 500 })),
});
export type RequestHiringInput = Infer<typeof requestHiringInputSchema>;

/** Where a hiring stands (derived from its requests and the data). */
export const HIRING_STATES = [
  'awaiting_personnel',
  'rejected',
  'awaiting_budget',
  'budget_rejected',
  'ready',
  'failed',
] as const;
export type HiringState = (typeof HIRING_STATES)[number];

export interface HiringView {
  hiringId: string;
  templateCode: string;
  displayName: string;
  state: HiringState;
  actorId: string | null;
  personnelApprovalId: string | null;
  budgetApprovalId: string | null;
  failure: string | null;
  requestedBy: string;
  createdAt: string;
}
