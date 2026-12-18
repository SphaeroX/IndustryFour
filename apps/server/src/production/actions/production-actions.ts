import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import {
  MACHINE_STATES,
  materialUse,
  s,
  type MachineHourResult,
  type MachineState,
  type Scope,
} from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type ActionContext,
  type ActionDefinition,
  type InputSchema,
} from '../../actions/catalog.ts';
import {
  billOfMaterials,
  factories,
  machineFaults,
  machineHours,
  machineLogEntries,
  machineMaintenances,
  machines,
  productionOrders,
} from '../../db/schema.ts';
import type { ToolContent } from '../../messages/actions/messages.ts';
import { checkMinimum, moveStock } from '../../purchasing/actions/purchasing-actions.ts';
import { stockItems } from '../../purchasing/purchasing-repository.ts';
import { insertTask } from '../../tasks/actions/task-creation.ts';
import { findTaskType } from '../../tasks/task-repository.ts';
import {
  earlierFaults,
  findFactory,
  findMachine,
  machineToolView,
  type MachineRow,
} from '../production-repository.ts';

/**
 * Actions of production (Task_21; docs/research/Task_21-produktion-kennzahlen.md).
 * The rule set of the scenario decides what a machine makes, when it fails and
 * how much scrap it makes; the machine module computes an hour with
 * `machineHour` and hands the result to `production.record_hour`. Faults and
 * maintenance are tasks (Task_07): the machine runs again only after the time
 * of the work and with the logbook entry (documentation of the task). There is
 * no action that changes a machine or a control directly.
 */

const SYSTEM = 'production.post' as const;
const KEY = /^[a-z][a-z0-9-]{0,40}$/;
const MINIMUM_EVENTS = ['stock.below_minimum', 'stock.recovered'] as const;
/** Task states in which the work of a fault or maintenance task has begun. */
const TAKEN = ['accepted', 'in_progress', 'documented', 'completed'];
const DOCUMENTED = ['documented', 'completed'];

const whole = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.length >= 1 && value.length <= max;
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Where an action on a machine takes place: the machine (below its unit). */
async function atMachine<Input extends { machineId: string }>(
  _scope: unknown,
  input: Input,
): Promise<Scope[]> {
  return [{ type: 'machine', id: input.machineId }];
}

async function requireMachine(ctx: ActionContext, machineId: string): Promise<MachineRow> {
  const machine = await findMachine(ctx.scope, machineId);
  if (!machine) throw new InvalidInputError({ machineId: 'not_found' });
  return machine;
}

/** Fault and maintenance tasks lie in the unit of their type (maintenance), where its staff work. */
async function unitOfType(ctx: ActionContext, code: string): Promise<{ orgUnitId?: string }> {
  const type = await findTaskType(ctx.scope, code);
  return type?.orgUnitId ? { orgUnitId: type.orgUnitId } : {};
}

async function requireFactory(ctx: ActionContext) {
  const factory = await findFactory(ctx.scope);
  if (!factory) throw new ActionDeniedError('no_factory');
  return factory;
}

// ---------------------------------------------------------------- setup

/** What the simulation takes over from the scenario when it builds the company. */
export interface ProductionSetupInput {
  orgUnitId: string;
  /** Goal of the fault and maintenance tasks. */
  goalId: string;
  faultTaskType: string;
  maintenanceTaskType: string;
  oeeTargetPermille: number;
  machines: {
    key: string;
    name: string;
    kind: string;
    capacityPerHour: number;
    mtbfHours: number;
    mttrHours: number;
    scrapRatePermille: number;
    speedLossPermille: number;
    wearScrapPermille: number;
    maintenanceHours: number;
  }[];
  bills: { productKind: string; materials: { item: string; quantity: number; per: number }[] }[];
}

const setupSchema: InputSchema<ProductionSetupInput> = {
  parse(raw) {
    const value = raw as ProductionSetupInput;
    const ok =
      isObject(raw) &&
      typeof value.orgUnitId === 'string' &&
      typeof value.goalId === 'string' &&
      text(value.faultTaskType, 40) &&
      text(value.maintenanceTaskType, 40) &&
      whole(value.oeeTargetPermille, 1, 1000) &&
      Array.isArray(value.machines) &&
      value.machines.length <= 100 &&
      value.machines.every(
        (machine) =>
          KEY.test(String(machine.key)) &&
          text(machine.name, 200) &&
          KEY.test(String(machine.kind)) &&
          whole(machine.capacityPerHour, 1, 1_000_000) &&
          machine.mtbfHours > 0 &&
          machine.mttrHours > 0 &&
          whole(machine.scrapRatePermille, 0, 1000) &&
          whole(machine.speedLossPermille, 0, 999) &&
          whole(machine.wearScrapPermille, 0, 100_000) &&
          whole(machine.maintenanceHours, 1, 168),
      ) &&
      Array.isArray(value.bills) &&
      value.bills.every(
        (bill) =>
          KEY.test(String(bill.productKind)) &&
          Array.isArray(bill.materials) &&
          bill.materials.every(
            (material) =>
              KEY.test(String(material.item)) &&
              whole(material.quantity, 1, 1_000_000) &&
              whole(material.per, 1, 1_000_000),
          ),
      );
    return ok ? { ok: true, value } : { ok: false, errors: { machines: 'invalid_format' } };
  },
  toJsonSchema: () => ({ type: 'object', description: 'Built from the scenario; not for agents.' }),
  sensitiveFields: () => [],
};

