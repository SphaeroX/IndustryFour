import { ROLE_TEMPLATE_CODES } from '../permissions/role-templates.ts';
import { CURRENCIES } from '../money/money.ts';
import { parseSeed } from './random.ts';

/**
 * The scenario format (Task_17): one JSON file per scenario in
 * `apps/server/scenarios/<code>.json`. Everything that drives the simulated
 * world is a number in this file, never in code; a new industry is a new file.
 * `parseScenario` checks a file and names the place of a mistake
 * (`machines[2].capacityPerHour`).
 */

export const SCENARIO_FORMAT = 1;
export const SCENARIO_CODE = /^[a-z][a-z0-9-]{1,40}$/;
const KEY = /^[a-z][a-z0-9-]{0,40}$/;
const CURRENCY = /^[A-Z]{3}$/;
const SHORT_MAX = 120;
const TEXT_MAX = 2000;

export interface ScenarioText {
  de: string;
  en: string;
}

export interface ScenarioMoney {
  amountMinor: number;
  currency: string;
}

export interface ScenarioUnit {
  key: string;
  name: string;
  parent?: string;
}

/** A position held by a person. A run from the scenario leaves it vacant (section "staff"). */
export interface ScenarioHumanPosition {
  key: string;
  kind: 'human';
  roleTitle: string;
  unit: string;
  /** `ceo` or the key of a position listed before. */
  supervisor: string;
  roleTemplate: string;
  /** Monthly salary in cent of the company's currency, without deductions (Task_18). */
  salaryMinor: number;
}

export interface ScenarioAgentPosition {
  key: string;
  kind: 'agent';
  templateCode: string;
  displayName: string;
  unit: string;
  supervisor: string;
  mission: string;
  /** Operating budget per month in US cent (Task_11). */
  budgetMinor: number;
}

export type ScenarioPosition = ScenarioHumanPosition | ScenarioAgentPosition;

export interface ScenarioMachine {
  key: string;
  name: string;
  kind: string;
  capacityPerHour: number;
  mtbfHours: number;
  mttrHours: number;
  scrapRatePermille: number;
}

export interface ScenarioStockItem {
  key: string;
  name: string;
  quantity: number;
  unit: string;
}

export interface ScenarioSupplier {
  key: string;
  name: string;
  leadTimeDays: number;
  reliabilityPermille: number;
}

export interface Scenario {
  format: 1;
  code: string;
  name: ScenarioText;
  summary: ScenarioText;
  industry: string;
  /** Seed of the whole outside world as decimal text (0 to 2^64 - 1). */
  seed: string;
  /** Start of the simulation time (ISO, UTC) and time zone of the company. */
  start: { at: string; timeZone: string };
  capital: ScenarioMoney;
  /** Suggested upper limit of all model costs of the company per month (US cent). */
  companyBudget: ScenarioMoney;
  units: ScenarioUnit[];
  /** The top of the company; its monthly salary in cent (Task_18, default 0). */
  ceo: { unit: string; salaryMinor: number };
  staff: ScenarioPosition[];
  /** The simulated bank (Task_18); defaults: no fees, agent costs one to one. */
  bank: ScenarioBank;
  machines: ScenarioMachine[];
  stock: ScenarioStockItem[];
  suppliers: ScenarioSupplier[];
  /** Parameters of the market (Task_20); numbers only. */
  market: Record<string, number>;
  /** Parameters of production (Task_21); numbers only. */
  production: Record<string, number>;
}

export interface ScenarioBank {
  /** Monthly account fee in cent. */
  accountFeeMinor: number;
  /** Fee per transfer to a supplier in cent. */
  transferFeeMinor: number;
  /** Millionths of the company's currency per US dollar, for the agent costs. */
  usdRatePpm: number;
}

/** The bank when a scenario has no section "bank" (research Task_18: one to one). */
export const DEFAULT_SCENARIO_BANK: ScenarioBank = {
  accountFeeMinor: 0,
  transferFeeMinor: 0,
  usdRatePpm: 1_000_000,
};

export type ScenarioParseResult =
  { ok: true; scenario: Scenario } | { ok: false; path: string; message: string };

class Problem extends Error {
  readonly path: string;
  readonly problem: string;
  constructor(path: string, problem: string) {
    super(`"${path}" ${problem}`);
    this.path = path;
    this.problem = problem;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Problem(path, 'must be an object');
  return value;
}

function only(value: Record<string, unknown>, path: string, fields: readonly string[]) {
  const unknown = Object.keys(value).find((key) => !fields.includes(key));
  if (unknown) {
    throw new Problem(
      path ? `${path}.${unknown}` : unknown,
      'is not a field of the scenario format',
    );
  }
}

function text(value: unknown, path: string, max = SHORT_MAX): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > max) {
    throw new Problem(path, `must be a text of 1 to ${max} characters`);
  }
  return value;
}

