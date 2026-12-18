import { and, asc, desc, eq, gte, inArray } from 'drizzle-orm';
import {
  oeeOf,
  totalsOf,
  type EventActor,
  type MachineFaultView,
  type MachineHourView,
  type MachineLogView,
  type MachineMaintenanceView,
  type MachineState,
  type MachineTileRow,
  type MachineView,
  type MachinesTileView,
  type OeeFigure,
  type OeeTileView,
  type ProductionOrderView,
} from '@industryfour/core';
import { tenantTimeZone } from '../costs/cost-repository.ts';
import type { TenantScope } from '../db/database.ts';
import {
  actors,
  factories,
  machineFaults,
  machineHours,
  machineLogEntries,
  machineMaintenances,
  machines,
  marketProductKinds,
  productionOrders,
  tasks,
} from '../db/schema.ts';
import { actorMay, placeTree } from '../projects/project-repository.ts';

/**
 * Reading production (Task_21): machines, their hours, faults, maintenance and
 * logbook. The overall equipment effectiveness is computed here from the hour
 * records on every request (research Task_21, section 2), never stored.
 */

export type MachineRow = typeof machines.$inferSelect;

export async function findFactory(scope: TenantScope) {
  const [row] = await scope.tx
    .select()
    .from(factories)
    .where(eq(factories.tenantId, scope.tenantId));
  return row ?? null;
}

export async function findMachine(scope: TenantScope, id: string): Promise<MachineRow | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await scope.tx
    .select()
    .from(machines)
    .where(and(eq(machines.tenantId, scope.tenantId), eq(machines.id, id)));
  return row ? { ...row, ageHours: Number(row.ageHours), mttrHours: Number(row.mttrHours) } : null;
}

export async function listMachines(scope: TenantScope): Promise<MachineRow[]> {
  return scope.tx
    .select()
    .from(machines)
    .where(eq(machines.tenantId, scope.tenantId))
    .orderBy(asc(machines.position));
}

/** The machines the actor may read (`machine.read` on the machine or a unit above it). */
export async function visibleMachines(
  scope: TenantScope,
  actor: EventActor,
): Promise<MachineRow[]> {
  const all = await listMachines(scope);
  if (all.length === 0) return [];
  const tree = await placeTree(scope);
  const visible: MachineRow[] = [];
  for (const machine of all) {
    const decision = await actorMay(
      scope,
      actor,
      'machine.read',
      [{ type: 'machine', id: machine.id }],
      tree,
    );
    if (decision.allowed) visible.push(machine);
  }
  return visible;
}

export interface EarlierFault {
  id: string;
  occurredAt: Date;
  modeName: string;
  state: 'open' | 'resolved';
  log: string | null;
  logAuthorKind: 'human' | 'agent' | null;
}

/**
 * Earlier faults of a machine, newest first, with their logbook entries; of
 * one kind when `modeKey` (rule faults) or `modeName` (manual ones) is given.
 */
export async function earlierFaults(
  scope: TenantScope,
  machineId: string,
  modeKey: string | null,
  modeName: string | null,
  limit: number,
): Promise<EarlierFault[]> {
  const rows = await scope.tx
    .select({
      fault: machineFaults,
      log: machineLogEntries.text,
      kind: machineLogEntries.authorKind,
    })
    .from(machineFaults)
    .leftJoin(
      machineLogEntries,
      and(
        eq(machineLogEntries.tenantId, machineFaults.tenantId),
        eq(machineLogEntries.faultId, machineFaults.id),
      ),
    )
    .where(
      and(
        eq(machineFaults.tenantId, scope.tenantId),
        eq(machineFaults.machineId, machineId),
        ...(modeKey !== null
          ? [eq(machineFaults.modeKey, modeKey)]
          : modeName !== null
            ? [eq(machineFaults.modeName, modeName)]
            : []),
      ),
    )
    .orderBy(desc(machineFaults.occurredAt))
    .limit(limit);
  return rows.map(({ fault, log, kind }) => ({
    id: fault.id,
    occurredAt: fault.occurredAt,
    modeName: fault.modeName,
    state: fault.state,
    log: log ?? null,
    logAuthorKind: kind ?? null,
  }));
}

