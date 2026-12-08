import { randomUUID } from 'node:crypto';
import { createOrgUnitInputSchema, type FieldErrorCode } from '@industryfour/core';
import { defineAction, InvalidInputError } from '../../actions/catalog.ts';
import { listOrgUnits } from '../../actors/actor-repository.ts';
import { orgUnits } from '../../db/schema.ts';

/**
 * Action "Bereich anlegen": an org unit (department, area) directly below the
 * company or below another unit. Names are unique in the tenant.
 */
export const createOrgUnitAction = defineAction({
  name: 'org_unit.create',
  description:
    'Creates an org unit (department or area), directly below the company or below a parent unit.',
  input: createOrgUnitInputSchema,
  permission: 'org_unit.create',
  events: ['org_unit.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const units = await listOrgUnits(ctx.scope);
    const errors: Record<string, FieldErrorCode> = {};
    const name = input.name.toLowerCase();
    if (units.some((unit) => unit.name.toLowerCase() === name)) errors.name = 'taken';
    if (input.parentId !== undefined && !units.some((unit) => unit.id === input.parentId)) {
      errors.parentId = 'not_found';
    }
    if (Object.keys(errors).length > 0) throw new InvalidInputError(errors);

    const id = randomUUID();
    const parentId = input.parentId ?? null;
    await ctx.scope.tx.insert(orgUnits).values({
      id,
      tenantId: ctx.scope.tenantId,
      name: input.name,
      parentId,
      createdAt: ctx.clock.now(),
    });
    await ctx.record({
      subject: { type: 'org_unit', id },
      dataClass: 'internal',
      payload: { parentId },
      details: { name: input.name },
    });
    return { orgUnitId: id };
  },
});
