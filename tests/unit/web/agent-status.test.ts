import { describe, expect, it } from 'vitest';
import type { AgentStateView, AgentStopView } from '@industryfour/core';
import {
  agentBadge,
  agentInOperation,
  ownStop,
  tenantStop,
} from '../../../apps/web/src/lib/agent-status.ts';

// Task_12: how the org chart shows the state of an agent and which stop a
// button lifts (docs/design.md, additions from Task_12).

const state = (status: AgentStateView['status'], budget = true): AgentStateView => ({
  status,
  taskId: null,
  taskTitle: null,
  budget,
});

const stop = (targetType: AgentStopView['targetType'], targetId: string | null): AgentStopView => ({
  stopId: `${targetType}-${targetId ?? 'all'}`,
  targetType,
  targetId,
  stoppedBy: 'h1',
  stoppedAt: '2026-12-09T09:50:00.000Z',
});

describe('badge of an agent', () => {
  it('shows working, waiting, stopped and resting like the design', () => {
    expect(agentBadge(state('working'))).toEqual({
      tone: 'badge-info',
      key: 'agent.status.working',
      dot: 'dot-busy',
    });
    expect(agentBadge(state('waiting_approval'))).toEqual({
      tone: 'badge-warning',
      key: 'agent.status.waiting_approval',
      dot: null,
    });
    expect(agentBadge(state('stopped'))).toEqual({
      tone: '',
      key: 'agent.status.stopped',
      dot: 'dot-paused',
    });
    expect(agentBadge(state('resting'))).toEqual({
      tone: '',
      key: 'agent.status.resting',
      dot: null,
    });
  });

  it('an agent that cannot work (no budget, nothing going on) keeps the plain card', () => {
    expect(agentBadge(state('resting', false))).toBeNull();
    expect(agentBadge(undefined)).toBeNull();
    expect(agentBadge(state('stopped', false))?.key).toBe('agent.status.stopped');
  });

  it('the runtime controls show once an agent can work or something goes on', () => {
    expect(agentInOperation(state('resting'))).toBe(true);
    expect(agentInOperation(state('resting', false))).toBe(false);
    expect(agentInOperation(state('stopped', false))).toBe(true);
    expect(agentInOperation(undefined)).toBe(false);
  });
});

describe('stops', () => {
  it('finds the company stop and the stop of exactly this agent', () => {
    const stops = [stop('agent', 'a1'), stop('org_unit', 'u1'), stop('tenant', null)];
    expect(tenantStop(stops)?.stopId).toBe('tenant-all');
    expect(ownStop(stops, 'a1')?.stopId).toBe('agent-a1');
    expect(ownStop(stops, 'a2')).toBeUndefined();
    expect(tenantStop([stop('agent', 'a1')])).toBeUndefined();
  });
});
