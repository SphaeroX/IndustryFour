import { createHash, randomUUID } from 'node:crypto';
import { and, asc, eq, gte, sql } from 'drizzle-orm';
import {
  checkDocumentFields,
  applicableRequirements,
  bannedWordsIn,
  checkProperties,
  documentText,
  REGULATORY_DISCLAIMER,
  packageOf,
  sameUnit,
  secondsPerPiece,
  initialVentureState,
  marketFigures,
  s,
  StageTransitionError,
  ventureStep,
  VENTURE_DECISIONS,
  type JsonObject,
  type MarketConnector,
  type MarketReading,
  type ReportFigure,
  type DocumentFields,
  type Stage,
  type StageModel,
  type VentureEffect,
  type VentureEvent,
  type VentureProperty,
  type RegulatoryRequirement,
  billOfMaterialsRows,
  campaignEffectPermille,
  CAMPAIGN_NOTICE,
  simulationDay,
  unitCosts,
  type CostingBom,
  type CostingRouting,
  type CostRates,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
} from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import {
  billOfMaterials,
  documents,
  documentVersions,
  machines,
  marketCampaigns,
  marketOffers,
  marketProductKinds,
  products,
  stockItems,
  supplierPrices,
  ventureReports,
  ventures,
  ventureSettings,
} from '../../db/schema.ts';
import type { ToolContent } from '../../messages/actions/messages.ts';
import { payExpense } from '../../ledger/actions/ledger-actions.ts';
import { documentTypeOf, fileStageDocument } from '../../projects/actions/document-actions.ts';
import { ensureParticipant, insertProject } from '../../projects/actions/project-actions.ts';
import { contentHashOf } from '../../projects/document-repository.ts';
import { actorMay } from '../../projects/project-repository.ts';
import { insertTask } from '../../tasks/actions/task-creation.ts';
import { assigneePlace } from '../../tasks/actions/task-transitions.ts';
import { findTaskRow } from '../../tasks/task-repository.ts';
import { desc } from 'drizzle-orm';
import {
  deviationsOf,
  findVenture,
  findVentureSettings,
  latestReport,
  loadStageModel,
  mayDecideOn,
  PRODUCT_DEVELOPMENT,
  reportVersion,
  stageDocuments,
  stateOf,
  ventureOfTask,
  type VentureReportRow,
  type VentureRow,
} from '../venture-repository.ts';

/**
 * Ventures through the stages of product development (Task_22, concept 8.1).
 * The stage model (data) and its state machine (`ventureStep`) decide every
 * step; these actions only run the effects: open the task of a stage, keep
 * the report versions, start the project with room and charter. Deciding is
 * for humans; nothing starts a project without the decision.
 */

const SYSTEM = 'venture.post' as const;
const TEXT = 4_000;
const REPORT_TYPE = 'market-report';
/** Simulated days in which market research may propose `proposalsPerMonth` products. */
const PROPOSAL_WINDOW_DAYS = 30;
/** Default time frame of a new project charter. */
const CHARTER_DAYS = 90;

type ModelOptions = { stageModelsDir?: string; documentTypesDir?: string };

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

/** The stage a venture stands at. */
function stageOf(model: StageModel, venture: VentureRow): Stage | undefined {
  return model.stages.find((entry) => entry.key === venture.stageKey);
}

function transition(model: StageModel, venture: VentureRow, event: VentureEvent) {
  try {
    return ventureStep(model, stateOf(venture), event);
  } catch (error) {
    if (error instanceof StageTransitionError) throw new ActionDeniedError(error.reason);
    throw error;
  }
}

async function writeState(
  ctx: ActionContext,
  venture: VentureRow,
  next: ReturnType<typeof ventureStep>['state'],
  change: Partial<VentureRow> = {},
) {
  await ctx.scope.tx
    .update(ventures)
    .set({
      stageKey: next.stageKey,
      status: next.status,
      revisions: next.revisions,
      returns: next.returns,
      submittedVersion: next.submitted?.version ?? null,
      submittedHash: next.submitted?.contentHash ?? null,
      ...change,
      updatedAt: ctx.clock.now(),
    })
    .where(and(eq(ventures.tenantId, ctx.scope.tenantId), eq(ventures.id, venture.id)));
}

function taskText(
  model: StageModel,
  venture: VentureRow,
  effect: VentureEffect & { type: 'open_task' },
  reason: string | null,
) {
  const stage = model.stages.find((entry) => entry.key === effect.stageKey)!;
  const head = `Produktidee „${venture.title}“ (Produktart ${venture.productKind}): ${venture.description}`;
  const work =
    stage.kind === 'project'
      ? 'Mit der Annahme dieser Aufgabe übernimmst du die Projektleitung; Projekt, Projektraum und Projektauftrag entstehen dann von selbst.'
      : stage.documentTypes.includes(REPORT_TYPE)
        ? `Rufe die Marktdaten ab (market_data.read), schreibe den Marktbericht mit venture.write_report (ventureId ${venture.id}), lege ihn mit venture.submit_report zur Entscheidung vor und schließe danach diese Aufgabe ab.`
        : `Lies das Vorhaben mit venture.view (ventureId ${venture.id}): Dort stehen die freigegebenen Unterlagen und was du wählen kannst. Schreibe die Dokumente ${stage.documentTypes.join(', ')} je mit venture.write_document, lege sie zusammen mit venture.submit_report zur Entscheidung vor und schließe danach diese Aufgabe ab.`;
  const revision = effect.revision && reason ? ` Überarbeitung verlangt: ${reason}` : '';
  return {
    title: `${stage.name.de}: ${venture.title}`.slice(0, 200),
    description: `${head}\n\n${work}${revision}`.slice(0, TEXT),
  };
}

/** Runs the effects of a step that open tasks; returns the new current task. */
async function openTasks(
  ctx: ActionContext,
  model: StageModel,
  venture: VentureRow,
  effects: readonly VentureEffect[],
  options: { reason?: string | null; assigneeId?: string } = {},
): Promise<string | null> {
  let taskId: string | null = null;
  const settings = await findVentureSettings(ctx.scope);
  if (!settings) throw new ActionDeniedError('no_venture_setup');
  for (const effect of effects) {
    if (effect.type !== 'open_task') continue;
    const text = taskText(model, venture, effect, options.reason ?? null);
    taskId = await insertTask(ctx, {
      typeCode: effect.taskType,
      ...(venture.projectId ? { projectId: venture.projectId } : { goalId: settings.goalId }),
      title: text.title,
      description: text.description,
      ...(options.assigneeId ? { assigneeId: options.assigneeId } : {}),
    });
  }
  return taskId;
}

/** Only the assignee of the current task works on the stage, once accepted. */
async function requireStageWorker(ctx: ActionContext, venture: VentureRow) {
  const task = venture.taskId ? await findTaskRow(ctx.scope, venture.taskId) : null;
  if (!task || ctx.actor.kind === 'system' || task.assigneeId !== ctx.actor.id) {
    throw new ActionDeniedError('not_assignee');
  }
  if (!['accepted', 'in_progress', 'documented'].includes(task.state)) {
    throw new ActionDeniedError('task_not_accepted');
  }
}

