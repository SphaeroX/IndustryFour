import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import {
  decisionOptions,
  nextStepOf,
  parseStageModel,
  reportDeviations,
  stageProgress,
  type EventActor,
  type ReportFigure,
  type StageModel,
  type VentureActorRef,
  type ProductDetailView,
  type ProductView,
  type VentureDetailView,
  type VentureDocumentView,
  type VentureReportView,
  type VentureState,
  type VentureSummaryView,
} from '@industryfour/core';
import type { TenantScope } from '../db/database.ts';
import {
  actors,
  marketProductKinds,
  products,
  projects,
  tasks,
  ventureReports,
  ventures,
  ventureSettings,
} from '../db/schema.ts';
import { actorMay } from '../projects/project-repository.ts';
import { loadDocumentTypes } from '../projects/document-repository.ts';

/**
 * Ventures (Task_22): the stage model files, the rows of ventures and their
 * reports, and the views. Every change runs through the actions in
 * `actions/venture-actions.ts`.
 */

export const STAGE_MODELS_DIR = fileURLToPath(new URL('../../stage-models/', import.meta.url));
export const PRODUCT_DEVELOPMENT = 'product-development';

/** Reads and checks a stage model file; throws with the place of a mistake. */
export async function loadStageModel(
  code: string,
  dir: string = STAGE_MODELS_DIR,
): Promise<StageModel> {
  const raw = JSON.parse(await readFile(join(dir, `${code}.json`), 'utf8')) as unknown;
  const parsed = parseStageModel(raw);
  if (!parsed.ok) {
    throw new Error(`Stage model ${code} is invalid: ${JSON.stringify(parsed.errors)}`);
  }
  return parsed.value;
}

export type VentureRow = typeof ventures.$inferSelect;
export type VentureReportRow = typeof ventureReports.$inferSelect;

export async function findVenture(
  scope: TenantScope,
  id: string,
  options: { lock?: boolean } = {},
): Promise<VentureRow | null> {
  const query = scope.tx
    .select()
    .from(ventures)
    .where(and(eq(ventures.tenantId, scope.tenantId), eq(ventures.id, id)));
  const [row] = options.lock ? await query.for('update') : await query;
  return row ?? null;
}

/** The venture whose current task is this one (market analysis, project lead). */
export async function ventureOfTask(
  scope: TenantScope,
  taskId: string,
): Promise<VentureRow | null> {
  const [row] = await scope.tx
    .select()
    .from(ventures)
    .where(and(eq(ventures.tenantId, scope.tenantId), eq(ventures.taskId, taskId)));
  return row ?? null;
}

/** True when accepting this task makes its assignee the lead of a venture's project. */
export async function awaitsLead(scope: TenantScope, taskId: string): Promise<boolean> {
  const venture = await ventureOfTask(scope, taskId);
  return venture?.status === 'awaiting_lead';
}

export async function findVentureSettings(scope: TenantScope) {
  const [row] = await scope.tx
    .select()
    .from(ventureSettings)
    .where(eq(ventureSettings.tenantId, scope.tenantId));
  return row ?? null;
}

export function stateOf(row: VentureRow): VentureState {
  return {
    stageKey: row.stageKey,
    status: row.status,
    revisions: row.revisions,
    returns: row.returns,
    submitted:
      row.submittedVersion !== null && row.submittedHash !== null
        ? { version: row.submittedVersion, contentHash: row.submittedHash }
        : null,
  };
}

/** The newest version of any document of the venture (a decision on an older one is void). */
export async function latestReport(
  scope: TenantScope,
  ventureId: string,
  typeCode?: string,
): Promise<VentureReportRow | null> {
  const [row] = await scope.tx
    .select()
    .from(ventureReports)
    .where(
      and(
        eq(ventureReports.tenantId, scope.tenantId),
        eq(ventureReports.ventureId, ventureId),
        ...(typeCode ? [eq(ventureReports.typeCode, typeCode)] : []),
      ),
    )
    .orderBy(desc(ventureReports.version))
    .limit(1);
  return row ?? null;
}

/**
 * The documents a stage hands over (Task_23): the newest version of each of its
 * types written in this stage, in the order of the stage model; a type not yet
 * written is missing.
 */