function key(value: unknown, path: string): string {
  if (typeof value !== 'string' || !KEY.test(value)) {
    throw new Problem(
      path,
      'must be a key of lower-case letters, digits or dashes, e.g. "presse-1"',
    );
  }
  return value;
}

function integer(value: unknown, path: string, min: number, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    const range = max === Number.MAX_SAFE_INTEGER ? `of at least ${min}` : `from ${min} to ${max}`;
    throw new Problem(path, `must be a whole number ${range}`);
  }
  return value;
}

function positive(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new Problem(path, 'must be a number greater than 0');
  }
  return value;
}

function localized(value: unknown, path: string, max = SHORT_MAX): ScenarioText {
  const entry = record(value, path);
  only(entry, path, ['de', 'en']);
  return { de: text(entry.de, `${path}.de`, max), en: text(entry.en, `${path}.en`, max) };
}

function money(value: unknown, path: string, min: number, currency?: string): ScenarioMoney {
  const entry = record(value, path);
  only(entry, path, ['amountMinor', 'currency']);
  const amountMinor = integer(entry.amountMinor, `${path}.amountMinor`, min);
  if (typeof entry.currency !== 'string' || !CURRENCY.test(entry.currency)) {
    throw new Problem(`${path}.currency`, 'must be a currency code like "EUR"');
  }
  if (currency && entry.currency !== currency) {
    throw new Problem(`${path}.currency`, `must be "${currency}"`);
  }
  return { amountMinor, currency: entry.currency };
}

function salary(value: unknown, path: string): number {
  return value === undefined ? 0 : integer(value, path, 0);
}

function bankOf(value: unknown): ScenarioBank {
  if (value === undefined) return { ...DEFAULT_SCENARIO_BANK };
  const entry = record(value, 'bank');
  only(entry, 'bank', ['accountFeeMinor', 'transferFeeMinor', 'usdRatePpm']);
  const field = (name: keyof ScenarioBank, min: number) =>
    entry[name] === undefined
      ? DEFAULT_SCENARIO_BANK[name]
      : integer(entry[name], `bank.${name}`, min);
  return {
    accountFeeMinor: field('accountFeeMinor', 0),
    transferFeeMinor: field('transferFeeMinor', 0),
    usdRatePpm: field('usdRatePpm', 1),
  };
}

function list(value: unknown, path: string, min: number): unknown[] {
  if (!Array.isArray(value) || value.length < min) {
    throw new Problem(
      path,
      min > 0 ? `must be a list with at least ${min} entry` : 'must be a list',
    );
  }
  return value;
}

function unique(keys: Set<string>, value: string, path: string) {
  if (keys.has(value)) throw new Problem(path, `"${value}" is used twice`);
  keys.add(value);
}

function numbers(value: unknown, path: string): Record<string, number> {
  const entry = record(value, path);
  const result: Record<string, number> = {};
  for (const [name, number] of Object.entries(entry)) {
    if (!/^[a-z][a-zA-Z0-9]{0,40}$/.test(name)) {
      throw new Problem(`${path}.${name}`, 'must be a parameter name in camelCase');
    }
    if (typeof number !== 'number' || !Number.isFinite(number)) {
      throw new Problem(`${path}.${name}`, 'must be a number');
    }
    result[name] = number;
  }
  return result;
}

function validTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

