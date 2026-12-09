import type { AgentStateView, AgentStopView } from '@industryfour/core';

/**
 * State of an agent in the org chart (Task_12, design organigramm#normal): a
 * badge in place of "Aktiv" and, while it works or is stopped, a dot on the avatar.
 */
export interface AgentBadge {
  tone: '' | 'badge-info' | 'badge-warning';
  key: `agent.status.${'working' | 'waiting_approval' | 'stopped' | 'resting'}`;
  dot: 'dot-busy' | 'dot-paused' | null;
}

/**
 * An agent without an operating budget makes no model call (Task_11): until it
 * gets one, or something goes on, it shows like any position (design
 * organigramm#aufbau) and the org chart offers no runtime controls for it.
 */
export function agentInOperation(state: AgentStateView | undefined): boolean {
  return !!state && (state.budget || state.status !== 'resting');
}

export function agentBadge(state: AgentStateView | undefined): AgentBadge | null {
  if (!agentInOperation(state)) return null;
  switch (state?.status) {
    case 'working':
      return { tone: 'badge-info', key: 'agent.status.working', dot: 'dot-busy' };
    case 'waiting_approval':
      return { tone: 'badge-warning', key: 'agent.status.waiting_approval', dot: null };
    case 'stopped':
      return { tone: '', key: 'agent.status.stopped', dot: 'dot-paused' };
    case 'resting':
      return { tone: '', key: 'agent.status.resting', dot: null };
    default:
      return null;
  }
}

/** The emergency stop of the whole company, if active. */
export function tenantStop(stops: readonly AgentStopView[]): AgentStopView | undefined {
  return stops.find((stop) => stop.targetType === 'tenant');
}

/** The stop of exactly this agent (lifted by "Fortsetzen" in its details). */
export function ownStop(
  stops: readonly AgentStopView[],
  agentId: string,
): AgentStopView | undefined {
  return stops.find((stop) => stop.targetType === 'agent' && stop.targetId === agentId);
}