export async function stageDocuments(
  scope: TenantScope,
  ventureId: string,
  stageKey: string,
  typeCodes: readonly string[],
  upToVersion?: number,
): Promise<VentureReportRow[]> {
  const rows = await scope.tx
    .select()
    .from(ventureReports)
    .where(
      and(
        eq(ventureReports.tenantId, scope.tenantId),
        eq(ventureReports.ventureId, ventureId),
        eq(ventureReports.stageKey, stageKey),
      ),
    )
    .orderBy(desc(ventureReports.version));
  const found: VentureReportRow[] = [];
  for (const code of typeCodes) {
    const row = rows.find(
      (entry) =>
        entry.typeCode === code && (upToVersion === undefined || entry.version <= upToVersion),
    );
    if (row) found.push(row);
  }
  return found;
}

export async function reportVersion(
  scope: TenantScope,
  ventureId: string,
  version: number,
): Promise<VentureReportRow | null> {
  const [row] = await scope.tx
    .select()
    .from(ventureReports)
    .where(
      and(
        eq(ventureReports.tenantId, scope.tenantId),
        eq(ventureReports.ventureId, ventureId),
        eq(ventureReports.version, version),
      ),
    );
  return row ?? null;
}

/** Text sections of a report the check compares with the figures. */
export const REPORT_SECTIONS = [
  'keyPoints',
  'demand',
  'priceLevel',
  'trend',
  'risks',
  'recommendationText',
] as const;

export function deviationsOf(fields: Record<string, unknown>) {
  const figures = (Array.isArray(fields.figures) ? fields.figures : []) as ReportFigure[];
  const sections: Record<string, string> = {};
  for (const key of REPORT_SECTIONS) {
    if (typeof fields[key] === 'string') sections[key] = fields[key];
  }
  return reportDeviations(figures, sections);
}

async function actorRefs(
  scope: TenantScope,
  ids: readonly (string | null)[],
): Promise<Map<string, VentureActorRef>> {
  const wanted = [...new Set(ids.filter((id): id is string => id !== null))];
  if (wanted.length === 0) return new Map();
  const rows = await scope.tx
    .select({ id: actors.id, name: actors.displayName, kind: actors.kind })
    .from(actors)
    .where(and(eq(actors.tenantId, scope.tenantId), inArray(actors.id, wanted)));
  return new Map(
    rows.map((row) => [
      row.id,
      { id: row.id, name: row.name, kind: row.kind as 'human' | 'agent' },
    ]),
  );
}

async function assigneesOf(scope: TenantScope, taskIds: readonly (string | null)[]) {
  const wanted = taskIds.filter((id): id is string => id !== null);
  if (wanted.length === 0) return new Map<string, string | null>();
  const rows = await scope.tx
    .select({ id: tasks.id, assigneeId: tasks.assigneeId, state: tasks.state })
    .from(tasks)
    .where(and(eq(tasks.tenantId, scope.tenantId), inArray(tasks.id, wanted)));
  return new Map(rows.map((row) => [row.id, row.assigneeId]));
}

async function productNames(scope: TenantScope): Promise<Map<string, string>> {
  const rows = await scope.tx
    .select({ key: marketProductKinds.key, name: marketProductKinds.name })
    .from(marketProductKinds)
    .where(eq(marketProductKinds.tenantId, scope.tenantId));
  return new Map(rows.map((row) => [row.key, row.name]));
}

async function summaries(
  scope: TenantScope,
  model: StageModel,
  rows: readonly VentureRow[],
): Promise<VentureSummaryView[]> {
  const assignees = await assigneesOf(
    scope,
    rows.map((row) => row.taskId),
  );
  const refs = await actorRefs(scope, [
    ...rows.map((row) => row.createdBy),
    ...[...assignees.values()],
  ]);
  const names = await productNames(scope);
  return rows.map((row) => {
    const progress = stageProgress(model, row);
    const onTurnId =
      row.status === 'working' || row.status === 'awaiting_lead'
        ? (assignees.get(row.taskId ?? '') ?? null)
        : null;
    return {
      id: row.id,
      title: row.title,
      productKind: row.productKind,
      productName: names.get(row.productKind) ?? row.productKind,
      origin: row.origin,
      createdBy: refs.get(row.createdBy) ?? null,
      createdAt: row.createdAt.toISOString(),
      stageKey: row.stageKey,
      stageName: progress.stage.name,
      stageRole: progress.stage.role,
      status: row.status,
      position: progress.position,
      total: progress.total,
      permille: progress.permille,
      onTurn: onTurnId ? (refs.get(onTurnId) ?? null) : null,
      nextStep: nextStepOf(row.status),
      projectId: row.projectId,
    };
  });
}

