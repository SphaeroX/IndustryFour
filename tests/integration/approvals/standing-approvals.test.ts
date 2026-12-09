import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  manualClock,
  type ActorView,
  type ApprovalDetailView,
  type OrgUnitView,
  type StandingApprovalListView,
  type StandingApprovalView,
} from '@industryfour/core';
import type { App } from '../../../apps/server/src/app.ts';
import { createTestApp, sessionCookieOf, signUp, TEST_PASSWORD } from '../../support/app.ts';
import { eventsOf, withOwnerConnection } from '../../support/events.ts';

// Standing approvals (Task_08): a human approves a frame once; inside it the
// test purchase (stand-in for spending money) runs without a single approval,
// outside it a single request is filed. Counting is atomic, periods and the end
// come from the clock, and every use reaches the approver.

const clock = manualClock('2026-12-08T08:00:00.000Z');
let app: App;
beforeAll(async () => {
  app = await createTestApp({ clock });
});
afterAll(async () => {
  await app.close();
});

async function call<T>(
  method: 'GET' | 'POST',
  cookie: string | null,
  url: string,
  payload?: object,
) {
  const response = await app.inject({ method, url, headers: cookie ? { cookie } : {}, payload });
  return { status: response.statusCode, body: response.json<T>() };
}
const get = <T>(cookie: string, url: string) => call<T>('GET', cookie, url);
const post = <T>(cookie: string, url: string, payload: object = {}) =>
  call<T>('POST', cookie, url, payload);

async function login(email: string): Promise<string> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/session',
    payload: { email, password: TEST_PASSWORD },
  });
  expect(response.statusCode).toBe(200);
  return sessionCookieOf(response.headers['set-cookie']);
}

interface Member {
  actor: ActorView;
  cookie: string;
}
type Purchase = { purchase?: { id: string }; approval?: ApprovalDetailView };

/** CEO; Hans (manager, Halle) above Bea (accounting, Halle) and Max (foreman). */
async function company() {
  clock.set('2026-12-08T08:00:00.000Z');
  const firm = await signUp(app);
  const ceo: Member = { actor: { ...firm.session.actor, email: firm.email }, cookie: firm.cookie };
  const halle = (await post<OrgUnitView>(firm.cookie, '/api/org-units', { name: 'Halle' })).body;
  const person = async (displayName: string, supervisor: ActorView, roleTemplate: string) => {
    const reply = await post<{ actor: ActorView }>(firm.cookie, '/api/actors', {
      displayName,
      roleTitle: 'Rolle',
      supervisorId: supervisor.id,
      orgUnitId: halle.id,
      password: TEST_PASSWORD,
      roleTemplate,
    });
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return { actor: reply.body.actor, cookie: await login(reply.body.actor.email) } as Member;
  };
  const hans = await person('Hans Hallenleiter', ceo.actor, 'manager');
  const bea = await person('Bea Buchhaltung', hans.actor, 'accounting');
  const max = await person('Max Meister', hans.actor, 'foreman');
  const frame = (extra: object = {}) => ({
    granteeId: bea.actor.id,
    purpose: 'Büromaterial',
    counterparty: 'Papier AG',
    currency: 'EUR',
    maxPerUseMinor: 20_000,
    maxPerPeriodMinor: 50_000,
    period: 'month',
    validUntil: '2027-03-31',
    ...extra,
  });
  const grant = async (extra: object = {}) => {
    const reply = await post<StandingApprovalView>(
      hans.cookie,
      '/api/standing-approvals',
      frame(extra),
    );
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body;
  };
  const buy = (amountMinor: number, extra: object = {}) =>
    post<Purchase>(bea.cookie, '/api/test-purchases', {
      amountMinor,
      currency: 'EUR',
      counterparty: 'Papier AG',
      purpose: 'Büromaterial',
      ...extra,
    });
  return { firm, ceo, halle, hans, bea, max, frame, grant, buy };
}

async function purchases(tenantId: string) {
  return withOwnerConnection(
    async (client) =>
      (
        await client.query<{ amount_minor: string }>(
          'select amount_minor from test_purchases where tenant_id = $1',
          [tenantId],
        )
      ).rows,
  );
}

