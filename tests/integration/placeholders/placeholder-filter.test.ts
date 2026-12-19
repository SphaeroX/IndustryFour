import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { manualClock, type ModelRequest, type ModelSettingsView } from '@industryfour/core';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import type { App } from '../../../apps/server/src/app.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { createModelLayer } from '../../../apps/server/src/models/model-layer.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import {
  createPlaceholderFilter,
  defaultGlossarySources,
} from '../../../apps/server/src/placeholders/placeholder-filter.ts';
import { loadPlaceholderTable } from '../../../apps/server/src/placeholders/placeholder-repository.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';
import { testAppUrl } from '../../support/database.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { GLOSSARY } from '../../fixtures/placeholders/corpus.ts';

// Task_10: the placeholder filter on the model layer, with the real settings,
// the real mapping table and the event log. Only the test model answers; it
// sits in the Claude slot to show what a provider would have received.

const clock = manualClock('2026-12-09T08:00:00.000Z');
let claude: TestModel;
let app: App;
let database: DatabaseHandle;
beforeAll(async () => {
  claude = createTestModel({ kind: 'claude' });
  app = await createTestApp({
    clock,
    modelConnectors: {
      claude,
      local: createTestModel({ kind: 'local' }),
      test: createTestModel(),
    },
  });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

const catalog = buildActionCatalog({ clock, authorize: rightsAuthorizer });

async function settings(firm: SignedUp, extra: Record<string, unknown> = {}) {
  const response = await app.inject({
    method: 'POST',
    url: '/api/model-settings',
    headers: { cookie: firm.cookie },
    payload: {
      claudeCeiling: 'confidential',
      localCeiling: 'strictly_confidential',
      testCeiling: 'none',
      claudeDecisionModel: 'cloud-small',
      claudeWorkModel: 'cloud-strong',
      localDecisionModel: 'local-small',
      localWorkModel: 'local-strong',
      ...extra,
    },
  });
  expect(response.statusCode).toBe(200);
  return response.json<ModelSettingsView>();
}

/** A layer with the master data of the corpus company as an extra glossary source. */
function layerWithCorpus(model: TestModel) {
  return createModelLayer({
    db: database.db,
    catalog,
    connectors: {
      claude: model,
      local: createTestModel({ kind: 'local' }),
      test: createTestModel(),
    },
    sleep: async () => {},
    filters: [
      createPlaceholderFilter({
        db: database.db,
        catalog,
        glossary: [...defaultGlossarySources, async () => GLOSSARY],
      }),
    ],
  });
}

function ask(firm: SignedUp, text: string, overrides: Partial<ModelRequest> = {}): ModelRequest {
  return {
    purpose: 'work',
    caller: { kind: 'human', id: firm.session.actor.id },
    reason: { code: 'test.call' },
    instructions: { type: 'text', text: 'Answer briefly.', dataClass: 'internal' },
    messages: [{ role: 'user', content: [{ type: 'text', text, dataClass: 'confidential' }] }],
    ...overrides,
  };
}

const lastCall = (model: TestModel) => JSON.stringify(model.calls.at(-1));

describe('placeholders: what the model sees', () => {
  it('replaces the names of the company and its people in the app before Claude sees them', async () => {
    const firm = await signUp(app);
    await settings(firm);
    const tenantName = firm.session.tenant.name;
    claude.script({ text: 'Gern, [PERSON_1] von [FIRMA_1].' });
    const result = await app.models.call(
      firm.session.tenant.id,
      ask(
        firm,
        `Petra Lang von ${tenantName} fragt: Mail an p.lang@example.org, Tel. 07131 123456.`,
      ),
    );
    const seen = lastCall(claude);
    expect(seen).not.toContain('Petra Lang');
    expect(seen).not.toContain(tenantName);
    expect(seen).not.toContain('p.lang@example.org');
    expect(seen).not.toContain('07131 123456');
    expect(seen).toContain('[PERSON_1]');
    expect(seen).toContain('[FIRMA_1]');
    expect(result).toMatchObject({
      status: 'completed',
      text: `Gern, Petra Lang von ${tenantName}.`,
    });
  });

  it('gives every variant of a customer the same placeholder and restores tool calls', async () => {
    const firm = await signUp(app);
    await settings(firm);
    const model = createTestModel({ kind: 'claude' });
    model.script({
      text: 'Ich lege die Aufgabe an.',
      toolCalls: [
        {
          name: 'task.create',
          input: {
            title: 'Angebot für [KUNDE_1]',
            details: { contact: '[PERSON_1]', parts: ['[ARTIKEL_1]', 'M8'] },
          },
        },
      ],
    });
    const result = await layerWithCorpus(model).call(
      firm.session.tenant.id,
      ask(
        firm,
        'Die Müller Maschinenbau GmbH will 5.000 Stück SR-M8-40. Müllers Einkäuferin ' +
          'Sabine Hoffmann bittet um Rückruf; bei Müller ist es eilig.',
      ),
    );
    const seen = lastCall(model);
    for (const secret of ['Müller', 'Hoffmann', 'SR-M8-40']) expect(seen).not.toContain(secret);
    expect(seen.match(/\[KUNDE_1\]/g)).toHaveLength(3);
    expect(seen).not.toContain('[KUNDE_2]');
    expect(result.status).toBe('completed');
    if (result.status !== 'completed') return;
    expect(result.toolCalls[0]?.input).toEqual({
      title: 'Angebot für Müller Maschinenbau GmbH',
      details: { contact: 'Sabine Hoffmann', parts: ['SR-M8-40', 'M8'] },
    });
  });

  it('protects earlier turns, tool results and tool call inputs of the history as well', async () => {
    const firm = await signUp(app);
    await settings(firm);
    const model = createTestModel({ kind: 'claude' });
    await layerWithCorpus(model).call(
      firm.session.tenant.id,
      ask(firm, 'Weiter.', {
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'Was liefert Drahtwerk Sieber AG?' }] },
          {
            role: 'assistant',
            content: [
              { type: 'text', text: 'Ich sehe nach.' },
              {
                type: 'tool_call',
                id: 'c1',
                name: 'supplier.find',
                input: { name: 'Drahtwerk Sieber AG' },
              },
            ],
          },
          {
            role: 'user',
            content: [
              {
                type: 'tool_result',
                toolCallId: 'c1',
                content:
                  'Drahtwerk Sieber AG, Ansprechpartner Murat Yilmaz, IBAN DE89 3704 0044 0532 0130 00',
              },
            ],
          },
        ],
      }),
    );
    const seen = lastCall(model);
    for (const secret of ['Sieber', 'Yilmaz', 'DE89']) expect(seen).not.toContain(secret);
    expect(seen.match(/\[LIEFERANT_1\]/g)).toHaveLength(3);
  });

  it('keeps the placeholders of a conversation across calls and starts afresh in another', async () => {
    const firm = await signUp(app);
    await settings(firm);
    const conversationId = randomUUID();
    const model = createTestModel({ kind: 'claude' });
    const layer = layerWithCorpus(model);
    await layer.call(
      firm.session.tenant.id,
      ask(firm, 'Weber Fahrzeugtechnik AG ruft an.', { conversationId }),
    );
    await layer.call(
      firm.session.tenant.id,
      ask(firm, 'Nordwind und dann nochmal Weber Fahrzeugtechnik AG.', { conversationId }),
    );
    expect(lastCall(model)).toContain('[KUNDE_2] und dann nochmal [KUNDE_1]');
    await layer.call(
      firm.session.tenant.id,
      ask(firm, 'Nordwind ruft an.', { conversationId: randomUUID() }),
    );
    expect(lastCall(model)).toContain('[KUNDE_1] ruft an');
  });

  it('passes text unchanged to a connector whose placeholders are switched off', async () => {
    const firm = await signUp(app);
    const view = await settings(firm, { claudeCeiling: 'none' });
    // Task_31 (approved by the user, 19.12.2026): on for DeepSeek as for Claude.
    expect(view.placeholders).toEqual({ claude: true, deepseek: true, local: false, test: false });
    const local = createTestModel({ kind: 'local' });
    const layer = createModelLayer({
      db: database.db,
      catalog,
      connectors: { claude: createTestModel({ kind: 'claude' }), local, test: createTestModel() },
      sleep: async () => {},
      filters: [createPlaceholderFilter({ db: database.db, catalog })],
    });
    await layer.call(firm.session.tenant.id, ask(firm, 'Petra Lang fragt nach.'));
    expect(lastCall(local)).toContain('Petra Lang fragt nach.');
  });

  it('can be switched off for Claude and on for the self-hosted model', async () => {
    const firm = await signUp(app);
    const view = await settings(firm, { claudePlaceholders: false, localPlaceholders: true });
    expect(view.placeholders).toEqual({ claude: false, deepseek: true, local: true, test: false });
    claude.script({ text: 'ok' });
    await app.models.call(firm.session.tenant.id, ask(firm, 'Petra Lang fragt nach.'));
    expect(lastCall(claude)).toContain('Petra Lang fragt nach.');
  });
});