/** Holders of `venture.read` see every venture; others only those they work on or started. */
export async function visibleVentures(
  scope: TenantScope,
  actor: EventActor,
): Promise<VentureRow[]> {
  const rows = await scope.tx
    .select()
    .from(ventures)
    .where(eq(ventures.tenantId, scope.tenantId))
    .orderBy(desc(ventures.createdSeq));
  if (actor.kind === 'system') return rows;
  if ((await actorMay(scope, actor, 'venture.read', [{ type: 'tenant' }])).allowed) return rows;
  const mine = await scope.tx.execute<{ id: string }>(
    sql`select distinct v.id from ventures v
        left join tasks t on t.tenant_id = v.tenant_id and t.id = v.task_id
        where v.tenant_id = ${scope.tenantId}
          and (v.created_by = ${actor.id} or t.assignee_id = ${actor.id})`,
  );
  const ids = new Set(mine.rows.map((row) => row.id));
  return rows.filter((row) => ids.has(row.id));
}

export async function ventureSummaries(scope: TenantScope, model: StageModel, actor: EventActor) {
  return summaries(scope, model, await visibleVentures(scope, actor));
}

export async function ventureSummaryOfProject(
  scope: TenantScope,
  model: StageModel,
  projectId: string,
): Promise<VentureSummaryView | null> {
  const rows = await scope.tx
    .select()
    .from(ventures)
    .where(and(eq(ventures.tenantId, scope.tenantId), eq(ventures.projectId, projectId)));
  if (rows.length === 0) return null;
  return (await summaries(scope, model, rows))[0] ?? null;
}

function reportView(row: VentureReportRow, refs: Map<string, VentureActorRef>): VentureReportView {
  return {
    version: row.version,
    fields: row.fields,
    contentHash: row.contentHash,
    author: refs.get(row.authorId) ?? null,
    createdAt: row.createdAt.toISOString(),
    deviations: deviationsOf(row.fields),
  };
}

/** The lead of the venture's project when the lead is a human (decides where `by` is `project_lead`). */
export async function humanLeadOf(scope: TenantScope, row: VentureRow): Promise<string | null> {
  if (!row.projectId) return null;
  const rows = await scope.tx
    .select({ leadId: projects.leadId, kind: actors.kind })
    .from(projects)
    .innerJoin(actors, and(eq(actors.tenantId, projects.tenantId), eq(actors.id, projects.leadId)))
    .where(and(eq(projects.tenantId, scope.tenantId), eq(projects.id, row.projectId)));
  const lead = rows[0];
  return lead?.kind === 'human' ? lead.leadId : null;
}

/**
 * Who decides on the current stage: a holder of `venture.decide`; where the
 * stage names the project lead and the lead is a human, only that human.
 */
export async function mayDecideOn(
  scope: TenantScope,
  model: StageModel,
  row: VentureRow,
  actor: EventActor,
): Promise<boolean> {
  if (actor.kind !== 'human') return false;
  if (!(await actorMay(scope, actor, 'venture.decide', [{ type: 'tenant' }])).allowed) return false;
  const stage = model.stages.find((entry) => entry.key === row.stageKey);
  if (stage?.approval?.by !== 'project_lead') return true;
  const lead = await humanLeadOf(scope, row);
  return lead === null || lead === actor.id;
}