export const setupProductionAction = defineAction({
  name: 'production.setup',
  description:
    'Takes the machines and bills of materials of the scenario into the company when the ' +
    'simulation builds it. System only.',
  input: setupSchema,
  permission: SYSTEM,
  events: ['machine.registered'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    if (await findFactory(ctx.scope)) throw new ActionDeniedError('already_set_up');
    const now = ctx.clock.now();
    await ctx.scope.tx.insert(factories).values({
      tenantId: ctx.scope.tenantId,
      faultTaskType: input.faultTaskType,
      maintenanceTaskType: input.maintenanceTaskType,
      oeeTargetPermille: input.oeeTargetPermille,
      goalId: input.goalId,
      createdAt: now,
    });
    for (const [position, machine] of input.machines.entries()) {
      const id = randomUUID();
      await ctx.scope.tx.insert(machines).values({
        id,
        tenantId: ctx.scope.tenantId,
        key: machine.key,
        position,
        name: machine.name,
        kind: machine.kind,
        orgUnitId: input.orgUnitId,
        capacityPerHour: machine.capacityPerHour,
        mtbfHours: machine.mtbfHours,
        mttrHours: machine.mttrHours,
        scrapRatePermille: machine.scrapRatePermille,
        speedLossPermille: machine.speedLossPermille,
        wearScrapPermille: machine.wearScrapPermille,
        maintenanceHours: machine.maintenanceHours,
        ageHours: 0,
        state: 'idle',
        createdAt: now,
      });
      await ctx.record({
        subject: { type: 'machine', id },
        dataClass: 'internal',
        payload: {
          machineId: id,
          key: machine.key,
          kind: machine.kind,
          capacityPerHour: machine.capacityPerHour,
          orgUnitId: input.orgUnitId,
        },
      });
    }
    for (const bill of input.bills) {
      for (const material of bill.materials) {
        await ctx.scope.tx.insert(billOfMaterials).values({
          tenantId: ctx.scope.tenantId,
          productKind: bill.productKind,
          itemKey: material.item,
          quantity: material.quantity,
          per: material.per,
        });
      }
    }
    return { machines: input.machines.length };
  },
});

// ---------------------------------------------------------------- state for the module

export interface ProductionDue {
  machines: {
    id: string;
    key: string;
    kind: string;
    state: MachineState;
    ageHours: number;
    rules: {
      capacityPerHour: number;
      mtbfHours: number;
      mttrHours: number;
      scrapRatePermille: number;
      speedLossPermille: number;
      wearScrapPermille: number;
      maintenanceHours: number;
    };
    stop: 'fault' | 'maintenance' | null;
    order: {
      id: string;
      productKind: string;
      quantity: number;
      produced: number;
      good: number;
    } | null;
  }[];
  bills: Record<string, { item: string; quantity: number; per: number }[]>;
  stock: Record<string, number>;
  /** Supplier key of the last goods receipt per item key. */
  lastSupplier: Record<string, string>;
  faultTaskType: string;
}

