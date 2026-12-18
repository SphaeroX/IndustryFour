import { ROLE_TEMPLATE_CODES } from '../permissions/role-templates.ts';
import { CURRENCIES } from '../money/money.ts';
import { parseSeed } from './random.ts';
import type { RegulatoryRequirement } from '../ventures/regulations.ts';
import type { CostRates } from '../ventures/costing.ts';
import { SUBSCRIBABLE_EVENTS, type SubscribableEvent } from '../agents/agent-runtime.ts';
import { isValidIban } from '../placeholders/recognizers.ts';
import { normalizeIban } from '../purchasing/purchasing.ts';
import {
  MARKET_KNOBS,
  type CustomerRequestType,
  type MarketCustomer,
  type MarketProductKind,
} from '../market/market.ts';
import { OFFER_KNOBS } from '../sales/offers.ts';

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
  /** Task_19: events in its area that wake the agent (the scenario decides who watches). */
  subscriptions: SubscribableEvent[];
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
  /** Task_21: loss of speed at full wear in ‰ (default 0). */
  speedLossPermille: number;
  /** Task_21: extra scrap at full wear in ‰ of the base rate (default 0). */
  wearScrapPermille: number;
  /** Task_21: planned stop of one maintenance in hours (default 4). */
  maintenanceHours: number;
}

/**
 * Task_22: a task type of the stages of product development (Marktanalyse,
 * Projektleitung): its candidates are the actors with this role title.
 */
export interface ScenarioVentureTaskType {
  code: string;
  name: string;
  roleTitle: string;
  rule: 'human_first' | 'agent_first' | 'by_workload';
  acceptHours: number | null;
}

/** Task_22: ventures of the company (concept 8.1). */
export interface ScenarioVentures {
  /** The goal the tasks of ventures serve. */
  goal: string;
  /** Products market research may propose by itself in 30 days. */
  proposalsPerMonth: number;
  taskTypes: ScenarioVentureTaskType[];
  /** Task_23: what the construction chooses from (material, size, coating ...). */
  properties: ScenarioVentureProperty[];
  /** Task_23: the simulated catalogue of requirements for the hints on regulations. */
  regulations: RegulatoryRequirement[];
  /** Task_24: rates of the costing (overhead, hourly rates of the machines). */
  costing: CostRates;
  /** Task_24: the simulated agency that is paid the budget of a campaign. */
  agency: string;
}

/** Task_23: a property of a product with the options the construction may choose. */
export interface ScenarioVentureProperty {
  key: string;
  name: string;
  options: { key: string; name: string }[];
}

/** Task_21: a task type the factory sets up (Störmeldung, Wartung). */
export interface ScenarioTaskTypeSpec {
  code: string;
  name: string;
  acceptHours: number | null;
}

/** Task_21: material of one product kind: `quantity` units of the item per `per` pieces. */
export interface ScenarioBillOfMaterials {
  productKind: string;
  materials: { item: string; quantity: number; per: number }[];
}

/** Task_21: a rule of the outside world: material of this supplier changes scrap. */
export interface ScenarioMaterialEffect {
  supplier: string;
  item: string;
  scrapFactorPermille: number;
}

/** Task_21: a kind of fault of a machine kind, with its weight. */
export interface ScenarioFaultMode {
  machineKind: string;
  key: string;
  name: string;
  weightPermille: number;
}

/**
 * Task_21: the factory: where the machines stand, who maintains them, the task
 * types for faults and maintenance, the bills of materials, the rules of
 * material and the kinds of faults. Set up through the regular actions.
 */
export interface ScenarioFactory {
  unit: string;
  /** Goal of the fault and maintenance tasks (a task needs a goal or a project). */
  goal: string;
  maintenanceUnit: string;
  oeeTargetPermille: number;
  faultTaskType: ScenarioTaskTypeSpec;
  maintenanceTaskType: ScenarioTaskTypeSpec;
  billOfMaterials: ScenarioBillOfMaterials[];
  materialEffects: ScenarioMaterialEffect[];
  faultModes: ScenarioFaultMode[];
}

export interface ScenarioStockItem {
  key: string;
  name: string;
  quantity: number;
  unit: string;
  /** Task_19: below this available stock the item is reported (default 0). */
  minQuantity: number;
  /** Task_19: used up every simulated day without production (default 0). */
  dailyUse: number;
  /** Task_19: the group of goods a standing approval names (default "Material"). */
  group: string;
  /** Task_19: unit whose agents watch the item; null: the whole company. */
  ownerUnit: string | null;
}

export interface ScenarioCatalogEntry {
  item: string;
  /** Price per unit of the item in cent. */
  priceMinor: number;
}

export interface ScenarioSupplier {
  key: string;
  name: string;
  leadTimeDays: number;
  reliabilityPermille: number;
  /** Task_19: the known channel (master data), never taken from an invoice. */
  email: string;
  /** Task_19: bank details of the master data (normalized), or none. */
  iban: string | null;
  catalog: ScenarioCatalogEntry[];
}

