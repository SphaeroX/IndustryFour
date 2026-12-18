import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import {
  approveDocumentInputSchema,
  checkDocumentFields,
  createDocumentInputSchema,
  DATA_CLASSES,
  documentText,
  readDocumentInputSchema,
  submitDocumentInputSchema,
  writeDocumentVersionInputSchema,
  type DocumentFields,
  type DocumentType,
  type JsonObject,
  type Scope,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
} from '../../actions/catalog.ts';
import { topOf } from '../../approvals/approval-repository.ts';
import type { TenantScope } from '../../db/database.ts';
import { approvals, documents, documentVersions } from '../../db/schema.ts';
import { findActorPlace } from '../../permissions/permission-repository.ts';
import {
  contentHashOf,
  findDocument,
  findVersion,
  loadDocumentTypes,
  pendingApprovals,
  type DocumentRow,
} from '../document-repository.ts';
import { findProject, listParticipants, projectLocation } from '../project-repository.ts';
import { setAgentStreak } from './project-actions.ts';

/**
 * Handoff documents (Task_16, concept 8.1). Every version is checked against its
 * type and stored for good (the database refuses changes). Exactly one version
 * is approved: submitting files the request `document.approve` (Task_08) with
 * the version and its check value; a human decides, never the author of the
 * version. A new version after an approval is a draft again; the approved one
 * stays as it is.
 */

async function typeOf(dir: string | undefined, code: string): Promise<DocumentType> {
  const type = (await loadDocumentTypes(dir)).types.find((entry) => entry.code === code);
  if (!type) throw new InvalidInputError({ typeCode: 'not_found' });
  return type;
}

function checked(type: DocumentType, raw: unknown): DocumentFields {
  const result = checkDocumentFields(type, raw);
  if (!result.ok) throw new InvalidInputError(result.errors as Record<string, never>);
  return result.value;
}

async function documentPlace(scope: TenantScope, documentId: string): Promise<Scope[]> {
  const document = await findDocument(scope, documentId);
  // Unknown: only the whole company covers it, and the handler answers "not found".
  return [document ? projectLocation(document.projectId) : { type: 'tenant' }];
}

async function openDocument(ctx: ActionContext, documentId: string): Promise<DocumentRow> {
  const document = await findDocument(ctx.scope, documentId);
  if (!document) throw new InvalidInputError({ documentId: 'not_found' });
  const project = await findProject(ctx.scope, document.projectId);
  if (!project || project.state !== 'active') throw new InvalidInputError({ documentId: 'closed' });
  return document;
}

async function writeVersion(
  ctx: ActionContext,
  document: Pick<DocumentRow, 'id' | 'typeCode' | 'projectId'>,
  type: DocumentType,
  version: number,
  fields: DocumentFields,
): Promise<string> {
  if (ctx.actor.kind === 'system') throw new ActionDeniedError('system_only');
  const contentHash = contentHashOf(document.typeCode, fields);
  await ctx.scope.tx.insert(documentVersions).values({
    tenantId: ctx.scope.tenantId,
    documentId: document.id,
    version,
    fields: fields as JsonObject,
    body: `${documentText(type, fields, 'de')}`,
    contentHash,
    authorId: ctx.actor.id,
    authorKind: ctx.actor.kind,
    createdAt: ctx.clock.now(),
  });
  // A new document opens the room for agents again (limit of replies in a row).
  await setAgentStreak(ctx, document.projectId, 0);
  return contentHash;
}

