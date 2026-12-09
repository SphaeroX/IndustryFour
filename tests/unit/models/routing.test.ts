import { describe, expect, it } from 'vitest';
import {
  chooseModel,
  DEFAULT_MODEL_SETTINGS,
  highestDataClass,
  requestDataClass,
  type ConnectorStatus,
  type ModelConnectorKind,
  type ModelRequest,
  type ModelSettings,
} from '@industryfour/core';

const ALL_READY: Record<ModelConnectorKind, ConnectorStatus> = {
  claude: { available: true },
  local: { available: true },
  test: { available: true },
};

/** Default routing of the concept (5.7) with model names filled in. */
const SETTINGS: ModelSettings = {
  claude: { ceiling: 'internal', decisionModel: 'cloud-small', workModel: 'cloud-strong' },
  local: { ceiling: 'confidential', decisionModel: 'local-small', workModel: 'local-strong' },
  test: { ceiling: 'none', decisionModel: null, workModel: null },
};

function request(overrides: Partial<ModelRequest> = {}): ModelRequest {
  return {
    purpose: 'work',
    caller: { kind: 'system' },
    reason: { code: 'test.case' },
    instructions: { type: 'text', text: 'Be brief.', dataClass: 'public' },
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi', dataClass: 'public' }] }],
    ...overrides,
  };
}

describe('data classes of a model call', () => {
  it('takes the highest class of all inputs', () => {
    expect(highestDataClass(['public', 'internal', 'public'])).toBe('internal');
    expect(highestDataClass(['strictly_confidential', 'public'])).toBe('strictly_confidential');
    expect(highestDataClass([])).toBe('public');
  });

  it('treats unmarked inputs as confidential', () => {
    const unmarked = request({
      messages: [{ role: 'user', content: [{ type: 'text', text: 'no label' }] }],
    });
    expect(requestDataClass(unmarked)).toBe('confidential');
    expect(requestDataClass(request({ instructions: { type: 'text', text: 'x' } }))).toBe(
      'confidential',
    );
  });

  it('counts tool results and earlier answers of the model', () => {
    const mixed = request({
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'a', dataClass: 'public' }] },
        { role: 'assistant', content: [{ type: 'text', text: 'b', dataClass: 'internal' }] },
        {
          role: 'user',
          content: [
            { type: 'tool_result', toolCallId: 'c1', content: 'r', dataClass: 'confidential' },
          ],
        },
      ],
    });
    expect(requestDataClass(mixed)).toBe('confidential');
  });

  it('does not count tool calls of the model (they repeat earlier inputs)', () => {
    const withCall = request({
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'a', dataClass: 'public' }] },
        {
          role: 'assistant',
          content: [
            { type: 'text', text: 'b', dataClass: 'public' },
            { type: 'tool_call', id: 'c1', name: 'task.accept', input: {} },
          ],
        },
      ],
    });
    expect(requestDataClass(withCall)).toBe('public');
  });
});

describe('choosing a model by data class', () => {
  it('sends public and internal inputs to the cloud model', () => {
    expect(chooseModel(SETTINGS, ALL_READY, 'work', 'public')).toEqual({
      ok: true,
      connector: 'claude',
      model: 'cloud-strong',
    });
    expect(chooseModel(SETTINGS, ALL_READY, 'decision', 'internal')).toEqual({
      ok: true,
      connector: 'claude',
      model: 'cloud-small',
    });
  });

  it('sends confidential inputs only to the local model', () => {
    expect(chooseModel(SETTINGS, ALL_READY, 'work', 'confidential')).toEqual({
      ok: true,
      connector: 'local',
      model: 'local-strong',
    });
  });

  it('refuses strictly confidential inputs when no model may see them', () => {
    expect(chooseModel(SETTINGS, ALL_READY, 'work', 'strictly_confidential')).toEqual({
      ok: false,
      reason: 'no_model_for_class',
    });
  });

  it('falls back to the next allowed model when the preferred one is not available', () => {
    const noKey = { ...ALL_READY, claude: { available: false, reason: 'missing_key' } } as const;
    expect(chooseModel(SETTINGS, noKey, 'work', 'public')).toEqual({
      ok: true,
      connector: 'local',
      model: 'local-strong',
    });
  });

  it('never falls back to a model below the class', () => {
    const noLocal = { ...ALL_READY, local: { available: false, reason: 'missing_url' } } as const;
    expect(chooseModel(SETTINGS, noLocal, 'work', 'confidential')).toEqual({
      ok: false,
      reason: 'no_model_available',
    });
  });

  it('needs a model name for the purpose (model names are settings)', () => {
    const noName: ModelSettings = {
      ...SETTINGS,
      claude: { ...SETTINGS.claude, workModel: null },
    };
    expect(chooseModel(noName, ALL_READY, 'work', 'public')).toEqual({
      ok: true,
      connector: 'local',
      model: 'local-strong',
    });
  });

  it('uses the test model when a company allows it; it needs no model name', () => {
    const testOnly: ModelSettings = {
      claude: { ceiling: 'none', decisionModel: null, workModel: null },
      local: { ceiling: 'none', decisionModel: null, workModel: null },
      test: { ceiling: 'strictly_confidential', decisionModel: null, workModel: null },
    };
    expect(chooseModel(testOnly, ALL_READY, 'work', 'strictly_confidential')).toEqual({
      ok: true,
      connector: 'test',
      model: 'test',
    });
  });

  it('starts every company with the cautious default of the concept', () => {
    expect(DEFAULT_MODEL_SETTINGS.claude.ceiling).toBe('internal');
    expect(DEFAULT_MODEL_SETTINGS.local.ceiling).toBe('confidential');
    expect(DEFAULT_MODEL_SETTINGS.test.ceiling).toBe('none');
    // No model names in code: a company enters them in its settings.
    for (const connector of Object.values(DEFAULT_MODEL_SETTINGS)) {
      expect(connector.decisionModel).toBeNull();
      expect(connector.workModel).toBeNull();
    }
    expect(chooseModel(DEFAULT_MODEL_SETTINGS, ALL_READY, 'work', 'public')).toEqual({
      ok: false,
      reason: 'no_model_available',
    });
  });
});
