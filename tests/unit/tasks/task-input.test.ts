import { describe, expect, it } from 'vitest';
import {
  DOCUMENTATION_MIN_LENGTH,
  createGoalInputSchema,
  createTaskInputSchema,
  createTaskTypeInputSchema,
  documentTaskInputSchema,
  rejectTaskInputSchema,
} from '@industryfour/core';

// Inputs of the task actions (Task_07): fixed schemas, shared by UI, server
// and (Task_12) the tool descriptions of agents.

const TASK = '0b6b7800-0000-4000-8000-000000000001';
const GOAL = '0b6b7800-0000-4000-8000-000000000002';

describe('task inputs', () => {
  it('create: title and goal are required (no work without a purpose)', () => {
    expect(createTaskInputSchema.parse({})).toEqual({
      ok: false,
      errors: { title: 'required', goalId: 'required' },
    });
    expect(createTaskInputSchema.parse({ title: '  Angebot  ', goalId: GOAL })).toEqual({
      ok: true,
      value: { title: 'Angebot', goalId: GOAL },
    });
  });

  it('create: an optional due date is a calendar day', () => {
    const base = { title: 'Angebot', goalId: GOAL };
    expect(createTaskInputSchema.parse({ ...base, dueOn: '2026-12-24' })).toMatchObject({
      ok: true,
    });
    expect(createTaskInputSchema.parse({ ...base, dueOn: '24.12.2026' })).toEqual({
      ok: false,
      errors: { dueOn: 'invalid_format' },
    });
  });

  it('reject: a reason is required', () => {
    expect(rejectTaskInputSchema.parse({ taskId: TASK, reason: '   ' })).toEqual({
      ok: false,
      errors: { reason: 'required' },
    });
  });

  it('document: an empty or token entry is not enough', () => {
    expect(DOCUMENTATION_MIN_LENGTH).toBe(10);
    expect(documentTaskInputSchema.parse({ taskId: TASK, documentation: '' })).toEqual({
      ok: false,
      errors: { documentation: 'required' },
    });
    expect(documentTaskInputSchema.parse({ taskId: TASK, documentation: 'erledigt' })).toEqual({
      ok: false,
      errors: { documentation: 'too_short' },
    });
    expect(
      documentTaskInputSchema.parse({ taskId: TASK, documentation: 'Angebot verschickt.' }),
    ).toMatchObject({ ok: true });
  });

  it('task type: a code, a name and one of the rules', () => {
    expect(
      createTaskTypeInputSchema.parse({ code: 'customer_inquiry', name: 'Kundenanfrage' }),
    ).toEqual({ ok: true, value: { code: 'customer_inquiry', name: 'Kundenanfrage' } });
    expect(
      createTaskTypeInputSchema.parse({ code: 'Kunden Anfrage', name: 'x', rule: 'random' }),
    ).toEqual({ ok: false, errors: { code: 'invalid_format', rule: 'invalid_format' } });
  });

  it('goal: a title', () => {
    expect(createGoalInputSchema.parse({ title: 'Lieferfähigkeit halten' })).toMatchObject({
      ok: true,
    });
  });
});
