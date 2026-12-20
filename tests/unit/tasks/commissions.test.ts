import { describe, expect, it } from 'vitest';
import {
  AGENT_FORBIDDEN_TOOLS,
  AGENT_LIMITS,
  COMMISSION_PERMISSION,
  commissionChainDepth,
  commissionState,
  commissionTaskInputSchema,
  createCommissionPathInputSchema,
  DEFAULT_AGENT_TOOLS,
  effectivePaths,
  mayCommission,
  PERMISSIONS,
  SELECTABLE_AGENT_TOOLS,
  type CommissionPathView,
} from '@industryfour/core';

/**
 * Task_36: commission paths between roles. A path from role A to role B lets
 * every holder of A give tasks to B and write to B; a special path (from one
 * person) holds for that person only; the CEO may always.
 */

const TEAMLEAD = 'aaaaaaaa-0000-4000-8000-000000000001';
const MARKET = 'aaaaaaaa-0000-4000-8000-000000000002';
const HR = 'aaaaaaaa-0000-4000-8000-000000000003';
const TIM = 'bbbbbbbb-0000-4000-8000-000000000001';
const LEA = 'bbbbbbbb-0000-4000-8000-000000000002';

const path = (
  id: string,
  from: { roleId: string } | { actorId: string },
  toRoleId: string,
): CommissionPathView => ({
  id,
  fromRoleId: 'roleId' in from ? from.roleId : null,
  fromActorId: 'actorId' in from ? from.actorId : null,
  toRoleId,
});

describe('commission paths', () => {
  const paths = [
    path('p1', { roleId: TEAMLEAD }, MARKET),
    path('p2', { roleId: TEAMLEAD }, TEAMLEAD),
    path('p3', { actorId: LEA }, HR),
  ];

  it('a path from the role holds for every holder of the role', () => {
    expect(mayCommission(paths, { id: TIM, roleId: TEAMLEAD, isCeo: false }, MARKET)).toBe(true);
    expect(mayCommission(paths, { id: LEA, roleId: TEAMLEAD, isCeo: false }, MARKET)).toBe(true);
  });

  it('without a path the commission is refused', () => {
    expect(mayCommission(paths, { id: TIM, roleId: TEAMLEAD, isCeo: false }, HR)).toBe(false);
    expect(mayCommission(paths, { id: TIM, roleId: null, isCeo: false }, MARKET)).toBe(false);
  });

  it('a path into the own role lets holders commission each other ("untereinander")', () => {
    expect(mayCommission(paths, { id: TIM, roleId: TEAMLEAD, isCeo: false }, TEAMLEAD)).toBe(true);
  });

  it('a special path holds for the one person only', () => {
    expect(mayCommission(paths, { id: LEA, roleId: TEAMLEAD, isCeo: false }, HR)).toBe(true);
    expect(mayCommission(paths, { id: TIM, roleId: TEAMLEAD, isCeo: false }, HR)).toBe(false);
  });

  it('the CEO may always', () => {
    expect(mayCommission([], { id: TIM, roleId: null, isCeo: true }, HR)).toBe(true);
  });

  it('effective paths of a person: those of the role plus the own special paths', () => {
    expect(
      effectivePaths(paths, { id: LEA, roleId: TEAMLEAD, isCeo: false }).map((p) => p.id),
    ).toEqual(['p1', 'p2', 'p3']);
    expect(
      effectivePaths(paths, { id: TIM, roleId: TEAMLEAD, isCeo: false }).map((p) => p.id),
    ).toEqual(['p1', 'p2']);
  });

  it('the permission of commissioning is no permission one can hold', () => {
    expect(PERMISSIONS as readonly string[]).not.toContain(COMMISSION_PERMISSION);
  });
});

describe('input of paths and commissions', () => {
  it('a path starts at a role or at one person, never both or neither', () => {
    expect(
      createCommissionPathInputSchema.parse({ fromRoleId: TEAMLEAD, toRoleId: MARKET }),
    ).toEqual({ ok: true, value: { fromRoleId: TEAMLEAD, toRoleId: MARKET } });
    expect(
      createCommissionPathInputSchema.parse({
        fromRoleId: TEAMLEAD,
        fromActorId: TIM,
        toRoleId: HR,
      }),
    ).toMatchObject({ ok: false, errors: { fromActorId: 'not_allowed' } });
    expect(createCommissionPathInputSchema.parse({ toRoleId: HR })).toMatchObject({
      ok: false,
      errors: { fromRoleId: 'required' },
    });
  });

  it('a task to a role needs a title, the target role and a goal', () => {
    expect(
      commissionTaskInputSchema.parse({ toRoleId: MARKET, title: 'Marktgröße' }),
    ).toMatchObject({ ok: false, errors: { goalId: 'required' } });
    expect(
      commissionTaskInputSchema.parse({
        toRoleId: MARKET,
        title: 'Marktgröße',
        goalId: 'cccccccc-0000-4000-8000-000000000001',
      }),
    ).toMatchObject({ ok: true });
  });
});

describe('chain of commissions', () => {
  it('a human starts a chain; an agent in a run adds one link', () => {
    expect(commissionChainDepth('human', undefined)).toBe(0);
    expect(commissionChainDepth('agent', { chainDepth: 0 })).toBe(1);
    expect(commissionChainDepth('agent', { chainDepth: AGENT_LIMITS.maxChainDepth })).toBe(
      AGENT_LIMITS.maxChainDepth + 1,
    );
    expect(commissionChainDepth('agent', undefined)).toBe(0);
  });
});

describe('state of a commission', () => {
  it('maps the task to what the side panel shows', () => {
    expect(commissionState({ kind: 'task', state: 'assigned', waitingApproval: false })).toBe(
      'offered',
    );
    expect(commissionState({ kind: 'task', state: 'in_progress', waitingApproval: false })).toBe(
      'in_progress',
    );
    expect(commissionState({ kind: 'task', state: 'in_progress', waitingApproval: true })).toBe(
      'waiting_approval',
    );
    expect(commissionState({ kind: 'task', state: 'completed', waitingApproval: false })).toBe(
      'done',
    );
    expect(commissionState({ kind: 'task', state: 'rejected', waitingApproval: false })).toBe(
      'offered',
    );
    expect(commissionState({ kind: 'message', answered: false })).toBe('sent');
    expect(commissionState({ kind: 'message', answered: true })).toBe('answered');
  });
});

describe('tools of agents', () => {
  it('agents can commission along paths by default', () => {
    expect(DEFAULT_AGENT_TOOLS).toEqual(
      expect.arrayContaining(['task.commission', 'message.commission']),
    );
    expect(SELECTABLE_AGENT_TOOLS).toEqual(
      expect.arrayContaining(['task.commission', 'message.commission']),
    );
  });

  it('an HR agent may prepare a hiring; it always ends in an approval for a human', () => {
    expect(AGENT_FORBIDDEN_TOOLS as readonly string[]).not.toContain('actor.create');
    expect(SELECTABLE_AGENT_TOOLS).toContain('actor.create');
    expect(AGENT_FORBIDDEN_TOOLS).toContain('actor.deactivate');
  });
});
