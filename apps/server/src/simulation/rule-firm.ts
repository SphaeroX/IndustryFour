import { sql } from 'drizzle-orm';
import {
  leadTimeCover,
  rulePrice,
  ruleReorder,
  type Scenario,
  type ScenarioAgentPosition,
} from '@industryfour/core';
import type { ActionCatalog, ActionOutcome } from '../actions/catalog.ts';
import { withTenant, type Database, type TenantScope } from '../db/database.ts';
import { pendingGroupMessages } from '../inbox/inbox-repository.ts';
import { openItemsOf } from '../ledger/ledger-repository.ts';

/**
 * Task_28: the rule firm. Fixed rules decide instead of models, with the same
 * actions, permissions and approvals as the agents: each rule acts under the
 * identity of the agent whose job it is, inside standing approvals the
 * managing director granted when the firm was built. No rule grants an
 * approval itself; what no standing approval covers waits for a human.
 *
 * - Sales: a customer mail is sorted by the kind of request the market put in
 *   it; every inquiry and order is answered with an offer at the offer price
 *   (unit cost times 1.25); never a discount.
 * - Purchasing: an item is reordered from the cheapest active supplier once
 *   stock plus open orders fall below the minimum plus what the factory can use
 *   up at full load within the supplier's lead time; up to twice the minimum
 *   plus that cover (`ruleReorder`). An order with a deviation does not count.
 * - Accounting: every booked invoice of a supplier is paid in full.
 * - Maintenance: a fault or maintenance task is taken and worked at once; a
 *   machine is serviced once it ran its maintenance interval.
 *
 * Prices and the request of a maintenance are decisions of the managing
 * director in the scenario company (no agent holds the right); in the rule firm
 * the rule makes them in the managing director's name instead of the player.
 */

/** Purpose of the payments of supplier invoices (and of their standing approvals). */
export const RULE_PAYMENT_PURPOSE = 'Lieferantenrechnung';
/** Upper limits of the standing approvals of the rule firm (cent). */
const MAX_PER_USE_MINOR = 10_000_000;
const MAX_PER_MONTH_MINOR = 200_000_000;
/** Days a standing approval of the rule firm is valid from the start of the world. */
const VALID_DAYS = 800;

type Role = 'sales' | 'purchasing' | 'accounting' | 'maintenance';

/** The agent positions of the scenario whose jobs the rules do. */
export function ruleRoles(scenario: Scenario): Partial<Record<Role, ScenarioAgentPosition>> {
  const agents = scenario.staff.filter(
    (position): position is ScenarioAgentPosition => position.kind === 'agent',
  );
  const byTemplate = (code: string) => agents.filter((agent) => agent.templateCode === code);
  const accounting = byTemplate('accounting');
  const purchasing =
    agents.find((agent) => agent.subscriptions.includes('stock.below_minimum')) ?? accounting[0];
  return {
    sales: byTemplate('sales')[0],
    maintenance: byTemplate('maintenance')[0],
    purchasing,
    accounting: accounting.find((agent) => agent !== purchasing) ?? purchasing,
  };
}

type AgentActor = { kind: 'agent'; id: string };
type Act = (actor: AgentActor | 'system', name: string, input: unknown) => Promise<ActionOutcome>;