export const productionDueAction = defineAction({
  name: 'production.due',
  description:
    'Reads what the machines need for the next hour: their state, the open order of each ' +
    'machine, bills of materials and stock. System only.',
  input: s.object({}),
  permission: SYSTEM,
  events: ['production.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx): Promise<ProductionDue | null> {
    const factory = await findFactory(ctx.scope);
    if (!factory) return null;
    const tenantId = ctx.scope.tenantId;
    const rows = await ctx.scope.tx.execute<{
      id: string;
      key: string;
      kind: string;
      state: MachineState;
      age_hours: number;
      capacity_per_hour: number;
      mtbf_hours: number;
      mttr_hours: number;
      scrap_rate_permille: number;
      speed_loss_permille: number;
      wear_scrap_permille: number;
      maintenance_hours: number;
      fault: boolean;
      maintenance: boolean;
    }>(sql`
      select m.*,
        exists (select 1 from machine_faults f where f.tenant_id = m.tenant_id
                and f.machine_id = m.id and f.state = 'open') as fault,
        exists (select 1 from machine_maintenances w where w.tenant_id = m.tenant_id
                and w.machine_id = m.id and w.state = 'running') as maintenance
      from machines m where m.tenant_id = ${tenantId} order by m.position`);
    const orders = await ctx.scope.tx.execute<{
      id: string;
      machine_id: string;
      product_kind: string;
      quantity: number;
      produced: number;
      good: number;
    }>(sql`
      select distinct on (machine_id) id, machine_id, product_kind, quantity, produced, good
      from production_orders where tenant_id = ${tenantId} and state = 'open'
      order by machine_id, number`);
    const bills = await ctx.scope.tx.execute<{
      product_kind: string;
      item_key: string;
      quantity: number;
      per: number;
    }>(sql`select product_kind, item_key, quantity, per from bill_of_materials
           where tenant_id = ${tenantId} order by product_kind, item_key`);
    const stock = await ctx.scope.tx.execute<{ key: string; quantity: number }>(
      sql`select key, quantity from stock_items where tenant_id = ${tenantId}`,
    );
    const suppliers = await ctx.scope.tx.execute<{ item_key: string; supplier_key: string }>(sql`
      select distinct on (i.key) i.key as item_key, s.key as supplier_key
      from goods_receipts g
      join purchase_orders o on o.tenant_id = g.tenant_id and o.id = g.order_id
      join suppliers s on s.tenant_id = o.tenant_id and s.id = o.supplier_id
      join stock_items i on i.tenant_id = g.tenant_id and i.id = g.item_id
      where g.tenant_id = ${tenantId} and g.deviation is null
      order by i.key, g.posted_at desc`);
    const billMap: ProductionDue['bills'] = {};
    for (const row of bills.rows) {
      (billMap[row.product_kind] ??= []).push({
        item: row.item_key,
        quantity: row.quantity,
        per: row.per,
      });
    }
    return {
      machines: rows.rows.map((row) => {
        const order = orders.rows.find((item) => item.machine_id === row.id);
        return {
          id: row.id,
          key: row.key,
          kind: row.kind,
          state: row.state,
          ageHours: Number(row.age_hours),
          rules: {
            capacityPerHour: row.capacity_per_hour,
            mtbfHours: Number(row.mtbf_hours),
            mttrHours: Number(row.mttr_hours),
            scrapRatePermille: row.scrap_rate_permille,
            speedLossPermille: row.speed_loss_permille,
            wearScrapPermille: row.wear_scrap_permille,
            maintenanceHours: row.maintenance_hours,
          },
          stop: row.fault ? 'fault' : row.maintenance ? 'maintenance' : null,
          order: order
            ? {
                id: order.id,
                productKind: order.product_kind,
                quantity: order.quantity,
                produced: order.produced,
                good: order.good,
              }
            : null,
        };
      }),
      bills: billMap,
      stock: Object.fromEntries(stock.rows.map((row) => [row.key, row.quantity])),
      lastSupplier: Object.fromEntries(
        suppliers.rows.map((row) => [row.item_key, row.supplier_key]),
      ),
      faultTaskType: factory.faultTaskType,
    };
  },
});

// ---------------------------------------------------------------- one hour of the machines

export interface RecordHourInput {
  tick: number;
  hourStart: string;
  machines: {
    machineId: string;
    orderId: string | null;
    result: MachineHourResult;
    /** The kind of fault and the repair time when the hour ended with a failure. */
    fault: { modeKey: string | null; modeName: string; repairHours: number } | null;
  }[];
}

const recordHourSchema: InputSchema<RecordHourInput> = {
  parse(raw) {
    const value = raw as RecordHourInput;
    const minutes = (n: unknown) => whole(n, 0, 60);
    const ok =
      isObject(raw) &&
      whole(value.tick, 0, 100_000_000) &&
      text(value.hourStart, 40) &&
      Array.isArray(value.machines) &&
      value.machines.every(
        (entry) =>
          typeof entry.machineId === 'string' &&
          (entry.orderId === null || typeof entry.orderId === 'string') &&
          isObject(entry.result) &&
          (MACHINE_STATES as readonly string[]).includes(entry.result.state) &&
          minutes(entry.result.plannedMinutes) &&
          minutes(entry.result.plannedDownMinutes) &&
          minutes(entry.result.unplannedDownMinutes) &&
          minutes(entry.result.productionMinutes) &&
          whole(entry.result.produced, 0, 10_000_000) &&
          whole(entry.result.scrap, 0, entry.result.produced) &&
          entry.result.good === entry.result.produced - entry.result.scrap &&
          typeof entry.result.ageHours === 'number' &&
          entry.result.ageHours >= 0 &&
          (entry.fault === null ||
            (isObject(entry.fault) &&
              text(entry.fault.modeName, 200) &&
              whole(entry.fault.repairHours, 1, 10_000))),
      );
    return ok ? { ok: true, value } : { ok: false, errors: { machines: 'invalid_format' } };
  },
  toJsonSchema: () => ({ type: 'object', description: 'Computed by the machine module.' }),
  sensitiveFields: () => [],
};

