/**
 * Stage model of a venture (Task_22, concept 8.1): the stages are data, read
 * from a file (`apps/server/stage-models/<code>.json`), never a coded flow.
 * `ventureStep` is the one place that decides what may happen next; it returns
 * the effects the server has to run (open a task, start a project). A further
 * stage of a known kind therefore needs no new code.
 *
 * Kinds of stages:
 * - `input`: the idea itself (only the first stage); it is handed in, nothing to do.
 * - `document`: a task for the role of the stage, which writes the document of
 *   the stage and submits it; with an approval a human decides (approve,
 *   reject, revise up to `maxRevisions` times), otherwise the venture moves on.
 * - `project`: a task to lead the project; whoever accepts it becomes the lead,
 *   and the project with its room and charter starts.
 *
 * Task_23: a `document` stage may hand over several documents (`documentTypes`,
 * submitted together); an approval may name an earlier stage to go back to
 * (`returnTo`): the decider chooses `return`, or the system sends the venture
 * back by itself while `maxReturns` are left (a check of the documents failed).
 * A venture that rested at an inactive stage goes on (`resumed`) once it is active.
 */

export const STAGE_MODEL_FORMAT = 1;
export const STAGE_KEY = /^[a-z][a-z0-9-]{1,40}$/;
export const STAGE_KINDS = ['input', 'document', 'project'] as const;
export type StageKind = (typeof STAGE_KINDS)[number];
/** Who decides: a holder of `venture.decide`, or the lead of the venture's project (Task_23). */
export const STAGE_APPROVERS = ['decider', 'project_lead'] as const;
export type StageApprover = (typeof STAGE_APPROVERS)[number];
export const MAX_REVISIONS_LIMIT = 10;
export const MAX_RETURNS_LIMIT = 10;

export type StageText = { de: string; en: string };

export interface StageApproval {
  by: StageApprover;
  /** Rounds of revision the decider may ask for; then only approve or reject. */
  maxRevisions: number;
  onReject: 'end';
  /** An earlier document stage the venture may go back to, with a reason. */
  returnTo: string | null;
  /** Returns the system may make by itself; a human may always send it back. */
  maxReturns: number;
}

export interface Stage {
  key: string;
  kind: StageKind;
  name: StageText;
  /** The role that is on turn in this stage (shown in the display). */
  role: StageText;
  taskType: string | null;
  /** The first of `documentTypes` (the one a `project` stage drafts). */
  documentType: string | null;
  /** The documents the stage hands over, submitted together. */
  documentTypes: string[];
  approval: StageApproval | null;
  /** An inactive stage is planned but not built yet: the venture pauses there. */
  active: boolean;
}

export interface StageModel {
  code: string;
  name: StageText;
  stages: Stage[];
}

export type StageModelErrorCode = 'required' | 'invalid_format' | 'duplicate';
export type StageModelParseResult =
  { ok: true; value: StageModel } | { ok: false; errors: Record<string, StageModelErrorCode> };

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isText = (value: unknown): value is StageText =>
  isObject(value) &&
  typeof value.de === 'string' &&
  typeof value.en === 'string' &&
  value.de.trim().length > 0 &&
  value.en.trim().length > 0 &&
  value.de.length <= 120 &&
  value.en.length <= 120;
const isCode = (value: unknown): value is string =>
  typeof value === 'string' && STAGE_KEY.test(value);