export function documentActions(typesDir?: string) {
  const createDocumentAction = defineAction({
    name: 'document.create',
    description:
      'Creates a handoff document of a type in a project with its first version. The fields ' +
      'must fit the type (required fields, numbers in their own fields, money in whole minor ' +
      'units with a currency).',
    input: createDocumentInputSchema,
    permission: 'document.write',
    events: ['document.created'],
    effect: 'write',
    external: false,
    approval: 'none',
    locate: async (_scope, input) => [projectLocation(input.projectId)],
    async handler(ctx, input) {
      const project = await findProject(ctx.scope, input.projectId);
      if (!project) throw new InvalidInputError({ projectId: 'not_found' });
      if (project.state !== 'active') throw new InvalidInputError({ projectId: 'closed' });
      const type = await typeOf(typesDir, input.typeCode);
      const fields = checked(type, input.fields);
      // The class of the type is the floor: an author may only raise it.
      const dataClass = input.dataClass ?? type.dataClass;
      if (DATA_CLASSES.indexOf(dataClass) < DATA_CLASSES.indexOf(type.dataClass)) {
        throw new InvalidInputError({ dataClass: 'not_selectable' });
      }
      if (ctx.actor.kind === 'system') throw new ActionDeniedError('system_only');
      const id = randomUUID();
      const now = ctx.clock.now();
      await ctx.scope.tx.insert(documents).values({
        tenantId: ctx.scope.tenantId,
        id,
        projectId: project.id,
        typeCode: type.code,
        title: input.title,
        dataClass,
        createdBy: ctx.actor.id,
        currentVersion: 1,
        approvedVersion: null,
        createdAt: now,
        updatedAt: now,
      });
      const contentHash = await writeVersion(
        ctx,
        { id, typeCode: type.code, projectId: project.id },
        type,
        1,
        fields,
      );
      await ctx.record({
        subject: { type: 'document', id },
        dataClass,
        payload: {
          documentId: id,
          projectId: project.id,
          typeCode: type.code,
          version: 1,
          contentHash,
          dataClass,
        },
        details: { title: input.title },
      });
      return { documentId: id, version: 1 };
    },
  });

  const writeDocumentVersionAction = defineAction({
    name: 'document.write_version',
    description:
      'Writes the next version of a document with all its fields. Earlier versions stay ' +
      'unchanged; an approved version stays approved, the new one is a draft.',
    input: writeDocumentVersionInputSchema,
    permission: 'document.write',
    events: ['document.version_written'],
    effect: 'write',
    external: false,
    approval: 'none',
    locate: (scope, input) => documentPlace(scope, input.documentId),
    async handler(ctx, input) {
      const document = await openDocument(ctx, input.documentId);
      const type = await typeOf(typesDir, document.typeCode);
      const fields = checked(type, input.fields);
      const version = document.currentVersion + 1;
      const contentHash = await writeVersion(ctx, document, type, version, fields);
      await ctx.scope.tx
        .update(documents)
        .set({ currentVersion: version, updatedAt: ctx.clock.now() })
        .where(and(eq(documents.tenantId, ctx.scope.tenantId), eq(documents.id, document.id)));
      await ctx.record({
        subject: { type: 'document', id: document.id },
        dataClass: document.dataClass,
        payload: { documentId: document.id, projectId: document.projectId, version, contentHash },
      });
      return { documentId: document.id, version };
    },
  });

  const submitDocumentAction = defineAction({
    name: 'document.submit',
    description:
      'Submits the current version of a document for approval: a human decides (never its ' +
      'author). Optionally hands it to a participant (an agent is woken with it).',
    input: submitDocumentInputSchema,
    permission: 'document.write',
    events: ['document.submitted'],
    effect: 'write',
    external: false,
    approval: 'none',
    locate: (scope, input) => documentPlace(scope, input.documentId),
    async handler(ctx, input) {
      const document = await openDocument(ctx, input.documentId);
      if (input.version !== document.currentVersion) {
        throw new InvalidInputError({ version: 'not_current' });
      }
      if (document.approvedVersion === input.version) {
        throw new InvalidInputError({ version: 'already_submitted' });
      }
      const open = await pendingApprovals(ctx.scope, [document.id]);
      if (open.some((entry) => entry.version === input.version)) {
        throw new InvalidInputError({ version: 'already_submitted' });
      }
      const version = await findVersion(ctx.scope, document.id, input.version);
      if (!version) throw new InvalidInputError({ version: 'not_found' });
      if (input.recipientId !== undefined) {
        const participants = await listParticipants(ctx.scope, document.projectId);
        if (!participants.some((person) => person.id === input.recipientId)) {
          throw new InvalidInputError({ recipientId: 'not_found' });
        }
      }
      await ctx.record({
        subject: { type: 'document', id: document.id },
        dataClass: document.dataClass,
        payload: {
          documentId: document.id,
          projectId: document.projectId,
          version: input.version,
          contentHash: version.contentHash,
          recipientId: input.recipientId ?? null,
        },
      });
      // The request to approve exactly this version, filed by the same actor.
      ctx.followUp(
        'document.approve',
        { documentId: document.id, version: input.version, contentHash: version.contentHash },
        { asCaller: true },
      );
      const recipient = input.recipientId
        ? await findActorPlace(ctx.scope, input.recipientId)
        : null;
      if (
        recipient?.kind === 'agent' &&
        recipient.id !== (ctx.actor.kind === 'system' ? null : ctx.actor.id)
      ) {
        ctx.followUp('agent.wake', {
          agentId: recipient.id,
          reason: 'document_submitted',
          documentId: document.id,
        });
      }
      return { documentId: document.id, version: input.version };
    },
  });

  const approveDocumentAction = defineAction({
    name: 'document.approve',
    description:
      'Approves exactly one version of a document (its check value). Always decided by a ' +
      'human who did not write the version; filed when a version is submitted.',
    input: approveDocumentInputSchema,
    permission: 'document.write',
    events: ['document.approved'],
    effect: 'write',
    external: false,
    approval: 'possible',
    approvalClass: 'document',
    locate: (scope, input) => documentPlace(scope, input.documentId),
    async handler(ctx, input) {
      const document = await findDocument(ctx.scope, input.documentId);
      if (!document) throw new InvalidInputError({ documentId: 'not_found' });
      const version = await findVersion(ctx.scope, document.id, input.version);
      if (!version) throw new InvalidInputError({ version: 'not_found' });
      if (version.contentHash !== input.contentHash)
        throw new InvalidInputError({ contentHash: 'stale' });
      if (input.version !== document.currentVersion)
        throw new InvalidInputError({ version: 'not_current' });
      // Who decides: the human of the approved request, or the top who files it
      // himself (Task_08: lifted for the top). Any other run without a request is
      // the trial run before filing (this action has no standing approvals: no
      // spending), whose changes are undone; it decides nothing.
      let deciderId: string | null = null;
      let byTopHerself = false;
      if (ctx.approvalId) {
        const [row] = await ctx.scope.tx
          .select({ decidedBy: approvals.decidedBy })
          .from(approvals)
          .where(and(eq(approvals.tenantId, ctx.scope.tenantId), eq(approvals.id, ctx.approvalId)));
        deciderId = row?.decidedBy ?? null;
        if (!deciderId) throw new ActionDeniedError('no_decider');
      } else if (ctx.actor.kind === 'human' && ctx.actor.id === (await topOf(ctx.scope))) {
        deciderId = ctx.actor.id;
        byTopHerself = true;
      }
      // Never the author, except the top filing her own version: nobody stands above
      // her, so her request counts as decided, as every request of the top since
      // Task_08 (decision of 10.12.2026, Nacharbeiten zum Agentenkern). The event says
      // so. Anyone else, and every agent, gets own_document.
      const selfApprovedByTop = byTopHerself && deciderId === version.authorId;
      if (deciderId === version.authorId && !selfApprovedByTop)
        throw new ActionDeniedError('own_document');
      await ctx.scope.tx
        .update(documents)
        .set({ approvedVersion: input.version, updatedAt: ctx.clock.now() })
        .where(and(eq(documents.tenantId, ctx.scope.tenantId), eq(documents.id, document.id)));
      await ctx.record({
        subject: { type: 'document', id: document.id },
        dataClass: document.dataClass,
        payload: {
          documentId: document.id,
          projectId: document.projectId,
          version: input.version,
          contentHash: input.contentHash,
          decidedBy: deciderId,
          ...(selfApprovedByTop ? { selfApprovedByTop: true } : {}),
        },
      });
      return { documentId: document.id, version: input.version };
    },
  });

  const readDocumentAction = defineAction({
    name: 'document.read',
    description:
      'Reads a version of a document (the current one by default) with its type. The content ' +
      'keeps the data class of the document in every following model call.',
    input: readDocumentInputSchema,
    permission: 'project.read',
    events: ['document.read'],
    effect: 'read',
    external: false,
    approval: 'none',
    locate: (scope, input) => documentPlace(scope, input.documentId),
    async handler(ctx, input) {
      const document = await findDocument(ctx.scope, input.documentId);
      if (!document) throw new InvalidInputError({ documentId: 'not_found' });
      const number = input.version ?? document.currentVersion;
      const version = await findVersion(ctx.scope, document.id, number);
      if (!version) throw new InvalidInputError({ version: 'not_found' });
      return {
        origin: 'internal',
        dataClass: document.dataClass,
        data: {
          documentId: document.id,
          projectId: document.projectId,
          typeCode: document.typeCode,
          title: document.title,
          version: number,
          currentVersion: document.currentVersion,
          approvedVersion: document.approvedVersion,
          contentHash: version.contentHash,
          fields: version.fields,
        },
      };
    },
  });

  return {
    createDocumentAction,
    writeDocumentVersionAction,
    submitDocumentAction,
    approveDocumentAction,
    readDocumentAction,
  };
}