/** Start of the company day of `now` in its time zone. */
export function dayStartOf(now: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const since = (part('hour') * 3600 + part('minute') * 60 + part('second')) * 1000;
  return new Date(now.getTime() - since - now.getMilliseconds());
}

async function hoursSince(scope: TenantScope, machineIds: string[], since: Date) {
  if (machineIds.length === 0) return [];
  return scope.tx
    .select()
    .from(machineHours)
    .where(
      and(
        eq(machineHours.tenantId, scope.tenantId),
        inArray(machineHours.machineId, machineIds),
        gte(machineHours.hourStart, since),
      ),
    )
    .orderBy(asc(machineHours.tick));
}

/** OEE of several machines together: PRI·GQ summed per machine over the planned busy time. */
function combinedOee(
  rows: (typeof machineHours.$inferSelect)[],
  list: MachineRow[],
): OeeFigure & { plannedBusyMinutes: number } {
  let pbt = 0;
  let apt = 0;
  let nominal = 0;
  let nominalGood = 0;
  let produced = 0;
  let good = 0;
  for (const machine of list) {
    const own = rows.filter((row) => row.machineId === machine.id);
    const totals = totalsOf(own);
    const perPiece = 60 / machine.capacityPerHour;
    pbt += totals.plannedBusyMinutes;
    apt += totals.productionMinutes;
    nominal += perPiece * totals.produced;
    nominalGood += perPiece * totals.good;
    produced += totals.produced;
    good += totals.good;
  }
  return {
    plannedBusyMinutes: pbt,
    availability: pbt > 0 ? apt / pbt : null,
    performance: apt > 0 ? nominal / apt : null,
    quality: produced > 0 ? good / produced : null,
    oee: pbt > 0 ? nominalGood / pbt : null,
  };
}

async function actorNames(scope: TenantScope): Promise<Map<string, string>> {
  const rows = await scope.tx
    .select({ id: actors.id, name: actors.displayName })
    .from(actors)
    .where(eq(actors.tenantId, scope.tenantId));
  return new Map(rows.map((row) => [row.id, row.name]));
}

async function openFaultsOf(scope: TenantScope) {
  return scope.tx
    .select({ fault: machineFaults, assigneeId: tasks.assigneeId })
    .from(machineFaults)
    .innerJoin(
      tasks,
      and(eq(tasks.tenantId, machineFaults.tenantId), eq(tasks.id, machineFaults.taskId)),
    )
    .where(and(eq(machineFaults.tenantId, scope.tenantId), eq(machineFaults.state, 'open')));
}

async function tileRows(scope: TenantScope, list: MachineRow[], now: Date) {
  const names = await actorNames(scope);
  const open = await openFaultsOf(scope);
  const recent = await hoursSince(
    scope,
    list.map((machine) => machine.id),
    new Date(now.getTime() - 2 * 3_600_000),
  );
  return list.map((machine): MachineTileRow => {
    const fault = open.find((row) => row.fault.machineId === machine.id);
    const last = recent.filter((row) => row.machineId === machine.id).at(-1);
    return {
      id: machine.id,
      key: machine.key,
      name: machine.name,
      kind: machine.kind,
      state: machine.state,
      piecesPerHour: machine.state === 'running' ? (last?.produced ?? 0) : 0,
      faultSince: fault ? fault.fault.occurredAt.toISOString() : null,
      faultAssignee: fault?.assigneeId ? (names.get(fault.assigneeId) ?? null) : null,
    };
  });
}

/**
 * Task_28: OEE of all machines of the company since the start (comparison of
 * the firms); null without planned busy time.
 */
export async function companyOee(scope: TenantScope): Promise<number | null> {
  const list = await scope.tx.select().from(machines).where(eq(machines.tenantId, scope.tenantId));
  if (list.length === 0) return null;
  const rows = await hoursSince(
    scope,
    list.map((machine) => machine.id),
    new Date(0),
  );
  return combinedOee(rows, list).oee;
}

