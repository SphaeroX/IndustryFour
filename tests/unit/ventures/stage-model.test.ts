import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  decisionOptions,
  initialVentureState,
  parseStageModel,
  StageTransitionError,
  stageProgress,
  ventureStep,
  type StageModel,
  type VentureEvent,
  type VentureState,
} from '@industryfour/core';

// Task_22: the stages of a venture are data (concept 8.1); a pure state machine
// says what may happen next and what the system has to do. The server only runs
// the effects, so a further stage needs no new code.

const text = (de: string) => ({ de, en: de });

function rawModel(extra: unknown[] = []) {
  return {
    format: 1,
    code: 'test-model',
    name: text('Testmodell'),
    stages: [
      { key: 'idea', kind: 'input', name: text('Idee'), role: text('Geschäftsführung') },
      {
        key: 'market-analysis',
        kind: 'document',
        name: text('Marktanalyse'),
        role: text('Marktforschung'),
        taskType: 'marktanalyse',
        documentType: 'market-report',
        approval: { by: 'decider', maxRevisions: 2, onReject: 'end' },
      },
      {
        key: 'project-start',
        kind: 'project',
        name: text('Projektstart'),
        role: text('Projektleitung'),
        taskType: 'projektleitung',
        documentType: 'project-charter',
      },
      ...extra,
    ],
  };
}

function model(extra: unknown[] = []): StageModel {
  const parsed = parseStageModel(rawModel(extra));
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.errors));
  return parsed.value;
}

/** Runs events from the start and gives the state and every effect in order. */
function run(stageModel: StageModel, events: VentureEvent[]) {
  let state: VentureState = initialVentureState(stageModel);
  const effects: unknown[] = [];
  for (const event of events) {
    const next = ventureStep(stageModel, state, event);
    state = next.state;
    effects.push(...next.effects);
  }
  return { state, effects };
}

const submitted = (version: number): VentureEvent => ({
  type: 'submitted',
  version,
  contentHash: `hash-${version}`,
});

describe('stage model as data', () => {
  it('reads the stages with their roles, documents and approval', () => {
    const parsed = model();
    expect(parsed.stages.map((stage) => stage.key)).toEqual([
      'idea',
      'market-analysis',
      'project-start',
    ]);
    expect(parsed.stages[1]).toMatchObject({
      kind: 'document',
      taskType: 'marktanalyse',
      documentType: 'market-report',
      approval: { by: 'decider', maxRevisions: 2, onReject: 'end' },
      active: true,
    });
    expect(parsed.stages[0]).toMatchObject({ taskType: null, documentType: null, approval: null });
  });

  it('names the place of a mistake', () => {
    const broken = rawModel([
      { key: 'idea', kind: 'document', name: text('Doppelt'), role: text('X') },
      { key: 'later', kind: 'input', name: text('Später'), role: text('X'), taskType: 'x' },
    ]);
    (broken.stages[1] as { approval: unknown }).approval = { by: 'nobody', maxRevisions: -1 };
    const parsed = parseStageModel(broken);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors).toMatchObject({
      'stages.1.approval.by': 'invalid_format',
      'stages.1.approval.maxRevisions': 'invalid_format',
      'stages.3.key': 'duplicate',
      'stages.3.taskType': 'required',
      'stages.3.documentType': 'required',
      'stages.4.kind': 'invalid_format',
    });
  });

  it('wants an idea as the first stage', () => {
    const raw = rawModel();
    raw.stages = raw.stages.slice(1);
    const parsed = parseStageModel(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.errors['stages.0.kind']).toBe('invalid_format');
  });

  it('reads the product development of the platform: ten stages, three active', async () => {
    const raw = JSON.parse(
      await readFile(
        new URL('../../../apps/server/stage-models/product-development.json', import.meta.url),
        'utf8',
      ),
    ) as unknown;
    const parsed = parseStageModel(raw);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.stages).toHaveLength(10);
    // Task_23 activates construction and regulations, Task_24 costing and
    // marketing (approved by the user, 18.12.2026: seven active stages).
    expect(parsed.value.stages.filter((stage) => stage.active).map((stage) => stage.key)).toEqual([
      'idea',
      'market-analysis',
      'project-start',
      'construction',
      'regulations',
      'costing',
      'marketing',
    ]);
  });
});