/** Description of a fault task: what, where, since when, and earlier faults of the same kind. */
async function faultDescription(
  ctx: ActionContext,
  machine: MachineRow,
  modeKey: string | null,
  modeName: string,
  note: string | null,
): Promise<string> {
  const earlier = await earlierFaults(ctx.scope, machine.id, modeKey, modeName, 3);
  const lines = [
    `Maschine: ${machine.name} (${machine.key}, machineId ${machine.id})`,
    `Störung: ${modeName}`,
    ...(note ? [`Meldung: ${note}`] : []),
    'Die Maschine steht, bis die Reparatur erledigt und im Logbuch dokumentiert ist ' +
      '(Ursache und Maßnahme).',
  ];
  if (earlier.length > 0) {
    lines.push('Frühere Störungen dieser Art (neueste zuerst):');
    for (const fault of earlier) {
      lines.push(
        `- ${fault.occurredAt.toISOString().slice(0, 16).replace('T', ' ')}: ` +
          (fault.log ? fault.log.slice(0, 400) : 'ohne Logbucheintrag'),
      );
    }
  } else {
    lines.push('Frühere Störungen dieser Art: keine.');
  }
  return lines.join('\n').slice(0, 4000);
}

/** A fault: the row, its task (assignment by rule) and the event. */
async function openFault(
  ctx: ActionContext,
  machine: MachineRow,
  fault: {
    modeKey: string | null;
    modeName: string;
    repairHours: number;
    source: 'rule' | 'manual';
    note: string | null;
    tick: number | null;
  },
  taskType: string,
  goalId: string,
): Promise<{ faultId: string; taskId: string }> {
  const description = await faultDescription(
    ctx,
    machine,
    fault.modeKey,
    fault.modeName,
    fault.note,
  );
  const taskId = await insertTask(ctx, {
    typeCode: taskType,
    goalId,
    ...(await unitOfType(ctx, taskType)),
    title: `Störung ${machine.name}: ${fault.modeName}`.slice(0, 200),
    description,
  });
  const faultId = randomUUID();
  const now = ctx.clock.now();
  await ctx.scope.tx.insert(machineFaults).values({
    id: faultId,
    tenantId: ctx.scope.tenantId,
    machineId: machine.id,
    taskId,
    modeKey: fault.modeKey,
    modeName: fault.modeName,
    source: fault.source,
    description: fault.note,
    repairHours: fault.repairHours,
    occurredAt: now,
    occurredTick: fault.tick,
    repairStartedTick: null,
    state: 'open',
    resolvedAt: null,
    reportedBy: ctx.actor.kind === 'system' ? null : ctx.actor.id,
  });
  await ctx.scope.tx.execute(
    sql`update machines set state = 'fault'
        where tenant_id = ${ctx.scope.tenantId} and id = ${machine.id}`,
  );
  await ctx.record({
    name: fault.source === 'rule' ? 'machine_fault.raised' : 'machine_fault.reported',
    subject: { type: 'machine', id: machine.id },
    dataClass: 'internal',
    payload: {
      faultId,
      taskId,
      machineId: machine.id,
      machineKey: machine.key,
      modeKey: fault.modeKey,
      repairHours: fault.repairHours,
    },
    details: { modeName: fault.modeName, ...(fault.note ? { description: fault.note } : {}) },
  });
  return { faultId, taskId };
}

