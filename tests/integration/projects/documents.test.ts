import { mkdtempSync, readdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ApprovalDetailView,
  type DocumentDetailView,
  type DocumentSummaryView,
  type DocumentTypeView,
  type DocumentVersionView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, signUp } from '../../support/app.ts';
import { http } from '../../support/agents.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';
import { projectCompany } from '../../support/projects.ts';

// Handoff documents (Task_16): types are data, every version is checked against
// its type and never changed again; exactly one version is approved, by a
// human through an approval request (Task_08), never by its author.

const TYPES_DIR = join(import.meta.dirname, '../../../apps/server/document-types');
const clock = manualClock('2026-12-09T08:00:00.000Z');
let app: App;
let typesDir: string;
const api = http(() => app);
beforeAll(async () => {
  // A copy of the shipped types plus one new type: added as a file, no code.
  typesDir = mkdtempSync(join(tmpdir(), 'i4-document-types-'));
  for (const file of readdirSync(TYPES_DIR))
    copyFileSync(join(TYPES_DIR, file), join(typesDir, file));
  writeFileSync(
    join(typesDir, 'test-report.json'),
    JSON.stringify({
      format: 1,
      code: 'test-report',
      name: { de: 'Prüfbericht', en: 'Test report' },
      summary: { de: 'Ergebnis einer Prüfung', en: 'Result of a test' },
      dataClass: 'internal',
      fields: [
        {
          key: 'result',
          type: 'choice',
          required: true,
          options: ['ok', 'nok'],
          label: { de: 'Ergebnis', en: 'Result' },
        },
        {
          key: 'force',
          type: 'quantity',
          required: true,
          units: ['N'],
          label: { de: 'Kraft', en: 'Force' },
        },
      ],
    }),
  );
  writeFileSync(join(typesDir, 'broken.json'), '{"format": 1}');
  app = await createTestApp({ clock, documentTypesDir: typesDir });
});
afterAll(async () => {
  await app.close();
});

const SPEC = {
  product: 'Bilderrahmen-Schraube',
  purpose: 'Bilderrahmen ohne Werkzeug an Holzwänden befestigen',
  requirements: [
    { requirement: 'Haltekraft', priority: 'must', value: { value: 50, unit: 'N' } },
    { requirement: 'Kopf flach', priority: 'should' },
  ],
  targetPrice: { amountMinor: 12, currency: 'EUR' },
};

async function createSpec(cookie: string, projectId: string, fields: object = SPEC) {
  return api.post<{ id: string; version: number; fields?: object }>(
    cookie,
    `/api/projects/${projectId}/documents`,
    { typeCode: 'requirements-spec', title: 'Lastenheft Schraube', fields },
  );
}

async function detail(cookie: string, id: string) {
  return api.get<DocumentDetailView>(cookie, `/api/documents/${id}`);
}

describe('document types', () => {
  it('lists the types from their files, a new file included, and names a broken file', async () => {
    const firm = await signUp(app);
    const reply = await api.get<{ types: DocumentTypeView[]; problems: string[] }>(
      firm.cookie,
      '/api/document-types',
    );
    expect(reply.status).toBe(200);
    const codes = reply.body.types.map((type) => type.code);
    expect(codes).toEqual(expect.arrayContaining(['requirements-spec', 'costing', 'test-report']));
    expect(reply.body.problems).toEqual([expect.stringContaining('broken.json')]);
  });

  it('a document of the new type works without code: checked and stored', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    const wrong = await api.post<{ fields: object }>(
      tom.cookie,
      `/api/projects/${projectId}/documents`,
      {
        typeCode: 'test-report',
        title: 'Zugversuch',
        fields: { result: 'ok', force: { value: 48, unit: 'kg' } },
      },
    );
    expect(wrong.status).toBe(422);
    expect(wrong.body.fields).toEqual({ 'fields.force': 'not_selectable' });
    const right = await api.post<{ id: string }>(
      tom.cookie,
      `/api/projects/${projectId}/documents`,
      {
        typeCode: 'test-report',
        title: 'Zugversuch',
        fields: { result: 'ok', force: { value: 48, unit: 'N' } },
      },
    );
    expect(right.status, JSON.stringify(right.body)).toBe(201);
  });
});