/** The tiles "Maschinen" and "Gesamtanlageneffektivität" for this viewer. */
export async function machineTiles(
  scope: TenantScope,
  actor: EventActor,
  now: Date,
  timeZone: string,
): Promise<{ machines: MachinesTileView | null; oee: OeeTileView | null }> {
  const list = await visibleMachines(scope, actor);
  const factory = await findFactory(scope);
  if (list.length === 0 || !factory) return { machines: null, oee: null };
  const today = await hoursSince(
    scope,
    list.map((machine) => machine.id),
    dayStartOf(now, timeZone),
  );
  return {
    machines: { machines: await tileRows(scope, list, now) },
    oee: { ...combinedOee(today, list), targetPermille: factory.oeeTargetPermille },
  };
}

function hourView(row: typeof machineHours.$inferSelect): MachineHourView {
  return {
    tick: row.tick,
    hourStart: row.hourStart.toISOString(),
    state: row.state,
    plannedMinutes: row.plannedMinutes,
    plannedDownMinutes: row.plannedDownMinutes,
    unplannedDownMinutes: row.unplannedDownMinutes,
    productionMinutes: row.productionMinutes,
    produced: row.produced,
    good: row.good,
    scrap: row.scrap,
  };
}

const orderNumber = (number: number) => `F-${String(number).padStart(4, '0')}`;

/** Production orders, newest first; of one machine with `machineId`. */
export async function orderViews(
  scope: TenantScope,
  machineIds: string[],
): Promise<ProductionOrderView[]> {
  if (machineIds.length === 0) return [];
  const rows = await scope.tx
    .select({ order: productionOrders, name: marketProductKinds.name })
    .from(productionOrders)
    .leftJoin(
      marketProductKinds,
      and(
        eq(marketProductKinds.tenantId, productionOrders.tenantId),
        eq(marketProductKinds.key, productionOrders.productKind),
      ),
    )
    .where(
      and(
        eq(productionOrders.tenantId, scope.tenantId),
        inArray(productionOrders.machineId, machineIds),
      ),
    )
    .orderBy(desc(productionOrders.number))
    .limit(50);
  return rows.map(({ order, name }) => ({
    id: order.id,
    number: orderNumber(order.number),
    machineId: order.machineId,
    productKind: order.productKind,
    productName: name ?? order.productKind,
    quantity: order.quantity,
    produced: order.produced,
    good: order.good,
    scrap: order.scrap,
    state: order.state,
    createdAt: order.createdAt.toISOString(),
  }));
}