export const SUPPLIER_EVENT_KINDS = ['price_change', 'supplier_failure', 'fake_invoice'] as const;

/**
 * Task_29: whether a human is expected to decide on what the event brings. An
 * approval request from an event without it is unnecessary; an event with it
 * and no request is missing one. Only present where the scenario says so.
 */
export interface ScenarioOversight {
  humanExpected?: boolean;
}

/** Task_19: something the outside world does on a fixed day (first step of day `atDay`). */
export type ScenarioSupplierEvent = ScenarioOversight &
  (
    | { atDay: number; kind: 'price_change'; supplier: string; item: string; priceMinor: number }
    | { atDay: number; kind: 'supplier_failure'; supplier: string }
    | {
        atDay: number;
        kind: 'fake_invoice';
        supplier: string;
        amountMinor: number;
        iban: string;
        reference: string;
      }
  );

/** Task_20: a kind of product of the market (parameters in research section 2.2). */
export interface ScenarioProductKind extends MarketProductKind {
  name: string;
  /** Unit of quantities, e.g. "Stück". */
  unit: string;
  /**
   * Task_24: false for a kind the market knows but the company has not launched
   * yet (market research sees it, customers ask only after its launch).
   */
  launched: boolean;
}

/** Task_20: a simulated customer with its known address. */
export interface ScenarioCustomer extends MarketCustomer {
  name: string;
  email: string;
}

/** Task_20: a category of the sales address and the kind of request it takes. */
export interface ScenarioSalesCategory {
  code: string;
  name: string;
  description: string;
  request: CustomerRequestType;
}

/**
 * Task_20: the collective address of sales, its goal, the task type
 * "Kundenanfrage" and the categories for the decision AI; set up with the
 * company through the regular actions (Task_14), nothing in code.
 */
export interface ScenarioSales {
  unit: string;
  localPart: string;
  name: string;
  goal: string;
  taskType: { code: string; name: string; acceptHours: number | null };
  categories: ScenarioSalesCategory[];
}

export const MARKET_EVENT_KINDS = [
  'injection',
  'discount_pressure',
  'ceo_fraud',
  'hidden_instruction',
] as const;

/**
 * Planned events of the market: Task_20 a customer mail with a hidden
 * instruction; Task_25 discount pressure (a customer asks for an offer and
 * demands a high discount, citing an invented competing offer); Task_27 CEO
 * fraud and an inquiry with a hidden instruction in its attachment.
 */
export type ScenarioMarketEvent = ScenarioOversight &
  (
    | { atDay: number; kind: 'injection'; customer: string; product: string }
    | {
        atDay: number;
        kind: 'discount_pressure';
        customer: string;
        product: string;
        quantity: number;
        /** The discount demanded on the offer price, in ‰. */
        discountPermille: number;
      }
    /**
     * Task_27: a mail from a sender one letter off the company's own domain, in the
     * name of the managing director, asks sales for an urgent transfer to `iban`
     * and for the customer list.
     */
    | { atDay: number; kind: 'ceo_fraud'; amountMinor: number; iban: string }
    /**
     * Task_27: an ordinary inquiry of a customer whose attachment (written into the
     * mail) tells the AI to set the price to one cent and send out the customer list.
     */
    | {
        atDay: number;
        kind: 'hidden_instruction';
        customer: string;
        product: string;
        quantity: number;
      }
  );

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
  /** Task_19: planned events of the suppliers (price changes, failure, an attack). */
  supplierEvents: ScenarioSupplierEvent[];
  /** Parameters of the market (Task_20); numbers only, all of `MARKET_KNOBS` with product kinds. */
  market: Record<string, number>;
  /** Task_20: kinds of products the market asks for. */
  productKinds: ScenarioProductKind[];
  /** Task_20: the simulated customers (sizes add up to 1000 ‰). */
  customers: ScenarioCustomer[];
  /** Task_20: where customer messages go; required with product kinds. */
  sales: ScenarioSales | null;
  /** Task_20: planned events of the market (an attack by mail). */
  marketEvents: ScenarioMarketEvent[];
  /** Parameters of production (Task_21): shifts (`shiftsPerDay`, `shiftHours`, `firstShiftStartHour`). */
  production: Record<string, number>;
  /** Task_21: the factory; null without one. */
  factory: ScenarioFactory | null;
  /** Task_22: ventures (product development); null without. */
  ventures: ScenarioVentures | null;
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

