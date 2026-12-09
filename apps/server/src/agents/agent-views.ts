import { and, eq, isNull } from 'drizzle-orm';
import {
  SELECTABLE_AGENT_TOOLS,
  type AgentDetailView,
  type OrgChartAgentsView,
} from '@industryfour/core';
import { findActor } from '../actors/actor-repository.ts';
import type { TenantScope } from '../db/database.ts';
import { agentStops } from '../db/schema.ts';
import { agentStates, findProfile, listRunsOf } from './agent-repository.ts';
import { findHelper, helperView, listHelpers } from './helper-repository.ts';

/** Views of the agent runtime for the UI (Task_12). */

type Allowed = (action: string) => Promise<boolean>;

export async function orgChartAgentsView(
  scope: TenantScope,
  allowed: Allowed,
): Promise<OrgChartAgentsView> {
  const states = await agentStates(scope);
  const stops = await scope.tx
    .select()
    .from(agentStops)
    .where(and(eq(agentStops.tenantId, scope.tenantId), isNull(agentStops.resumedAt)));
  const helpers = await listHelpers(scope);
  return {
    states: Object.fromEntries(states),
    helpers: Object.fromEntries(helpers.map((row) => [row.helperId, helperView(row)])),
    stops: stops.map((stop) => ({
      stopId: stop.id,
      targetType: stop.targetType,
      targetId: stop.targetId,
      stoppedBy: stop.stoppedBy,
      stoppedAt: stop.stoppedAt.toISOString(),
    })),
    permissions: {
      stop: await allowed('agent.stop'),
      resume: await allowed('agent.resume'),
      configure: await allowed('agent.configure'),
    },
  };
}

export async function agentDetailView(
  scope: TenantScope,
  agentId: string,
  allowed: Allowed,
): Promise<AgentDetailView | null> {
  const agent = await findActor(scope, agentId);
  if (!agent || agent.kind !== 'agent') return null;
  const profile = await findProfile(scope, agentId);
  const states = await agentStates(scope);
  const runs = await listRunsOf(scope, agentId);
  return {
    agentId,
    mission: profile.mission,
    tools: profile.tools,
    maxSteps: profile.maxSteps,
    scheduleMinutes: profile.scheduleMinutes,
    maxHelpers: profile.maxHelpers,
    helper: await findHelper(scope, agentId).then((row) => (row ? helperView(row) : null)),
    coreMemory: profile.coreMemory,
    state: states.get(agentId) ?? {
      status: 'resting',
      taskId: null,
      taskTitle: null,
      budget: false,
    },
    runs: runs.map((run) => ({
      runId: run.id,
      taskId: run.taskId,
      state: run.state,
      endReason: run.endReason,
      endDetail: run.endDetail,
      steps: run.stepsUsed,
      tainted: run.tainted,
      startedAt: run.startedAt.toISOString(),
      endedAt: run.endedAt?.toISOString() ?? null,
    })),
    selectableTools: [...SELECTABLE_AGENT_TOOLS],
    permissions: { configure: await allowed('agent.configure') },
  };
}