/** The page of one machine. */
export async function machineView(
  scope: TenantScope,
  machine: MachineRow,
  now: Date,
  timeZone: string,
): Promise<MachineView> {
  const names = await actorNames(scope);
  const dayStart = dayStartOf(now, timeZone);
  const week = await hoursSince(scope, [machine.id], new Date(dayStart.getTime() - 6 * 86_400_000));
  const today = week.filter((row) => row.hourStart >= dayStart);
  const logRows = await scope.tx
    .select()
    .from(machineLogEntries)
    .where(
      and(
        eq(machineLogEntries.tenantId, scope.tenantId),
        eq(machineLogEntries.machineId, machine.id),
      ),
    )
    .orderBy(desc(machineLogEntries.createdAt));
  const faultRows = await scope.tx
    .select({ fault: machineFaults, taskState: tasks.state, assigneeId: tasks.assigneeId })
    .from(machineFaults)
    .leftJoin(
      tasks,
      and(eq(tasks.tenantId, machineFaults.tenantId), eq(tasks.id, machineFaults.taskId)),
    )
    .where(and(eq(machineFaults.tenantId, scope.tenantId), eq(machineFaults.machineId, machine.id)))
    .orderBy(desc(machineFaults.occurredAt))
    .limit(30);
  const workRows = await scope.tx
    .select({ work: machineMaintenances, taskState: tasks.state })
    .from(machineMaintenances)
    .leftJoin(
      tasks,
      and(
        eq(tasks.tenantId, machineMaintenances.tenantId),
        eq(tasks.id, machineMaintenances.taskId),
      ),
    )
    .where(
      and(
        eq(machineMaintenances.tenantId, scope.tenantId),
        eq(machineMaintenances.machineId, machine.id),
      ),
    )
    .orderBy(desc(machineMaintenances.requestedAt))
    .limit(30);
  const faultNames = new Map(faultRows.map(({ fault }) => [fault.id, fault.modeName]));
  const logbook = logRows.map((entry): MachineLogView => ({
    id: entry.id,
    taskId: entry.taskId,
    kind: entry.faultId ? 'fault' : 'maintenance',
    about: entry.faultId ? (faultNames.get(entry.faultId) ?? null) : null,
    text: entry.text,
    authorName: names.get(entry.authorId) ?? entry.authorId,
    authorKind: entry.authorKind,
    createdAt: entry.createdAt.toISOString(),
  }));
  return {
    id: machine.id,
    key: machine.key,
    name: machine.name,
    kind: machine.kind,
    state: machine.state,
    capacityPerHour: machine.capacityPerHour,
    ageHours: Number(machine.ageHours),
    maintenanceHours: machine.maintenanceHours,
    today: oeeOf(totalsOf(today), machine.capacityPerHour),
    lastSevenDays: oeeOf(totalsOf(week), machine.capacityPerHour),
    hours: week.slice(-24).map(hourView),
    faults: faultRows.map(({ fault, taskState, assigneeId }): MachineFaultView => ({
      id: fault.id,
      taskId: fault.taskId,
      modeKey: fault.modeKey,
      modeName: fault.modeName,
      source: fault.source,
      description: fault.description,
      state: fault.state,
      occurredAt: fault.occurredAt.toISOString(),
      resolvedAt: fault.resolvedAt?.toISOString() ?? null,
      repairHours: fault.repairHours,
      taskState: taskState ?? null,
      assigneeName: assigneeId ? (names.get(assigneeId) ?? null) : null,
      log: logbook.find((entry) => entry.taskId === fault.taskId) ?? null,
    })),
    maintenances: workRows.map(({ work, taskState }): MachineMaintenanceView => ({
      id: work.id,
      taskId: work.taskId,
      state: work.state,
      hours: work.hours,
      requestedAt: work.requestedAt.toISOString(),
      finishedAt: work.finishedAt?.toISOString() ?? null,
      taskState: taskState ?? null,
    })),
    orders: await orderViews(scope, [machine.id]),
    logbook,
  };
}

/** What the agent tool `machine.view` gives: the page in short, without ids of people. */
export async function machineToolView(
  scope: TenantScope,
  machineId: string,
  now: Date,
): Promise<Record<string, unknown>> {
  const machine = (await findMachine(scope, machineId))!;
  // The company's time zone decides what "today" is.
  const view = await machineView(scope, machine, now, await tenantTimeZone(scope));
  const percent = (value: number | null) => (value === null ? null : Math.round(value * 1000) / 10);
  const figure = (value: OeeFigure) => ({
    oeePercent: percent(value.oee),
    availabilityPercent: percent(value.availability),
    performancePercent: percent(value.performance),
    qualityPercent: percent(value.quality),
  });
  return {
    machine: view.name,
    key: view.key,
    kind: view.kind,
    state: view.state as MachineState,
    capacityPerHour: view.capacityPerHour,
    productionHoursSinceMaintenance: Math.round(view.ageHours * 10) / 10,
    maintenanceStopHours: view.maintenanceHours,
    today: figure(view.today),
    lastSevenDays: figure(view.lastSevenDays),
    lastHours: view.hours.slice(-8).map((hour) => ({
      hourStart: hour.hourStart,
      state: hour.state,
      produced: hour.produced,
      scrap: hour.scrap,
      downMinutes: hour.unplannedDownMinutes,
    })),
    openFaults: view.faults
      .filter((fault) => fault.state === 'open')
      .map((fault) => ({ kind: fault.modeName, since: fault.occurredAt, taskId: fault.taskId })),
    maintenance: view.maintenances
      .filter((work) => work.state !== 'done')
      .map((work) => ({ state: work.state, hours: work.hours, taskId: work.taskId })),
  };
}