async function ventureFor(ctx: ActionContext, ventureId: string, lock = true): Promise<VentureRow> {
  const venture = await findVenture(ctx.scope, ventureId, { lock });
  if (!venture) throw new InvalidInputError({ ventureId: 'not_found' });
  return venture;
}

async function stagePlace(scope: TenantScope, ventureId: string) {
  const venture = await findVenture(scope, ventureId);
  return venture?.taskId ? assigneePlace(scope, venture.taskId) : [{ type: 'tenant' as const }];
}

/** The reading of market research the figures come from, with its source. */
async function readingFor(
  ctx: ActionContext,
): Promise<{ reading: MarketReading; source: string } | null> {
  if (ctx.actor.kind === 'agent') {
    // The last call of the tool by this agent: the report links to exactly that step.
    const rows = await ctx.scope.tx.execute<{ run_id: string; seq: number; content: JsonObject }>(
      sql`select s.run_id, s.seq, s.content from agent_run_steps s
          join agent_runs r on r.tenant_id = s.tenant_id and r.id = s.run_id
          where s.tenant_id = ${ctx.scope.tenantId} and r.agent_id = ${ctx.actor.id}
            and s.kind = 'tool' and s.tool_name = 'market_data.read' and s.outcome = 'done'
          order by r.created_seq desc, s.seq desc limit 1`,
    );
    const step = rows.rows[0];
    if (!step) return null;
    const part = (step.content as { result?: { content?: string } }).result;
    const body = JSON.parse(part?.content ?? '{}') as { result?: MarketReading };
    return body.result ? { reading: body.result, source: `${step.run_id}:${step.seq}` } : null;
  }
  // A human writing the report: the system reads the market itself, at this time.
  const market = (await ctx.connector('market')) as MarketConnector<TenantScope> | null;
  const now = ctx.clock.now();
  const report = market ? await market.research(ctx.scope, now) : null;
  return report ? { reading: report, source: `reading:${now.toISOString()}` } : null;
}

/** Articles of the supplier catalogue with their lowest price, for the bill of materials. */
async function catalogArticles(scope: TenantScope) {
  const rows = await scope.tx
    .select({
      key: stockItems.key,
      name: stockItems.name,
      unit: stockItems.unit,
      priceMinor: sql<number>`min(${supplierPrices.priceMinor})::int`,
      currency: sql<string>`min(${supplierPrices.currency})`,
    })
    .from(stockItems)
    .innerJoin(
      supplierPrices,
      and(
        eq(supplierPrices.tenantId, stockItems.tenantId),
        eq(supplierPrices.itemId, stockItems.id),
      ),
    )
    .where(eq(stockItems.tenantId, scope.tenantId))
    .groupBy(stockItems.key, stockItems.name, stockItems.unit)
    .orderBy(asc(stockItems.key));
  return rows;
}

/** Machines of the factory with the time per piece their capacity gives. */
async function factoryMachines(scope: TenantScope) {
  const rows = await scope.tx
    .select({
      key: machines.key,
      name: machines.name,
      kind: machines.kind,
      capacityPerHour: machines.capacityPerHour,
    })
    .from(machines)
    .where(eq(machines.tenantId, scope.tenantId))
    .orderBy(asc(machines.position));
  return rows.map((row) => ({ ...row, secondsPerPiece: secondsPerPiece(row.capacityPerHour) }));
}

type Rows = Record<string, unknown>[];
const rowsOf = (value: unknown): Rows => (Array.isArray(value) ? (value as Rows) : []);

/**
 * What the system fills in or checks in a stage document before the type
 * checks it (Task_23), by document type: prices of articles from the
 * catalogue, times from the machines, properties from the options of the
 * scenario. A type with no rule is passed on as written. Returns the fields to
 * check and the errors of the rules.
 */
async function completeFields(
  scope: TenantScope,
  typeCode: string,
  fields: Record<string, unknown>,
  context: StageContext,
): Promise<{ fields: Record<string, unknown>; errors: Record<string, string> }> {
  const { properties } = context;
  const errors: Record<string, string> = {};
  const next: Record<string, unknown> = { ...fields };
  if (typeCode === 'bill-of-materials') {
    const articles = await catalogArticles(scope);
    next.items = rowsOf(fields.items).map((item, index) => {
      const at = `fields.items.${index}`;
      const article = articles.find((entry) => entry.key === item.article);
      if (!article) {
        errors[`${at}.article`] = 'not_in_catalog';
        return item;
      }
      const quantity = item.quantity as { unit?: unknown } | undefined;
      if (typeof quantity?.unit === 'string' && !sameUnit(quantity.unit, article.unit)) {
        errors[`${at}.quantity`] = 'not_selectable';
      }
      return {
        ...item,
        unitPrice: { amountMinor: article.priceMinor, currency: article.currency },
      };
    });
  }
  if (typeCode === 'routing') {
    const known = await factoryMachines(scope);
    next.steps = rowsOf(fields.steps).map((step, index) => {
      const at = `fields.steps.${index}`;
      if (typeof step.machine !== 'string' || step.machine.trim() === '') {
        errors[`${at}.machine`] = 'required';
        return step;
      }
      const machine = known.find((entry) => entry.key === step.machine);
      if (!machine) {
        errors[`${at}.machine`] = 'not_found';
        return step;
      }
      return { ...step, cycleTime: { value: machine.secondsPerPiece, unit: 's' } };
    });
  }
  if (typeCode === 'requirements-spec') {
    const chosen = rowsOf(fields.properties).map((row) => ({
      property: String(row.property ?? ''),
      value: String(row.value ?? ''),
    }));
    Object.assign(errors, checkProperties(properties, chosen));
  }
  if (typeCode === 'regulatory-notes') {
    // Hints, never a statement: only requirements of the catalogue that may
    // apply, all of them, with the source of the catalogue and the notice.
    const applicable = applicableRequirements(
      context.regulations,
      context.productKind,
      context.productProperties,
    );
    const named = new Set<string>();
    next.notes = rowsOf(fields.notes).map((row, index) => {
      const at = `fields.notes.${index}`;
      const entry = context.regulations.find((item) => item.key === row.requirement);
      if (!entry) {
        errors[`${at}.requirement`] = 'not_in_catalog';
        return row;
      }
      if (!applicable.some((item) => item.key === entry.key)) {
        errors[`${at}.requirement`] = 'not_applicable';
        return row;
      }
      named.add(entry.key);
      return { ...row, source: entry.source };
    });
    if (applicable.some((entry) => !named.has(entry.key))) errors['fields.notes'] = 'required';
    next.disclaimer = REGULATORY_DISCLAIMER.de;
    for (const [path, value] of textsOf(next, 'fields')) {
      if (path !== 'fields.disclaimer' && bannedWordsIn(value).length > 0) {
        errors[path] ??= 'banned_word';
      }
    }
  }
  if (typeCode === 'costing') {
    // The costs are the system's (Task_24); the agent proposes the price and gives reasons.
    const plan = await costingPlan(scope, context);
    if (!plan) {
      errors['fields.costs'] = 'not_found';
    } else {
      const money = (amountMinor: number) => ({ amountMinor, currency: plan.currency });
      next.lotSize = { value: plan.pricePer, unit: 'Stk' };
      next.costs = plan.rows.map((row) => ({
        item: row.item,
        kind: row.kind,
        amount: money(row.amountMinor),
      }));
      next.unitCost = money(plan.totalMinor);
      if (plan.targetMinor !== null) next.targetPrice = money(plan.targetMinor);
      else delete next.targetPrice;
      const price = fields.salesPrice as { amountMinor?: unknown; currency?: unknown } | undefined;
      if (typeof price?.amountMinor === 'number') {
        if (price.currency !== plan.currency) errors['fields.salesPrice'] = 'not_selectable';
        else if (price.amountMinor < plan.totalMinor) errors['fields.salesPrice'] = 'below_cost';
      }
    }
    if (typeof fields.notes !== 'string' || fields.notes.trim() === '') {
      errors['fields.notes'] = 'required';
    }
  }
  if (typeCode === 'product-copy') {
    // The copy names the approved price, never one of its own.
    const product = await productOfVenture(scope, context.venture.id);
    if (product) next.price = { amountMinor: product.priceMinor, currency: product.currency };
    else delete next.price;
  }
  if (typeCode === 'campaign-plan') {
    next.notice = CAMPAIGN_NOTICE.de;
    if (typeof fields.days === 'number' && (fields.days < 1 || fields.days > 365)) {
      errors['fields.days'] = 'invalid_format';
    }
    const budget = fields.budget as { currency?: unknown } | undefined;
    if (budget?.currency !== undefined && budget.currency !== (await companyCurrency(scope))) {
      errors['fields.budget'] = 'not_selectable';
    }
  }
  return { fields: next, errors };
}