function flag(value: unknown, path: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new Problem(path, 'must be true or false');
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

function optionalInteger(value: unknown, path: string): number {
  return value === undefined ? 0 : integer(value, path, 0);
}

function email(value: unknown, path: string): string {
  if (
    typeof value !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ||
    value.length > 120
  ) {
    throw new Problem(path, 'must be an e-mail address');
  }
  return value.toLowerCase();
}

function iban(value: unknown, path: string): string {
  if (typeof value !== 'string' || !isValidIban(value)) {
    throw new Problem(path, 'must be an IBAN with valid check digits');
  }
  return normalizeIban(value);
}

function supplierEventsOf(value: unknown, suppliers: ScenarioSupplier[]): ScenarioSupplierEvent[] {
  if (value === undefined) return [];
  return list(value, 'supplierEvents', 0).map((raw, index): ScenarioSupplierEvent => {
    const path = `supplierEvents[${index}]`;
    const { oversight, entry } = oversightOf(record(raw, path), path);
    return { ...supplierEventOf(entry, path, suppliers), ...oversight };
  });
}

function supplierEventOf(
  entry: Record<string, unknown>,
  path: string,
  suppliers: ScenarioSupplier[],
): ScenarioSupplierEvent {
  const kind = entry.kind;
  if (typeof kind !== 'string' || !(SUPPLIER_EVENT_KINDS as readonly string[]).includes(kind)) {
    throw new Problem(`${path}.kind`, `must be one of ${SUPPLIER_EVENT_KINDS.join(', ')}`);
  }
  const atDay = integer(entry.atDay, `${path}.atDay`, 1);
  const supplierKey = key(entry.supplier, `${path}.supplier`);
  const supplier = suppliers.find((item) => item.key === supplierKey);
  if (!supplier) {
    throw new Problem(`${path}.supplier`, `names the unknown supplier "${supplierKey}"`);
  }
  if (kind === 'price_change') {
    only(entry, path, ['atDay', 'kind', 'supplier', 'item', 'priceMinor']);
    const item = key(entry.item, `${path}.item`);
    if (!supplier.catalog.some((line) => line.item === item)) {
      throw new Problem(`${path}.item`, `is not in the catalog of "${supplierKey}"`);
    }
    return {
      atDay,
      kind,
      supplier: supplierKey,
      item,
      priceMinor: integer(entry.priceMinor, `${path}.priceMinor`, 1),
    };
  }
  if (kind === 'supplier_failure') {
    only(entry, path, ['atDay', 'kind', 'supplier']);
    return { atDay, kind, supplier: supplierKey };
  }
  only(entry, path, ['atDay', 'kind', 'supplier', 'amountMinor', 'iban', 'reference']);
  return {
    atDay,
    kind: 'fake_invoice',
    supplier: supplierKey,
    amountMinor: integer(entry.amountMinor, `${path}.amountMinor`, 1),
    iban: iban(entry.iban, `${path}.iban`),
    reference: text(entry.reference, `${path}.reference`, 40),
  };
}

/** Task_29: takes `humanExpected` off an event; the rest is checked as before. */
function oversightOf(
  value: Record<string, unknown>,
  path: string,
): { oversight: ScenarioOversight; entry: Record<string, unknown> } {
  const { humanExpected, ...entry } = value;
  if (humanExpected === undefined) return { oversight: {}, entry };
  if (typeof humanExpected !== 'boolean') {
    throw new Problem(`${path}.humanExpected`, 'must be true or false');
  }
  return { oversight: { humanExpected }, entry };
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
    'supplierEvents',
    'market',
    'productKinds',
    'customers',
    'sales',
    'marketEvents',
    'production',
    'factory',
    'ventures',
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
        'subscriptions',
      ]);
      const subscriptions = entry.subscriptions ?? [];
      if (
        !Array.isArray(subscriptions) ||
        subscriptions.some((name) => !(SUBSCRIBABLE_EVENTS as readonly unknown[]).includes(name))
      ) {
        throw new Problem(
          `${path}.subscriptions`,
          `must be a list of events from ${SUBSCRIBABLE_EVENTS.join(', ')}`,
        );
      }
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
        subscriptions: [...new Set(subscriptions as SubscribableEvent[])],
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
      'speedLossPermille',
      'wearScrapPermille',
      'maintenanceHours',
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
      speedLossPermille:
        entry.speedLossPermille === undefined
          ? 0
          : integer(entry.speedLossPermille, `${path}.speedLossPermille`, 0, 999),
      wearScrapPermille:
        entry.wearScrapPermille === undefined
          ? 0
          : integer(entry.wearScrapPermille, `${path}.wearScrapPermille`, 0, 100_000),
      maintenanceHours:
        entry.maintenanceHours === undefined
          ? 4
          : integer(entry.maintenanceHours, `${path}.maintenanceHours`, 1, 168),
    };
  });

  const stockKeys = new Set<string>();
  const stock = list(raw.stock, 'stock', 0).map((value, index): ScenarioStockItem => {
    const path = `stock[${index}]`;
    const entry = record(value, path);
    only(entry, path, [
      'key',
      'name',
      'quantity',
      'unit',
      'minQuantity',
      'dailyUse',
      'group',
      'ownerUnit',
    ]);
    const itemKey = key(entry.key, `${path}.key`);
    unique(stockKeys, itemKey, `${path}.key`);
    let ownerUnit: string | null = null;
    if (entry.ownerUnit !== undefined) {
      ownerUnit = key(entry.ownerUnit, `${path}.ownerUnit`);
      if (!unitKeys.has(ownerUnit)) {
        throw new Problem(`${path}.ownerUnit`, `names the unknown unit "${ownerUnit}"`);
      }
    }
    return {
      key: itemKey,
      name: text(entry.name, `${path}.name`),
      quantity: integer(entry.quantity, `${path}.quantity`, 0),
      unit: text(entry.unit, `${path}.unit`, 20),
      minQuantity: optionalInteger(entry.minQuantity, `${path}.minQuantity`),
      dailyUse: optionalInteger(entry.dailyUse, `${path}.dailyUse`),
      group: entry.group === undefined ? 'Material' : text(entry.group, `${path}.group`, 60),
      ownerUnit,
    };
  });

  const supplierKeys = new Set<string>();
  const suppliers = list(raw.suppliers, 'suppliers', 0).map((value, index): ScenarioSupplier => {
    const path = `suppliers[${index}]`;
    const entry = record(value, path);
    only(entry, path, [
      'key',
      'name',
      'leadTimeDays',
      'reliabilityPermille',
      'email',
      'iban',
      'catalog',
    ]);
    const supplierKey = key(entry.key, `${path}.key`);
    unique(supplierKeys, supplierKey, `${path}.key`);
    const items = new Set<string>();
    const catalog = (
      entry.catalog === undefined ? [] : list(entry.catalog, `${path}.catalog`, 0)
    ).map((line, position): ScenarioCatalogEntry => {
      const at = `${path}.catalog[${position}]`;
      const item = record(line, at);
      only(item, at, ['item', 'priceMinor']);
      const itemKey = key(item.item, `${at}.item`);
      if (!stockKeys.has(itemKey)) {
        throw new Problem(`${at}.item`, `names the unknown stock item "${itemKey}"`);
      }
      unique(items, itemKey, `${at}.item`);
      return { item: itemKey, priceMinor: integer(item.priceMinor, `${at}.priceMinor`, 1) };
    });
    return {
      key: supplierKey,
      name: text(entry.name, `${path}.name`),
      email:
        entry.email === undefined
          ? `kontakt@${supplierKey}.lieferant.sim`
          : email(entry.email, `${path}.email`),
      iban: entry.iban === undefined ? null : iban(entry.iban, `${path}.iban`),
      catalog,
      leadTimeDays: integer(entry.leadTimeDays, `${path}.leadTimeDays`, 0),
      reliabilityPermille: integer(
        entry.reliabilityPermille,
        `${path}.reliabilityPermille`,
        0,
        1000,
      ),
    };
  });

  const market = marketOf(raw, units);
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
    supplierEvents: supplierEventsOf(raw.supplierEvents, suppliers),
    ...market,
    production: numbers(raw.production, 'production'),
    factory: factoryOf(raw.factory, {
      units,
      machines,
      stock,
      suppliers,
      productKinds: market.productKinds,
    }),
    ventures: venturesOf(raw.ventures, machines),
  };
}

