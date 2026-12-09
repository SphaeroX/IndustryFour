import type { ActorKind } from '../actors/org-chart.ts';
import type { ModelConnectorKind } from '../models/model-call.ts';
import type { CostCurrency, CostFlag, PriceSource } from './costs.ts';

/** State of one budget in one period (amounts in micro units). */
export interface BudgetStateView {
  budgetId: string;
  limitMicros: number;
  spentMicros: number;
  reservedMicros: number;
  currency: CostCurrency;
  /** Whole percent of the limit spent, rounded down. */
  percent: number;
  /** 80 % reached in this period. */
  warning: boolean;
  /** Calls are refused in this period. */
  exhausted: boolean;
}

/** Sums of bookings by flag; unknown calls have no amount. */
export interface CostTotalsView {
  measuredMicros: number;
  estimatedMicros: number;
  unknownCalls: number;
  calls: number;
}

export interface ActorCostView extends CostTotalsView {
  actorId: string;
  displayName: string;
  kind: ActorKind;
  budget: BudgetStateView | null;
}

/**
 * Task_14: a part of the system that calls models on its own (the decision AI).
 * It is no actor of the org chart; its calls count against the company cap.
 */
export interface SystemCostView extends CostTotalsView {
  role: 'decision_ai';
}

export interface TaskCostView extends CostTotalsView {
  taskId: string;
  title: string | null;
}

export interface CostCallView {
  callId: string;
  bookedAt: string;
  actorId: string | null;
  actorName: string | null;
  taskId: string | null;
  connector: ModelConnectorKind;
  model: string;
  flag: CostFlag;
  amountMicros: number | null;
  inputTokens: number | null;
  outputTokens: number | null;
  priceSource: PriceSource;
}

/** Task_16: model costs of a project in the period. */
export interface ProjectCostView extends CostTotalsView {
  projectId: string;
  name: string;
}

/** `GET /api/costs`: model costs and budgets of one period. */
export interface CostOverviewView {
  period: string;
  /** Periods with bookings or budgets, newest first (always contains the current one). */
  periods: string[];
  timeZone: string;
  currency: CostCurrency;
  company: BudgetStateView | null;
  totals: CostTotalsView;
  actors: ActorCostView[];
  /** Lines of the system (Task_14), only company-wide and only with calls. */
  systems: SystemCostView[];
  tasks: TaskCostView[];
  /** Task_16: calls booked on a project (from its tasks), only with calls. */
  projects: ProjectCostView[];
  recent: CostCallView[];
  permissions: { setBudget: boolean; setPrice: boolean };
}

/** One line of the price list: an entry of the company or a start value. */
export interface ModelPriceView {
  id: string | null;
  source: Exclude<PriceSource, 'none'>;
  connector: ModelConnectorKind;
  model: string;
  validFrom: string | null;
  currency: CostCurrency;
  inputMicrosPerMTok: number;
  outputMicrosPerMTok: number;
  cacheWrite5mMicrosPerMTok: number;
  cacheWrite1hMicrosPerMTok: number;
  cacheReadMicrosPerMTok: number;
  checkedOn: string;
  note: string | null;
  /** The price that applies to a call now. */
  active: boolean;
}

/** `GET /api/model-prices`. */
export interface ModelPricesView {
  prices: ModelPriceView[];
  permissions: { setPrice: boolean };
}