export const recordHourAction = defineAction({
  name: 'production.record_hour',
  description:
    'Records one hour of the machines as computed by the rule set: machine data, production ' +
    'of the orders, material taken from stock, and faults. System only.',
  input: recordHourSchema,
  permission: SYSTEM,
  events: [
    'machine.data_recorded',
    'production_order.completed',
    'machine_fault.raised',
    'task.created',
    'stock.issued',
    ...MINIMUM_EVENTS,
  ],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const factory = await requireFactory(ctx);
    const tenantId = ctx.scope.tenantId;
    const hourStart = new Date(input.hourStart);
    const use = new Map<string, number>();
    let records = 0;
    for (const entry of input.machines) {
      const machine = await requireMachine(ctx, entry.machineId);
      const { result } = entry;
      const changed = machine.state !== result.state;
      if (result.plannedMinutes > 0 || result.produced > 0 || changed || entry.fault) {
        await ctx.scope.tx.insert(machineHours).values({
          tenantId,
          machineId: machine.id,
          tick: input.tick,
          hourStart,
          state: result.state,
          plannedMinutes: result.plannedMinutes,
          plannedDownMinutes: result.plannedDownMinutes,
          unplannedDownMinutes: result.unplannedDownMinutes,
          productionMinutes: result.productionMinutes,
          produced: result.produced,
          good: result.good,
          scrap: result.scrap,
          orderId: entry.orderId,
        });
        await ctx.record({
          name: 'machine.data_recorded',
          subject: { type: 'machine', id: machine.id },
          dataClass: 'internal',
          payload: {
            machineId: machine.id,
            machineKey: machine.key,
            tick: input.tick,
            state: result.state,
            plannedMinutes: result.plannedMinutes,
            plannedDownMinutes: result.plannedDownMinutes,
            unplannedDownMinutes: result.unplannedDownMinutes,
            productionMinutes: result.productionMinutes,
            produced: result.produced,
            good: result.good,
            scrap: result.scrap,
          },
        });
        records += 1;
      }
      await ctx.scope.tx.execute(
        sql`update machines set age_hours = ${result.ageHours}, state = ${result.state}
            where tenant_id = ${tenantId} and id = ${machine.id}`,
      );
      machine.state = result.state;

      if (entry.orderId && result.produced > 0) {
        const order = (
          await ctx.scope.tx.execute<{
            id: string;
            number: number;
            product_kind: string;
            quantity: number;
            produced: number;
            good: number;
            scrap: number;
          }>(sql`select id, number, product_kind, quantity, produced, good, scrap
                 from production_orders where tenant_id = ${tenantId} and id = ${entry.orderId}
                   and machine_id = ${machine.id} and state = 'open' for update`)
        ).rows[0];
        if (!order) throw new InvalidInputError({ orderId: 'not_found' });
        const produced = order.produced + result.produced;
        const good = order.good + result.good;
        const bill = await ctx.scope.tx.execute<{
          item_key: string;
          quantity: number;
          per: number;
        }>(
          sql`select item_key, quantity, per from bill_of_materials
              where tenant_id = ${tenantId} and product_kind = ${order.product_kind}`,
        );
        for (const material of bill.rows) {
          const more =
            materialUse(produced, material.quantity, material.per) -
            materialUse(order.produced, material.quantity, material.per);
          if (more > 0) use.set(material.item_key, (use.get(material.item_key) ?? 0) + more);
        }
        const done = good >= order.quantity;
        await ctx.scope.tx.execute(sql`
          update production_orders set produced = ${produced}, good = ${good},
            scrap = ${order.scrap + result.scrap},
            state = ${done ? 'done' : 'open'}, done_at = ${done ? ctx.clock.now() : null}
          where tenant_id = ${tenantId} and id = ${order.id}`);
        if (done) {
          await ctx.record({
            name: 'production_order.completed',
            subject: { type: 'production_order', id: order.id },
            dataClass: 'internal',
            payload: {
              orderId: order.id,
              number: order.number,
              machineId: machine.id,
              productKind: order.product_kind,
              quantity: order.quantity,
              produced,
              good,
            },
          });
        }
      }

      if (entry.fault) {
        await openFault(
          ctx,
          machine,
          { ...entry.fault, source: 'rule', note: null, tick: input.tick },
          factory.faultTaskType,
          factory.goalId,
        );
      }
    }

    // Material in whole units per item and step, through the stock (Task_19).
    if (use.size > 0) {
      const items = await stockItems(ctx.scope, { forUpdate: true });
      for (const [key, quantity] of use) {
        const item = items.find((row) => row.key === key);
        if (!item) throw new InvalidInputError({ material: 'not_found' });
        await moveStock(ctx, item, {
          kind: 'issue',
          quantity: -quantity,
          key: `production:${input.tick}:${key}`,
          event: 'stock.issued',
          reason: 'Fertigung',
        });
        await checkMinimum(ctx, item.id);
      }
    }
    if (records === 0 && use.size === 0 && !input.machines.some((entry) => entry.fault)) {
      throw new ActionDeniedError('nothing_due');
    }
    return { records, materials: use.size };
  },
});

// ---------------------------------------------------------------- repair and maintenance

/** The logbook entry from the documentation of a task, with its origin. */
async function writeLog(
  ctx: ActionContext,
  entry: {
    machineId: string;
    taskId: string;
    faultId: string | null;
    maintenanceId: string | null;
  },
): Promise<string | null> {
  const task = (
    await ctx.scope.tx.execute<{ documentation: string | null; assignee_id: string | null }>(
      sql`select documentation, assignee_id from tasks
          where tenant_id = ${ctx.scope.tenantId} and id = ${entry.taskId}`,
    )
  ).rows[0];
  if (!task?.documentation || !task.assignee_id) return null;
  const author = (
    await ctx.scope.tx.execute<{ kind: 'human' | 'agent' }>(
      sql`select kind from actors where tenant_id = ${ctx.scope.tenantId} and id = ${task.assignee_id}`,
    )
  ).rows[0];
  const id = randomUUID();
  await ctx.scope.tx.insert(machineLogEntries).values({
    id,
    tenantId: ctx.scope.tenantId,
    machineId: entry.machineId,
    faultId: entry.faultId,
    maintenanceId: entry.maintenanceId,
    taskId: entry.taskId,
    text: task.documentation,
    authorId: task.assignee_id,
    authorKind: author?.kind ?? 'human',
    createdAt: ctx.clock.now(),
  });
  return id;
}