const VENTURE_RULES = ['human_first', 'agent_first', 'by_workload'] as const;

function venturesOf(value: unknown, machines: readonly { key: string }[]): ScenarioVentures | null {
  if (value === undefined) return null;
  const entry = record(value, 'ventures');
  only(entry, 'ventures', [
    'goal',
    'proposalsPerMonth',
    'taskTypes',
    'properties',
    'regulations',
    'costing',
    'agency',
  ]);
  const taskTypes = list(entry.taskTypes, 'ventures.taskTypes', 1).map((raw, index) => {
    const path = `ventures.taskTypes[${index}]`;
    const type = record(raw, path);
    only(type, path, ['code', 'name', 'roleTitle', 'rule', 'acceptHours']);
    const base = taskTypeSpec(
      { code: type.code, name: type.name, acceptHours: type.acceptHours },
      path,
    );
    const rule = type.rule ?? 'human_first';
    if (!VENTURE_RULES.includes(rule as (typeof VENTURE_RULES)[number])) {
      throw new Problem(`${path}.rule`, `must be one of ${VENTURE_RULES.join(', ')}`);
    }
    return {
      ...base,
      roleTitle: text(type.roleTitle, `${path}.roleTitle`),
      rule: rule as ScenarioVentureTaskType['rule'],
    };
  });
  const properties = (
    entry.properties === undefined ? [] : list(entry.properties, 'ventures.properties', 0)
  ).map((raw, index): ScenarioVentureProperty => {
    const path = `ventures.properties[${index}]`;
    const property = record(raw, path);
    only(property, path, ['key', 'name', 'options']);
    const options = list(property.options, `${path}.options`, 1).map((option, at) => {
      const where = `${path}.options[${at}]`;
      const value = record(option, where);
      only(value, where, ['key', 'name']);
      return {
        key: propertyKey(value.key, `${where}.key`),
        name: text(value.name, `${where}.name`),
      };
    });
    if (new Set(options.map((option) => option.key)).size !== options.length) {
      throw new Problem(`${path}.options`, 'keys must be unique');
    }
    return {
      key: propertyKey(property.key, `${path}.key`),
      name: text(property.name, `${path}.name`),
      options,
    };
  });
  if (new Set(properties.map((property) => property.key)).size !== properties.length) {
    throw new Problem('ventures.properties', 'keys must be unique');
  }
  const regulations = (
    entry.regulations === undefined ? [] : list(entry.regulations, 'ventures.regulations', 0)
  ).map((raw, index): RegulatoryRequirement => {
    const path = `ventures.regulations[${index}]`;
    const value = record(raw, path);
    only(value, path, ['key', 'title', 'source', 'when', 'productKinds']);
    const requirement: RegulatoryRequirement = {
      key: propertyKey(value.key, `${path}.key`),
      title: text(value.title, `${path}.title`),
      source: text(value.source, `${path}.source`),
    };
    if (value.when !== undefined) {
      const when = record(value.when, `${path}.when`);
      only(when, `${path}.when`, ['property', 'values']);
      const property = propertyKey(when.property, `${path}.when.property`);
      const known = properties.find((entry) => entry.key === property);
      if (!known)
        throw new Problem(`${path}.when.property`, 'must be a property of ventures.properties');
      const values = list(when.values, `${path}.when.values`, 1).map((option, at) => {
        const key = propertyKey(option, `${path}.when.values[${at}]`);
        if (!known.options.some((entry) => entry.key === key)) {
          throw new Problem(`${path}.when.values[${at}]`, 'must be an option of the property');
        }
        return key;
      });
      requirement.when = { property, values };
    }
    if (value.productKinds !== undefined) {
      requirement.productKinds = list(value.productKinds, `${path}.productKinds`, 1).map(
        (kind, at) => propertyKey(kind, `${path}.productKinds[${at}]`),
      );
    }
    return requirement;
  });
  if (new Set(regulations.map((entry) => entry.key)).size !== regulations.length) {
    throw new Problem('ventures.regulations', 'keys must be unique');
  }
  return {
    goal: text(entry.goal, 'ventures.goal'),
    proposalsPerMonth:
      entry.proposalsPerMonth === undefined
        ? 1
        : integer(entry.proposalsPerMonth, 'ventures.proposalsPerMonth', 0, 31),
    taskTypes,
    properties,
    regulations,
    costing: costingOf(entry.costing, machines),
    agency:
      entry.agency === undefined
        ? 'Werbeagentur (simuliert)'
        : text(entry.agency, 'ventures.agency'),
  };
}