describe('versions', () => {
  it('checks the structure when saving: required fields, money in whole minor units', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    const missing = await createSpec(tom.cookie, projectId, { product: 'X' });
    expect(missing.status).toBe(422);
    expect(missing.body.fields).toMatchObject({
      'fields.purpose': 'required',
      'fields.requirements': 'required',
    });
    const float = await createSpec(tom.cookie, projectId, {
      ...SPEC,
      targetPrice: { amountMinor: 0.12, currency: 'EUR' },
    });
    expect(float.status).toBe(422);
    expect(float.body.fields).toEqual({ 'fields.targetPrice': 'invalid_format' });
    const unknownType = await api.post(tom.cookie, `/api/projects/${projectId}/documents`, {
      typeCode: 'nicht-da',
      title: 'X',
      fields: {},
    });
    expect(unknownType.status).toBe(422);
  });

  it('adds versions, keeps every earlier one and refuses changes in the database', async () => {
    const firm = await signUp(app);
    const { projectId, tom, lena } = await projectCompany(app, api, firm);
    const created = await createSpec(tom.cookie, projectId);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body.version).toBe(1);
    const second = await api.post<{ version: number }>(
      lena.cookie,
      `/api/documents/${created.body.id}/versions`,
      {
        fields: { ...SPEC, product: 'Bilderrahmen-Schraube Flachkopf' },
      },
    );
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    expect(second.body.version).toBe(2);
    const view = await detail(tom.cookie, created.body.id);
    expect(view.body.versions.map((version) => [version.version, version.authorName])).toEqual([
      [1, 'Tom Teil'],
      [2, 'Lena Leitung'],
    ]);
    const first = await api.get<DocumentVersionView>(
      tom.cookie,
      `/api/documents/${created.body.id}/versions/1`,
    );
    expect(first.body.fields).toMatchObject({ product: 'Bilderrahmen-Schraube' });
    expect(first.body.contentHash).toMatch(/^[0-9a-f]{64}$/);

    // Not even the owner of the database changes or deletes a version.
    await withOwnerConnection(async (client) => {
      await expect(
        client.query(`update document_versions set fields = '{}' where document_id = $1`, [
          created.body.id,
        ]),
      ).rejects.toThrow(/immutable/);
      await expect(
        client.query('delete from document_versions where document_id = $1', [created.body.id]),
      ).rejects.toThrow(/immutable/);
    });
  });

  it('shows documents only to who sees the project', async () => {
    const firm = await signUp(app);
    const { projectId, tom, kai } = await projectCompany(app, api, firm);
    const created = await createSpec(tom.cookie, projectId);
    expect((await detail(kai.cookie, created.body.id)).status).toBe(404);
    expect((await api.get(kai.cookie, `/api/documents/${created.body.id}/versions/1`)).status).toBe(
      404,
    );
    const write = await api.post(kai.cookie, `/api/documents/${created.body.id}/versions`, {
      fields: SPEC,
    });
    expect(write.status).toBe(403);
    const other = await signUp(app);
    expect((await detail(other.cookie, created.body.id)).status).toBe(404);
  });
});