describe('placeholders: on the way back', () => {
  it.each([
    ['an invented placeholder', 'Bitte an [KUNDE_7] liefern.'],
    ['a mangled placeholder', 'Bitte an [Kunde_1] liefern.'],
    ['a placeholder without brackets', 'Bitte an KUNDE_1 liefern.'],
  ])('fails on %s instead of guessing a name', async (_label, answer) => {
    const firm = await signUp(app);
    await settings(firm);
    const model = createTestModel({ kind: 'claude' });
    model.script({ text: answer });
    const result = await layerWithCorpus(model).call(
      firm.session.tenant.id,
      ask(firm, 'Kessler & Söhne GmbH & Co. KG wartet.'),
    );
    expect(result).toMatchObject({ status: 'failed', error: 'bad_placeholder', attempts: 1 });
    expect(JSON.stringify(result)).not.toContain('Kessler');
    const events = await eventsOf(firm.session.tenant.id);
    const failed = events.filter((event) => event.name === 'model_call.failed');
    expect(failed).toHaveLength(1);
    expect(failed[0]?.payload).toMatchObject({ errorCode: 'bad_placeholder' });
  });

  it('fails as well when a tool call carries an invented placeholder', async () => {
    const firm = await signUp(app);
    await settings(firm);
    const model = createTestModel({ kind: 'claude' });
    model.script({ toolCalls: [{ name: 'task.create', input: { title: '[LIEFERANT_3]' } }] });
    const result = await layerWithCorpus(model).call(
      firm.session.tenant.id,
      ask(firm, 'Härterei Vogt e.K. ist spät dran.'),
    );
    expect(result).toMatchObject({ status: 'failed', error: 'bad_placeholder' });
  });
});