/** Every text in the fields with its path (`fields.notes.0.relevance`). */
function textsOf(value: unknown, path: string): [string, string][] {
  if (typeof value === 'string') return [[path, value]];
  if (Array.isArray(value))
    return value.flatMap((item, index) => textsOf(item, `${path}.${index}`));
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, item]) => textsOf(item, `${path}.${key}`));
  }
  return [];
}

/** What the system knows when it completes a stage document. */
interface StageContext {
  venture: VentureRow;
  properties: readonly VentureProperty[];
  regulations: readonly RegulatoryRequirement[];
  productKind: string;
  /** The properties chosen in the newest requirements of the venture. */
  productProperties: Record<string, string>;
  /** Task_24: rates of the costing from the scenario. */
  costRates: CostRates;
}

async function stageContext(scope: TenantScope, venture: VentureRow): Promise<StageContext> {
  const settings = await findVentureSettings(scope);
  const spec = await latestReport(scope, venture.id, 'requirements-spec');
  const productProperties = Object.fromEntries(
    rowsOf(spec?.fields.properties).map((row) => [String(row.property), String(row.value)]),
  );
  return {
    venture,
    properties: settings?.properties ?? [],
    regulations: settings?.regulations ?? [],
    productKind: venture.productKind,
    productProperties,
    costRates: {
      overheadPermille: settings?.costing.overheadPermille ?? 0,
      machineRateMinor: settings?.costing.machineRateMinor ?? 0,
      machineRates: settings?.costing.machineRates ?? {},
    },
  };
}

const euros = (minor: number) =>
  (minor / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The currency of the company's market (the scenario's capital). */
async function companyCurrency(scope: TenantScope): Promise<string> {
  const rows = await scope.tx.execute<{ currency: string | null }>(
    sql`select model->>'currency' as currency from market_worlds where tenant_id = ${scope.tenantId}`,
  );
  return rows.rows[0]?.currency ?? 'EUR';
}

/** The target price of the venture: the upper price of the newest project charter. */
async function targetPrice(scope: TenantScope, venture: VentureRow): Promise<number | null> {
  if (!venture.projectId) return null;
  const [row] = await scope.tx
    .select({ fields: documentVersions.fields })
    .from(documents)
    .innerJoin(
      documentVersions,
      and(
        eq(documentVersions.tenantId, documents.tenantId),
        eq(documentVersions.documentId, documents.id),
        eq(documentVersions.version, documents.currentVersion),
      ),
    )
    .where(
      and(
        eq(documents.tenantId, scope.tenantId),
        eq(documents.projectId, venture.projectId),
        eq(documents.typeCode, 'project-charter'),
      ),
    )
    .orderBy(desc(documents.createdSeq))
    .limit(1);
  const high = (row?.fields as { priceHigh?: { amountMinor?: unknown } } | undefined)?.priceHigh;
  return typeof high?.amountMinor === 'number' ? high.amountMinor : null;
}

/**
 * The costs per price unit of the venture (Task_24): from the newest bill of
 * materials and routing (approved, since the venture passed the construction)
 * and the rates of the scenario; the target price from the project charter.
 */
async function costingPlan(scope: TenantScope, context: StageContext) {
  const { venture } = context;
  const bom = await latestReport(scope, venture.id, 'bill-of-materials');
  const routing = await latestReport(scope, venture.id, 'routing');
  const [kind] = await scope.tx
    .select({ pricePer: marketProductKinds.pricePer })
    .from(marketProductKinds)
    .where(
      and(
        eq(marketProductKinds.tenantId, scope.tenantId),
        eq(marketProductKinds.key, venture.productKind),
      ),
    );
  if (!bom || !routing || !kind) return null;
  const costs = unitCosts({
    pricePer: kind.pricePer,
    bom: bom.fields as unknown as CostingBom,
    routing: routing.fields as unknown as CostingRouting,
    rates: context.costRates,
  });
  return {
    ...costs,
    pricePer: kind.pricePer,
    currency: await companyCurrency(scope),
    targetMinor: await targetPrice(scope, venture),
    bomVersion: bom.version,
    routingVersion: routing.version,
  };
}

async function productOfVenture(scope: TenantScope, ventureId: string) {
  const [row] = await scope.tx
    .select()
    .from(products)
    .where(and(eq(products.tenantId, scope.tenantId), eq(products.ventureId, ventureId)));
  return row ?? null;
}

/** Keeps a new version of a stage document; a change after submitting voids the submission. */
async function keepDocument(
  ctx: ActionContext,
  model: StageModel,
  venture: VentureRow,
  type: { code: string } & Parameters<typeof documentText>[0],
  fields: DocumentFields,
): Promise<{ version: number; contentHash: string }> {
  const previous = await latestReport(ctx.scope, venture.id);
  const version = (previous?.version ?? 0) + 1;
  const contentHash = contentHashOf(type.code, fields);
  await ctx.scope.tx.insert(ventureReports).values({
    tenantId: ctx.scope.tenantId,
    ventureId: venture.id,
    version,
    stageKey: venture.stageKey,
    typeCode: type.code,
    fields: fields as unknown as JsonObject,
    body: documentText(type, fields, 'de'),
    contentHash,
    authorId: (ctx.actor as { id: string }).id,
    authorKind: ctx.actor.kind as 'human' | 'agent',
    createdAt: ctx.clock.now(),
  });
  if (venture.status === 'awaiting_decision') {
    await writeState(ctx, venture, transition(model, venture, { type: 'changed' }).state);
  }
  return { version, contentHash };
}