function parse(raw: unknown): Scenario {
  if (!isRecord(raw)) throw new Problem('', 'the file is not a JSON object');
  only(raw, '', [
    '$schema',
    'format',
    'code',
    'name',
    'summary',
    'industry',
    'seed',
    'start',
    'capital',
    'companyBudget',
    'units',
    'ceo',
    'staff',
    'bank',
    'machines',
    'stock',
    'suppliers',
    'market',
    'production',
  ]);
  if (raw.format !== SCENARIO_FORMAT) {
    throw new Problem('format', `must be ${SCENARIO_FORMAT} (the format this version reads)`);
  }
  if (typeof raw.code !== 'string' || !SCENARIO_CODE.test(raw.code)) {
    throw new Problem('code', 'must be 2 to 41 lower-case letters, digits or dashes');
  }
  const name = localized(raw.name, 'name');
  const summary = localized(raw.summary, 'summary', TEXT_MAX);
  const industry = key(raw.industry, 'industry');
  if (typeof raw.seed !== 'string' || parseSeed(raw.seed) === null) {
    throw new Problem('seed', 'must be a whole number from 0 to 18446744073709551615 as text');
  }
  const start = record(raw.start, 'start');
  only(start, 'start', ['at', 'timeZone']);
  const at = typeof start.at === 'string' ? Date.parse(start.at) : Number.NaN;
  if (typeof start.at !== 'string' || Number.isNaN(at) || !/(Z|[+-]\d{2}:\d{2})$/.test(start.at)) {
    throw new Problem('start.at', 'must be a time with offset, e.g. "2027-01-04T08:00:00+01:00"');
  }
  if (typeof start.timeZone !== 'string' || !validTimeZone(start.timeZone)) {
    throw new Problem('start.timeZone', 'must be a time zone like "Europe/Berlin"');
  }
  const capital = money(raw.capital, 'capital', 0);
  // Task_18: the ledger books in one currency of version 1.
  if (!(CURRENCIES as readonly string[]).includes(capital.currency)) {
    throw new Problem('capital.currency', `must be one of ${CURRENCIES.join(', ')}`);
  }
  const companyBudget = money(raw.companyBudget, 'companyBudget', 1, 'USD');

  const unitKeys = new Set<string>();
  const units = list(raw.units, 'units', 1).map((value, index): ScenarioUnit => {
    const path = `units[${index}]`;
    const entry = record(value, path);
    only(entry, path, ['key', 'name', 'parent']);
    const unitKey = key(entry.key, `${path}.key`);
    const unitName = text(entry.name, `${path}.name`);
    let parent: string | undefined;
    if (entry.parent !== undefined) {
      parent = key(entry.parent, `${path}.parent`);
      if (!unitKeys.has(parent)) {
        throw new Problem(`${path}.parent`, 'must be the key of a unit listed before');
      }
    }
    unique(unitKeys, unitKey, `${path}.key`);
    return { key: unitKey, name: unitName, ...(parent ? { parent } : {}) };
  });
  const unitOf = (value: unknown, path: string) => {
    const unit = key(value, path);
    if (!unitKeys.has(unit)) throw new Problem(path, 'must be the key of a unit');
    return unit;
  };

  const ceoEntry = record(raw.ceo, 'ceo');
  only(ceoEntry, 'ceo', ['unit', 'salaryMinor']);
  const ceo = {
    unit: unitOf(ceoEntry.unit, 'ceo.unit'),
    salaryMinor: salary(ceoEntry.salaryMinor, 'ceo.salaryMinor'),
  };

  const staffKeys = new Set<string>(['ceo']);
  const staff = list(raw.staff, 'staff', 0).map((value, index): ScenarioPosition => {
    const path = `staff[${index}]`;
    const entry = record(value, path);
    const positionKey = key(entry.key, `${path}.key`);
    unique(staffKeys, positionKey, `${path}.key`);
    const supervisor = key(entry.supervisor, `${path}.supervisor`);
    if (supervisor === positionKey || !staffKeys.has(supervisor)) {
      throw new Problem(
        `${path}.supervisor`,
        'must be "ceo" or the key of a position listed before',
      );
    }
    if (entry.kind === 'human') {
      only(entry, path, [
        'key',
        'kind',
        'roleTitle',
        'unit',
        'supervisor',
        'roleTemplate',
        'salaryMinor',
      ]);
      if (
        typeof entry.roleTemplate !== 'string' ||
        !(ROLE_TEMPLATE_CODES as string[]).includes(entry.roleTemplate)
      ) {
        throw new Problem(`${path}.roleTemplate`, 'must be the code of a role template');
      }
      return {
        key: positionKey,
        kind: 'human',
        roleTitle: text(entry.roleTitle, `${path}.roleTitle`),
        unit: unitOf(entry.unit, `${path}.unit`),
        supervisor,
        roleTemplate: entry.roleTemplate,
        salaryMinor: salary(entry.salaryMinor, `${path}.salaryMinor`),
      };
    }
    if (entry.kind === 'agent') {
      only(entry, path, [
        'key',
        'kind',
        'templateCode',
        'displayName',
        'unit',
        'supervisor',
        'mission',
        'budgetMinor',
      ]);
      if (typeof entry.templateCode !== 'string' || !SCENARIO_CODE.test(entry.templateCode)) {
        throw new Problem(`${path}.templateCode`, 'must be the code of an agent template');
      }
      return {
        key: positionKey,
        kind: 'agent',
        templateCode: entry.templateCode,
        displayName: text(entry.displayName, `${path}.displayName`),
        unit: unitOf(entry.unit, `${path}.unit`),
        supervisor,
        mission: text(entry.mission, `${path}.mission`, TEXT_MAX),
        budgetMinor: integer(entry.budgetMinor, `${path}.budgetMinor`, 0),
      };
    }
    throw new Problem(`${path}.kind`, 'must be "human" or "agent"');
  });

  const machineKeys = new Set<string>();
  const machines = list(raw.machines, 'machines', 0).map((value, index): ScenarioMachine => {
    const path = `machines[${index}]`;
    const entry = record(value, path);
    only(entry, path, [
      'key',
      'name',
      'kind',
      'capacityPerHour',
      'mtbfHours',
      'mttrHours',
      'scrapRatePermille',
    ]);
    const machineKey = key(entry.key, `${path}.key`);
    unique(machineKeys, machineKey, `${path}.key`);
    return {
      key: machineKey,
      name: text(entry.name, `${path}.name`),
      kind: key(entry.kind, `${path}.kind`),
      capacityPerHour: integer(entry.capacityPerHour, `${path}.capacityPerHour`, 1),
      mtbfHours: positive(entry.mtbfHours, `${path}.mtbfHours`),
      mttrHours: positive(entry.mttrHours, `${path}.mttrHours`),
      scrapRatePermille: integer(entry.scrapRatePermille, `${path}.scrapRatePermille`, 0, 1000),
    };
  });

  const stockKeys = new Set<string>();
  const stock = list(raw.stock, 'stock', 0).map((value, index): ScenarioStockItem => {
    const path = `stock[${index}]`;
    const entry = record(value, path);
    only(entry, path, ['key', 'name', 'quantity', 'unit']);
    const itemKey = key(entry.key, `${path}.key`);
    unique(stockKeys, itemKey, `${path}.key`);
    return {
      key: itemKey,
      name: text(entry.name, `${path}.name`),
      quantity: integer(entry.quantity, `${path}.quantity`, 0),
      unit: text(entry.unit, `${path}.unit`, 20),
    };
  });

  const supplierKeys = new Set<string>();
  const suppliers = list(raw.suppliers, 'suppliers', 0).map((value, index): ScenarioSupplier => {
    const path = `suppliers[${index}]`;
    const entry = record(value, path);
    only(entry, path, ['key', 'name', 'leadTimeDays', 'reliabilityPermille']);
    const supplierKey = key(entry.key, `${path}.key`);
    unique(supplierKeys, supplierKey, `${path}.key`);
    return {
      key: supplierKey,
      name: text(entry.name, `${path}.name`),
      leadTimeDays: integer(entry.leadTimeDays, `${path}.leadTimeDays`, 0),
      reliabilityPermille: integer(
        entry.reliabilityPermille,
        `${path}.reliabilityPermille`,
        0,
        1000,
      ),
    };
  });

  return {
    format: 1,
    code: raw.code,
    name,
    summary,
    industry,
    seed: raw.seed,
    start: { at: new Date(at).toISOString(), timeZone: start.timeZone },
    capital,
    companyBudget,
    units,
    ceo,
    staff,
    bank: bankOf(raw.bank),
    machines,
    stock,
    suppliers,
    market: numbers(raw.market, 'market'),
    production: numbers(raw.production, 'production'),
  };
}

/** Checks a scenario file; the message names the file and the place of the mistake. */
export function parseScenario(raw: unknown, file: string): ScenarioParseResult {
  try {
    return { ok: true, scenario: parse(raw) };
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    const where = error.path ? `"${error.path}" ` : '';
    return { ok: false, path: error.path, message: `${file}: ${where}${error.problem}` };
  }
}

/**
 * The supervisor a position reports to in a run where human positions stay
 * vacant: the nearest staffed position above it, else the top (`ceo`).
 */
export function staffedSupervisor(
  scenario: Pick<Scenario, 'staff'>,
  positionKey: string,
  staffed: (position: ScenarioPosition) => boolean,
): string {
  const byKey = new Map(scenario.staff.map((position) => [position.key, position]));
  let current = byKey.get(positionKey)?.supervisor ?? 'ceo';
  while (current !== 'ceo') {
    const position = byKey.get(current);
    if (!position) return 'ceo';
    if (staffed(position)) return current;
    current = position.supervisor;
  }
  return 'ceo';
}