export const settleProductionAction = defineAction({
  name: 'production.settle',
  description:
    'Starts and ends repairs and maintenance by the state of their tasks: the work starts ' +
    'when the task is accepted; the machine runs again after the time of the work and with ' +
    'the logbook entry. System only.',
  input: s.object({ tick: s.integer({ min: 0, max: 100_000_000 }) }),
  permission: SYSTEM,
  events: [
    'machine_fault.repair_started',
    'machine_fault.resolved',
    'machine_maintenance.started',
    'machine_maintenance.finished',
  ],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const tenantId = ctx.scope.tenantId;
    let changes = 0;
    const faults = await ctx.scope.tx.execute<{
      id: string;
      machine_id: string;
      task_id: string;
      repair_hours: number;
      repair_started_tick: number | null;
      task_state: string;
    }>(sql`
      select f.id, f.machine_id, f.task_id, f.repair_hours, f.repair_started_tick,
             t.state as task_state
      from machine_faults f join tasks t on t.tenant_id = f.tenant_id and t.id = f.task_id
      where f.tenant_id = ${tenantId} and f.state = 'open' order by f.occurred_at
      for update of f`);
    for (const fault of faults.rows) {
      let started = fault.repair_started_tick;
      if (started === null && TAKEN.includes(fault.task_state)) {
        started = input.tick;
        await ctx.scope.tx.execute(sql`update machine_faults set repair_started_tick = ${started}
                                       where tenant_id = ${tenantId} and id = ${fault.id}`);
        await ctx.record({
          name: 'machine_fault.repair_started',
          subject: { type: 'machine', id: fault.machine_id },
          dataClass: 'internal',
          payload: { faultId: fault.id, taskId: fault.task_id, machineId: fault.machine_id },
        });
        changes += 1;
      }
      if (
        started !== null &&
        input.tick - started >= fault.repair_hours &&
        DOCUMENTED.includes(fault.task_state)
      ) {
        const logId = await writeLog(ctx, {
          machineId: fault.machine_id,
          taskId: fault.task_id,
          faultId: fault.id,
          maintenanceId: null,
        });
        await ctx.scope.tx.execute(sql`
          update machine_faults set state = 'resolved', resolved_at = ${ctx.clock.now()}
          where tenant_id = ${tenantId} and id = ${fault.id}`);
        await ctx.scope.tx.execute(sql`update machines set state = 'idle'
                                       where tenant_id = ${tenantId} and id = ${fault.machine_id}`);
        await ctx.record({
          name: 'machine_fault.resolved',
          subject: { type: 'machine', id: fault.machine_id },
          dataClass: 'internal',
          payload: {
            faultId: fault.id,
            taskId: fault.task_id,
            machineId: fault.machine_id,
            logEntryId: logId,
            hours: input.tick - started,
          },
        });
        changes += 1;
      }
    }

    const works = await ctx.scope.tx.execute<{
      id: string;
      machine_id: string;
      task_id: string;
      hours: number;
      started_tick: number | null;
      state: 'requested' | 'running';
      task_state: string;
      faulted: boolean;
    }>(sql`
      select w.id, w.machine_id, w.task_id, w.hours, w.started_tick, w.state,
             t.state as task_state,
             exists (select 1 from machine_faults f where f.tenant_id = w.tenant_id
                     and f.machine_id = w.machine_id and f.state = 'open') as faulted
      from machine_maintenances w join tasks t on t.tenant_id = w.tenant_id and t.id = w.task_id
      where w.tenant_id = ${tenantId} and w.state in ('requested', 'running')
      order by w.requested_at for update of w`);
    for (const work of works.rows) {
      let started = work.started_tick;
      if (work.state === 'requested' && TAKEN.includes(work.task_state) && !work.faulted) {
        started = input.tick;
        await ctx.scope.tx.execute(sql`
          update machine_maintenances set state = 'running', started_tick = ${started}
          where tenant_id = ${tenantId} and id = ${work.id}`);
        await ctx.scope.tx.execute(sql`update machines set state = 'maintenance'
                                       where tenant_id = ${tenantId} and id = ${work.machine_id}`);
        await ctx.record({
          name: 'machine_maintenance.started',
          subject: { type: 'machine', id: work.machine_id },
          dataClass: 'internal',
          payload: { maintenanceId: work.id, taskId: work.task_id, machineId: work.machine_id },
        });
        changes += 1;
      }
      if (
        started !== null &&
        input.tick - started >= work.hours &&
        DOCUMENTED.includes(work.task_state)
      ) {
        const logId = await writeLog(ctx, {
          machineId: work.machine_id,
          taskId: work.task_id,
          faultId: null,
          maintenanceId: work.id,
        });
        await ctx.scope.tx.execute(sql`
          update machine_maintenances set state = 'done', finished_at = ${ctx.clock.now()}
          where tenant_id = ${tenantId} and id = ${work.id}`);
        // A maintenance renews the machine (research, section 3.1).
        await ctx.scope.tx.execute(sql`update machines set state = 'idle', age_hours = 0
                                       where tenant_id = ${tenantId} and id = ${work.machine_id}`);
        await ctx.record({
          name: 'machine_maintenance.finished',
          subject: { type: 'machine', id: work.machine_id },
          dataClass: 'internal',
          payload: {
            maintenanceId: work.id,
            taskId: work.task_id,
            machineId: work.machine_id,
            logEntryId: logId,
          },
        });
        changes += 1;
      }
    }
    if (changes === 0) throw new ActionDeniedError('nothing_due');
    return { changes };
  },
});

