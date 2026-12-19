import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type ModelRequest, type ModelSettingsView } from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import { sql } from 'drizzle-orm';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { createClaudeConnector } from '../../../apps/server/src/models/connectors/claude.ts';
import { createLocalConnector } from '../../../apps/server/src/models/connectors/local.ts';
import {
  createModelLayer,
  type ModelLayerOptions,
} from '../../../apps/server/src/models/model-layer.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { startFakeServer } from '../../support/fake-http.ts';

// Task_09: the model layer through its real parts (settings in the database,
// the action catalog, the event log), with the test model or a fake provider
// server in place of every real model. Nothing here reaches a real provider.

const clock = manualClock('2026-12-09T08:00:00.000Z');
const KEY = 'sk-ant-test-key-never-leak-4711';
let app: App;
let database: DatabaseHandle;
beforeAll(async () => {
  app = await createTestApp({ clock });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });

const ROUTING = {
  claudeCeiling: 'internal',
  localCeiling: 'confidential',
  testCeiling: 'none',
  claudeDecisionModel: 'cloud-small',
  claudeWorkModel: 'cloud-strong',
  localDecisionModel: 'local-small',
  localWorkModel: 'local-strong',
};

async function setRouting(firm: SignedUp, body: Record<string, unknown> = ROUTING) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/model-settings',
    headers: { cookie: firm.cookie },
    payload: body,
  });
  expect(response.statusCode).toBe(200);
  return response.json<ModelSettingsView>();
}

interface Slots {
  claude: TestModel;
  local: TestModel;
  test: TestModel;
}

function slots(): Slots {
  return {
    claude: createTestModel({ kind: 'claude' }),
    local: createTestModel({ kind: 'local' }),
    test: createTestModel(),
  };
}

function layer(
  connectors: ModelLayerOptions['connectors'],
  extra: Partial<ModelLayerOptions> = {},
) {
  return createModelLayer({
    db: database.db,
    catalog,
    connectors,
    sleep: async () => {},
    ...extra,
  });
}

function request(firm: SignedUp, overrides: Partial<ModelRequest> = {}): ModelRequest {
  return {
    purpose: 'work',
    caller: { kind: 'human', id: firm.session.actor.id },
    reason: { code: 'test.call' },
    instructions: { type: 'text', text: 'Be brief.', dataClass: 'public' },
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi', dataClass: 'public' }] }],
    ...overrides,
  };
}

const modelEvents = async (firm: SignedUp) =>
  (await eventsOf(firm.session.tenant.id)).filter((event) => event.name.startsWith('model_call.'));