export function ventureActions(options: ModelOptions = {}) {
  const model = () => loadStageModel(PRODUCT_DEVELOPMENT, options.stageModelsDir);

  const setupAction = defineAction({
    name: 'venture.setup',
    description:
      'Takes the settings of ventures into the company: the goal their tasks serve and how ' +
      'many products market research may propose by itself in 30 days. System only.',
    input: s.object({
      goalId: s.uuid(),
      proposalsPerMonth: s.integer({ min: 0, max: 31 }),
      /** Task_23: property key → name and options, in the order of the scenario. */
      properties: s.optional(s.record({ maxLength: 20_000 })),
      /** Task_23: requirement key → title, source, condition (simulated catalogue). */
      regulations: s.optional(s.record({ maxLength: 50_000 })),
      /** Task_24: rates of the costing (overhead ‰, hourly rates of machines in cent). */
      costing: s.optional(s.record({ maxLength: 10_000 })),
      /** Task_24: the simulated agency paid the budget of a campaign. */
      agency: s.optional(s.string({ maxLength: 200 })),
    }),
    permission: SYSTEM,
    events: ['venture.set_up'],
    effect: 'write',
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      if (await findVentureSettings(ctx.scope)) throw new ActionDeniedError('already_set_up');
      const properties = propertiesOf(input.properties ?? {});
      await ctx.scope.tx.insert(ventureSettings).values({
        tenantId: ctx.scope.tenantId,
        goalId: input.goalId,
        proposalsPerMonth: input.proposalsPerMonth,
        properties,
        regulations: regulationsOf(input.regulations ?? {}),
        costing: costRatesOf(input.costing ?? {}),
        agency: input.agency?.trim() || 'Werbeagentur (simuliert)',
        createdAt: ctx.clock.now(),
      });
      await ctx.record({
        subject: { type: 'venture_settings', id: ctx.scope.tenantId },
        dataClass: 'internal',
        payload: { goalId: input.goalId, proposalsPerMonth: input.proposalsPerMonth },
      });
      return { ok: true };
    },
  });

  const ideaInput = s.object({
    title: s.string({ maxLength: 200, description: 'Short name of the product idea.' }),
    description: s.string({ maxLength: TEXT, description: 'What the product is and for whom.' }),
    productKind: s.string({
      maxLength: 60,
      description: 'Key of the product kind of the market the idea belongs to.',
    }),
  });

  async function startVenture(
    ctx: ActionContext,
    input: { title: string; description: string; productKind: string },
    origin: 'human' | 'agent',
  ) {
    if (ctx.actor.kind === 'system') throw new ActionDeniedError('system_only');
    if (!(await findVentureSettings(ctx.scope))) throw new ActionDeniedError('no_venture_setup');
    const [kind] = await ctx.scope.tx
      .select({ key: marketProductKinds.key })
      .from(marketProductKinds)
      .where(
        and(
          eq(marketProductKinds.tenantId, ctx.scope.tenantId),
          eq(marketProductKinds.key, input.productKind),
        ),
      );
    if (!kind) throw new InvalidInputError({ productKind: 'not_found' });
    const stageModel = await model();
    const id = randomUUID();
    const now = ctx.clock.now();
    const start = initialVentureState(stageModel);
    const values: typeof ventures.$inferInsert = {
      tenantId: ctx.scope.tenantId,
      id,
      modelCode: stageModel.code,
      title: input.title,
      description: input.description,
      productKind: input.productKind,
      origin,
      createdBy: ctx.actor.id,
      stageKey: start.stageKey,
      status: start.status,
      revisions: 0,
      returns: 0,
      submittedVersion: null,
      submittedHash: null,
      taskId: null,
      decidedBy: null,
      reason: null,
      projectId: null,
      createdAt: now,
      updatedAt: now,
    };
    const [row] = await ctx.scope.tx.insert(ventures).values(values).returning();
    if (!row) throw new Error('venture not written');
    await ctx.record({
      name: 'venture.created',
      subject: { type: 'venture', id },
      dataClass: 'internal',
      payload: {
        ventureId: id,
        productKind: input.productKind,
        origin,
        modelCode: stageModel.code,
      },
      details: { title: input.title, description: input.description },
    });
    const next = transition(stageModel, row, { type: 'created' });
    const taskId = await openTasks(ctx, stageModel, row, next.effects);
    await writeState(ctx, row, next.state, { taskId });
    return { ventureId: id, taskId };
  }

  const createAction = defineAction({
    name: 'venture.create',
    description:
      'Hands in a product idea: it becomes a venture through the stages of product ' +
      'development, starting with a market analysis by market research.',
    input: ideaInput,
    permission: 'venture.create',
    events: ['venture.created', 'task.created'],
    effect: 'write',
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      if (ctx.actor.kind !== 'human') throw new ActionDeniedError('humans_only');
      return startVenture(ctx, input, 'human');
    },
  });

  const proposeAction = defineAction({
    name: 'venture.propose',
    description:
      'Market research proposes a product by itself. The proposal runs through the same ' +
      'stages as an idea of management: market analysis, then a human decides. Limited to ' +
      'a few proposals in 30 days.',
    input: ideaInput,
    permission: 'venture.propose',
    events: ['venture.created', 'task.created'],
    effect: 'write',
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      const settings = await findVentureSettings(ctx.scope);
      if (!settings) throw new ActionDeniedError('no_venture_setup');
      const since = new Date(ctx.clock.now().getTime() - PROPOSAL_WINDOW_DAYS * 86_400_000);
      const [count] = await ctx.scope.tx
        .select({ n: sql<number>`count(*)::int` })
        .from(ventures)
        .where(
          and(
            eq(ventures.tenantId, ctx.scope.tenantId),
            eq(ventures.origin, 'agent'),
            gte(ventures.createdAt, since),
          ),
        );
      if ((count?.n ?? 0) >= settings.proposalsPerMonth) {
        throw new ActionDeniedError('proposal_limit');
      }
      return startVenture(ctx, input, ctx.actor.kind === 'agent' ? 'agent' : 'human');
    },
  });

  const viewAction = defineAction({
    name: 'venture.view',
    description:
      'Shows a venture: the idea, its product kind, the stage and its state, the reason of ' +
      'a requested revision and the newest version of the report with numbers that match ' +
      'none of the figures.',
    input: s.object({ ventureId: s.uuid() }),
    permission: 'task.work',
    events: ['venture.viewed'],
    effect: 'read',
    external: false,
    approval: 'none',
    locate: (scope, input) => stagePlace(scope, input.ventureId),
    async handler(ctx, input): Promise<ToolContent<Record<string, unknown>>> {
      const venture = await ventureFor(ctx, input.ventureId, false);
      const task = venture.taskId ? await findTaskRow(ctx.scope, venture.taskId) : null;
      const reader =
        ctx.actor.kind !== 'system' &&
        (venture.createdBy === ctx.actor.id ||
          task?.assigneeId === ctx.actor.id ||
          (await actorMay(ctx.scope, ctx.actor, 'venture.read', [{ type: 'tenant' }])).allowed);
      if (!reader) throw new ActionDeniedError('not_visible');
      const report = await latestReport(ctx.scope, venture.id, REPORT_TYPE);
      const stageModel = await model();
      const stage = stageOf(stageModel, venture);
      const types = (stage?.documentTypes ?? []).filter((code) => code !== REPORT_TYPE);
      const documents = stage ? await stageDocuments(ctx.scope, venture.id, stage.key, types) : [];
      // What the construction may choose from (Task_23): never made up by the model.
      const context = types.length > 0 ? await stageContext(ctx.scope, venture) : null;
      const choices = context
        ? {
            properties: context.properties,
            articles: await catalogArticles(ctx.scope),
            machines: await factoryMachines(ctx.scope),
            productProperties: context.productProperties,
            requirements: context.regulations,
          }
        : null;
      return {
        origin: 'internal',
        dataClass: 'internal',
        data: {
          ventureId: venture.id,
          title: venture.title,
          description: venture.description,
          productKind: venture.productKind,
          stage: venture.stageKey,
          status: venture.status,
          revisions: venture.revisions,
          reason: venture.reason,
          documentTypes: stage?.documentTypes ?? [],
          documents: documents.map((doc) => ({
            typeCode: doc.typeCode,
            version: doc.version,
            fields: doc.fields,
          })) as unknown as JsonObject[],
          ...(choices ? { choices: choices as unknown as JsonObject } : {}),
          report: report
            ? {
                version: report.version,
                fields: report.fields,
                deviations: deviationsOf(report.fields) as unknown as JsonObject[],
              }
            : null,
        },
      };
    },
  });

  const writeReportAction = defineAction({
    name: 'venture.write_report',
    description:
      'Writes the next version of the market report of a venture. Give the text of each ' +
      'section; the figures (demand, price level, trend, uncertainty) are taken by the ' +
      'system from your last call of market_data.read and linked to it, never typed in. ' +
      'Numbers in the text that match none of the figures are marked as deviations. Start ' +
      'with three to five key points and the recommendation.',
    input: s.object({
      ventureId: s.uuid(),
      keyPoints: s.string({ maxLength: TEXT, description: 'Three to five key points.' }),
      demand: s.string({ maxLength: TEXT }),
      priceLevel: s.string({ maxLength: TEXT }),
      trend: s.string({ maxLength: TEXT }),
      risks: s.string({ maxLength: TEXT }),
      recommendation: s.string({ oneOf: ['go', 'no_go'] as const }),
      recommendationText: s.string({ maxLength: TEXT }),
    }),
    permission: 'task.work',
    events: ['venture.report_written'],
    effect: 'write',
    external: false,
    approval: 'none',
    locate: (scope, input) => stagePlace(scope, input.ventureId),
    async handler(ctx, input) {
      const venture = await ventureFor(ctx, input.ventureId);
      const stageModel = await model();
      const stage = stageModel.stages.find((entry) => entry.key === venture.stageKey);
      const waiting = venture.status === 'awaiting_decision';
      if ((venture.status !== 'working' && !waiting) || stage?.kind !== 'document') {
        throw new ActionDeniedError('out_of_order');
      }
      if (!stage.documentTypes.includes(REPORT_TYPE)) {
        throw new ActionDeniedError('not_a_report_stage');
      }
      await requireStageWorker(ctx, venture);
      const found = await readingFor(ctx);
      if (!found) throw new ActionDeniedError('no_market_data');
      const figures = marketFigures(found.reading, venture.productKind, found.source);
      if (!figures) throw new ActionDeniedError('no_market_data');
      const type = await documentTypeOf(options.documentTypesDir, REPORT_TYPE);
      const fields = {
        product: venture.title,
        keyPoints: input.keyPoints,
        demand: input.demand,
        priceLevel: input.priceLevel,
        trend: input.trend,
        risks: input.risks,
        recommendation: input.recommendation,
        recommendationText: input.recommendationText,
        figures: figures as unknown as JsonObject[],
      };
      // A new version after submitting voids the submitted one: no decision on it holds.
      const { version, contentHash } = await keepDocument(ctx, stageModel, venture, type, fields);
      const deviations = deviationsOf(fields);
      await ctx.record({
        subject: { type: 'venture', id: venture.id },
        dataClass: 'internal',
        payload: {
          ventureId: venture.id,
          version,
          contentHash,
          deviations: deviations.length,
          source: found.source,
        },
      });
      return {
        version,
        contentHash,
        figures: figures as ReportFigure[],
        deviations,
      };
    },
  });

  const writeDocumentAction = defineAction({
    name: 'venture.write_document',
    description:
      'Writes the next version of a document the current stage of a venture hands over ' +
      '(requirements, bill of materials, routing ...): the type and its fields as the ' +
      'document type lays them out. The system fills in what must not be made up: prices ' +
      'of articles from the supplier catalogue, times per piece from the machines; ' +
      'articles, machines and properties must be ones venture.view lists. Not for the ' +
      'market report (venture.write_report).',
    input: s.object({
      ventureId: s.uuid(),
      documentType: s.string({ maxLength: 60, description: 'Code of the document type.' }),
      fields: s.record({ maxLength: 100_000, description: 'The fields of the document.' }),
    }),
    permission: 'task.work',
    // Task_24: a costing above the target price sends the venture back by itself.
    events: ['venture.document_written', 'venture.returned', 'task.created'],
    effect: 'write',
    external: false,
    approval: 'none',
    locate: (scope, input) => stagePlace(scope, input.ventureId),
    async handler(ctx, input) {
      const venture = await ventureFor(ctx, input.ventureId);
      const stageModel = await model();
      const stage = stageOf(stageModel, venture);
      if (
        !['working', 'awaiting_decision'].includes(venture.status) ||
        stage?.kind !== 'document'
      ) {
        throw new ActionDeniedError('out_of_order');
      }
      if (input.documentType === REPORT_TYPE || !stage.documentTypes.includes(input.documentType)) {
        throw new ActionDeniedError('not_a_stage_document');
      }
      await requireStageWorker(ctx, venture);
      const type = await documentTypeOf(options.documentTypesDir, input.documentType);
      const completed = await completeFields(
        ctx.scope,
        type.code,
        input.fields,
        await stageContext(ctx.scope, venture),
      );
      const checked = checkDocumentFields(type, completed.fields);
      const errors = { ...(checked.ok ? {} : checked.errors), ...completed.errors };
      if (!checked.ok || Object.keys(errors).length > 0) {
        throw new InvalidInputError(errors as Record<string, never>);
      }
      const fields = checked.value;
      const { version, contentHash } = await keepDocument(ctx, stageModel, venture, type, fields);
      await ctx.record({
        subject: { type: 'venture', id: venture.id },
        dataClass: 'internal',
        payload: { ventureId: venture.id, typeCode: type.code, version, contentHash },
      });
      const written = { version, contentHash, fields: fields as unknown as JsonObject };
      if (type.code === 'costing') {
        const returned = await returnIfAboveTarget(ctx, stageModel, venture.id, fields);
        if (returned) return { ...written, ...returned };
      }
      return written;
    },
  });

  const submitReportAction = defineAction({
    name: 'venture.submit_report',
    description:
      'Hands in the documents of the current stage of a venture (the market report, or all ' +
      'documents the stage hands over, in their newest versions) for the decision ' +
      '(approve, reject, ask for a revision or send back). The decision holds for exactly ' +
      'these versions.',
    input: s.object({ ventureId: s.uuid() }),
    permission: 'task.work',
    events: ['venture.report_submitted'],
    effect: 'write',
    external: false,
    approval: 'none',
    locate: (scope, input) => stagePlace(scope, input.ventureId),
    async handler(ctx, input) {
      const venture = await ventureFor(ctx, input.ventureId);
      await requireStageWorker(ctx, venture);
      const stageModel = await model();
      const stage = stageOf(stageModel, venture);
      const docs = await stageDocuments(
        ctx.scope,
        venture.id,
        venture.stageKey,
        stage?.documentTypes ?? [],
      );
      if (docs.length === 0) throw new ActionDeniedError('no_report');
      if (docs.length < (stage?.documentTypes.length ?? 0)) {
        throw new ActionDeniedError('documents_missing');
      }
      const handed = packageOf(docs, sha256);
      const next = transition(stageModel, venture, { type: 'submitted', ...handed });
      await writeState(ctx, venture, next.state);
      await ctx.record({
        subject: { type: 'venture', id: venture.id },
        dataClass: 'internal',
        payload: {
          ventureId: venture.id,
          version: handed.version,
          contentHash: handed.contentHash,
          documents: docs.map((doc) => `${doc.typeCode}:${doc.version}`),
        },
      });
      return { ventureId: venture.id, version: handed.version, status: next.state.status };
    },
  });

  const decideAction = defineAction({
    name: 'venture.decide',
    description:
      'Decides on the submitted documents of a venture: approve, reject (ends the venture), ' +
      'ask for a revision (limited rounds) or send it back to the earlier stage the stage ' +
      'names. Names the version and check value decided on.',
    input: s.object(
      {
        ventureId: s.uuid(),
        decision: s.string({ oneOf: VENTURE_DECISIONS }),
        version: s.integer({ min: 1 }),
        contentHash: s.string({ maxLength: 128 }),
        reason: s.optional(s.string({ maxLength: 2_000 })),
        leadId: s.optional(s.uuid()),
      },
      {
        rules(value) {
          return value.decision !== 'approve' && value.reason === undefined
            ? { reason: 'required' }
            : {};
        },
      },
    ),
    permission: 'venture.decide',
    events: [
      'venture.decided',
      'task.created',
      // Task_23: approved documents of a running project go into its room.
      'project.participant_added',
      'document.created',
      // Task_24: the approved costing prices the product, the approved marketing
      // pays the campaign and launches it.
      'product.priced',
      'product.launched',
      'ledger.entry_posted',
    ],
    effect: 'write',
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      if (ctx.actor.kind !== 'human') throw new ActionDeniedError('humans_only');
      const venture = await ventureFor(ctx, input.ventureId);
      const latest = await latestReport(ctx.scope, venture.id);
      // The decision holds for the frozen version only; any later change makes it void.
      const frozen =
        venture.status === 'awaiting_decision' &&
        venture.submittedVersion === input.version &&
        venture.submittedHash === input.contentHash &&
        latest?.version === input.version;
      const changedSince =
        (latest !== null && latest.version > input.version) ||
        (venture.status === 'awaiting_decision' && !frozen);
      if (changedSince) throw new ActionDeniedError('report_changed');
      const stageModel = await model();
      // Where the stage names the project lead, the lead (a human) decides.
      if (!(await mayDecideOn(ctx.scope, stageModel, venture, ctx.actor))) {
        throw new ActionDeniedError('not_project_lead');
      }
      const next = transition(stageModel, venture, { type: 'decided', decision: input.decision });
      const reason = input.decision === 'approve' ? null : (input.reason ?? null);
      if (input.decision === 'approve') {
        const stage = stageOf(stageModel, venture)!;
        const approved = await stageDocuments(
          ctx.scope,
          venture.id,
          venture.stageKey,
          stage.documentTypes,
          input.version,
        );
        // What the approved documents set in motion (Task_24), by their type.
        const costing = approved.find((doc) => doc.typeCode === 'costing');
        if (costing) await priceProduct(ctx, venture, costing);
        const plan = approved.find((doc) => doc.typeCode === 'campaign-plan');
        if (plan) await launchProduct(ctx, venture, approved);
        // Approved documents of a running project go into its room, approved.
        if (venture.projectId) await fileApproved(ctx, venture, approved);
      }
      const taskId = await openTasks(ctx, stageModel, venture, next.effects, {
        reason,
        ...(input.decision === 'approve' && input.leadId ? { assigneeId: input.leadId } : {}),
      });
      await writeState(ctx, venture, next.state, {
        decidedBy: ctx.actor.id,
        reason,
        ...(taskId ? { taskId } : {}),
      });
      await ctx.record({
        subject: { type: 'venture', id: venture.id },
        dataClass: 'internal',
        payload: {
          ventureId: venture.id,
          decision: input.decision,
          version: input.version,
          contentHash: input.contentHash,
          status: next.state.status,
        },
        ...(reason ? { details: { reason } } : {}),
      });
      return { ventureId: venture.id, status: next.state.status, taskId };
    },
  });

  const startProjectAction = defineAction({
    name: 'venture.start_project',
    description:
      'Starts the project of a venture once the lead accepted the task: project, room, the ' +
      'approved market report and a drafted project charter. System only.',
    input: s.object({ taskId: s.uuid() }),
    permission: SYSTEM,
    events: [
      'venture.project_started',
      'project.created',
      'project.participant_added',
      'document.created',
      'task.created',
    ],
    effect: 'write',
    external: false,
    approval: 'none',
    async handler(ctx, input) {
      const found = await ventureOfTask(ctx.scope, input.taskId);
      if (!found) throw new InvalidInputError({ taskId: 'not_found' });
      const venture = (await findVenture(ctx.scope, found.id, { lock: true }))!;
      const task = await findTaskRow(ctx.scope, input.taskId);
      if (!task?.assigneeId || task.state !== 'accepted')
        throw new ActionDeniedError('not_accepted');
      const stageModel = await model();
      const next = transition(stageModel, venture, { type: 'lead_accepted' });
      const settings = await findVentureSettings(ctx.scope);
      if (!settings) throw new ActionDeniedError('no_venture_setup');
      const leadId = task.assigneeId;
      const deciderId = venture.decidedBy ?? venture.createdBy;
      const report = await latestReport(ctx.scope, venture.id);
      const approved = venture.submittedVersion
        ? await reportVersion(ctx.scope, venture.id, venture.submittedVersion)
        : report;
      let projectId: string | null = null;
      for (const effect of next.effects) {
        if (effect.type !== 'start_project') continue;
        projectId = await insertProject(
          ctx,
          {
            name: venture.title,
            objective: venture.description.slice(0, 2_000),
            goalId: settings.goalId,
            leadId,
          },
          deciderId,
        );
        await ensureParticipant(ctx, projectId, deciderId);
        if (approved) {
          await ensureParticipant(ctx, projectId, approved.authorId);
          await fileStageDocument(ctx, {
            projectId,
            type: await documentTypeOf(options.documentTypesDir, REPORT_TYPE),
            title: `Marktbericht: ${venture.title}`.slice(0, 200),
            fields: approved.fields,
            author: { id: approved.authorId, kind: approved.authorKind },
            approved: true,
          });
        }
        if (effect.documentType) {
          await fileStageDocument(ctx, {
            projectId,
            type: await documentTypeOf(options.documentTypesDir, effect.documentType),
            title: `Projektauftrag: ${venture.title}`.slice(0, 200),
            fields: charterFields(venture, approved?.fields ?? null, ctx.clock.now()),
            author: { id: deciderId, kind: 'human' },
            approved: false,
          });
        }
      }
      const withProject = { ...venture, projectId };
      const taskId = await openTasks(ctx, stageModel, withProject, next.effects);
      await writeState(ctx, venture, next.state, {
        projectId,
        taskId: taskId ?? venture.taskId,
      });
      await ctx.record({
        subject: { type: 'venture', id: venture.id },
        dataClass: 'internal',
        payload: { ventureId: venture.id, projectId, leadId, status: next.state.status },
      });
      return { ventureId: venture.id, projectId };
    },
  });

  /**
   * Task_24: a costing whose target price lies below the costs sends the venture
   * back to the construction by itself, with the reason, while returns are
   * left; then the decider sees it (and may reject or return it).
   */
  async function returnIfAboveTarget(
    ctx: ActionContext,
    stageModel: StageModel,
    ventureId: string,
    fields: DocumentFields,
  ) {
    const target = (fields.targetPrice as { amountMinor?: number } | undefined)?.amountMinor;
    const cost = (fields.unitCost as { amountMinor?: number } | undefined)?.amountMinor;
    const per = (fields.lotSize as { value?: number } | undefined)?.value ?? 1;
    if (target === undefined || cost === undefined || target >= cost) return null;
    const venture = (await findVenture(ctx.scope, ventureId, { lock: true }))!;
    let next: ReturnType<typeof ventureStep>;
    try {
      next = ventureStep(stageModel, stateOf(venture), { type: 'returned' });
    } catch (error) {
      if (error instanceof StageTransitionError) return { belowTarget: true };
      throw error;
    }
    const reason =
      `Zielpreis ${euros(target)} liegt unter den Stückkosten ${euros(cost)} ` +
      `je ${per.toLocaleString('de-DE')} Stück: Die Konstruktion muss günstiger werden ` +
      'oder die Geschäftsführung den Zielpreis anheben.';
    const taskId = await openTasks(ctx, stageModel, venture, next.effects, { reason });
    await writeState(ctx, venture, next.state, { reason, ...(taskId ? { taskId } : {}) });
    await ctx.record({
      name: 'venture.returned',
      subject: { type: 'venture', id: venture.id },
      dataClass: 'internal',
      payload: {
        ventureId: venture.id,
        from: venture.stageKey,
        to: next.state.stageKey,
        targetMinor: target,
        costMinor: cost,
        returns: next.state.returns,
      },
      details: { reason },
    });
    return { returned: true, reason, stageKey: next.state.stageKey };
  }

  /** Task_24: the approved costing gives the product its price (not sellable yet). */
  async function priceProduct(ctx: ActionContext, venture: VentureRow, costing: VentureReportRow) {
    const fields = costing.fields as {
      product?: string;
      salesPrice?: { amountMinor: number; currency: string };
      unitCost?: { amountMinor: number };
      lotSize?: { value: number };
    };
    const bom = await latestReport(ctx.scope, venture.id, 'bill-of-materials');
    const routing = await latestReport(ctx.scope, venture.id, 'routing');
    if (!fields.salesPrice || !fields.unitCost || !bom || !routing) {
      throw new ActionDeniedError('documents_missing');
    }
    const now = ctx.clock.now();
    const values = {
      productKind: venture.productKind,
      name: (fields.product ?? venture.title).slice(0, 200),
      status: 'priced' as const,
      bomVersion: bom.version,
      routingVersion: routing.version,
      costingVersion: costing.version,
      copyVersion: null,
      campaignVersion: null,
      unitCostMinor: fields.unitCost.amountMinor,
      priceMinor: fields.salesPrice.amountMinor,
      currency: fields.salesPrice.currency,
      pricePer: fields.lotSize?.value ?? 1,
      pricedBy: (ctx.actor as { id: string }).id,
      pricedAt: now,
      launchedAt: null,
    };
    const existing = await productOfVenture(ctx.scope, venture.id);
    const id = existing?.id ?? randomUUID();
    if (existing) {
      await ctx.scope.tx
        .update(products)
        .set(values)
        .where(and(eq(products.tenantId, ctx.scope.tenantId), eq(products.id, id)));
    } else {
      await ctx.scope.tx
        .insert(products)
        .values({ ...values, id, tenantId: ctx.scope.tenantId, ventureId: venture.id });
    }
    await ctx.record({
      name: 'product.priced',
      subject: { type: 'product', id },
      dataClass: 'internal',
      payload: {
        productId: id,
        ventureId: venture.id,
        productKind: venture.productKind,
        priceMinor: values.priceMinor,
        unitCostMinor: values.unitCostMinor,
        pricePer: values.pricePer,
        costingVersion: costing.version,
      },
    });
  }

  /**
   * Task_24: the approved marketing makes the product sellable. The approval of
   * this version of the campaign plan is the approval of its budget (user,
   * 18.12.2026): the system pays the simulated agency and books advertising;
   * the campaign raises awareness by the market model; the price becomes the
   * offer, the bill of materials the factory's, and the product kind launched.
   */
  async function launchProduct(
    ctx: ActionContext,
    venture: VentureRow,
    docs: readonly VentureReportRow[],
  ) {
    const product = await productOfVenture(ctx.scope, venture.id);
    if (!product) throw new ActionDeniedError('not_priced');
    const plan = docs.find((doc) => doc.typeCode === 'campaign-plan')!;
    const copy = docs.find((doc) => doc.typeCode === 'product-copy');
    const settings = await findVentureSettings(ctx.scope);
    const planFields = plan.fields as {
      budget: { amountMinor: number; currency: string };
      days: number;
    };
    const budget = planFields.budget.amountMinor;
    const paid = await payExpense(ctx, {
      kind: 'advertising',
      amountMinor: budget,
      counterparty: settings?.agency ?? 'Werbeagentur (simuliert)',
      purpose: `Werbekampagne ${product.name}`.slice(0, 200),
      key: `campaign:${venture.id}:${plan.version}`,
    });
    if (paid.status === 'rejected') throw new ActionDeniedError('insufficient_funds');
    const world = await ctx.scope.tx.execute<{
      start_at: string;
      time_zone: string;
      per_thousand: string | null;
    }>(
      sql`select model->>'startAt' as start_at, model->>'timeZone' as time_zone,
                 model->'knobs'->>'campaignEffectPermillePerThousand' as per_thousand
          from market_worlds where tenant_id = ${ctx.scope.tenantId}`,
    );
    const row = world.rows[0];
    const now = ctx.clock.now();
    const day = row ? Math.max(0, simulationDay(new Date(row.start_at), now, row.time_zone)) : 0;
    const effect = campaignEffectPermille(budget, Number(row?.per_thousand ?? 0));
    await ctx.scope.tx.insert(marketCampaigns).values({
      id: randomUUID(),
      tenantId: ctx.scope.tenantId,
      productKind: venture.productKind,
      ventureId: venture.id,
      startDay: day,
      days: planFields.days,
      effectPermille: effect,
      budgetMinor: budget,
      currency: planFields.budget.currency,
      createdAt: now,
    });
    await ctx.scope.tx
      .update(marketProductKinds)
      .set({ launched: true })
      .where(
        and(
          eq(marketProductKinds.tenantId, ctx.scope.tenantId),
          eq(marketProductKinds.key, venture.productKind),
        ),
      );
    const deciderId = (ctx.actor as { id: string }).id;
    await ctx.scope.tx
      .insert(marketOffers)
      .values({
        tenantId: ctx.scope.tenantId,
        productKind: venture.productKind,
        priceMinor: product.priceMinor,
        currency: product.currency,
        setBy: deciderId,
        setAt: now,
      })
      .onConflictDoUpdate({
        target: [marketOffers.tenantId, marketOffers.productKind],
        set: { priceMinor: product.priceMinor, setBy: deciderId, setAt: now },
      });
    const bom = await reportVersion(ctx.scope, venture.id, product.bomVersion);
    for (const line of billOfMaterialsRows(
      (bom?.fields ?? { items: [] }) as unknown as Parameters<typeof billOfMaterialsRows>[0],
    )) {
      await ctx.scope.tx
        .insert(billOfMaterials)
        .values({
          tenantId: ctx.scope.tenantId,
          productKind: venture.productKind,
          itemKey: line.item,
          quantity: line.quantity,
          per: line.per,
        })
        .onConflictDoNothing();
    }
    await ctx.scope.tx
      .update(products)
      .set({
        status: 'launched',
        copyVersion: copy?.version ?? null,
        campaignVersion: plan.version,
        launchedAt: now,
      })
      .where(and(eq(products.tenantId, ctx.scope.tenantId), eq(products.id, product.id)));
    await ctx.record({
      name: 'product.launched',
      subject: { type: 'product', id: product.id },
      dataClass: 'internal',
      payload: {
        productId: product.id,
        ventureId: venture.id,
        productKind: venture.productKind,
        priceMinor: product.priceMinor,
        budgetMinor: budget,
        effectPermille: effect,
        startDay: day,
        days: planFields.days,
        entryId: paid.entryId,
      },
    });
  }

  /** Files approved stage documents into the room of the venture's project. */
  async function fileApproved(
    ctx: ActionContext,
    venture: VentureRow,
    docs: readonly VentureReportRow[],
  ) {
    for (const doc of docs) {
      const type = await documentTypeOf(options.documentTypesDir, doc.typeCode);
      await ensureParticipant(ctx, venture.projectId!, doc.authorId);
      await fileStageDocument(ctx, {
        projectId: venture.projectId!,
        type,
        title: `${type.name.de}: ${venture.title}`.slice(0, 200),
        fields: doc.fields,
        author: { id: doc.authorId, kind: doc.authorKind },
        approved: true,
      });
    }
  }

  return [
    setupAction,
    createAction,
    proposeAction,
    viewAction,
    writeReportAction,
    writeDocumentAction,
    submitReportAction,
    decideAction,
    startProjectAction,
  ] as ActionDefinition[];
}