function dateAfter(start: string, days: number): string {
  return new Date(new Date(start).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Set up once the world of the firm exists (its first step): the offer prices
 * of the products on the market and the standing approvals of the managing
 * director for the jobs of the rules. The comparison firm has no player: its
 * managing director is the person who started the comparison, and these
 * frames are part of the comparison they chose. Whatever is there already is
 * left alone, so the step can call it every time.
 */
async function ensureSetup(options: {
  db: Database;
  catalog: ActionCatalog;
  tenantId: string;
  scenario: Scenario;
  agents: Partial<Record<Role, string>>;
}): Promise<string | null> {
  const { db, catalog, tenantId, scenario, agents } = options;
  const facts = await withTenant(db, tenantId, async (scope) => ({
    ceo: (
      await scope.tx.execute<{ id: string }>(sql`
        select id from actors where tenant_id = ${scope.tenantId} and kind = 'human'
          and supervisor_id is null and status = 'active' order by created_seq limit 1`)
    ).rows[0]?.id,
    kinds: (
      await scope.tx.execute<{ key: string; name: string; priced: boolean }>(sql`
        select k.key, k.name,
               exists (select 1 from market_offers o where o.tenant_id = k.tenant_id
                       and o.product_kind = k.key) as priced
        from market_product_kinds k
        where k.tenant_id = ${scope.tenantId} and k.launched order by k.key`)
    ).rows,
    catalog: (
      await scope.tx.execute<{ supplier: string; item_group: string; currency: string }>(sql`
        select distinct s.name as supplier, i.item_group, p.currency
        from supplier_prices p
        join suppliers s on s.tenant_id = p.tenant_id and s.id = p.supplier_id
        join stock_items i on i.tenant_id = p.tenant_id and i.id = p.item_id
        where p.tenant_id = ${scope.tenantId} order by 1, 2`)
    ).rows,
    frames: (
      await scope.tx.execute<{ grantee_id: string; purpose: string; counterparty: string }>(sql`
        select grantee_id, purpose, counterparty from standing_approvals
        where tenant_id = ${scope.tenantId} and revoked_at is null`)
    ).rows,
  }));
  const ceo = facts.ceo;
  if (!ceo) return null;
  const asCeo = (name: string, input: unknown) =>
    catalog.run(db, tenantId, { actor: { kind: 'human', id: ceo } }, name, input);
  const must = async (what: string, outcome: Promise<ActionOutcome>) => {
    const result = await outcome;
    if (result.status !== 'done') {
      throw new Error(`rule firm: ${what} ended with ${JSON.stringify(result)}`);
    }
  };
  // Prices: unit cost times 1.25 for every product kind on the market.
  for (const kind of facts.kinds) {
    const spec = scenario.productKinds.find((item) => item.key === kind.key);
    if (!spec || kind.priced) continue;
    await must(
      `price ${kind.key}`,
      asCeo('market_offer.set', {
        productKind: kind.key,
        priceMinor: rulePrice(spec.unitCostMinor),
      }),
    );
  }
  const validUntil = dateAfter(scenario.start.at, VALID_DAYS);
  const grant = async (
    role: Role,
    input: Record<string, unknown> & { purpose: string; counterparty: string },
  ) => {
    const granteeId = agents[role];
    if (!granteeId) return;
    const exists = facts.frames.some(
      (frame) =>
        frame.grantee_id === granteeId &&
        frame.purpose === input.purpose &&
        frame.counterparty === input.counterparty,
    );
    if (exists) return;
    await must(
      `standing approval ${role} ${input.purpose} ${input.counterparty}`,
      asCeo('standing_approval.create', {
        granteeId,
        maxPerUseMinor: MAX_PER_USE_MINOR,
        maxPerPeriodMinor: MAX_PER_MONTH_MINOR,
        period: 'month',
        validUntil,
        ...input,
      }),
    );
  };
  for (const kind of facts.kinds) {
    await grant('sales', {
      approvalClass: 'external_message',
      purpose: kind.name,
      counterparty: '*',
      currency: scenario.capital.currency,
    });
  }
  for (const row of facts.catalog) {
    await grant('purchasing', {
      purpose: row.item_group,
      counterparty: row.supplier,
      currency: row.currency,
    });
  }
  for (const supplier of new Set(facts.catalog.map((row) => row.supplier))) {
    const currency = facts.catalog.find((row) => row.supplier === supplier)!.currency;
    await grant('accounting', { purpose: RULE_PAYMENT_PURPOSE, counterparty: supplier, currency });
  }
  return ceo;
}

async function agentIds(
  scope: TenantScope,
  roles: Partial<Record<Role, ScenarioAgentPosition>>,
): Promise<Partial<Record<Role, string>>> {
  const rows = await scope.tx.execute<{ id: string; display_name: string }>(sql`
    select id, display_name from actors
    where tenant_id = ${scope.tenantId} and kind = 'agent' and status = 'active'`);
  const found: Partial<Record<Role, string>> = {};
  for (const [role, position] of Object.entries(roles) as [Role, ScenarioAgentPosition][]) {
    const row = rows.rows.find((item) => item.display_name === position.displayName);
    if (row) found[role] = row.id;
  }
  return found;
}

interface RuleWork {
  agents: Partial<Record<Role, string>>;
  /** Customer mails not sorted yet with the kind of request in them. */
  unsorted: { messageId: string; category: string | null }[];
  /** Tasks of inquiries and orders still without a sent offer. */
  unanswered: string[];
  /** Tasks of the sales agent whose request has its offer: to be closed. */
  answered: { id: string; state: string }[];
  /** Items below their minimum without an open order, with the cheapest active supplier. */
  reorders: { supplierId: string; itemId: string; quantity: number }[];
  /** Booked invoices of suppliers with something left to pay. */
  payables: { id: string; counterparty: string; currency: string; remainderMinor: number }[];
  /** Fault and maintenance tasks of the maintenance agent not worked yet. */
  repairs: { id: string; state: string }[];
  /** Machines past their maintenance interval without a maintenance on its way. */
  serviceDue: string[];
}

async function workOf(scope: TenantScope, scenario: Scenario): Promise<RuleWork> {
  const agents = await agentIds(scope, ruleRoles(scenario));
  const pending = await pendingGroupMessages(scope, 100);
  const kinds = new Map(
    (
      await scope.tx.execute<{ message_id: string; request_type: string }>(sql`
        select message_id, request_type from customer_requests
        where tenant_id = ${scope.tenantId} and message_id is not null`)
    ).rows.map((row) => [row.message_id, row.request_type]),
  );
  const categories = scenario.sales?.categories ?? [];
  const unsorted = pending.map((message) => {
    const kind = kinds.get(message.id);
    return {
      messageId: message.id,
      category: categories.find((category) => category.request === kind)?.code ?? null,
    };
  });
  const unanswered = (
    await scope.tx.execute<{ task_id: string }>(sql`
      select m.task_id from messages m
      join customer_requests r on r.tenant_id = m.tenant_id and r.message_id = m.id
      where m.tenant_id = ${scope.tenantId} and m.task_id is not null
        and r.request_type in ('inquiry', 'order') and r.status = 'open'
        and not exists (select 1 from offers o where o.tenant_id = r.tenant_id
                        and o.request_id = r.id and o.status <> 'draft')
      -- In the order of the requests: the market draws once per offer number.
      group by m.task_id
      order by min(r.number), m.task_id`)
  ).rows.map((row) => row.task_id);
  const answered = agents.sales
    ? (
        await scope.tx.execute<{ id: string; state: string }>(sql`
          select distinct t.id, t.state, t.created_at from tasks t
          join messages m on m.tenant_id = t.tenant_id and m.task_id = t.id
          join customer_requests r on r.tenant_id = m.tenant_id and r.message_id = m.id
          where t.tenant_id = ${scope.tenantId} and t.assignee_id = ${agents.sales}
            and t.state in ('assigned', 'accepted', 'in_progress')
            and exists (select 1 from offers o where o.tenant_id = r.tenant_id
                        and o.request_id = r.id and o.status <> 'draft')
          order by t.created_at, t.id`)
      ).rows.map((row) => ({ id: row.id, state: row.state }))
    : [];
  const reorders = (
    await scope.tx.execute<{
      item_id: string;
      key: string;
      quantity: number;
      on_order: number;
      min_quantity: number;
      supplier_id: string;
      lead_time_days: number;
    }>(sql`
      select * from (
        select distinct on (i.id) i.id as item_id, i.key, i.quantity, i.min_quantity,
               p.supplier_id, s.lead_time_days,
               -- An order with a deviation (wrong goods) waits for a human: it does not count.
               coalesce((select sum(o.quantity - o.received_quantity) from purchase_orders o
                         where o.tenant_id = i.tenant_id and o.item_id = i.id
                           and o.state = 'open' and not o.deviation), 0)::int as on_order
        from stock_items i
        join supplier_prices p on p.tenant_id = i.tenant_id and p.item_id = i.id
        join suppliers s on s.tenant_id = p.tenant_id and s.id = p.supplier_id
        where i.tenant_id = ${scope.tenantId} and s.status = 'active'
        order by i.id, p.price_minor, s.key) cheapest
      order by key`)
  ).rows.flatMap((row) => {
    const quantity = ruleReorder({
      quantity: Number(row.quantity),
      onOrder: Number(row.on_order),
      minQuantity: Number(row.min_quantity),
      cover: leadTimeCover(scenario, row.key, Number(row.lead_time_days)),
    });
    return quantity === null
      ? []
      : [{ supplierId: row.supplier_id, itemId: row.item_id, quantity }];
  });
  const suppliers = new Set(
    (
      await scope.tx.execute<{ name: string }>(
        sql`select name from suppliers where tenant_id = ${scope.tenantId}`,
      )
    ).rows.map((row) => row.name),
  );
  const payables = (await openItemsOf(scope, { onlyOpen: true }))
    .filter(
      (item) =>
        item.side === 'payable' &&
        item.account === '3000' &&
        item.remainderMinor > 0 &&
        suppliers.has(item.counterparty),
    )
    .map((item) => ({
      id: item.id,
      counterparty: item.counterparty,
      currency: item.currency,
      remainderMinor: item.remainderMinor,
    }));
  const factory = scenario.factory;
  const repairs =
    factory && agents.maintenance
      ? (
          await scope.tx.execute<{ id: string; state: string }>(sql`
            select id, state from tasks
            where tenant_id = ${scope.tenantId} and assignee_id = ${agents.maintenance}
              and type_code in (${factory.faultTaskType.code}, ${factory.maintenanceTaskType.code})
              and state in ('assigned', 'accepted', 'in_progress')
            order by created_at`)
        ).rows
      : [];
  const serviceDue = (
    await scope.tx.execute<{ id: string }>(sql`
      select m.id from machines m
      where m.tenant_id = ${scope.tenantId} and m.age_hours >= m.maintenance_hours
        and not exists (select 1 from machine_maintenances w where w.tenant_id = m.tenant_id
                        and w.machine_id = m.id and w.state in ('requested', 'running'))
      order by m.key`)
  ).rows.map((row) => row.id);
  return { agents, unsorted, unanswered, answered, reorders, payables, repairs, serviceDue };
}

/** The steps of a task up to its documentation, from the state it is in. */
const REPAIR_STEPS: Record<string, string[]> = {
  assigned: ['task.accept', 'task.start', 'task.document', 'task.complete'],
  accepted: ['task.start', 'task.document', 'task.complete'],
  in_progress: ['task.document', 'task.complete'],
};

/** Accepts, starts, documents and completes a task from its state; returns the steps done. */
async function closeTask(
  act: Act,
  actor: AgentActor,
  task: { id: string; state: string },
  documentation: string,
): Promise<number> {
  let done = 0;
  for (const name of REPAIR_STEPS[task.state] ?? []) {
    const input =
      name === 'task.document' ? { taskId: task.id, documentation } : { taskId: task.id };
    if ((await act(actor, name, input)).status !== 'done') break;
    done += 1;
  }
  return done;
}

/** One round of the rules in one step of the rule firm; returns how much it did. */
export async function runRules(options: {
  db: Database;
  catalog: ActionCatalog;
  tenantId: string;
  scenario: Scenario;
}): Promise<number> {
  const { db, catalog, tenantId, scenario } = options;
  const agents = await withTenant(db, tenantId, (scope) => agentIds(scope, ruleRoles(scenario)));
  const ceo = await ensureSetup({ db, catalog, tenantId, scenario, agents });
  const work = await withTenant(db, tenantId, (scope) => workOf(scope, scenario));
  const act: Act = (actor, name, input) =>
    catalog.run(
      db,
      tenantId,
      { actor: actor === 'system' ? { kind: 'system' } : actor },
      name,
      input,
    );
  const agent = (id: string): AgentActor => ({ kind: 'agent', id });
  let done = 0;
  const count = (outcome: ActionOutcome) => {
    if (outcome.status === 'done') done += 1;
    return outcome;
  };

  // Sales: sort by the kind of request; anything else goes to a human as always.
  for (const message of work.unsorted) {
    count(
      await act('system', 'message.route', {
        messageId: message.messageId,
        outcome: message.category
          ? { status: 'classified', categoryCode: message.category, reason: 'Regel', fields: {} }
          : { status: 'fallback', fallbackReason: 'no_model' },
        call: null,
      }),
    );
  }
  const sales = work.agents.sales;
  if (sales) {
    // The tasks the sorting just made are answered in the next round of this step.
    const tasks =
      work.unsorted.length > 0
        ? await withTenant(
            db,
            tenantId,
            async (scope) => (await workOf(scope, scenario)).unanswered,
          )
        : work.unanswered;
    for (const taskId of tasks) {
      const drafted = count(await act(agent(sales), 'offer.draft', { taskId }));
      if (drafted.status !== 'done') continue;
      const { revision } = drafted.result as { revision: number };
      count(await act(agent(sales), 'offer.send', { taskId, revision }));
    }
    // An answered request is done: the task is closed like the sales agent would.
    const answered = await withTenant(
      db,
      tenantId,
      async (scope) => (await workOf(scope, scenario)).answered,
    );
    for (const task of answered) {
      done += await closeTask(
        act,
        agent(sales),
        task,
        'Angebot zum Angebotspreis nach fester Regel versandt.',
      );
    }
  }
  if (work.agents.purchasing) {
    for (const order of work.reorders) {
      count(await act(agent(work.agents.purchasing), 'purchase_order.place', order));
    }
  }
  if (work.agents.accounting) {
    for (const item of work.payables) {
      count(
        await act(agent(work.agents.accounting), 'payment.execute', {
          openItemId: item.id,
          amountMinor: item.remainderMinor,
          currency: item.currency,
          counterparty: item.counterparty,
          purpose: RULE_PAYMENT_PURPOSE,
        }),
      );
    }
  }
  if (ceo) {
    for (const machineId of work.serviceDue) {
      count(
        await catalog.run(
          db,
          tenantId,
          { actor: { kind: 'human', id: ceo } },
          'machine_maintenance.request',
          { machineId, note: 'Wartungsintervall erreicht (Regel).' },
        ),
      );
    }
  }
  if (work.agents.maintenance) {
    for (const task of work.repairs) {
      done += await closeTask(
        act,
        agent(work.agents.maintenance),
        task,
        'Nach fester Regel sofort angenommen und bearbeitet, Reparatur nach Plan.',
      );
    }
  }
  return done;
}