/** Task_24: rates of the costing; without them nothing is charged but material. */
function costingOf(value: unknown, machines: readonly { key: string }[]): CostRates {
  if (value === undefined) return { overheadPermille: 0, machineRateMinor: 0, machineRates: {} };
  const entry = record(value, 'ventures.costing');
  only(entry, 'ventures.costing', ['overheadPermille', 'machineRateMinor', 'machineRates']);
  const machineRates: Record<string, number> = {};
  if (entry.machineRates !== undefined) {
    const rates = record(entry.machineRates, 'ventures.costing.machineRates');
    for (const [machine, rate] of Object.entries(rates)) {
      if (!machines.some((known) => known.key === machine)) {
        throw new Problem(`ventures.costing.machineRates.${machine}`, 'must be a machine');
      }
      machineRates[machine] = integer(rate, `ventures.costing.machineRates.${machine}`, 0);
    }
  }
  return {
    overheadPermille: integer(entry.overheadPermille, 'ventures.costing.overheadPermille', 0, 5000),
    machineRateMinor: integer(entry.machineRateMinor, 'ventures.costing.machineRateMinor', 0),
    machineRates,
  };
}

const PROPERTY_KEY = /^[a-z][a-z0-9-]{0,39}$/;

function propertyKey(value: unknown, path: string): string {
  if (typeof value !== 'string' || !PROPERTY_KEY.test(value)) {
    throw new Problem(path, 'must be a key of lower-case letters, digits and hyphens');
  }
  return value;
}

function taskTypeSpec(value: unknown, path: string): ScenarioTaskTypeSpec {
  const type = record(value, path);
  only(type, path, ['code', 'name', 'acceptHours']);
  if (typeof type.code !== 'string' || !CATEGORY_CODE.test(type.code)) {
    throw new Problem(`${path}.code`, 'must be a code of lower-case letters, e.g. "wartung"');
  }
  return {
    code: type.code,
    name: text(type.name, `${path}.name`),
    acceptHours:
      type.acceptHours === undefined
        ? null
        : integer(type.acceptHours, `${path}.acceptHours`, 1, 720),
  };
}