// ---------------------------------------------------------------- people

export const createProductionOrderAction = defineAction({
  name: 'production_order.create',
  description:
    'Puts a production order on a machine: product kind and the number of good pieces. The ' +
    'machine makes it in its shifts and takes the material of the bill of materials from stock.',
  input: s.object({
    machineId: s.uuid({ description: 'The machine.' }),
    productKind: s.string({ pattern: KEY, description: 'Product kind.' }),
    quantity: s.integer({ min: 1, max: 10_000_000, description: 'Good pieces wanted.' }),
  }),
  permission: 'production_order.create',
  locate: atMachine,
  events: ['production_order.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const machine = await requireMachine(ctx, input.machineId);
    return createProductionOrder(ctx, {
      machineId: machine.id,
      productKind: input.productKind,
      quantity: input.quantity,
      salesOrderId: null,
    });
  },
});

/**
 * Puts a production order on a machine (Task_21); Task_26 also for an order of
 * a customer (`salesOrderId`, at most one per order). Records
 * `production_order.created`: an action that calls it lists that event.
 */
export async function createProductionOrder(
  ctx: ActionContext,
  input: { machineId: string; productKind: string; quantity: number; salesOrderId: string | null },
): Promise<{ orderId: string; number: string }> {
  const bill = await ctx.scope.tx.execute<{ n: number }>(
    sql`select count(*)::int as n from bill_of_materials
        where tenant_id = ${ctx.scope.tenantId} and product_kind = ${input.productKind}`,
  );
  if ((bill.rows[0]?.n ?? 0) === 0) throw new InvalidInputError({ productKind: 'not_found' });
  const next = await ctx.scope.tx.execute<{ n: number }>(
    sql`select coalesce(max(number), 0)::int + 1 as n from production_orders
        where tenant_id = ${ctx.scope.tenantId}`,
  );
  const number = next.rows[0]?.n ?? 1;
  const id = randomUUID();
  await ctx.scope.tx.insert(productionOrders).values({
    id,
    tenantId: ctx.scope.tenantId,
    number,
    machineId: input.machineId,
    productKind: input.productKind,
    quantity: input.quantity,
    produced: 0,
    good: 0,
    scrap: 0,
    state: 'open',
    createdBy: ctx.actor.kind === 'system' ? input.machineId : ctx.actor.id,
    createdAt: ctx.clock.now(),
    doneAt: null,
    salesOrderId: input.salesOrderId,
  });
  await ctx.record({
    name: 'production_order.created',
    subject: { type: 'production_order', id },
    dataClass: 'internal',
    payload: {
      orderId: id,
      number,
      machineId: input.machineId,
      productKind: input.productKind,
      quantity: input.quantity,
      ...(input.salesOrderId ? { salesOrderId: input.salesOrderId } : {}),
    },
  });
  return { orderId: id, number: `F-${String(number).padStart(4, '0')}` };
}

export const reportFaultAction = defineAction({
  name: 'machine_fault.report',
  description:
    'Reports a fault of a machine by hand. The machine stops; a task "Störmeldung" goes to ' +
    'maintenance by rule and shows earlier faults of the machine.',
  input: s.object({
    machineId: s.uuid({ description: 'The machine.' }),
    description: s.string({ minLength: 10, maxLength: 2000, description: 'What is wrong.' }),
  }),
  permission: 'machine_fault.report',
  locate: atMachine,
  events: ['machine_fault.reported', 'task.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const factory = await requireFactory(ctx);
    const machine = await requireMachine(ctx, input.machineId);
    const open = await ctx.scope.tx.execute<{ id: string }>(
      sql`select id from machine_faults where tenant_id = ${ctx.scope.tenantId}
          and machine_id = ${machine.id} and state = 'open'`,
    );
    if (open.rows[0]) throw new ActionDeniedError('already_faulted');
    const fault = await openFault(
      ctx,
      machine,
      {
        modeKey: null,
        modeName: 'Manuelle Störmeldung',
        repairHours: Math.max(1, Math.ceil(machine.mttrHours)),
        source: 'manual',
        note: input.description,
        tick: null,
      },
      factory.faultTaskType,
      factory.goalId,
    );
    return fault;
  },
});

