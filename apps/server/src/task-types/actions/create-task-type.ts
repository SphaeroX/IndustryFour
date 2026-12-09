import {
  createTaskTypeInputSchema,
  DEFAULT_ASSIGNMENT_RULE,
  GENERAL_TASK_TYPE,
  type FieldErrorCode,
} from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { listOrgUnits } from '../../actors/actor-repository.ts';
import { taskTypes } from '../../db/schema.ts';
import { listTaskTypes } from '../../tasks/task-repository.ts';

/**
 * Action "Aufgabentyp anlegen": a type of task as data, with its assignment
 * rule and the pool of candidates (org unit and/or role). Later tasks (fault
 * reports, customer inquiries) add their types this way, without new code.
 */
export const createTaskTypeAction = defineAction({
  name: 'task_type.create',
  description:
    'Creates a task type with its assignment rule (human_first, agent_first, by_workload), ' +
    'the pool of candidates (org unit and/or role title) and the time to accept.',
  input: createTaskTypeInputSchema,
  permission: 'task_type.create',
  events: ['task_type.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const errors: Record<string, FieldErrorCode> = {};
    if (
      input.code === GENERAL_TASK_TYPE ||
      (await listTaskTypes(ctx.scope)).some((type) => type.code === input.code)
    ) {
      errors.code = 'taken';
    }
    if (
      input.orgUnitId !== undefined &&
      !(await listOrgUnits(ctx.scope)).some((unit) => unit.id === input.orgUnitId)
    ) {
      errors.orgUnitId = 'not_found';
    }
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);
    const rule = input.rule ?? DEFAULT_ASSIGNMENT_RULE;
    await ctx.scope.tx.insert(taskTypes).values({
      tenantId: ctx.scope.tenantId,
      code: input.code,
      name: input.name,
      rule,
      orgUnitId: input.orgUnitId ?? null,
      roleTitle: input.roleTitle ?? null,
      acceptHours: input.acceptHours ?? null,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'task_type', id: input.code },
      dataClass: 'internal',
      payload: {
        rule,
        orgUnitId: input.orgUnitId ?? null,
        acceptHours: input.acceptHours ?? null,
      },
      details: { name: input.name, ...(input.roleTitle ? { roleTitle: input.roleTitle } : {}) },
    });
    return { code: input.code };
  },
});