describe('inside the frame', () => {
  it('runs without a single approval, records the use and tells the approver', async () => {
    const c = await company();
    const standing = await c.grant();
    expect(standing).toMatchObject({
      state: 'active',
      usedInPeriodMinor: 0,
      validUntil: '2027-03-31',
    });
    const reply = await c.buy(15_000);
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    expect(reply.body.purchase).toBeDefined();
    const events = await eventsOf(c.firm.session.tenant.id);
    const used = events.find((event) => event.name === 'standing_approval.used')!;
    expect(used.payload).toMatchObject({
      standingApprovalId: standing.id,
      amountMinor: 15_000,
      currency: 'EUR',
      actionName: 'test_purchase.place',
    });
    const placed = events.find((event) => event.name === 'test_purchase.placed')!;
    expect(placed.payload).toMatchObject({ approval: 'standing', standingApprovalId: standing.id });
    const hans = await get<StandingApprovalListView>(c.hans.cookie, '/api/standing-approvals');
    expect(hans.body.notices).toHaveLength(1);
    expect(hans.body.notices[0]).toMatchObject({
      standingApprovalId: standing.id,
      amountMinor: 15_000,
      actor: { id: c.bea.actor.id },
    });
    expect(hans.body.granted[0]!.usedInPeriodMinor).toBe(15_000);
    const bea = await get<StandingApprovalListView>(c.bea.cookie, '/api/standing-approvals');
    expect(bea.body.received.map((item) => item.id)).toEqual([standing.id]);
    expect(bea.body.mayPurchase).toBe(true);
  });

  it('purpose and counterparty compare without case and blanks', async () => {
    const c = await company();
    await c.grant();
    const reply = await c.buy(1_000, { counterparty: '  papier ag ', purpose: 'BÜROMATERIAL' });
    expect(reply.status).toBe(201);
  });
});

describe('outside the frame a single request is filed', () => {
  it.each([
    ['over the limit per use', 25_000, {}, 'over_use_limit'],
    ['another counterparty', 1_000, { counterparty: 'Stahl GmbH' }, 'other_counterparty'],
    ['another purpose', 1_000, { purpose: 'Werkzeug' }, 'other_purpose'],
  ])('%s', async (_name, amount, extra, miss) => {
    const c = await company();
    await c.grant();
    const reply = await c.buy(amount, extra);
    expect(reply.status).toBe(202);
    expect(reply.body.approval).toMatchObject({
      approvalClass: 'money',
      standingMiss: miss,
      amount: { amountMinor: amount, currency: 'EUR' },
    });
    expect(reply.body.approval!.decider.id).toBe(c.hans.actor.id);
    expect(await purchases(c.firm.session.tenant.id)).toEqual([]);
  });

  it('over the limit of the period; a new period brings a fresh frame', async () => {
    const c = await company();
    await c.grant();
    for (const amount of [20_000, 20_000]) expect((await c.buy(amount)).status).toBe(201);
    const over = await c.buy(15_000);
    expect(over.status).toBe(202);
    expect(over.body.approval!.standingMiss).toBe('over_period_limit');
    expect((await c.buy(10_000)).status).toBe(201);
    clock.set('2027-01-01T00:00:00.000Z');
    const cookie = await login(c.bea.actor.email);
    const reply = await post<Purchase>(cookie, '/api/test-purchases', {
      amountMinor: 20_000,
      currency: 'EUR',
      counterparty: 'Papier AG',
      purpose: 'Büromaterial',
    });
    expect(reply.status).toBe(201);
  });

  it('after the last valid day', async () => {
    const c = await company();
    await c.grant({ validUntil: '2026-12-31' });
    clock.set('2027-01-01T00:00:00.000Z');
    const cookie = await login(c.bea.actor.email);
    const reply = await post<Purchase>(cookie, '/api/test-purchases', {
      amountMinor: 1_000,
      currency: 'EUR',
      counterparty: 'Papier AG',
      purpose: 'Büromaterial',
    });
    expect(reply.status).toBe(202);
    expect(reply.body.approval!.standingMiss).toBe('expired');
  });

  it('after a revocation, at once', async () => {
    const c = await company();
    const standing = await c.grant();
    const revoked = await post<StandingApprovalView>(
      c.hans.cookie,
      `/api/standing-approvals/${standing.id}/revoke`,
    );
    expect(revoked.status).toBe(200);
    expect(revoked.body.state).toBe('revoked');
    const reply = await c.buy(1_000);
    expect(reply.status).toBe(202);
    expect(reply.body.approval!.standingMiss).toBe('revoked');
    const events = (await eventsOf(c.firm.session.tenant.id)).map((event) => event.name);
    expect(events).toContain('standing_approval.revoked');
  });

  it('a single request for money is approved and placed once', async () => {
    const c = await company();
    const reply = await c.buy(99_900);
    expect(reply.status).toBe(202);
    const approval = reply.body.approval!;
    expect(approval.standingMiss).toBeNull();
    const done = await post<ApprovalDetailView>(
      c.hans.cookie,
      `/api/approvals/${approval.id}/approve`,
      {
        checksum: approval.checksum,
      },
    );
    expect(done.status).toBe(200);
    expect(await purchases(c.firm.session.tenant.id)).toEqual([{ amount_minor: '99900' }]);
  });
});

