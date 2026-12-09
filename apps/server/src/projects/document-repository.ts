import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, asc, desc, eq } from 'drizzle-orm';
import {
  parseDocumentType,
  type DocumentFields,
  type DocumentState,
  type DocumentSummaryView,
  type DocumentType,
  type DocumentVersionSummary,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import { actors, approvals, documents, documentVersions } from '../db/schema.ts';

/**
 * Handoff documents (Task_16): types from their folder (read on every request,
 * like the agent catalog: a new file is a new type, no code, no restart),
 * documents with immutable versions, and their state derived from the
 * versions and the open approval request.
 */

export const DOCUMENT_TYPES_DIR = fileURLToPath(new URL('../../document-types/', import.meta.url));

export interface LoadedDocumentTypes {
  types: DocumentType[];
  problems: string[];
}

export async function loadDocumentTypes(
  dir: string = DOCUMENT_TYPES_DIR,
): Promise<LoadedDocumentTypes> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return { types: [], problems: [`The folder of document types ${dir} cannot be read`] };
  }
  const types: DocumentType[] = [];
  const problems: string[] = [];
  for (const file of names
    .filter((n) => n.endsWith('.json') && !n.endsWith('.schema.json'))
    .sort()) {
    let raw: unknown;
    try {
      raw = JSON.parse(await readFile(join(dir, file), 'utf8'));
    } catch (error) {
      problems.push(`${file}: is not valid JSON (${(error as Error).message})`);
      continue;
    }
    const parsed = parseDocumentType(raw, file);
    if (!parsed.ok) {
      problems.push(parsed.message);
      continue;
    }
    if (`${parsed.type.code}.json` !== file) {
      problems.push(
        `${file}: "code" is "${parsed.type.code}", but the file must be named ${parsed.type.code}.json`,
      );
      continue;
    }
    types.push(parsed.type);
  }
  return { types, problems };
}

/** JSON with sorted keys: the same content always gives the same check value. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** SHA-256 over type, title and fields of a version: what an approval freezes. */
export function contentHashOf(typeCode: string, fields: DocumentFields): string {
  return createHash('sha256').update(canonical({ typeCode, fields })).digest('hex');
}

export type DocumentRow = typeof documents.$inferSelect;
export type DocumentVersionRow = typeof documentVersions.$inferSelect;

export async function findDocument(scope: TenantScope, id: string): Promise<DocumentRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await scope.tx
    .select()
    .from(documents)
    .where(and(eq(documents.tenantId, scope.tenantId), eq(documents.id, id)));
  return row ?? null;
}

export async function findVersion(
  scope: TenantScope,
  documentId: string,
  version: number,
): Promise<DocumentVersionRow | null> {
  const [row] = await scope.tx
    .select()
    .from(documentVersions)
    .where(
      and(
        eq(documentVersions.tenantId, scope.tenantId),
        eq(documentVersions.documentId, documentId),
        eq(documentVersions.version, version),
      ),
    );
  return row ?? null;
}

/** Open requests to approve a version of these documents (`document.approve`, pending). */
export async function pendingApprovals(
  scope: TenantScope,
  documentIds: readonly string[],
): Promise<{ approvalId: string; documentId: string; version: number }[]> {
  if (documentIds.length === 0) return [];
  const rows = await scope.tx
    .select({ id: approvals.id, input: approvals.input })
    .from(approvals)
    .where(
      and(
        eq(approvals.tenantId, scope.tenantId),
        eq(approvals.actionName, 'document.approve'),
        eq(approvals.state, 'pending'),
      ),
    );
  return rows.flatMap((row) => {
    const input = row.input as { documentId?: string; version?: number };
    return input.documentId && documentIds.includes(input.documentId)
      ? [{ approvalId: row.id, documentId: input.documentId, version: Number(input.version) }]
      : [];
  });
}

export function documentState(
  row: Pick<DocumentRow, 'currentVersion' | 'approvedVersion'>,
  pendingVersion: number | null,
): DocumentState {
  if (row.approvedVersion === row.currentVersion) return 'approved';
  if (pendingVersion === row.currentVersion) return 'submitted';
  return 'draft';
}

export async function listDocumentSummaries(
  scope: TenantScope,
  projectId: string,
  types?: readonly DocumentType[],
): Promise<DocumentSummaryView[]> {
  const rows = await scope.tx
    .select({ document: documents, createdByName: actors.displayName })
    .from(documents)
    .innerJoin(
      actors,
      and(eq(actors.tenantId, documents.tenantId), eq(actors.id, documents.createdBy)),
    )
    .where(and(eq(documents.tenantId, scope.tenantId), eq(documents.projectId, projectId)))
    .orderBy(desc(documents.createdSeq));
  return summaries(
    scope,
    rows.map((row) => ({ ...row.document, createdByName: row.createdByName })),
    types ?? (await loadDocumentTypes()).types,
  );
}

export async function summaries(
  scope: TenantScope,
  rows: (DocumentRow & { createdByName: string })[],
  types: readonly DocumentType[],
): Promise<DocumentSummaryView[]> {
  const pending = await pendingApprovals(
    scope,
    rows.map((row) => row.id),
  );
  return rows.map((row) => {
    const open = pending.find(
      (entry) => entry.documentId === row.id && entry.version === row.currentVersion,
    );
    const type = types.find((entry) => entry.code === row.typeCode);
    return {
      id: row.id,
      projectId: row.projectId,
      typeCode: row.typeCode,
      typeName: type ? type.name : null,
      title: row.title,
      dataClass: row.dataClass,
      state: documentState(row, open ? open.version : null),
      currentVersion: row.currentVersion,
      approvedVersion: row.approvedVersion,
      pendingApprovalId: open?.approvalId ?? null,
      createdById: row.createdBy,
      createdByName: row.createdByName,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function listVersions(
  scope: TenantScope,
  documentId: string,
): Promise<DocumentVersionSummary[]> {
  const rows = await scope.tx
    .select({
      version: documentVersions.version,
      contentHash: documentVersions.contentHash,
      authorId: documentVersions.authorId,
      authorKind: documentVersions.authorKind,
      authorName: actors.displayName,
      createdAt: documentVersions.createdAt,
    })
    .from(documentVersions)
    .innerJoin(
      actors,
      and(eq(actors.tenantId, documentVersions.tenantId), eq(actors.id, documentVersions.authorId)),
    )
    .where(
      and(
        eq(documentVersions.tenantId, scope.tenantId),
        eq(documentVersions.documentId, documentId),
      ),
    )
    .orderBy(asc(documentVersions.version));
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}