describe('a venture moves through its stages', () => {
  it('goes from the idea to the market analysis, which opens a task for its role', () => {
    const { state, effects } = run(model(), [{ type: 'created' }]);
    expect(state).toMatchObject({ stageKey: 'market-analysis', status: 'working', revisions: 0 });
    expect(effects).toEqual([
      { type: 'open_task', stageKey: 'market-analysis', taskType: 'marktanalyse', revision: false },
    ]);
  });

  it('waits for the decision on the submitted version, then starts the project with a lead', () => {
    const stageModel = model();
    const { state, effects } = run(stageModel, [
      { type: 'created' },
      submitted(1),
      { type: 'decided', decision: 'approve' },
    ]);
    expect(state).toMatchObject({ stageKey: 'project-start', status: 'awaiting_lead' });
    expect(effects.slice(1)).toEqual([
      { type: 'open_task', stageKey: 'project-start', taskType: 'projektleitung', revision: false },
    ]);
    const done = ventureStep(stageModel, state, { type: 'lead_accepted' });
    expect(done.effects).toEqual([
      { type: 'start_project', stageKey: 'project-start', documentType: 'project-charter' },
      { type: 'done' },
    ]);
    expect(done.state.status).toBe('done');
  });

  it('keeps the submitted version for the decision', () => {
    const { state } = run(model(), [{ type: 'created' }, submitted(1)]);
    expect(state).toMatchObject({
      status: 'awaiting_decision',
      submitted: { version: 1, contentHash: 'hash-1' },
    });
  });

  it('a change after submitting voids the submission: back to work, no decision possible', () => {
    const stageModel = model();
    const waiting = run(stageModel, [{ type: 'created' }, submitted(1)]).state;
    const changed = ventureStep(stageModel, waiting, { type: 'changed' });
    expect(changed.effects).toEqual([]);
    expect(changed.state).toMatchObject({ status: 'working', submitted: null, revisions: 0 });
    expect(decisionOptions(stageModel, changed.state)).toEqual([]);
    expect(() =>
      ventureStep(stageModel, changed.state, { type: 'decided', decision: 'approve' }),
    ).toThrow(new StageTransitionError('out_of_order'));
    // A change while working is no step at all.
    expect(() => ventureStep(stageModel, changed.state, { type: 'changed' })).toThrow(
      new StageTransitionError('out_of_order'),
    );
  });

  it('ends with a rejection', () => {
    const { state, effects } = run(model(), [
      { type: 'created' },
      submitted(1),
      { type: 'decided', decision: 'reject' },
    ]);
    expect(state.status).toBe('rejected');
    expect(effects.at(-1)).toEqual({ type: 'rejected' });
  });

  it('ends the loop of revisions with the human after the set number of rounds', () => {
    const stageModel = model();
    const { state, effects } = run(stageModel, [
      { type: 'created' },
      submitted(1),
      { type: 'decided', decision: 'revise' },
      submitted(2),
      { type: 'decided', decision: 'revise' },
      submitted(3),
    ]);
    expect(effects.filter((effect) => (effect as { revision?: boolean }).revision)).toHaveLength(2);
    expect(state).toMatchObject({ status: 'awaiting_decision', revisions: 2 });
    expect(decisionOptions(stageModel, state)).toEqual(['approve', 'reject']);
    expect(() => ventureStep(stageModel, state, { type: 'decided', decision: 'revise' })).toThrow(
      new StageTransitionError('revisions_exhausted'),
    );
  });

  it('refuses a step out of the set order', () => {
    const stageModel = model();
    const started = run(stageModel, [{ type: 'created' }]).state;
    for (const event of [
      { type: 'decided', decision: 'approve' },
      { type: 'lead_accepted' },
      { type: 'created' },
    ] as VentureEvent[]) {
      expect(() => ventureStep(stageModel, started, event)).toThrow(
        new StageTransitionError('out_of_order'),
      );
    }
    const rejected = run(stageModel, [
      { type: 'created' },
      submitted(1),
      { type: 'decided', decision: 'reject' },
    ]).state;
    expect(() => ventureStep(stageModel, rejected, submitted(2))).toThrow(StageTransitionError);
  });

  it('takes a further stage without new code: the venture moves on into it', () => {
    const stageModel = model([
      {
        key: 'construction',
        kind: 'document',
        name: text('Konstruktion'),
        role: text('Konstruktion'),
        taskType: 'konstruktion',
        documentType: 'requirements-spec',
        approval: { by: 'decider', maxRevisions: 1, onReject: 'end' },
      },
    ]);
    const { state, effects } = run(stageModel, [
      { type: 'created' },
      submitted(1),
      { type: 'decided', decision: 'approve' },
      { type: 'lead_accepted' },
    ]);
    expect(effects.slice(-2)).toEqual([
      { type: 'start_project', stageKey: 'project-start', documentType: 'project-charter' },
      { type: 'open_task', stageKey: 'construction', taskType: 'konstruktion', revision: false },
    ]);
    expect(state).toMatchObject({ stageKey: 'construction', status: 'working', revisions: 0 });
    const next = run(stageModel, [
      { type: 'created' },
      submitted(1),
      { type: 'decided', decision: 'approve' },
      { type: 'lead_accepted' },
      submitted(1),
      { type: 'decided', decision: 'approve' },
    ]);
    expect(next.state.status).toBe('done');
  });

  it('pauses at a stage that is not active yet', () => {
    const stageModel = model([
      {
        key: 'construction',
        kind: 'document',
        name: text('Konstruktion'),
        role: text('Konstruktion'),
        taskType: 'konstruktion',
        documentType: 'requirements-spec',
        active: false,
      },
    ]);
    const { state, effects } = run(stageModel, [
      { type: 'created' },
      submitted(1),
      { type: 'decided', decision: 'approve' },
      { type: 'lead_accepted' },
    ]);
    expect(state).toMatchObject({ stageKey: 'construction', status: 'paused' });
    expect(effects.at(-1)).toEqual({ type: 'paused', stageKey: 'construction' });
    expect(() => ventureStep(stageModel, state, submitted(1))).toThrow(StageTransitionError);
  });

  it('says where the venture stands: stage n of m', () => {
    const stageModel = model();
    const { state } = run(stageModel, [{ type: 'created' }]);
    expect(stageProgress(stageModel, state)).toMatchObject({
      position: 2,
      total: 3,
      stage: { key: 'market-analysis' },
    });
  });
});