/** Checks a stage model file; errors name the path of each mistake. */
export function parseStageModel(raw: unknown): StageModelParseResult {
  const errors: Record<string, StageModelErrorCode> = {};
  if (!isObject(raw)) return { ok: false, errors: { '': 'invalid_format' } };
  if (raw.format !== STAGE_MODEL_FORMAT) errors.format = 'invalid_format';
  if (!isCode(raw.code)) errors.code = raw.code === undefined ? 'required' : 'invalid_format';
  if (!isText(raw.name)) errors.name = raw.name === undefined ? 'required' : 'invalid_format';
  const stages: Stage[] = [];
  if (!Array.isArray(raw.stages) || raw.stages.length === 0) {
    errors.stages = raw.stages === undefined ? 'required' : 'invalid_format';
  } else {
    const keys = new Set<string>();
    raw.stages.forEach((entry: unknown, index) => {
      const at = `stages.${index}`;
      if (!isObject(entry)) {
        errors[at] = 'invalid_format';
        return;
      }
      if (!isCode(entry.key))
        errors[`${at}.key`] = entry.key === undefined ? 'required' : 'invalid_format';
      else if (keys.has(entry.key)) errors[`${at}.key`] = 'duplicate';
      else keys.add(entry.key);
      const kind = entry.kind as StageKind;
      // The idea is the first stage and only the first.
      if (!STAGE_KINDS.includes(kind) || (kind === 'input') !== (index === 0)) {
        errors[`${at}.kind`] = 'invalid_format';
      }
      if (!isText(entry.name)) errors[`${at}.name`] = 'invalid_format';
      if (!isText(entry.role)) errors[`${at}.role`] = 'invalid_format';
      const needsTask = kind === 'document' || kind === 'project';
      if (needsTask && entry.taskType === undefined) errors[`${at}.taskType`] = 'required';
      else if (entry.taskType !== undefined && !isCode(entry.taskType)) {
        errors[`${at}.taskType`] = 'invalid_format';
      }
      let documentTypes: string[] = [];
      if (entry.documentTypes !== undefined) {
        const list = entry.documentTypes;
        if (
          entry.documentType !== undefined ||
          kind !== 'document' ||
          !Array.isArray(list) ||
          list.length === 0 ||
          !list.every(isCode)
        ) {
          errors[`${at}.documentTypes`] = 'invalid_format';
        } else if (new Set(list).size !== list.length) {
          errors[`${at}.documentTypes`] = 'duplicate';
        } else documentTypes = [...(list as string[])];
      } else if (kind === 'document' && entry.documentType === undefined) {
        errors[`${at}.documentType`] = 'required';
      } else if (entry.documentType !== undefined && !isCode(entry.documentType)) {
        errors[`${at}.documentType`] = 'invalid_format';
      } else if (entry.documentType !== undefined) {
        documentTypes = [entry.documentType as string];
      }
      let approval: StageApproval | null = null;
      if (entry.approval !== undefined) {
        const given = entry.approval;
        if (!isObject(given) || kind !== 'document') errors[`${at}.approval`] = 'invalid_format';
        else {
          if (!STAGE_APPROVERS.includes(given.by as StageApprover)) {
            errors[`${at}.approval.by`] = 'invalid_format';
          }
          const rounds = given.maxRevisions ?? 2;
          if (
            typeof rounds !== 'number' ||
            !Number.isInteger(rounds) ||
            rounds < 0 ||
            rounds > MAX_REVISIONS_LIMIT
          ) {
            errors[`${at}.approval.maxRevisions`] = 'invalid_format';
          }
          if ((given.onReject ?? 'end') !== 'end')
            errors[`${at}.approval.onReject`] = 'invalid_format';
          // Back only to an earlier document stage.
          const returnTo = given.returnTo ?? null;
          if (returnTo !== null) {
            const target = (raw.stages as unknown[])
              .slice(0, index)
              .find((other) => isObject(other) && other.key === returnTo) as Raw | undefined;
            if (!isCode(returnTo) || target?.kind !== 'document') {
              errors[`${at}.approval.returnTo`] = 'invalid_format';
            }
          }
          const returns = given.maxReturns ?? 2;
          if (
            typeof returns !== 'number' ||
            !Number.isInteger(returns) ||
            returns < 0 ||
            returns > MAX_RETURNS_LIMIT
          ) {
            errors[`${at}.approval.maxReturns`] = 'invalid_format';
          }
          approval = {
            by: given.by as StageApprover,
            maxRevisions: rounds as number,
            onReject: 'end',
            returnTo: returnTo as string | null,
            maxReturns: returns as number,
          };
        }
      }
      if (entry.active !== undefined && typeof entry.active !== 'boolean') {
        errors[`${at}.active`] = 'invalid_format';
      }
      stages.push({
        key: entry.key as string,
        kind,
        name: entry.name as StageText,
        role: entry.role as StageText,
        taskType: (entry.taskType as string | undefined) ?? null,
        documentType: documentTypes[0] ?? null,
        documentTypes,
        approval,
        active: entry.active !== false,
      });
    });
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { code: raw.code as string, name: raw.name as StageText, stages },
  };
}