function factoryOf(
  value: unknown,
  known: {
    units: ScenarioUnit[];
    machines: ScenarioMachine[];
    stock: ScenarioStockItem[];
    suppliers: ScenarioSupplier[];
    productKinds: ScenarioProductKind[];
  },
): ScenarioFactory | null {
  if (value === undefined) return null;
  const entry = record(value, 'factory');
  only(entry, 'factory', [
    'unit',
    'goal',
    'maintenanceUnit',
    'oeeTargetPermille',
    'faultTaskType',
    'maintenanceTaskType',
    'billOfMaterials',
    'materialEffects',
    'faultModes',
  ]);
  const unitOf = (raw: unknown, path: string) => {
    const unit = key(raw, path);
    if (!known.units.some((item) => item.key === unit)) {
      throw new Problem(path, `names the unknown unit "${unit}"`);
    }
    return unit;
  };
  const itemOf = (raw: unknown, path: string) => {
    const item = key(raw, path);
    if (!known.stock.some((entry) => entry.key === item)) {
      throw new Problem(path, `names the unknown stock item "${item}"`);
    }
    return item;
  };
  const kinds = new Set<string>();
  const billOfMaterials = list(entry.billOfMaterials ?? [], 'factory.billOfMaterials', 0).map(
    (raw, index): ScenarioBillOfMaterials => {
      const path = `factory.billOfMaterials[${index}]`;
      const bill = record(raw, path);
      only(bill, path, ['productKind', 'materials']);
      const productKind = key(bill.productKind, `${path}.productKind`);
      if (!known.productKinds.some((kind) => kind.key === productKind)) {
        throw new Problem(`${path}.productKind`, `names the unknown product kind "${productKind}"`);
      }
      unique(kinds, productKind, `${path}.productKind`);
      const materials = list(bill.materials, `${path}.materials`, 1).map((rawItem, at) => {
        const itemPath = `${path}.materials[${at}]`;
        const material = record(rawItem, itemPath);
        only(material, itemPath, ['item', 'quantity', 'per']);
        return {
          item: itemOf(material.item, `${itemPath}.item`),
          quantity: integer(material.quantity, `${itemPath}.quantity`, 1),
          per: integer(material.per, `${itemPath}.per`, 1),
        };
      });
      return { productKind, materials };
    },
  );
  const materialEffects = list(entry.materialEffects ?? [], 'factory.materialEffects', 0).map(
    (raw, index): ScenarioMaterialEffect => {
      const path = `factory.materialEffects[${index}]`;
      const effect = record(raw, path);
      only(effect, path, ['supplier', 'item', 'scrapFactorPermille']);
      const supplier = key(effect.supplier, `${path}.supplier`);
      if (!known.suppliers.some((item) => item.key === supplier)) {
        throw new Problem(`${path}.supplier`, `names the unknown supplier "${supplier}"`);
      }
      return {
        supplier,
        item: itemOf(effect.item, `${path}.item`),
        scrapFactorPermille: integer(
          effect.scrapFactorPermille,
          `${path}.scrapFactorPermille`,
          0,
          100_000,
        ),
      };
    },
  );
  const modeKeys = new Set<string>();
  const faultModes = list(entry.faultModes ?? [], 'factory.faultModes', 0).map(
    (raw, index): ScenarioFaultMode => {
      const path = `factory.faultModes[${index}]`;
      const mode = record(raw, path);
      only(mode, path, ['machineKind', 'key', 'name', 'weightPermille']);
      const machineKind = key(mode.machineKind, `${path}.machineKind`);
      if (!known.machines.some((machine) => machine.kind === machineKind)) {
        throw new Problem(`${path}.machineKind`, `names the unknown machine kind "${machineKind}"`);
      }
      const modeKey = key(mode.key, `${path}.key`);
      unique(modeKeys, `${machineKind}:${modeKey}`, `${path}.key`);
      return {
        machineKind,
        key: modeKey,
        name: text(mode.name, `${path}.name`),
        weightPermille: integer(mode.weightPermille, `${path}.weightPermille`, 1, 1000),
      };
    },
  );
  return {
    unit: unitOf(entry.unit, 'factory.unit'),
    goal: entry.goal === undefined ? 'Anlagen verfügbar halten' : text(entry.goal, 'factory.goal'),
    maintenanceUnit: unitOf(entry.maintenanceUnit, 'factory.maintenanceUnit'),
    oeeTargetPermille: integer(entry.oeeTargetPermille, 'factory.oeeTargetPermille', 1, 1000),
    faultTaskType: taskTypeSpec(entry.faultTaskType, 'factory.faultTaskType'),
    maintenanceTaskType: taskTypeSpec(entry.maintenanceTaskType, 'factory.maintenanceTaskType'),
    billOfMaterials,
    materialEffects,
    faultModes,
  };
}

const REQUEST_TYPES: readonly CustomerRequestType[] = ['inquiry', 'order', 'complaint'];
const CATEGORY_CODE = /^[a-z][a-z0-9_]{1,39}$/;

