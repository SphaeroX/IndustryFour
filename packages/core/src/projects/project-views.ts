import type { DataClass } from '../events/event-rules.ts';
import { DATA_CLASSES } from '../events/event-rules.ts';
import type { TaskState } from '../tasks/task-states.ts';
import { s, type Infer } from '../validation/schema.ts';
import type { DocumentFields, DocumentType } from '../documents/document-types.ts';
import type { BoardColumn, ProjectState } from './projects.ts';

/** Views of the project rooms (Task_16) as the API sends them. */

export interface ProjectSummaryView {
  id: string;
  name: string;
  objective: string;
  state: ProjectState;
  leadId: string;
  leadName: string;
  orgUnitId: string | null;
  participantCount: number;
  /** The viewer takes part (or only reads with `project.read`). */
  participating: boolean;
  createdAt: string;
}

export interface ProjectParticipantView {
  id: string;
  displayName: string;
  kind: 'human' | 'agent';
  roleTitle: string;
  lead: boolean;
}

export interface ProjectRoomView extends ProjectSummaryView {
  goalId: string;
  goalTitle: string;
  createdById: string;
  createdByName: string;
  agentReplyLimit: number;
  agentStreak: number;
  participants: ProjectParticipantView[];
  /** What the viewer may do here; the server checks every action again. */
  may: { post: boolean; manage: boolean; writeDocuments: boolean; createTask: boolean };
}

export interface ProjectMessageView {
  id: string;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'agent';
  body: string;
  mentions: string[];
  createdAt: string;
}

export interface BoardCardView {
  id: string;
  title: string;
  state: TaskState;
  assigneeId: string | null;
  assigneeName: string | null;
  assigneeKind: 'human' | 'agent' | null;
}

export interface ProjectBoardView {
  columns: Record<BoardColumn, BoardCardView[]>;
}

export const DOCUMENT_STATES = ['draft', 'submitted', 'approved'] as const;
export type DocumentState = (typeof DOCUMENT_STATES)[number];

export interface DocumentSummaryView {
  id: string;
  projectId: string;
  typeCode: string;
  /** Name of the type in both languages; null when its file is gone or broken. */
  typeName: { de: string; en: string } | null;
  title: string;
  dataClass: DataClass;
  /** Derived: approved (current = approved), submitted (open request), else draft. */
  state: DocumentState;
  currentVersion: number;
  approvedVersion: number | null;
  /** Open request for the current version, if any. */
  pendingApprovalId: string | null;
  createdById: string;
  createdByName: string;
  updatedAt: string;
}

export interface DocumentVersionSummary {
  version: number;
  contentHash: string;
  authorId: string;
  authorName: string;
  authorKind: 'human' | 'agent';
  createdAt: string;
}

export interface DocumentDetailView extends DocumentSummaryView {
  type: DocumentType | null;
  versions: DocumentVersionSummary[];
  may: { write: boolean };
  /**
   * The approved version was approved by the top of the company herself when she
   * submitted it (nobody stands above her; decision of 10.12.2026).
   */
  approvedByTopHerself: boolean;
}

export interface DocumentVersionView extends DocumentVersionSummary {
  documentId: string;
  fields: DocumentFields;
}

export type DocumentTypeView = DocumentType;

const FIELDS_MAX = 200_000;

export const createDocumentInputSchema = s.object({
  projectId: s.uuid({ description: 'Project the document belongs to.' }),
  typeCode: s.string({
    maxLength: 41,
    pattern: /^[a-z][a-z0-9-]{1,40}$/,
    description: 'Code of the document type (GET /api/document-types lists them).',
  }),
  title: s.string({ maxLength: 200, description: 'Title of the document.' }),
  fields: s.record({
    maxLength: FIELDS_MAX,
    description:
      'Fields of the first version, as the document type defines them. Money as ' +
      '{"amountMinor": whole minor units, "currency": "EUR"}, quantities as ' +
      '{"value": number, "unit": "kg"}, rows as a list of objects.',
  }),
  dataClass: s.optional(
    s.string({
      oneOf: DATA_CLASSES,
      description: 'Data class; at least the default of the type (only raising is allowed).',
    }),
  ),
});
export type CreateDocumentInput = Infer<typeof createDocumentInputSchema>;

export const writeDocumentVersionInputSchema = s.object({
  documentId: s.uuid({ description: 'The document.' }),
  fields: s.record({
    maxLength: FIELDS_MAX,
    description: 'All fields of the new version (a version is complete, not a change).',
  }),
});
export type WriteDocumentVersionInput = Infer<typeof writeDocumentVersionInputSchema>;

export const submitDocumentInputSchema = s.object({
  documentId: s.uuid({ description: 'The document.' }),
  version: s.integer({ min: 1, max: 100_000, description: 'The current version to submit.' }),
  recipientId: s.optional(
    s.uuid({ description: 'Participant (e.g. an agent) who is to receive the document.' }),
  ),
});
export type SubmitDocumentInput = Infer<typeof submitDocumentInputSchema>;

export const approveDocumentInputSchema = s.object({
  documentId: s.uuid({ description: 'The document.' }),
  version: s.integer({ min: 1, max: 100_000, description: 'The version to approve.' }),
  contentHash: s.string({
    pattern: /^[0-9a-f]{64}$/,
    description: 'Check value of the version: exactly this content is approved.',
  }),
});
export type ApproveDocumentInput = Infer<typeof approveDocumentInputSchema>;

export const readDocumentInputSchema = s.object({
  documentId: s.uuid({ description: 'The document.' }),
  version: s.optional(
    s.integer({ min: 1, max: 100_000, description: 'A version; the current one when missing.' }),
  ),
});
export type ReadDocumentInput = Infer<typeof readDocumentInputSchema>;