// Task_23: stages with several documents, reasoned returns to an earlier stage
// and ventures that rested at a stage which is active now.
describe('stages of construction to marketing', () => {
  const construction = {
    key: 'construction',
    kind: 'document',
    name: text('Konstruktion'),
    role: text('Konstruktion'),
    taskType: 'konstruktion',
    documentTypes: ['requirements-spec', 'bill-of-materials', 'routing'],
    approval: { by: 'project_lead', maxRevisions: 2, onReject: 'end' },
  };
  const costing = {
    key: 'costing',
    kind: 'document',
    name: text('Kalkulation'),
    role: text('Buchhaltung'),
    taskType: 'kalkulation',
    documentType: 'costing',
    approval: {
      by: 'decider',
      maxRevisions: 2,
      onReject: 'end',
      returnTo: 'construction',
      maxReturns: 1,
    },
  };
  const toConstruction: VentureEvent[] = [
    { type: 'created' },
    submitted(1),
    { type: 'decided', decision: 'approve' },
    { type: 'lead_accepted' },
  ];
  const toCosting: VentureEvent[] = [
    ...toConstruction,
    submitted(4),
    { type: 'decided', decision: 'approve' },
  ];

  it('reads a stage with several documents; the first is its document', () => {
    const stage = model([construction]).stages[3]!;
    expect(stage.documentTypes).toEqual(['requirements-spec', 'bill-of-materials', 'routing']);
    expect(stage.documentType).toBe('requirements-spec');
    expect(model().stages[1]!.documentTypes).toEqual(['market-report']);
    expect(model().stages[0]!.documentTypes).toEqual([]);
  });

  it('refuses both kinds of document list, a duplicate and a return to a later or unknown stage', () => {
    const parsed = parseStageModel(
      rawModel([
        { ...construction, documentType: 'routing' },
        {
          ...costing,
          key: 'costing-2',
          documentTypes: ['costing', 'costing'],
          documentType: undefined,
        },
        { ...costing, key: 'costing-3', approval: { ...costing.approval, returnTo: 'marketing' } },
        {
          ...costing,
          key: 'costing-4',
          approval: { ...costing.approval, returnTo: 'project-start' },
        },
      ]),
    );
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors).toMatchObject({
      'stages.3.documentTypes': 'invalid_format',
      'stages.4.documentTypes': 'duplicate',
      'stages.5.approval.returnTo': 'invalid_format',
      'stages.6.approval.returnTo': 'invalid_format',
    });
  });

  it('a decider sends the venture back to the stage named, with a task of that role', () => {
    const stageModel = model([construction, costing]);
    const before = run(stageModel, [...toCosting, submitted(5)]);
    expect(decisionOptions(stageModel, before.state)).toEqual([
      'approve',
      'reject',
      'revise',
      'return',
    ]);
    const { state, effects } = run(stageModel, [
      ...toCosting,
      submitted(5),
      { type: 'decided', decision: 'return' },
    ]);
    expect(state).toEqual({
      stageKey: 'construction',
      status: 'working',
      revisions: 0,
      returns: 1,
      submitted: null,
    });
    expect(effects.at(-1)).toEqual({
      type: 'open_task',
      stageKey: 'construction',
      taskType: 'konstruktion',
      revision: true,
    });
  });

  it('goes back by itself while returns are left, then the human decides', () => {
    const stageModel = model([construction, costing]);
    const once = run(stageModel, [...toCosting, { type: 'returned' }]);
    expect(once.state).toMatchObject({ stageKey: 'construction', status: 'working', returns: 1 });
    const again = [
      ...toCosting,
      { type: 'returned' },
      submitted(8),
      { type: 'decided', decision: 'approve' },
    ] as VentureEvent[];
    const back = run(stageModel, again);
    expect(back.state).toMatchObject({ stageKey: 'costing', returns: 1 });
    expect(() => ventureStep(stageModel, back.state, { type: 'returned' })).toThrow(
      expect.objectContaining({ reason: 'returns_exhausted' }),
    );
    // The human may still send it back.
    const human = run(stageModel, [
      ...again,
      submitted(9),
      { type: 'decided', decision: 'return' },
    ]);
    expect(human.state).toMatchObject({ stageKey: 'construction', returns: 2 });
  });

  it('refuses a return where the stage names none', () => {
    const stageModel = model([construction]);
    const { state } = run(stageModel, [...toConstruction, submitted(4)]);
    expect(decisionOptions(stageModel, state)).toEqual(['approve', 'reject', 'revise']);
    expect(() => ventureStep(stageModel, state, { type: 'decided', decision: 'return' })).toThrow(
      StageTransitionError,
    );
    expect(() => ventureStep(stageModel, state, { type: 'returned' })).toThrow(
      StageTransitionError,
    );
  });

  it('a venture that rested at a stage goes on once the stage is active', () => {
    const resting = model([{ ...construction, active: false }]);
    const { state } = run(resting, toConstruction);
    expect(state).toMatchObject({ stageKey: 'construction', status: 'paused' });
    expect(() => ventureStep(resting, state, { type: 'resumed' })).toThrow(StageTransitionError);
    const active = model([construction]);
    expect(ventureStep(active, state, { type: 'resumed' })).toEqual({
      state: {
        stageKey: 'construction',
        status: 'working',
        revisions: 0,
        returns: 0,
        submitted: null,
      },
      effects: [
        { type: 'open_task', stageKey: 'construction', taskType: 'konstruktion', revision: false },
      ],
    });
    const working = ventureStep(active, state, { type: 'resumed' }).state;
    expect(() => ventureStep(active, working, { type: 'resumed' })).toThrow(StageTransitionError);
  });
});