export const requestMaintenanceAction = defineAction({
  name: 'machine_maintenance.request',
  description:
    'Asks for a maintenance of a machine: a task "Wartung" goes to maintenance by rule. ' +
    'When it is accepted the machine stops for the planned time; afterwards its wear is reset.',
  input: s.object({
    machineId: s.uuid({ description: 'The machine.' }),
    note: s.optional(s.string({ maxLength: 1000, description: 'What should be looked at.' })),
  }),
  permission: 'machine_maintenance.request',
  locate: atMachine,
  events: ['machine_maintenance.requested', 'task.created'],
  effect: 'write',
  external: false,
  approval: 'none',
  async handler(ctx, input) {
    const factory = await requireFactory(ctx);
    const machine = await requireMachine(ctx, input.machineId);
    const open = await ctx.scope.tx.execute<{ id: string }>(
      sql`select id from machine_maintenances where tenant_id = ${ctx.scope.tenantId}
          and machine_id = ${machine.id} and state in ('requested', 'running')`,
    );
    if (open.rows[0]) throw new ActionDeniedError('already_requested');
    const taskId = await insertTask(ctx, {
      typeCode: factory.maintenanceTaskType,
      goalId: factory.goalId,
      ...(await unitOfType(ctx, factory.maintenanceTaskType)),
      title: `Wartung ${machine.name}`.slice(0, 200),
      description: [
        `Maschine: ${machine.name} (${machine.key}, machineId ${machine.id})`,
        `Geplanter Stillstand: ${machine.maintenanceHours} h ab Annahme.`,
        `Laufzeit seit der letzten Wartung: ${Math.round(machine.ageHours)} h.`,
        ...(input.note ? [`Hinweis: ${input.note}`] : []),
        'Abschluss mit Logbucheintrag (was geprüft und getauscht wurde).',
      ].join('\n'),
    });
    const id = randomUUID();
    await ctx.scope.tx.insert(machineMaintenances).values({
      id,
      tenantId: ctx.scope.tenantId,
      machineId: machine.id,
      taskId,
      hours: machine.maintenanceHours,
      requestedBy: ctx.actor.kind === 'system' ? machine.id : ctx.actor.id,
      requestedAt: ctx.clock.now(),
      startedTick: null,
      state: 'requested',
      finishedAt: null,
    });
    await ctx.record({
      name: 'machine_maintenance.requested',
      subject: { type: 'machine', id: machine.id },
      dataClass: 'internal',
      payload: {
        maintenanceId: id,
        taskId,
        machineId: machine.id,
        hours: machine.maintenanceHours,
      },
    });
    return { maintenanceId: id, taskId };
  },
});

// ---------------------------------------------------------------- reading tools

export const viewMachineAction = defineAction({
  name: 'machine.view',
  description:
    'Shows a machine: state, production hours since the last maintenance, the overall ' +
    'equipment effectiveness of today and of seven days with its factors, the last hours of ' +
    'machine data, open faults and maintenance. Read only; nothing here changes a machine.',
  input: s.object({ machineId: s.uuid({ description: 'The machine (machineId).' }) }),
  permission: 'machine.read',
  locate: atMachine,
  events: ['machine.viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input): Promise<ToolContent<Record<string, unknown>>> {
    await requireMachine(ctx, input.machineId);
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: await machineToolView(ctx.scope, input.machineId, ctx.clock.now()),
    };
  },
});

export const faultHistoryAction = defineAction({
  name: 'machine_fault.history',
  description:
    'Earlier faults of a machine with their logbook entries (cause and measure), newest ' +
    'first; with modeKey only faults of that kind. Read only.',
  input: s.object({
    machineId: s.uuid({ description: 'The machine (machineId).' }),
    modeKey: s.optional(s.string({ pattern: KEY, description: 'Kind.' })),
  }),
  permission: 'machine.read',
  locate: atMachine,
  events: ['machine_fault.history_viewed'],
  effect: 'read',
  external: false,
  approval: 'none',
  async handler(ctx, input): Promise<ToolContent<Record<string, unknown>>> {
    const machine = await requireMachine(ctx, input.machineId);
    const faults = await earlierFaults(ctx.scope, machine.id, input.modeKey ?? null, null, 10);
    return {
      origin: 'internal',
      dataClass: 'internal',
      data: {
        machine: machine.name,
        faults: faults.map((fault) => ({
          occurredAt: fault.occurredAt.toISOString(),
          kind: fault.modeName,
          state: fault.state,
          logbook: fault.log,
          logbookBy: fault.logAuthorKind,
        })),
      },
    };
  },
});

export const PRODUCTION_ACTIONS: ActionDefinition[] = [
  setupProductionAction,
  productionDueAction,
  recordHourAction,
  settleProductionAction,
  createProductionOrderAction,
  reportFaultAction,
  requestMaintenanceAction,
  viewMachineAction,
  faultHistoryAction,
] as ActionDefinition[];