describe('model layer: the data class decides the model', () => {
  it('sends public inputs to Claude and records one event with the token counts', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script({ text: 'Hello.', usage: [120, 9] });
    const result = await layer(models).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({
      status: 'completed',
      connector: 'claude',
      model: 'cloud-strong',
      dataClass: 'public',
      text: 'Hello.',
      usage: { inputTokens: 120, outputTokens: 9 },
      attempts: 1,
    });
    expect(models.local.calls).toHaveLength(0);
    const events = await modelEvents(firm);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      name: 'model_call.completed',
      actor_kind: 'system',
      subject_type: 'model_call',
      subject_id: result.callId,
      data_class: 'internal',
      payload: {
        callerKind: 'human',
        callerId: firm.session.actor.id,
        purpose: 'work',
        reasonCode: 'test.call',
        connector: 'claude',
        inputClass: 'public',
        usage: { input: 120, output: 9 },
        attempts: 1,
        stopReason: 'end',
      },
      details: { model: 'cloud-strong' },
    });
  });

  it('sends confidential inputs only to the local model', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    const result = await layer(models).call(
      firm.session.tenant.id,
      request(firm, {
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Order 4711', dataClass: 'confidential' }],
          },
        ],
      }),
    );
    expect(result).toMatchObject({
      status: 'completed',
      connector: 'local',
      model: 'local-strong',
    });
    expect(models.claude.calls).toHaveLength(0);
    expect(models.local.receivedText()).toContain('Order 4711');
  });

  it('takes the highest class of mixed inputs; an unmarked input counts as confidential', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    const result = await layer(models).call(
      firm.session.tenant.id,
      request(firm, {
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: 'public part', dataClass: 'public' },
              { type: 'text', text: 'forgot the label' },
            ],
          },
        ],
      }),
    );
    expect(result).toMatchObject({
      status: 'completed',
      connector: 'local',
      dataClass: 'confidential',
    });
    expect(models.claude.calls).toHaveLength(0);
  });

  it('refuses strictly confidential inputs; the provider server saw no request', async () => {
    const firm = await signUp(app);
    await setRouting(firm, { ...ROUTING, localCeiling: 'confidential' });
    const claudeServer = await startFakeServer({ status: 200, body: {} });
    const localServer = await startFakeServer({ status: 200, body: {} });
    try {
      const models = {
        claude: createClaudeConnector({ apiKey: KEY, baseUrl: claudeServer.url }),
        local: createLocalConnector({ baseUrl: localServer.url }),
        test: createTestModel(),
      };
      const result = await layer(models).call(
        firm.session.tenant.id,
        request(firm, {
          messages: [
            {
              role: 'user',
              content: [{ type: 'text', text: 'Salary list', dataClass: 'strictly_confidential' }],
            },
          ],
        }),
      );
      expect(result).toMatchObject({
        status: 'refused',
        reason: 'no_model_for_class',
        dataClass: 'strictly_confidential',
      });
      expect(claudeServer.requests).toHaveLength(0);
      expect(localServer.requests).toHaveLength(0);
      const events = await modelEvents(firm);
      expect(events.map((event) => event.name)).toEqual(['model_call.refused']);
      expect(events[0]!.payload).toMatchObject({ inputClass: 'strictly_confidential' });
      expect(JSON.stringify(events)).not.toContain('Salary list');
    } finally {
      await claudeServer.close();
      await localServer.close();
    }
  });

  it('uses the cautious default of the concept for a company without settings', async () => {
    const firm = await signUp(app);
    const models = slots();
    // Default: no model names yet, so even public inputs find no model.
    const result = await layer(models).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({ status: 'refused', reason: 'no_model_available' });
    expect(models.claude.calls).toHaveLength(0);
    expect(models.local.calls).toHaveLength(0);
  });

  it('never falls back to Claude when the local model is not set up', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = {
      ...slots(),
      local: createTestModel({
        kind: 'local',
        status: { available: false, reason: 'missing_url' },
      }),
    };
    const result = await layer(models).call(
      firm.session.tenant.id,
      request(firm, { instructions: { type: 'text', text: 'x', dataClass: 'confidential' } }),
    );
    expect(result).toMatchObject({ status: 'refused', reason: 'no_model_available' });
    expect(models.claude.calls).toHaveLength(0);
  });

  it('runs every class through the test model when a company allows only that', async () => {
    const firm = await signUp(app);
    await setRouting(firm, {
      claudeCeiling: 'none',
      localCeiling: 'none',
      testCeiling: 'strictly_confidential',
    });
    const models = slots();
    const result = await layer(models).call(
      firm.session.tenant.id,
      request(firm, {
        instructions: { type: 'text', text: 'x', dataClass: 'strictly_confidential' },
      }),
    );
    expect(result).toMatchObject({ status: 'completed', connector: 'test', model: 'test' });
  });

  it('tells the connector which company calls, so a script for another company stays untouched', async () => {
    const firm = await signUp(app);
    const other = await signUp(app);
    for (const company of [firm, other]) {
      await setRouting(company, {
        claudeCeiling: 'none',
        localCeiling: 'none',
        testCeiling: 'strictly_confidential',
      });
    }
    const models = slots();
    models.test.scriptFor(firm.session.tenant.id, { text: 'Für die erste Firma.' });
    const strange = await layer(models).call(other.session.tenant.id, request(other));
    expect(strange).toMatchObject({ status: 'completed' });
    expect(strange.status === 'completed' && strange.text).not.toBe('Für die erste Firma.');
    const own = await layer(models).call(firm.session.tenant.id, request(firm));
    expect(own.status === 'completed' && own.text).toBe('Für die erste Firma.');
    expect(models.test.calls.map((call) => call.tenantId)).toEqual([
      other.session.tenant.id,
      firm.session.tenant.id,
    ]);
  });
});

