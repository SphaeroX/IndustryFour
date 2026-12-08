import { describe, expect, it } from 'vitest';
import { EVENT_PAGE_DEFAULT_LIMIT, parseEventQuery } from '@industryfour/core';

describe('parseEventQuery', () => {
  it('uses the default page size and ignores empty filters', () => {
    expect(parseEventQuery({})).toEqual({ ok: true, value: { limit: EVENT_PAGE_DEFAULT_LIMIT } });
    expect(parseEventQuery({ from: '', to: ' ', limit: '', actor: '' })).toEqual({
      ok: true,
      value: { limit: EVENT_PAGE_DEFAULT_LIMIT },
    });
  });

  it('turns times, cursor and limit into values', () => {
    expect(
      parseEventQuery({
        from: '2026-12-08T00:00:00+01:00',
        to: '2026-12-09T00:00:00Z',
        actor: 'SYSTEM',
        cursor: '17',
        limit: '20',
        name: 'tenant.created',
      }),
    ).toEqual({
      ok: true,
      value: {
        from: new Date('2026-12-07T23:00:00.000Z'),
        to: new Date('2026-12-09T00:00:00.000Z'),
        actor: 'system',
        cursor: 17,
        limit: 20,
        name: 'tenant.created',
      },
    });
  });

  it('reports impossible dates and oversized pages', () => {
    expect(parseEventQuery({ from: '2026-13-45T00:00Z', limit: '201' })).toEqual({
      ok: false,
      errors: { from: 'invalid_format', limit: 'too_long' },
    });
  });
});