export const VENTURE_STATUSES = [
  'working',
  'awaiting_decision',
  'awaiting_lead',
  'paused',
  'rejected',
  'done',
] as const;
export type VentureStatus = (typeof VENTURE_STATUSES)[number];
export const VENTURE_DECISIONS = ['approve', 'reject', 'revise', 'return'] as const;
export type VentureDecision = (typeof VENTURE_DECISIONS)[number];

export interface VentureState {
  stageKey: string;
  status: VentureStatus;
  /** Rounds of revision in the current stage. */
  revisions: number;
  /** Times the venture went back to an earlier stage (Task_23). */
  returns: number;
  /** The version handed in for the decision, frozen with its check value. */
  submitted: { version: number; contentHash: string } | null;
}

export type VentureEvent =
  | { type: 'created' }
  | { type: 'submitted'; version: number; contentHash: string }
  | { type: 'decided'; decision: VentureDecision }
  /** A new version after submitting: the submission is void, the stage is back at work. */
  | { type: 'changed' }
  | { type: 'lead_accepted' }
  /** The system sends the venture back (a check of the stage's documents failed). */
  | { type: 'returned' }
  /** The stage a venture rested at is active now. */
  | { type: 'resumed' };

export type VentureEffect =
  | { type: 'open_task'; stageKey: string; taskType: string; revision: boolean }
  | { type: 'start_project'; stageKey: string; documentType: string | null }
  | { type: 'rejected' }
  | { type: 'paused'; stageKey: string }
  | { type: 'done' };

export type StageTransitionReason = 'out_of_order' | 'revisions_exhausted' | 'returns_exhausted';

export class StageTransitionError extends Error {
  readonly reason: StageTransitionReason;
  constructor(reason: StageTransitionReason) {
    super(reason);
    this.reason = reason;
    this.name = 'StageTransitionError';
  }
}

export function initialVentureState(model: StageModel): VentureState {
  return {
    stageKey: model.stages[0]!.key,
    status: 'working',
    revisions: 0,
    returns: 0,
    submitted: null,
  };
}

function indexOf(model: StageModel, key: string): number {
  const index = model.stages.findIndex((stage) => stage.key === key);
  if (index < 0) throw new StageTransitionError('out_of_order');
  return index;
}

/** Enters the stage at `index`: its task, a pause or the end of the venture. */
function enter(
  model: StageModel,
  index: number,
  returns: number,
  revision = false,
): { state: VentureState; effects: VentureEffect[] } {
  const stage = model.stages[index];
  const last = model.stages[model.stages.length - 1]!;
  if (!stage) {
    return {
      state: { stageKey: last.key, status: 'done', revisions: 0, returns, submitted: null },
      effects: [{ type: 'done' }],
    };
  }
  const fresh = { stageKey: stage.key, revisions: 0, returns, submitted: null };
  if (!stage.active) {
    return {
      state: { ...fresh, status: 'paused' },
      effects: [{ type: 'paused', stageKey: stage.key }],
    };
  }
  return {
    state: { ...fresh, status: stage.kind === 'project' ? 'awaiting_lead' : 'working' },
    effects: [{ type: 'open_task', stageKey: stage.key, taskType: stage.taskType!, revision }],
  };
}

