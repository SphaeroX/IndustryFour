import type { ReportDeviation } from './market-report.ts';
import type { StageText, VentureDecision, VentureStatus } from './stage-model.ts';

/**
 * Views of ventures (Task_22): where a venture stands (stage n of m), who is on
 * turn and what comes next, the report with its figures and marked deviations,
 * and what the decider may choose.
 */

export type VentureNextStep =
  'write_report' | 'decide' | 'accept_lead' | 'paused' | 'rejected' | 'done';

export function nextStepOf(status: VentureStatus): VentureNextStep {
  switch (status) {
    case 'working':
      return 'write_report';
    case 'awaiting_decision':
      return 'decide';
    case 'awaiting_lead':
      return 'accept_lead';
    default:
      return status;
  }
}

export interface VentureActorRef {
  id: string;
  name: string;
  kind: 'human' | 'agent';
}

export interface VentureSummaryView {
  id: string;
  title: string;
  productKind: string;
  productName: string;
  origin: 'human' | 'agent';
  createdBy: VentureActorRef | null;
  createdAt: string;
  stageKey: string;
  stageName: StageText;
  stageRole: StageText;
  status: VentureStatus;
  /** Stage n of m. */
  position: number;
  total: number;
  /** Finished share of the stages (‰), for the meter. */
  permille: number;
  /** Who is on turn: the assignee of the current task, or the decider. */
  onTurn: VentureActorRef | null;
  nextStep: VentureNextStep;
  projectId: string | null;
}

export interface VentureStageView {
  key: string;
  name: StageText;
  role: StageText;
  active: boolean;
  state: 'done' | 'current' | 'open';
}

export interface VentureReportView {
  version: number;
  fields: Record<string, unknown>;
  contentHash: string;
  author: VentureActorRef | null;
  createdAt: string;
  /** Numbers in the text that match none of the figures (marked, not removed). */
  deviations: ReportDeviation[];
}

/** A document a stage hands over (Task_23): the newest version of its type in the stage. */
export interface VentureDocumentView {
  typeCode: string;
  typeName: StageText;
  version: number;
  fields: Record<string, unknown>;
  /** The fields as text (German), as the type lays them out. */
  body: string;
  contentHash: string;
  author: VentureActorRef | null;
  createdAt: string;
}

export interface VentureDetailView extends VentureSummaryView {
  description: string;
  stages: VentureStageView[];
  /** The market report: the submitted version, else the newest. */
  report: VentureReportView | null;
  /** The documents of the current stage other than the market report (Task_23). */
  documents: VentureDocumentView[];
  /** The documents the current stage hands over, in order. */
  documentTypes: string[];
  /** The version handed in for the decision, frozen with its check value. */
  submitted: { version: number; contentHash: string } | null;
  /** True when a newer version than the submitted one exists: a decision is void. */
  changedSinceSubmitted: boolean;
  decisionOptions: VentureDecision[];
  revisions: number;
  maxRevisions: number;
  /** The reason of a rejection or of the last request for a revision. */
  reason: string | null;
  taskId: string | null;
  may: { decide: boolean };
  /** The product of the venture once its costing is approved (Task_24). */
  product: ProductView | null;
}

/** A product: priced by the approved costing, launched by the approved marketing (Task_24). */
export interface ProductView {
  id: string;
  ventureId: string;
  productKind: string;
  name: string;
  status: 'priced' | 'launched';
  /** Per `pricePer` pieces, in minor units. */
  priceMinor: number;
  unitCostMinor: number;
  currency: string;
  pricePer: number;
  pricedAt: string;
  launchedAt: string | null;
}

/** A product with the document versions it rests on (Task_24). */
export interface ProductDetailView {
  product: ProductView;
  links: {
    typeCode: string;
    typeName: StageText;
    version: number;
    fields: Record<string, unknown>;
  }[];
}

export interface VenturesPageView {
  modelName: StageText;
  ventures: VentureSummaryView[];
  productKinds: { key: string; name: string }[];
  may: { create: boolean };
}
