import { DATA_CLASSES, DEFAULT_DATA_CLASS, type DataClass } from '../events/event-rules.ts';
import type { ModelConnectorKind, ModelPurpose, ModelRequest } from './model-call.ts';

/**
 * Which model may see which data class (Task_09, concept 5.7). Each connector
 * has a ceiling: the highest class it may see (and with it every lower one), or
 * `none`. The highest class of all inputs decides; a forgotten label counts as
 * confidential, so it never sends anything to the cloud by mistake.
 */
export const MODEL_CEILINGS = ['none', ...DATA_CLASSES] as const;
export type ModelCeiling = (typeof MODEL_CEILINGS)[number];

export interface ConnectorSettings {
  ceiling: ModelCeiling;
  /** Model names are settings of the company, never code (the test model needs none). */
  decisionModel: string | null;
  workModel: string | null;
}

export type ModelSettings = Record<ModelConnectorKind, ConnectorSettings>;

/**
 * Default of a new company (concept 5.7): public and internal to Claude,
 * confidential to the local model, strictly confidential to no model. The test
 * model is off. Task_31: DeepSeek sees nothing until the company lets it (it
 * may replace Claude completely). Model names are empty until somebody enters them.
 */
export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
  claude: { ceiling: 'internal', decisionModel: null, workModel: null },
  deepseek: { ceiling: 'none', decisionModel: null, workModel: null },
  local: { ceiling: 'confidential', decisionModel: null, workModel: null },
  test: { ceiling: 'none', decisionModel: null, workModel: null },
};

/** Order of preference when several connectors may see a class. */
export const CONNECTOR_PREFERENCE: readonly ModelConnectorKind[] = [
  'claude',
  'deepseek',
  'local',
  'test',
];

/** Name under which the test model shows up in events. */
export const TEST_MODEL_NAME = 'test';

/** Whether a connector is set up in the environment (key, address). */
export type ConnectorStatus =
  | { available: true }
  | { available: false; reason: 'missing_key' | 'missing_url' | 'disabled' | 'demo_company' };

function rank(dataClass: DataClass): number {
  return DATA_CLASSES.indexOf(dataClass);
}

export function highestDataClass(classes: readonly DataClass[]): DataClass {
  return classes.reduce<DataClass>(
    (highest, item) => (rank(item) > rank(highest) ? item : highest),
    'public',
  );
}

/**
 * The class of a request: the highest class of the instruction, every text and
 * every tool result. Tool calls of the model only repeat what it saw before; tool
 * descriptions come from the code of the application, not from company data.
 */
export function requestDataClass(request: ModelRequest): DataClass {
  const classes: DataClass[] = [request.instructions.dataClass ?? DEFAULT_DATA_CLASS];
  for (const message of request.messages) {
    for (const part of message.content) {
      if (part.type === 'text' || part.type === 'tool_result') {
        classes.push(part.dataClass ?? DEFAULT_DATA_CLASS);
      }
    }
  }
  return highestDataClass(classes);
}

/** Whether a ceiling admits a class. */
export function mayModelSee(ceiling: ModelCeiling, dataClass: DataClass): boolean {
  return ceiling !== 'none' && rank(dataClass) <= rank(ceiling);
}

export type ModelChoice =
  | { ok: true; connector: ModelConnectorKind; model: string }
  | { ok: false; reason: 'no_model_for_class' | 'no_model_available' };

/**
 * Picks the model for a call: the first connector (Claude, DeepSeek, local, test) whose
 * ceiling admits the class, which is set up and has a model name for the purpose.
 */
export function chooseModel(
  settings: ModelSettings,
  status: Record<ModelConnectorKind, ConnectorStatus>,
  purpose: ModelPurpose,
  dataClass: DataClass,
): ModelChoice {
  const allowed = CONNECTOR_PREFERENCE.filter((kind) =>
    mayModelSee(settings[kind].ceiling, dataClass),
  );
  if (allowed.length === 0) return { ok: false, reason: 'no_model_for_class' };
  for (const kind of allowed) {
    if (!status[kind].available) continue;
    if (kind === 'test') return { ok: true, connector: kind, model: TEST_MODEL_NAME };
    const model = purpose === 'decision' ? settings[kind].decisionModel : settings[kind].workModel;
    if (model) return { ok: true, connector: kind, model };
  }
  return { ok: false, reason: 'no_model_available' };
}