/** Back to the earlier stage the approval names: a fresh round there, its task again. */
function goBack(model: StageModel, stage: Stage, state: VentureState) {
  return enter(model, indexOf(model, stage.approval!.returnTo!), state.returns + 1, true);
}

/**
 * The next state of a venture after an event, with the effects to run. Throws
 * `StageTransitionError` for a step outside the set order.
 */
export function ventureStep(
  model: StageModel,
  state: VentureState,
  event: VentureEvent,
): { state: VentureState; effects: VentureEffect[] } {
  const index = indexOf(model, state.stageKey);
  const stage = model.stages[index]!;
  const outOfOrder = () => new StageTransitionError('out_of_order');
  switch (event.type) {
    case 'created':
      if (index !== 0 || state.status !== 'working') throw outOfOrder();
      return enter(model, 1, state.returns);
    case 'submitted': {
      if (stage.kind !== 'document' || state.status !== 'working' || !stage.active) {
        throw outOfOrder();
      }
      if (!stage.approval) return enter(model, index + 1, state.returns);
      return {
        state: {
          ...state,
          status: 'awaiting_decision',
          submitted: { version: event.version, contentHash: event.contentHash },
        },
        effects: [],
      };
    }
    case 'changed':
      if (state.status !== 'awaiting_decision') throw outOfOrder();
      return { state: { ...state, status: 'working', submitted: null }, effects: [] };
    case 'decided': {
      if (state.status !== 'awaiting_decision' || !stage.approval) throw outOfOrder();
      if (event.decision === 'approve') return enter(model, index + 1, state.returns);
      if (event.decision === 'return') {
        if (!stage.approval.returnTo) throw outOfOrder();
        return goBack(model, stage, state);
      }
      if (event.decision === 'reject') {
        return { state: { ...state, status: 'rejected' }, effects: [{ type: 'rejected' }] };
      }
      if (state.revisions >= stage.approval.maxRevisions) {
        throw new StageTransitionError('revisions_exhausted');
      }
      return {
        state: { ...state, status: 'working', revisions: state.revisions + 1, submitted: null },
        effects: [
          { type: 'open_task', stageKey: stage.key, taskType: stage.taskType!, revision: true },
        ],
      };
    }
    case 'lead_accepted': {
      if (stage.kind !== 'project' || state.status !== 'awaiting_lead') throw outOfOrder();
      const next = enter(model, index + 1, state.returns);
      return {
        state: next.state,
        effects: [
          { type: 'start_project', stageKey: stage.key, documentType: stage.documentType },
          ...next.effects,
        ],
      };
    }
    case 'returned': {
      if (stage.kind !== 'document' || state.status !== 'working' || !stage.approval?.returnTo) {
        throw outOfOrder();
      }
      if (state.returns >= stage.approval.maxReturns) {
        throw new StageTransitionError('returns_exhausted');
      }
      return goBack(model, stage, state);
    }
    case 'resumed':
      if (state.status !== 'paused' || !stage.active) throw outOfOrder();
      return enter(model, index, state.returns);
  }
}

/** What the decider may choose now: revise only while rounds are left. */
export function decisionOptions(model: StageModel, state: VentureState): VentureDecision[] {
  const stage = model.stages.find((entry) => entry.key === state.stageKey);
  if (!stage?.approval || state.status !== 'awaiting_decision') return [];
  const options: VentureDecision[] = ['approve', 'reject'];
  if (state.revisions < stage.approval.maxRevisions) options.push('revise');
  if (stage.approval.returnTo) options.push('return');
  return options;
}

/** Where the venture stands: stage n of m. */
export function stageProgress(
  model: StageModel,
  state: Pick<VentureState, 'stageKey' | 'status'>,
): { position: number; total: number; stage: Stage; permille: number } {
  const index = indexOf(model, state.stageKey);
  const total = model.stages.length;
  const finished = state.status === 'done' ? index + 1 : index;
  return {
    position: index + 1,
    total,
    stage: model.stages[index]!,
    permille: Math.round((finished * 1000) / total),
  };
}
