import { s, type Infer } from '../validation/schema.ts';
import type { ValidationResult } from '../validation/validation.ts';

/**
 * Anomalies (Task_14): computed by the system from runs, costs and tasks with
 * fixed rules and the thresholds of the company. No model takes part; the
 * report is written from the kind and the figures.
 */
export const ANOMALY_KINDS = [
  'tool_loop',
  'budget_burn',
  'handoffs',
  // Task_16: agents answering each other in a project room up to the limit.
  'room_loop',
] as const;
export type AnomalyKind = (typeof ANOMALY_KINDS)[number];

export interface DecisionSettings {
  /** Identical tool calls in a row (same tool, same input) that count as a loop. */
  toolLoopThreshold: number;
  /** An hour costs more than this many times the average hour of the day before. */
  burnFactor: number;
  /** Below this amount an hour is never reported (micro-dollars). */
  burnMinimumMicros: number;
  /** Hand-offs of one task without acceptance that are reported. */
  handoffThreshold: number;
  /** Actions whose agent tool calls the decision AI rates before they run. */
  riskActions: string[];
}

/** Cautious defaults (open assumption of Task_14): rather one report too many. */
export const DECISION_SETTINGS_DEFAULTS: DecisionSettings = {
  toolLoopThreshold: 4,
  burnFactor: 3,
  burnMinimumMicros: 500_000,
  handoffThreshold: 4,
  riskActions: [],
};

export const decisionSettingsInputSchema = s.object({
  toolLoopThreshold: s.optional(s.integer({ min: 2, max: 50 })),
  burnFactor: s.optional(s.integer({ min: 2, max: 100 })),
  burnMinimumMicros: s.optional(s.integer({ min: 0, max: 1_000_000_000 })),
  handoffThreshold: s.optional(s.integer({ min: 2, max: 50 })),
  riskActions: s.optional(s.stringList({ pattern: /^[a-z_]+\.[a-z_]+$/, maxItems: 50 })),
});
export type DecisionSettingsInput = Infer<typeof decisionSettingsInputSchema>;

/** Checks a change of the settings; risk actions must be actions agents can call. */
export function validateDecisionSettings(
  raw: unknown,
  knownActions: readonly string[],
): ValidationResult<DecisionSettingsInput, keyof DecisionSettingsInput & string> {
  const parsed = decisionSettingsInputSchema.parse(raw);
  if (!parsed.ok) return parsed;
  const unknown = parsed.value.riskActions?.some((name) => !knownActions.includes(name));
  if (unknown) return { ok: false, errors: { riskActions: 'not_found' } };
  return parsed;
}

export interface ToolCallSummary {
  name: string;
  input: unknown;
}

/** JSON with sorted keys, so that the same input in another order is the same call. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/** The longest run of identical calls, if it reaches the threshold. */
export function detectToolLoop(
  calls: readonly ToolCallSummary[],
  threshold: number,
): { tool: string; count: number } | null {
  let best: { tool: string; count: number } | null = null;
  let previous: string | null = null;
  let count = 0;
  for (const call of calls) {
    const key = `${call.name}\u0000${canonical(call.input)}`;
    count = key === previous ? count + 1 : 1;
    previous = key;
    if (count >= threshold && (!best || count > best.count)) best = { tool: call.name, count };
  }
  return best;
}

/** Spending of the last full hour against the average hour of the 24 hours before. */
export function detectBudgetBurn(
  spend: { lastHourMicros: number; previousDayMicros: number },
  settings: Pick<DecisionSettings, 'burnFactor' | 'burnMinimumMicros'>,
): { lastHourMicros: number; averageHourMicros: number } | null {
  const averageHourMicros = Math.round(spend.previousDayMicros / 24);
  if (spend.lastHourMicros < settings.burnMinimumMicros) return null;
  if (spend.lastHourMicros <= settings.burnFactor * averageHourMicros) return null;
  return { lastHourMicros: spend.lastHourMicros, averageHourMicros };
}

/** A task passed on again and again without anybody accepting it. */
export function detectHandoffs(
  task: { asked: number; accepted: boolean },
  threshold: number,
): { handoffs: number } | null {
  if (task.accepted || task.asked < threshold) return null;
  return { handoffs: task.asked };
}

/** The last full hour of the company clock and the day before it. */
export function hourWindow(now: Date): { hourStart: Date; hourEnd: Date; dayStart: Date } {
  const hourEnd = new Date(now);
  hourEnd.setUTCMinutes(0, 0, 0);
  const hourStart = new Date(hourEnd.getTime() - 60 * 60 * 1000);
  const dayStart = new Date(hourStart.getTime() - 24 * 60 * 60 * 1000);
  return { hourStart, hourEnd, dayStart };
}
