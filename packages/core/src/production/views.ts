import type { MachineState, OeeFigure } from './production.ts';

/** Task_21: one machine in the control room tile "Maschinen". */
export interface MachineTileRow {
  id: string;
  key: string;
  name: string;
  kind: string;
  state: MachineState;
  /** Pieces of the last recorded hour. */
  piecesPerHour: number;
  /** Since when an open fault stops the machine (ISO), and who has its task. */
  faultSince: string | null;
  faultAssignee: string | null;
}

export interface MachinesTileView {
  machines: MachineTileRow[];
}

/** Task_21: the tile "Gesamtanlageneffektivität": all visible machines, today. */
export interface OeeTileView extends OeeFigure {
  targetPermille: number;
  /** Planned busy minutes behind the figure (0: no figure yet). */
  plannedBusyMinutes: number;
}

export interface MachineHourView {
  tick: number;
  hourStart: string;
  state: MachineState;
  plannedMinutes: number;
  plannedDownMinutes: number;
  unplannedDownMinutes: number;
  productionMinutes: number;
  produced: number;
  good: number;
  scrap: number;
}

export interface MachineLogView {
  id: string;
  taskId: string;
  kind: 'fault' | 'maintenance';
  /** Kind of the fault (name), or null for a maintenance. */
  about: string | null;
  text: string;
  authorName: string;
  authorKind: 'human' | 'agent';
  createdAt: string;
}

export interface MachineFaultView {
  id: string;
  taskId: string;
  modeKey: string | null;
  modeName: string;
  source: 'rule' | 'manual';
  description: string | null;
  state: 'open' | 'resolved';
  occurredAt: string;
  resolvedAt: string | null;
  repairHours: number;
  taskState: string | null;
  assigneeName: string | null;
  /** The logbook entry that closed it. */
  log: MachineLogView | null;
}

export interface MachineMaintenanceView {
  id: string;
  taskId: string;
  state: 'requested' | 'running' | 'done';
  hours: number;
  requestedAt: string;
  finishedAt: string | null;
  taskState: string | null;
}

export interface ProductionOrderView {
  id: string;
  number: string;
  machineId: string;
  productKind: string;
  productName: string;
  quantity: number;
  produced: number;
  good: number;
  scrap: number;
  state: 'open' | 'done';
  createdAt: string;
}

/** Task_21: the page of one machine: figures, recent hours, faults, logbook. */
export interface MachineView {
  id: string;
  key: string;
  name: string;
  kind: string;
  state: MachineState;
  capacityPerHour: number;
  /** Production hours since the last maintenance. */
  ageHours: number;
  maintenanceHours: number;
  today: OeeFigure;
  lastSevenDays: OeeFigure;
  hours: MachineHourView[];
  faults: MachineFaultView[];
  maintenances: MachineMaintenanceView[];
  orders: ProductionOrderView[];
  logbook: MachineLogView[];
}

/** Task_21: the page "Maschinen": the visible machines and what the actor may do. */
export interface MachinesPageView {
  machines: MachineTileRow[];
  productKinds: { key: string; name: string }[];
  orders: ProductionOrderView[];
  oee: OeeTileView | null;
  may: { order: boolean; report: boolean; maintain: boolean };
}