/** The simulated catalogue of the setup (key → entry) as kept in the settings. */
function regulationsOf(raw: Record<string, unknown>): RegulatoryRequirement[] {
  return Object.entries(raw).map(([key, value]) => {
    const entry = (value ?? {}) as Partial<RegulatoryRequirement>;
    if (typeof entry.title !== 'string' || typeof entry.source !== 'string') {
      throw new InvalidInputError({ regulations: 'invalid_format' } as unknown as Record<
        string,
        never
      >);
    }
    return {
      key,
      title: entry.title,
      source: entry.source,
      ...(entry.when ? { when: entry.when } : {}),
      ...(entry.productKinds ? { productKinds: entry.productKinds } : {}),
    };
  });
}

/** Rates of the costing of the setup (Task_24), checked by the scenario parser. */
function costRatesOf(raw: Record<string, unknown>): Partial<CostRates> {
  const whole = (value: unknown) =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0;
  const rates = (raw.machineRates ?? {}) as Record<string, unknown>;
  if (
    (raw.overheadPermille !== undefined && !whole(raw.overheadPermille)) ||
    (raw.machineRateMinor !== undefined && !whole(raw.machineRateMinor)) ||
    typeof rates !== 'object' ||
    !Object.values(rates).every(whole)
  ) {
    throw new InvalidInputError({ costing: 'invalid_format' } as unknown as Record<string, never>);
  }
  return {
    overheadPermille: (raw.overheadPermille as number | undefined) ?? 0,
    machineRateMinor: (raw.machineRateMinor as number | undefined) ?? 0,
    machineRates: rates as Record<string, number>,
  };
}