export async function ventureDetail(
  scope: TenantScope,
  model: StageModel,
  row: VentureRow,
  actor: EventActor,
  documentTypesDir?: string,
): Promise<VentureDetailView> {
  const [summary] = await summaries(scope, model, [row]);
  const REPORT = 'market-report';
  const report = await latestReport(scope, row.id, REPORT);
  const submittedRow =
    row.submittedVersion !== null ? await reportVersion(scope, row.id, row.submittedVersion) : null;
  const shown = submittedRow?.typeCode === REPORT ? submittedRow : report;
  const index = model.stages.findIndex((stage) => stage.key === row.stageKey);
  const current = model.stages[index];
  const documentTypes = current?.documentTypes ?? [];
  const docs = current
    ? await stageDocuments(
        scope,
        row.id,
        current.key,
        documentTypes.filter((code) => code !== REPORT),
      )
    : [];
  const refs = await actorRefs(scope, [
    shown?.authorId ?? null,
    ...docs.map((doc) => doc.authorId),
  ]);
  const types = docs.length > 0 ? (await loadDocumentTypes(documentTypesDir)).types : [];
  const documents: VentureDocumentView[] = docs.map((doc) => ({
    typeCode: doc.typeCode,
    typeName: types.find((type) => type.code === doc.typeCode)?.name ?? {
      de: doc.typeCode,
      en: doc.typeCode,
    },
    version: doc.version,
    fields: doc.fields,
    body: doc.body,
    contentHash: doc.contentHash,
    author: refs.get(doc.authorId) ?? null,
    createdAt: doc.createdAt.toISOString(),
  }));
  const newest = await latestReport(scope, row.id);
  const state = stateOf(row);
  const finished = row.status === 'done';
  const mayDecide = await mayDecideOn(scope, model, row, actor);
  return {
    ...summary!,
    description: row.description,
    stages: model.stages.map((stage, position) => ({
      key: stage.key,
      name: stage.name,
      role: stage.role,
      active: stage.active,
      state:
        position < index || (position === index && finished)
          ? 'done'
          : position === index
            ? 'current'
            : 'open',
    })),
    report: shown ? reportView(shown, refs) : null,
    documents,
    documentTypes,
    submitted: state.submitted,
    changedSinceSubmitted:
      row.submittedVersion !== null && newest !== null && newest.version > row.submittedVersion,
    decisionOptions: decisionOptions(model, state),
    revisions: row.revisions,
    maxRevisions: current?.approval?.maxRevisions ?? 0,
    reason: row.reason,
    taskId: row.taskId,
    may: { decide: mayDecide },
    product: await productView(scope, row.id),
  };
}

type ProductRow = typeof products.$inferSelect;

function toProductView(row: ProductRow): ProductView {
  return {
    id: row.id,
    ventureId: row.ventureId,
    productKind: row.productKind,
    name: row.name,
    status: row.status,
    priceMinor: row.priceMinor,
    unitCostMinor: row.unitCostMinor,
    currency: row.currency,
    pricePer: row.pricePer,
    pricedAt: row.pricedAt.toISOString(),
    launchedAt: row.launchedAt?.toISOString() ?? null,
  };
}

/** The product of a venture, if its costing was approved (Task_24). */
export async function productView(
  scope: TenantScope,
  ventureId: string,
): Promise<ProductView | null> {
  const [row] = await scope.tx
    .select()
    .from(products)
    .where(and(eq(products.tenantId, scope.tenantId), eq(products.ventureId, ventureId)));
  return row ? toProductView(row) : null;
}

/** A product with the versions of the documents it rests on; null when unknown. */
export async function productDetail(
  scope: TenantScope,
  productId: string,
  documentTypesDir?: string,
): Promise<ProductDetailView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(productId)) return null;
  const [row] = await scope.tx
    .select()
    .from(products)
    .where(and(eq(products.tenantId, scope.tenantId), eq(products.id, productId)));
  if (!row) return null;
  const versions = [
    row.bomVersion,
    row.routingVersion,
    row.costingVersion,
    row.copyVersion,
    row.campaignVersion,
  ].filter((version): version is number => version !== null);
  const types = (await loadDocumentTypes(documentTypesDir)).types;
  const links: ProductDetailView['links'] = [];
  for (const version of versions) {
    const doc = await reportVersion(scope, row.ventureId, version);
    if (!doc) continue;
    links.push({
      typeCode: doc.typeCode,
      typeName: types.find((type) => type.code === doc.typeCode)?.name ?? {
        de: doc.typeCode,
        en: doc.typeCode,
      },
      version: doc.version,
      fields: doc.fields as Record<string, unknown>,
    });
  }
  return { product: toProductView(row), links };
}