/**
 * Task_22: a document a stage of a venture files into its project (the approved
 * market report, the drafted project charter). The author is the human or agent
 * the content comes from; `approved` marks version 1 approved at once, because
 * the decision of the stage was its approval. Records `document.created`.
 */
export async function fileStageDocument(
  ctx: ActionContext,
  input: {
    projectId: string;
    type: DocumentType;
    title: string;
    fields: DocumentFields;
    author: { id: string; kind: 'human' | 'agent' };
    approved: boolean;
  },
): Promise<string> {
  const fields = checked(input.type, input.fields);
  const id = randomUUID();
  const now = ctx.clock.now();
  const dataClass = input.type.dataClass;
  await ctx.scope.tx.insert(documents).values({
    tenantId: ctx.scope.tenantId,
    id,
    projectId: input.projectId,
    typeCode: input.type.code,
    title: input.title,
    dataClass,
    createdBy: input.author.id,
    currentVersion: 1,
    approvedVersion: input.approved ? 1 : null,
    createdAt: now,
    updatedAt: now,
  });
  const contentHash = contentHashOf(input.type.code, fields);
  await ctx.scope.tx.insert(documentVersions).values({
    tenantId: ctx.scope.tenantId,
    documentId: id,
    version: 1,
    fields: fields as JsonObject,
    body: documentText(input.type, fields, 'de'),
    contentHash,
    authorId: input.author.id,
    authorKind: input.author.kind,
    createdAt: now,
  });
  await ctx.record({
    name: 'document.created',
    subject: { type: 'document', id },
    dataClass,
    payload: {
      documentId: id,
      projectId: input.projectId,
      typeCode: input.type.code,
      version: 1,
      contentHash,
      dataClass,
      approved: input.approved,
    },
    details: { title: input.title },
  });
  return id;
}

/** The checked document type of a code (422 `typeCode: not_found` otherwise). */
export const documentTypeOf = typeOf;