describe('model layer: errors, retries, timeout, abort', () => {
  it('retries overload a bounded number of times with growing pauses', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script(
      { error: 'overloaded' },
      { error: 'rate_limited', retryAfterMs: 7000 },
      { text: 'ok' },
    );
    const pauses: number[] = [];
    const result = await layer(models, {
      sleep: async (ms) => void pauses.push(ms),
      retry: { maxAttempts: 3, baseDelayMs: 1000, maxDelayMs: 30_000 },
    }).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({ status: 'completed', attempts: 3 });
    expect(pauses).toEqual([1000, 7000]);
    expect(await modelEvents(firm)).toHaveLength(1);
  });

  it('gives up after the last attempt and records the failure once', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script(
      { error: 'overloaded' },
      { error: 'overloaded' },
      { error: 'overloaded' },
      { text: 'never' },
    );
    const result = await layer(models, {
      retry: { maxAttempts: 3, baseDelayMs: 1, maxDelayMs: 1 },
    }).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({ status: 'failed', error: 'overloaded', attempts: 3 });
    expect(models.claude.calls).toHaveLength(3);
    const events = await modelEvents(firm);
    expect(events.map((event) => event.name)).toEqual(['model_call.failed']);
    expect(events[0]!.payload).toMatchObject({ errorCode: 'overloaded', attempts: 3 });
  });

  it('does not retry errors that would fail again', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script({ error: 'auth_failed' });
    const result = await layer(models).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({ status: 'failed', error: 'auth_failed', attempts: 1 });
  });

  it('ends a hanging call after the timeout', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script({ hang: true });
    const result = await layer(models, {
      timeoutMs: 20,
      retry: { maxAttempts: 1, baseDelayMs: 1, maxDelayMs: 1 },
    }).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({ status: 'failed', error: 'timeout', attempts: 1 });
  });

  it('stops at once when the caller aborts, without retrying', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script({ hang: true }, { text: 'never' });
    const controller = new AbortController();
    const pending = layer(models).call(firm.session.tenant.id, request(firm), {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 20);
    expect(await pending).toMatchObject({ status: 'failed', error: 'cancelled', attempts: 1 });
    expect(models.claude.calls).toHaveLength(1);
  });
});

describe('model layer: keys and wording stay where they belong', () => {
  it('never writes the key into events, transcripts or the log, even when the provider repeats it', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const server = await startFakeServer({
      status: 401,
      body: { type: 'error', error: { type: 'authentication_error', message: `bad key ${KEY}` } },
    });
    const log: unknown[] = [];
    try {
      const models = {
        ...slots(),
        claude: createClaudeConnector({ apiKey: KEY, baseUrl: server.url }),
      };
      const result = await layer(models, { log: (entry) => void log.push(entry) }).call(
        firm.session.tenant.id,
        request(firm),
      );
      expect(result).toMatchObject({ status: 'failed', error: 'auth_failed' });
      expect(server.requests[0]!.headers['x-api-key']).toBe(KEY);
    } finally {
      await server.close();
    }
    const events = await eventsOf(firm.session.tenant.id);
    const transcripts = await withOwnerConnection(
      async (client) =>
        (
          await client.query('select * from model_transcripts where tenant_id = $1', [
            firm.session.tenant.id,
          ])
        ).rows,
    );
    expect(transcripts).toHaveLength(1);
    expect(JSON.stringify([events, transcripts, log])).not.toContain(KEY);
    expect(JSON.stringify(log)).not.toContain('sk-ant');
  });

  it('keeps the wording in a transcript labelled with the class, the event only refers to it', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    const result = await layer(models).call(
      firm.session.tenant.id,
      request(firm, {
        messages: [
          {
            role: 'user',
            content: [{ type: 'text', text: 'Quote for Meyer', dataClass: 'internal' }],
          },
        ],
      }),
    );
    const [event] = await modelEvents(firm);
    expect(JSON.stringify(event)).not.toContain('Quote for Meyer');
    const [transcript] = await withOwnerConnection(
      async (client) =>
        (
          await client.query('select * from model_transcripts where id = $1', [
            event!.payload.transcriptId,
          ])
        ).rows,
    );
    expect(transcript).toMatchObject({
      data_class: 'internal',
      connector: 'claude',
      model: 'cloud-strong',
    });
    expect(JSON.stringify(transcript.request)).toContain('Quote for Meyer');
    expect(result.status).toBe('completed');
  });

  it('keeps transcripts and settings of one company away from another', async () => {
    const first = await signUp(app);
    const second = await signUp(app);
    await setRouting(first);
    await layer(slots()).call(first.session.tenant.id, request(first));
    const seen = await withTenant(database.db, second.session.tenant.id, async (scope) => {
      const transcripts = await scope.tx.execute(sql`select id from model_transcripts`);
      const settings = await scope.tx.execute(sql`select tenant_id from model_settings`);
      return [...transcripts.rows, ...settings.rows];
    });
    expect(seen).toEqual([]);
    const view = await app.inject({
      method: 'GET',
      url: '/api/model-settings',
      headers: { cookie: second.cookie },
    });
    expect(view.json<ModelSettingsView>().settings.claude.workModel).toBeNull();
  });
});

