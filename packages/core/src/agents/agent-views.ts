import type { AgentStatus, RunEndReason } from './agent-runtime.ts';
import type { HelperEndReason } from './helpers.ts';

/** A time-limited helper (Task_15): who created it, for which task, until when. */
export interface HelperView {
  creatorId: string;
  taskId: string;
  expiresAt: string;
  endedAt: string | null;
  endReason: HelperEndReason | null;
}

/** Status and current task of an agent in the org chart (Task_12). */
export interface AgentStateView {
  status: AgentStatus;
  taskId: string | null;
  taskTitle: string | null;
  /** Has an operating budget (Task_11); without one an agent makes no model call. */
  budget: boolean;
}

/** An active emergency stop. */
export interface AgentStopView {
  stopId: string;
  targetType: 'agent' | 'org_unit' | 'tenant';
  targetId: string | null;
  stoppedBy: string;
  stoppedAt: string;
}

/** The agent part of the org chart: states, stops and what the viewer may do. */
export interface OrgChartAgentsView {
  states: Record<string, AgentStateView>;
  stops: AgentStopView[];
  permissions: { stop: boolean; resume: boolean; configure: boolean };
  /** Task_15: helpers by their actor id (active and ended). */
  helpers: Record<string, HelperView>;
}

export interface AgentRunView {
  runId: string;
  taskId: string | null;
  state: 'running' | 'ended';
  endReason: RunEndReason | null;
  endDetail: string | null;
  steps: number;
  tainted: boolean;
  startedAt: string;
  endedAt: string | null;
}

/** Definition, state and latest runs of an agent (Task_12). */
export interface AgentDetailView {
  agentId: string;
  mission: string;
  tools: string[];
  maxSteps: number;
  scheduleMinutes: number | null;
  /** Task_15: helpers it may have at the same time. */
  maxHelpers: number;
  /** Task_15: set when this agent is a time-limited helper. */
  helper: HelperView | null;
  coreMemory: string;
  state: AgentStateView;
  runs: AgentRunView[];
  /** Tools a human may choose for an agent. */
  selectableTools: string[];
  permissions: { configure: boolean };
}