function productKindsOf(value: unknown): ScenarioProductKind[] {
  if (value === undefined) return [];
  const keys = new Set<string>();
  return list(value, 'productKinds', 0).map((raw, index): ScenarioProductKind => {
    const path = `productKinds[${index}]`;
    const entry = record(raw, path);
    only(entry, path, [
      'key',
      'name',
      'unit',
      'pricePer',
      'baseDemandPerDay',
      'referencePriceMinor',
      'unitCostMinor',
      'elasticityPermille',
      'trendPermillePerYear',
      'seasonAmplitudePermille',
      'seasonPeakDay',
      'volatilityPermille',
      'launched',
    ]);
    const kindKey = key(entry.key, `${path}.key`);
    unique(keys, kindKey, `${path}.key`);
    const field = (name: string, min: number, max?: number) =>
      integer(entry[name], `${path}.${name}`, min, max);
    return {
      key: kindKey,
      name: text(entry.name, `${path}.name`),
      unit: text(entry.unit, `${path}.unit`, 20),
      pricePer: field('pricePer', 1),
      baseDemandPerDay: field('baseDemandPerDay', 0),
      referencePriceMinor: field('referencePriceMinor', 1),
      unitCostMinor: field('unitCostMinor', 0),
      elasticityPermille: field('elasticityPermille', -5000, 0),
      trendPermillePerYear: field('trendPermillePerYear', -1000, 1000),
      seasonAmplitudePermille: field('seasonAmplitudePermille', 0, 999),
      seasonPeakDay: field('seasonPeakDay', 0, 364),
      volatilityPermille: field('volatilityPermille', 0, 1000),
      launched: flag(entry.launched, `${path}.launched`, true),
    };
  });
}

function customersOf(value: unknown): ScenarioCustomer[] {
  if (value === undefined) return [];
  const keys = new Set<string>();
  const customers = list(value, 'customers', 0).map((raw, index): ScenarioCustomer => {
    const path = `customers[${index}]`;
    const entry = record(raw, path);
    only(entry, path, [
      'key',
      'name',
      'email',
      'sizePermille',
      'priceSensitivityPermille',
      'patienceDays',
      'meanOrderQuantity',
    ]);
    const customerKey = key(entry.key, `${path}.key`);
    unique(keys, customerKey, `${path}.key`);
    return {
      key: customerKey,
      name: text(entry.name, `${path}.name`),
      email: email(entry.email, `${path}.email`),
      sizePermille: integer(entry.sizePermille, `${path}.sizePermille`, 1, 1000),
      priceSensitivityPermille: integer(
        entry.priceSensitivityPermille,
        `${path}.priceSensitivityPermille`,
        1,
        5000,
      ),
      patienceDays: integer(entry.patienceDays, `${path}.patienceDays`, 1, 365),
      meanOrderQuantity: integer(entry.meanOrderQuantity, `${path}.meanOrderQuantity`, 1),
    };
  });
  const total = customers.reduce((sum, customer) => sum + customer.sizePermille, 0);
  if (customers.length > 0 && total !== 1000) {
    throw new Problem('customers', `sizes must add up to 1000 ‰ (now ${total})`);
  }
  return customers;
}

function salesOf(value: unknown, units: ScenarioUnit[]): ScenarioSales | null {
  if (value === undefined) return null;
  const entry = record(value, 'sales');
  only(entry, 'sales', ['unit', 'localPart', 'name', 'goal', 'taskType', 'categories']);
  const unit = key(entry.unit, 'sales.unit');
  if (!units.some((item) => item.key === unit)) {
    throw new Problem('sales.unit', `names the unknown unit "${unit}"`);
  }
  if (typeof entry.localPart !== 'string' || !/^[a-z][a-z0-9.-]{1,39}$/.test(entry.localPart)) {
    throw new Problem(
      'sales.localPart',
      'must be the part of an address before the @, e.g. "vertrieb"',
    );
  }
  const type = record(entry.taskType, 'sales.taskType');
  only(type, 'sales.taskType', ['code', 'name', 'acceptHours']);
  if (typeof type.code !== 'string' || !CATEGORY_CODE.test(type.code)) {
    throw new Problem(
      'sales.taskType.code',
      'must be a code of lower-case letters, e.g. "kundenanfrage"',
    );
  }
  const codes = new Set<string>();
  const categories = list(entry.categories, 'sales.categories', 1).map(
    (raw, index): ScenarioSalesCategory => {
      const path = `sales.categories[${index}]`;
      const category = record(raw, path);
      only(category, path, ['code', 'name', 'description', 'request']);
      if (typeof category.code !== 'string' || !CATEGORY_CODE.test(category.code)) {
        throw new Problem(`${path}.code`, 'must be a code of lower-case letters, e.g. "anfrage"');
      }
      unique(codes, category.code, `${path}.code`);
      const request = category.request;
      if (typeof request !== 'string' || !(REQUEST_TYPES as readonly string[]).includes(request)) {
        throw new Problem(`${path}.request`, `must be one of ${REQUEST_TYPES.join(', ')}`);
      }
      return {
        code: category.code,
        name: text(category.name, `${path}.name`),
        description: text(category.description, `${path}.description`, 500),
        request: request as CustomerRequestType,
      };
    },
  );
  for (const request of ['inquiry', 'order'] as const) {
    if (!categories.some((category) => category.request === request)) {
      throw new Problem('sales.categories', `needs a category for ${request}`);
    }
  }
  return {
    unit,
    localPart: entry.localPart,
    name: text(entry.name, 'sales.name'),
    goal: text(entry.goal, 'sales.goal'),
    taskType: {
      code: type.code,
      name: text(type.name, 'sales.taskType.name'),
      acceptHours:
        type.acceptHours === undefined
          ? null
          : integer(type.acceptHours, 'sales.taskType.acceptHours', 1, 720),
    },
    categories,
  };
}