describe('model layer: docking points for later tasks', () => {
  it('asks a guard before the call (Task_11 budget) and refuses without contact when it says no', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    const seen: unknown[] = [];
    const result = await layer(models, {
      guard: {
        before: async (info) => {
          seen.push(info);
          return { ok: false, code: 'budget_exhausted' };
        },
      },
    }).call(firm.session.tenant.id, request(firm));
    expect(result).toMatchObject({
      status: 'refused',
      reason: 'guard',
      detail: 'budget_exhausted',
    });
    expect(models.claude.calls).toHaveLength(0);
    expect(seen[0]).toMatchObject({
      connector: 'claude',
      model: 'cloud-strong',
      dataClass: 'public',
    });
    const [event] = await modelEvents(firm);
    expect(event!.payload).toMatchObject({
      outcome: 'refused',
      refusal: 'guard',
      guardCode: 'budget_exhausted',
    });
  });

  it('settles with the guard after the call with the real token counts', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script({ text: 'ok', usage: [50, 6] });
    const settled: unknown[] = [];
    await layer(models, {
      guard: {
        before: async () => ({ ok: true, reservation: 'r-1' }),
        after: async (info) => void settled.push(info),
      },
    }).call(firm.session.tenant.id, request(firm));
    expect(settled).toEqual([
      expect.objectContaining({ reservation: 'r-1', usage: { inputTokens: 50, outputTokens: 6 } }),
    ]);
  });

  it('lets a filter change what the model sees and restore the answer (Task_10 placeholders)', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script({ text: 'Dear [PERSON_1]' });
    const result = await layer(models, {
      filters: [
        {
          outbound: async (call) => ({
            ...call,
            messages: JSON.parse(JSON.stringify(call.messages).replaceAll('Hi', 'Hi [PERSON_1]')),
          }),
          inbound: async (content) =>
            content.map((part) =>
              part.type === 'text'
                ? { ...part, text: part.text.replace('[PERSON_1]', 'Ms Meyer') }
                : part,
            ),
        },
      ],
    }).call(firm.session.tenant.id, request(firm));
    expect(models.claude.receivedText()).toContain('[PERSON_1]');
    expect(result).toMatchObject({ status: 'completed', text: 'Dear Ms Meyer' });
  });

  it('carries tool calls both ways and keeps provider blocks for the next turn', async () => {
    const firm = await signUp(app);
    await setRouting(firm);
    const models = slots();
    models.claude.script(
      { toolCalls: [{ name: 'task.accept', input: { taskId: 't-1' } }] },
      { text: 'done' },
    );
    const models_ = layer(models);
    const tools = [
      { name: 'task.accept', description: 'Accepts a task.', inputSchema: { type: 'object' } },
    ];
    const first = await models_.call(firm.session.tenant.id, request(firm, { tools }));
    expect(first).toMatchObject({ status: 'completed', stopReason: 'tool_use' });
    if (first.status !== 'completed') return;
    expect(first.toolCalls).toEqual([
      { type: 'tool_call', id: 'test-call-1', name: 'task.accept', input: { taskId: 't-1' } },
    ]);
    const second = await models_.call(
      firm.session.tenant.id,
      request(firm, {
        tools,
        messages: [
          ...request(firm).messages,
          { role: 'assistant', content: first.content },
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                toolCallId: 'test-call-1',
                content: 'accepted',
                dataClass: 'internal',
              },
            ],
          },
        ],
      }),
    );
    expect(second).toMatchObject({ status: 'completed', text: 'done', dataClass: 'internal' });
    expect(models.claude.calls[1]!.messages[2]!.content[0]).toMatchObject({ type: 'tool_result' });
  });
});
