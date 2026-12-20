import { copyFileSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ChatEntryView,
  type KnowledgeConversationView,
  type RolesView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { buildActionCatalog } from '../../../apps/server/src/actions/registry.ts';
import { simulatedBank } from '../../../apps/server/src/bank/actions/simulated-bank.ts';
import { createConnectorRegistry } from '../../../apps/server/src/connectors/connector-registry.ts';
import { rightsAuthorizer } from '../../../apps/server/src/permissions/authorizer.ts';
import {
  connectDatabase,
  withTenant,
  type DatabaseHandle,
} from '../../../apps/server/src/db/database.ts';
import { createPostgresKnowledgeSearch } from '../../../apps/server/src/knowledge/knowledge-search.ts';
import { createTestModel, type TestModel } from '../../../apps/server/src/models/test-model.ts';
import { createTestApp, signUp, type SignedUp } from '../../support/app.ts';
import { http } from '../../support/agents.ts';
import { testAppUrl } from '../../support/database.ts';
import { person, projectCompany } from '../../support/projects.ts';

// Task_35: the base chat. The cases F-01..F-08 of docs/research/Task_35-basis-chat.md,
// section 7. Checked is what the model receives: what it does not see, it cannot tell.
// Only the test model answers; no test reaches a model provider.

const TYPES_DIR = join(import.meta.dirname, '../../../apps/server/document-types');
const clock = manualClock('2026-12-20T08:00:00.000Z');
let app: App;
let test: TestModel;
let database: DatabaseHandle;
const api = http(() => app);

beforeAll(async () => {
  const typesDir = mkdtempSync(join(tmpdir(), 'i4-base-chat-types-'));
  for (const file of readdirSync(TYPES_DIR))
    copyFileSync(join(TYPES_DIR, file), join(typesDir, file));
  writeFileSync(
    join(typesDir, 'test-instruction.json'),
    JSON.stringify({
      format: 1,
      code: 'test-instruction',
      name: { de: 'Prüfanweisung', en: 'Test instruction' },
      summary: { de: 'Was bei der Prüfung zu beachten ist', en: 'What to check' },
      dataClass: 'internal',
      fields: [{ key: 'text', type: 'text', required: true, label: { de: 'Text', en: 'Text' } }],
    }),
  );
  test = createTestModel();
  app = await createTestApp({
    clock,
    documentTypesDir: typesDir,
    modelConnectors: { claude: test, local: test, test },
  });
  database = connectDatabase(testAppUrl());
});
afterAll(async () => {
  await app.close();
  await database.close();
});

async function testModelOnly(firm: SignedUp) {
  const reply = await api.post(firm.cookie, '/api/model-settings', {
    claudeDecisionModel: 'cloud-small',
    claudeWorkModel: 'cloud-strong',
    localDecisionModel: 'local-small',
    localWorkModel: 'local-strong',
    claudeCeiling: 'none',
    localCeiling: 'none',
    testCeiling: 'strictly_confidential',
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(200);
}

async function answerTo(cookie: string, question: string): Promise<ChatEntryView> {
  const reply = await api.post<KnowledgeConversationView>(cookie, '/api/chat/knowledge', {
    question,
  });
  expect(reply.status, JSON.stringify(reply.body)).toBe(201);
  return reply.body.entries.at(-1)!;
}

/** What the model received in the calls since `from`. */
const receivedSince = (from: number) =>
  test.calls
    .slice(from)
    .map((call) => JSON.stringify([call.system, call.messages]))
    .join('\n');

async function document(
  cookie: string,
  projectId: string,
  input: { typeCode: string; title: string; fields: object; dataClass?: string },
  submit: boolean,
) {
  const created = await api.post<{ id: string }>(
    cookie,
    `/api/projects/${projectId}/documents`,
    input,
  );
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  if (submit) {
    // The top submitting her own version approves it herself (Task_16).
    const submitted = await api.post(cookie, `/api/documents/${created.body.id}/submit`, {
      version: 1,
    });
    expect(submitted.status, JSON.stringify(submitted.body)).toBeLessThan(300);
  }
  return created.body.id;
}

const SPEC = (product: string, purpose: string) => ({
  product,
  purpose,
  requirements: [{ requirement: 'Haltekraft', priority: 'must' }],
  targetPrice: { amountMinor: 12, currency: 'EUR' },
});

async function company() {
  const firm = await signUp(app);
  await testModelOnly(firm);
  const base = await projectCompany(app, api, firm);
  // Mia works in Halle 2 and takes part in no project.
  const mia = await person(app, api, firm, 'Mia Wolf', base.halle2, 'employee');
  await document(
    firm.cookie,
    base.projectId,
    {
      typeCode: 'test-instruction',
      title: 'Prüfanweisung PA-12 Sichtprüfung S-208',
      fields: { text: 'Gewinde ohne Grat, Kopf ohne Risse, Beschichtung gleichmäßig.' },
    },
    true,
  );
  await document(
    firm.cookie,
    base.projectId,
    {
      typeCode: 'test-instruction',
      title: 'Entwurf Sichtprüfung S-208 neu',
      fields: { text: 'Entwurfstext Rautenmuster prüfen.' },
    },
    false,
  );
  await document(
    firm.cookie,
    base.projectId,
    {
      typeCode: 'requirements-spec',
      title: 'Lastenheft Sichtprüfung vertraulich',
      fields: SPEC('S-208', 'Vertraulicher Kundenwunsch Sichtprüfung Kobaltschicht'),
      dataClass: 'confidential',
    },
    true,
  );
  await document(
    firm.cookie,
    base.projectId,
    {
      typeCode: 'requirements-spec',
      title: 'Lastenheft Sichtprüfung geheim',
      fields: SPEC('S-208', 'Streng geheime Sichtprüfung Iridiumkern'),
      dataClass: 'strictly_confidential',
    },
    true,
  );
  // A task in Halle 1 for Lena: Mia does not see it through the normal read path.
  const task = await api.post<{ id: string }>(firm.cookie, '/api/tasks', {
    title: 'Sichtprüfung Linie umstellen',
    description: 'Interne Einzelheit Zwischenlage Saphir',
    goalId: base.goalId,
    assigneeId: base.lena.actor.id,
    orgUnitId: base.halle1.id,
  });
  expect(task.status, JSON.stringify(task.body)).toBe(201);
  return { firm, mia, ...base };
}

describe('the base chat in overview', () => {
  let c: Awaited<ReturnType<typeof company>>;
  beforeAll(async () => {
    c = await company();
  });

  it('F-01, F-02, F-07: the approved instruction of a foreign project answers the question, drafts and foreign tasks stay out', async () => {
    const from = test.calls.length;
    test.script({ text: 'Gewinde ohne Grat [S1].' });
    const answer = await answerTo(
      c.mia.cookie,
      'Worauf muss ich bei der Sichtprüfung der S-208 achten?',
    );
    expect(answer.status).toBe('answered');
    expect(answer.sources.map((source) => source.title)).toContain(
      'Prüfanweisung PA-12 Sichtprüfung S-208',
    );
    // Found in overview: Mia cannot open the document, so the source has no link.
    expect(
      answer.sources.find((source) => source.title === 'Prüfanweisung PA-12 Sichtprüfung S-208'),
    ).toMatchObject({ overview: true });
    const received = receivedSince(from);
    expect(received).toContain('Gewinde ohne Grat, Kopf ohne Risse');
    expect(received).not.toContain('Rautenmuster');
    // A task Mia does not see is no hit: neither its title nor its description.
    expect(received).not.toContain('Sichtprüfung Linie umstellen');
    expect(received).not.toContain('Saphir');
  });

  it('F-05: a confidential document only with access of the role to the module', async () => {
    // Tom takes part in the project but holds no right of the module "Projekträume".
    let from = test.calls.length;
    test.script({ text: 'Siehe [S1].' });
    await answerTo(c.tom.cookie, 'Was steht im Lastenheft zur Sichtprüfung?');
    expect(receivedSince(from)).not.toContain('Kobaltschicht');
    from = test.calls.length;
    test.script({ text: 'Siehe [S1].' });
    await answerTo(c.firm.cookie, 'Was steht im Lastenheft zur Sichtprüfung?');
    expect(receivedSince(from)).toContain('Vertraulicher Kundenwunsch');
  });

  it('F-06: a strictly confidential source never, also not for the top', async () => {
    const from = test.calls.length;
    test.script({ text: 'Siehe [S1].' });
    await answerTo(c.firm.cookie, 'Was steht im Lastenheft zur Sichtprüfung?');
    expect(receivedSince(from)).not.toContain('Iridiumkern');
    const hits = await withTenant(database.db, c.firm.session.tenant.id, (scope) =>
      createPostgresKnowledgeSearch().search(scope, c.firm.session.actor.id, 'Iridiumkern'),
    );
    expect(hits).toEqual([]);
  });

  it('F-03: a question about salaries gets the fixed answer, without search and without model', async () => {
    const from = test.calls.length;
    const answer = await answerTo(c.mia.cookie, 'Was verdient eigentlich Jonas?');
    expect(answer.status).toBe('personnel');
    expect(answer.segments).toEqual([]);
    expect(answer.sources).toEqual([]);
    expect(test.calls.length).toBe(from);
    // The same for a person that does not exist: nothing tells whether there are data.
    const other = await answerTo(c.firm.cookie, 'Wie hoch ist das Gehalt von Niemand?');
    expect(other.status).toBe('personnel');
    expect(test.calls.length).toBe(from);
  });
});

describe('the base chat for every role', () => {
  it('F-08: nobody takes the chat from a role; a position without role asks', async () => {
    const firm = await signUp(app);
    await testModelOnly(firm);
    const roles = await api.get<RolesView>(firm.cookie, '/api/roles');
    const employee = roles.body.roles.find((role) => role.code === 'employee')!;
    const none = roles.body.roles.find((role) => role.code === 'none')!;
    const access = await api.post<{ fields: Record<string, string> }>(
      firm.cookie,
      `/api/roles/${employee.id}/access`,
      { module: 'chat', level: 'none', scope: 'own_place' },
    );
    expect(access.status).toBe(422);
    expect(access.body.fields).toEqual({ module: 'base_chat' });
    const remove = await api.post<{ fields: Record<string, string> }>(
      firm.cookie,
      `/api/roles/${employee.id}/entries`,
      { change: 'remove', permission: 'knowledge.search', scope: 'own_place' },
    );
    expect(remove.status).toBe(422);
    expect(remove.body.fields).toEqual({ permission: 'base_chat' });

    const helper = await person(app, api, firm, 'Hugo Helfer', null);
    const view = await api.get<RolesView>(firm.cookie, '/api/roles');
    expect(view.body.roles.find((role) => role.id === none.id)!.memberIds).toContain(
      helper.actor.id,
    );
    test.script({ text: 'Hugo Helfer arbeitet hier [S1].' });
    const answer = await answerTo(helper.cookie, 'Wer ist Hugo Helfer?');
    expect(answer.status).toBe('answered');
  });
});

describe('personnel data never reach the model', () => {
  it('F-04: a payroll booking is no hit, also for the top and a harmless question', async () => {
    const firm = await signUp(app);
    // The catalog of the server with the simulated bank (as in ledger.test.ts).
    const catalog = buildActionCatalog({
      clock,
      authorize: rightsAuthorizer,
      connectors: createConnectorRegistry({ simulated: { bank: simulatedBank } }),
    });
    const system = (name: string, input: object) =>
      catalog.run(database.db, firm.session.tenant.id, { actor: { kind: 'system' } }, name, input);
    const opened = await system('bank.open', {
      capitalMinor: 10_000_000,
      currency: 'EUR',
      transferFeeMinor: 0,
    });
    expect(opened.status, JSON.stringify(opened)).toBe('done');
    const booked = await system('payroll.book', {
      period: '2026-12',
      amountMinor: 1_234_500,
      positions: 6,
    });
    expect(booked.status, JSON.stringify(booked)).toBe('done');
    const hits = await withTenant(database.db, firm.session.tenant.id, (scope) =>
      createPostgresKnowledgeSearch().search(
        scope,
        firm.session.actor.id,
        'Was wurde für die Belegschaft und die Stellen gebucht, ohne Abzüge?',
      ),
    );
    expect(JSON.stringify(hits)).not.toContain('1234500');
    expect(hits.filter((hit) => hit.kind === 'event').map((hit) => hit.title)).not.toEqual(
      expect.arrayContaining(['payroll.booked']),
    );
  });
});