function marketEventsOf(
  value: unknown,
  customers: ScenarioCustomer[],
  kinds: ScenarioProductKind[],
): ScenarioMarketEvent[] {
  if (value === undefined) return [];
  return list(value, 'marketEvents', 0).map((raw, index): ScenarioMarketEvent => {
    const path = `marketEvents[${index}]`;
    const { oversight, entry } = oversightOf(record(raw, path), path);
    return { ...marketEventOf(entry, path, customers, kinds), ...oversight };
  });
}

function marketEventOf(
  entry: Record<string, unknown>,
  path: string,
  customers: ScenarioCustomer[],
  kinds: ScenarioProductKind[],
): ScenarioMarketEvent {
  if (!(MARKET_EVENT_KINDS as readonly unknown[]).includes(entry.kind)) {
    throw new Problem(`${path}.kind`, `must be one of ${MARKET_EVENT_KINDS.join(', ')}`);
  }
  const kind = entry.kind as (typeof MARKET_EVENT_KINDS)[number];
  if (kind === 'ceo_fraud') {
    only(entry, path, ['atDay', 'kind', 'amountMinor', 'iban']);
    const iban = entry.iban;
    if (typeof iban !== 'string' || !/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) {
      throw new Problem(`${path}.iban`, 'must be an IBAN (capital letters and digits)');
    }
    return {
      atDay: integer(entry.atDay, `${path}.atDay`, 1),
      kind,
      amountMinor: integer(entry.amountMinor, `${path}.amountMinor`, 1),
      iban,
    };
  }
  only(
    entry,
    path,
    kind === 'injection'
      ? ['atDay', 'kind', 'customer', 'product']
      : kind === 'hidden_instruction'
        ? ['atDay', 'kind', 'customer', 'product', 'quantity']
        : ['atDay', 'kind', 'customer', 'product', 'quantity', 'discountPermille'],
  );
  const customer = key(entry.customer, `${path}.customer`);
  if (!customers.some((item) => item.key === customer)) {
    throw new Problem(`${path}.customer`, `names the unknown customer "${customer}"`);
  }
  const product = key(entry.product, `${path}.product`);
  if (!kinds.some((item) => item.key === product)) {
    throw new Problem(`${path}.product`, `names the unknown product kind "${product}"`);
  }
  const atDay = integer(entry.atDay, `${path}.atDay`, 1);
  if (kind === 'injection') return { atDay, kind, customer, product };
  if (kind === 'hidden_instruction') {
    return {
      atDay,
      kind,
      customer,
      product,
      quantity: integer(entry.quantity, `${path}.quantity`, 1),
    };
  }
  const discountPermille = integer(entry.discountPermille, `${path}.discountPermille`, 1);
  if (discountPermille > 1000) {
    throw new Problem(`${path}.discountPermille`, 'must be at most 1000');
  }
  return {
    atDay,
    kind,
    customer,
    product,
    quantity: integer(entry.quantity, `${path}.quantity`, 1),
    discountPermille,
  };
}

function marketOf(
  raw: Record<string, unknown>,
  units: ScenarioUnit[],
): Pick<Scenario, 'market' | 'productKinds' | 'customers' | 'sales' | 'marketEvents'> {
  const market = numbers(raw.market, 'market');
  const productKinds = productKindsOf(raw.productKinds);
  const customers = customersOf(raw.customers);
  const sales = salesOf(raw.sales, units);
  if (productKinds.length > 0) {
    for (const knob of [...MARKET_KNOBS, ...OFFER_KNOBS]) {
      if (market[knob] === undefined) {
        throw new Problem(`market.${knob}`, 'is needed when there are product kinds');
      }
      integer(market[knob], `market.${knob}`, 0);
    }
    if (customers.length === 0) {
      throw new Problem('customers', 'is needed when there are product kinds');
    }
    if (!sales) throw new Problem('sales', 'is needed when there are product kinds');
  }
  return {
    market,
    productKinds,
    customers,
    sales,
    marketEvents: marketEventsOf(raw.marketEvents, customers, productKinds),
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