describe('approval of a version', () => {
  it('a human approves exactly the submitted version; a new version is a draft and the approved one stays', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    const created = await createSpec(tom.cookie, projectId);
    const submitted = await api.post<{ approvalId: string }>(
      tom.cookie,
      `/api/documents/${created.body.id}/submit`,
      {
        version: 1,
      },
    );
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(202);
    let list = await api.get<DocumentSummaryView[]>(
      tom.cookie,
      `/api/projects/${projectId}/documents`,
    );
    expect(list.body.map((entry) => [entry.state, entry.approvedVersion])).toEqual([
      ['submitted', null],
    ]);

    // The request names the version and its check value; the supervisor of Tom (the top) decides.
    const approval = await api.get<ApprovalDetailView>(
      firm.cookie,
      `/api/approvals/${submitted.body.approvalId}`,
    );
    expect(approval.body.actionName).toBe('document.approve');
    expect(approval.body.input).toMatchObject({ documentId: created.body.id, version: 1 });
    const decided = await api.post(
      firm.cookie,
      `/api/approvals/${submitted.body.approvalId}/approve`,
      {
        checksum: approval.body.checksum,
      },
    );
    expect(decided.status, JSON.stringify(decided.body)).toBe(200);
    list = await api.get<DocumentSummaryView[]>(tom.cookie, `/api/projects/${projectId}/documents`);
    expect(list.body.map((entry) => [entry.state, entry.approvedVersion])).toEqual([
      ['approved', 1],
    ]);

    const next = await api.post(tom.cookie, `/api/documents/${created.body.id}/versions`, {
      fields: { ...SPEC, product: 'Schraube 2' },
    });
    expect(next.status).toBe(201);
    list = await api.get<DocumentSummaryView[]>(tom.cookie, `/api/projects/${projectId}/documents`);
    expect(
      list.body.map((entry) => [entry.state, entry.currentVersion, entry.approvedVersion]),
    ).toEqual([['draft', 2, 1]]);
    const names = (await eventsOf(firm.session.tenant.id)).map((event) => event.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'document.created',
        'document.version_written',
        'document.submitted',
        'document.approved',
      ]),
    );
  });

  it('only the current version can be submitted, and only once at a time', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    const created = await createSpec(tom.cookie, projectId);
    await api.post(tom.cookie, `/api/documents/${created.body.id}/versions`, { fields: SPEC });
    const old = await api.post<{ fields: object }>(
      tom.cookie,
      `/api/documents/${created.body.id}/submit`,
      { version: 1 },
    );
    expect(old.status).toBe(422);
    expect(old.body.fields).toEqual({ version: 'not_current' });
    expect(
      (await api.post(tom.cookie, `/api/documents/${created.body.id}/submit`, { version: 2 }))
        .status,
    ).toBe(202);
    const again = await api.post<{ fields: object }>(
      tom.cookie,
      `/api/documents/${created.body.id}/submit`,
      { version: 2 },
    );
    expect(again.status).toBe(422);
    expect(again.body.fields).toEqual({ version: 'already_submitted' });
  });

  // Decision of the coordinating session for the user, 10.12.2026 (Nacharbeiten
  // zum Agentenkern, C8): as for every request of the top since Task_08, nobody
  // stands above the top, so her own submitted version counts as approved by
  // herself, and the event says so. Replaces the Task_16 test that expected
  // own_document here (a dead end in a company with one human).
  it('the top submitting her own version approves it herself, and the event says so', async () => {
    const firm = await signUp(app);
    const { projectId } = await projectCompany(app, api, firm);
    const created = await createSpec(firm.cookie, projectId);
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const own = await api.post<{ approvalId?: string }>(
      firm.cookie,
      `/api/documents/${created.body.id}/submit`,
      { version: 1 },
    );
    expect(own.status).toBe(200);
    expect(own.body.approvalId).toBeUndefined();
    const view = await detail(firm.cookie, created.body.id);
    expect(view.body.approvedVersion).toBe(1);
    expect(view.body.pendingApprovalId).toBeNull();
    expect(view.body.approvedByTopHerself).toBe(true);
    const approved = (await eventsOf(firm.session.tenant.id)).filter(
      (event) => event.name === 'document.approved',
    );
    expect(approved).toHaveLength(1);
    expect(approved[0]!.payload).toMatchObject({
      version: 1,
      decidedBy: firm.session.actor.id,
      selfApprovedByTop: true,
    });
  });

  it('an author below the top never approves his own version: it waits for a human', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    const created = await createSpec(tom.cookie, projectId);
    const submitted = await api.post<{ approvalId: string }>(
      tom.cookie,
      `/api/documents/${created.body.id}/submit`,
      { version: 1 },
    );
    expect(submitted.status).toBe(202);
    const view = await detail(tom.cookie, created.body.id);
    expect(view.body.approvedVersion).toBeNull();
    // Tom is not the decider of his own request.
    const approval = await api.get<ApprovalDetailView>(
      tom.cookie,
      `/api/approvals/${submitted.body.approvalId}`,
    );
    const decided = await api.post(
      tom.cookie,
      `/api/approvals/${submitted.body.approvalId}/approve`,
      {
        checksum: approval.body.checksum,
      },
    );
    expect(decided.status).toBeGreaterThanOrEqual(400);
    expect((await detail(tom.cookie, created.body.id)).body.approvedVersion).toBeNull();
    // When the top approves, the event names her as decider, not as self-approval.
    const top = await api.post(firm.cookie, `/api/approvals/${submitted.body.approvalId}/approve`, {
      checksum: (
        await api.get<ApprovalDetailView>(
          firm.cookie,
          `/api/approvals/${submitted.body.approvalId}`,
        )
      ).body.checksum,
    });
    expect(top.status).toBe(200);
    const approved = (await eventsOf(firm.session.tenant.id)).find(
      (event) => event.name === 'document.approved',
    );
    expect(approved!.payload).toMatchObject({ decidedBy: firm.session.actor.id });
    expect(approved!.payload.selfApprovedByTop).toBeUndefined();
    expect((await detail(tom.cookie, created.body.id)).body.approvedByTopHerself).toBe(false);
  });

  it('the decider must not be the author of the version either', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    // The top writes the version, Tom submits it: the decider (the top) is its author.
    const created = await createSpec(firm.cookie, projectId);
    const submitted = await api.post<{ approvalId: string }>(
      tom.cookie,
      `/api/documents/${created.body.id}/submit`,
      {
        version: 1,
      },
    );
    expect(submitted.status).toBe(202);
    const approval = await api.get<ApprovalDetailView>(
      firm.cookie,
      `/api/approvals/${submitted.body.approvalId}`,
    );
    const decided = await api.post<{ reason: string }>(
      firm.cookie,
      `/api/approvals/${submitted.body.approvalId}/approve`,
      {
        checksum: approval.body.checksum,
      },
    );
    expect(decided.status).toBe(403);
    expect(decided.body.reason).toBe('own_document');
    const view = await detail(tom.cookie, created.body.id);
    expect(view.body.approvedVersion).toBeNull();
  });

  it('a rejected request leaves the version a draft', async () => {
    const firm = await signUp(app);
    const { projectId, tom } = await projectCompany(app, api, firm);
    const created = await createSpec(tom.cookie, projectId);
    const submitted = await api.post<{ approvalId: string }>(
      tom.cookie,
      `/api/documents/${created.body.id}/submit`,
      {
        version: 1,
      },
    );
    const approval = await api.get<ApprovalDetailView>(
      firm.cookie,
      `/api/approvals/${submitted.body.approvalId}`,
    );
    const rejected = await api.post(
      firm.cookie,
      `/api/approvals/${submitted.body.approvalId}/reject`,
      {
        checksum: approval.body.checksum,
        reason: 'Haltekraft zu niedrig',
      },
    );
    expect(rejected.status).toBe(200);
    const list = await api.get<DocumentSummaryView[]>(
      tom.cookie,
      `/api/projects/${projectId}/documents`,
    );
    expect(list.body.map((entry) => entry.state)).toEqual(['draft']);
  });
});