describe('counting is atomic', () => {
  it('two uses at the same time that together break the frame: exactly one runs', async () => {
    const c = await company();
    await c.grant({ maxPerPeriodMinor: 20_000 });
    const results = await Promise.all([c.buy(15_000), c.buy(15_000)]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 202]);
    expect(await purchases(c.firm.session.tenant.id)).toHaveLength(1);
  });
});

describe('granting', () => {
  it('only a human who decides for the place of the grantee, never for himself', async () => {
    const c = await company();
    // Max holds no standing_approval.create.
    expect((await post(c.max.cookie, '/api/standing-approvals', c.frame())).status).toBe(403);
    // Hans for himself.
    const self = await post<{ fields: Record<string, string> }>(
      c.hans.cookie,
      '/api/standing-approvals',
      c.frame({ granteeId: c.hans.actor.id }),
    );
    expect(self.status).toBe(422);
    expect(self.body.fields.granteeId).toBe('not_selectable');
    // Amounts are integers in cent; a limit per use above the period is refused.
    const wrong = await post<{ fields: Record<string, string> }>(
      c.hans.cookie,
      '/api/standing-approvals',
      c.frame({ maxPerUseMinor: 12.5 }),
    );
    expect(wrong.status).toBe(422);
    const above = await post<{ fields: Record<string, string> }>(
      c.hans.cookie,
      '/api/standing-approvals',
      c.frame({ maxPerUseMinor: 60_000 }),
    );
    expect(above.status).toBe(422);
    // Another company cannot revoke it.
    const standing = await c.grant();
    const other = await company();
    const foreign = await post(other.ceo.cookie, `/api/standing-approvals/${standing.id}/revoke`);
    expect([403, 404, 422]).toContain(foreign.status);
    expect((await c.buy(1_000)).status).toBe(201);
    expect(
      (await get<StandingApprovalListView>(other.ceo.cookie, '/api/standing-approvals')).body
        .granted,
    ).toEqual([]);
  });

  it('the database keeps amounts in cent and the granter human', async () => {
    const c = await company();
    const standing = await c.grant();
    const columns = await withOwnerConnection(
      async (client) =>
        (
          await client.query<{ column_name: string; data_type: string }>(
            `select column_name, data_type from information_schema.columns
             where table_name in ('standing_approvals', 'standing_approval_uses', 'test_purchases')
               and column_name like '%minor'`,
          )
        ).rows,
    );
    expect(new Set(columns.map((column) => column.data_type))).toEqual(new Set(['bigint']));
    await expect(
      withOwnerConnection((client) =>
        client.query('update standing_approvals set max_per_use_minor = 60000 where id = $1', [
          standing.id,
        ]),
      ),
    ).rejects.toThrow(/check/);
  });
});