/** Properties of the setup (key → name and options) as kept in the settings. */
function propertiesOf(raw: Record<string, unknown>): VentureProperty[] {
  const errors: Record<string, string> = {};
  const properties = Object.entries(raw).map(([key, value]) => {
    const entry = (value ?? {}) as { name?: unknown; options?: unknown };
    const options = Array.isArray(entry.options)
      ? (entry.options as Record<string, unknown>[])
      : [];
    if (typeof entry.name !== 'string' || options.length === 0) {
      errors.properties = 'invalid_format';
    }
    return {
      key,
      name: String(entry.name ?? key),
      options: options.map((option) => ({
        key: String(option.key ?? ''),
        name: String(option.name ?? option.key ?? ''),
      })),
    };
  });
  if (Object.keys(errors).length > 0) throw new InvalidInputError(errors as Record<string, never>);
  return properties;
}

/**
 * The drafted charter: what the next stage needs (product, target market, the
 * target price range from the report's price level and its uncertainty, scope
 * and date); the lead refines it as a new version.
 */
function charterFields(
  venture: VentureRow,
  report: Record<string, unknown> | null,
  now: Date,
): Record<string, unknown> {
  const figures = (Array.isArray(report?.figures) ? report.figures : []) as ReportFigure[];
  const price = figures.find((figure) => figure.metric === 'price_level');
  const spread = figures.find((figure) => figure.metric === 'uncertainty');
  const due = new Date(now.getTime() + CHARTER_DAYS * 86_400_000).toISOString().slice(0, 10);
  const fields: Record<string, unknown> = {
    objective: venture.description,
    product: venture.title,
    targetMarket: venture.productKind,
    scope:
      typeof report?.keyPoints === 'string'
        ? report.keyPoints
        : 'Umfang aus dem freigegebenen Marktbericht.',
    dueOn: due,
  };
  if (price) {
    const share = (spread?.value ?? 0) / 1000;
    fields.priceLow = { amountMinor: Math.round(price.value * (1 - share)), currency: 'EUR' };
    fields.priceHigh = { amountMinor: Math.round(price.value * (1 + share)), currency: 'EUR' };
  }
  return fields;
}