describe('placeholders: the mapping stays on the server', () => {
  it('never puts plaintext of the mapping into events or transcripts', async () => {
    const firm = await signUp(app);
    await settings(firm);
    const model = createTestModel({ kind: 'claude' });
    model.script({ text: '[KUNDE_1] bestellt bei [LIEFERANT_1].' });
    await layerWithCorpus(model).call(
      firm.session.tenant.id,
      ask(firm, 'Nordwind Anlagenbau GmbH bestellt; Stahlhandel Ostermann GmbH liefert.'),
    );
    const events = await eventsOf(firm.session.tenant.id);
    const extended = events.filter((event) => event.name === 'placeholder_map.extended');
    expect(extended).toHaveLength(1);
    expect(extended[0]).toMatchObject({
      actor_kind: 'system',
      subject_type: 'placeholder_map',
      payload: { added: 2, kinds: { KUNDE: 1, LIEFERANT: 1 } },
    });
    const logged = JSON.stringify(events);
    const transcripts = await withOwnerConnection(async (client) =>
      JSON.stringify(
        (
          await client.query('select * from model_transcripts where tenant_id = $1', [
            firm.session.tenant.id,
          ])
        ).rows,
      ),
    );
    for (const secret of ['Nordwind', 'Ostermann']) {
      expect(logged).not.toContain(secret);
      expect(transcripts).not.toContain(secret);
    }
    expect(transcripts).toContain('[KUNDE_1]');
  });

  it('keeps the mapping strictly confidential and apart per company', async () => {
    const first = await signUp(app);
    const second = await signUp(app);
    const conversationId = randomUUID();
    for (const firm of [first, second]) {
      await settings(firm);
      await layerWithCorpus(createTestModel({ kind: 'claude' })).call(
        firm.session.tenant.id,
        ask(firm, 'Drahtwerk Sieber AG liefert.', { conversationId }),
      );
    }
    const rows = await withOwnerConnection(
      async (client) =>
        (
          await client.query(
            'select tenant_id, data_class from placeholder_entries where conversation_id = $1',
            [conversationId],
          )
        ).rows,
    );
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((row) => row.tenant_id)).size).toBe(2);
    expect(rows.every((row) => row.data_class === 'strictly_confidential')).toBe(true);
    // Row level security: the second company cannot read the mapping of the first.
    const seenBySecond = await withTenant(database.db, second.session.tenant.id, (scope) =>
      loadPlaceholderTable(scope, conversationId),
    );
    expect(seenBySecond).toHaveLength(1);
    const seenByFirst = await withTenant(database.db, first.session.tenant.id, (scope) =>
      loadPlaceholderTable(scope, conversationId),
    );
    expect(seenByFirst).toHaveLength(1);
  });

  it('gives one placeholder to the same name in parallel calls of a conversation', async () => {
    const firm = await signUp(app);
    await settings(firm);
    const conversationId = randomUUID();
    const model = createTestModel({ kind: 'claude' });
    const layer = layerWithCorpus(model);
    await Promise.all(
      ['Weber Fahrzeugtechnik AG', 'Nordwind Anlagenbau GmbH', 'Weber Fahrzeugtechnik AG'].map(
        (name) =>
          layer.call(firm.session.tenant.id, ask(firm, `${name} ruft an.`, { conversationId })),
      ),
    );
    const table = await withTenant(database.db, firm.session.tenant.id, (scope) =>
      loadPlaceholderTable(scope, conversationId),
    );
    expect(table.map((entry) => entry.placeholder).sort()).toEqual(['[KUNDE_1]', '[KUNDE_2]']);
  });
});
