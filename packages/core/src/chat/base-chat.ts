import type { DataClass } from '../events/event-rules.ts';
import type { ModuleCode } from '../permissions/modules.ts';

/**
 * The base chat (Task_35, docs/research/Task_35-basis-chat.md): every role has
 * it, it knows the whole company in overview, gives details only from what the
 * asker may read and never personnel data. Everything here decides before the
 * model is called: what the model does not see, it cannot tell.
 */

/** The right of the chat; part of every role at the own place and never taken. */
export const BASE_CHAT_PERMISSION = 'knowledge.search';

/** What the model may read of one source: everything, only fixed fields, or nothing. */
export type BaseChatSight = 'detail' | 'overview' | 'none';

export interface BaseChatCase {
  /** The source carries personnel data (contracts, salaries, reviews, sick notes). */
  personnel: boolean;
  dataClass: DataClass;
  /** The asker sees the source through the normal read path. */
  seen: boolean;
  /** The asker holds a right of "view" of the module of the source; null: no module. */
  moduleAccess: boolean | null;
  /** The kind of source has fixed overview fields (approved documents, logbook). */
  overview: boolean;
}

/** Decision rule of section 5 (cases B-01..B-11). */
export function baseChatSight(input: BaseChatCase): BaseChatSight {
  if (input.personnel) return 'none';
  switch (input.dataClass) {
    case 'strictly_confidential':
      return 'none';
    case 'confidential':
      return input.seen && input.moduleAccess !== false ? 'detail' : 'none';
    case 'internal':
      if (input.seen) return 'detail';
      return input.overview ? 'overview' : 'none';
    case 'public':
      return input.seen || input.overview ? 'detail' : 'none';
  }
}

const EVENT_MODULES: Record<string, ModuleCode> = {
  task: 'tasks',
  task_type: 'tasks',
  message: 'inbox',
  inbox: 'inbox',
  customer_request: 'sales',
  offer: 'sales',
  sales_order: 'sales',
  market_offer: 'sales',
  invoice: 'sales',
  stock: 'stock',
  goods_receipt: 'stock',
  purchase_order: 'stock',
  supplier: 'stock',
  supplier_invoice: 'stock',
  supplier_message: 'stock',
  ledger: 'ledger',
  payment: 'ledger',
  bank: 'ledger',
  machine: 'machines',
  machine_fault: 'machines',
  machine_maintenance: 'machines',
  production_order: 'machines',
  project: 'projects',
  document: 'projects',
  actor: 'personnel',
  permission: 'personnel',
  role: 'personnel',
  org_unit: 'personnel',
  knowledge: 'chat',
  chat: 'chat',
};

/** The module of an event, by the first part of its name (section 4); null: none. */
export function eventModule(name: string): ModuleCode | null {
  const head = name.split('.')[0] ?? '';
  return Object.hasOwn(EVENT_MODULES, head) ? EVENT_MODULES[head]! : null;
}

const PERSONNEL_KEY = /salary|wage|payroll/i;
const PERSONNEL_KINDS = new Set(['payroll', 'payroll_payment']);

function carriesPersonnel(value: unknown, depth = 0): boolean {
  if (depth > 6 || value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => carriesPersonnel(item, depth + 1));
  for (const [key, inner] of Object.entries(value)) {
    if (PERSONNEL_KEY.test(key)) return true;
    if (key === 'kind' && typeof inner === 'string' && PERSONNEL_KINDS.has(inner)) return true;
    if (carriesPersonnel(inner, depth + 1)) return true;
  }
  return false;
}

/** Payroll and every event whose details carry a salary or wage field. */
export function isPersonnelEvent(name: string, details: unknown): boolean {
  return name.startsWith('payroll.') || carriesPersonnel(details);
}

/** Words of questions about personnel data (German and English). */
const PERSONNEL_WORDS =
  /(gehalt|gehält|lohn|löhne|lohnsumme|salary|salaries|wage|payroll|krankgemeldet|krankmeld|krankschreib|sick ?note|sick leave|arbeitsvertrag|employment contract|beurteilung|mitarbeiterbewertung|performance review|abmahnung)/i;
/** "Verdienen"/"earn" is about a person, unless it is about the company or a product. */
const EARN_WORDS = /\b(verdien\w*|earns?|earning)\b/i;
const COMPANY_WORDS =
  /\b(wir|uns|firma|unternehmen|produkt\w*|auftrag|marge|we|us|our|company|product\w*|order|margin)\b/i;

/** Whether a question asks for personnel data (answered with the fixed text). */
export function isPersonnelQuestion(question: string): boolean {
  if (PERSONNEL_WORDS.test(question)) return true;
  return EARN_WORDS.test(question) && !COMPANY_WORDS.test(question);
}

/**
 * The grants a role gives, without the base chat: every role has it anyway, so
 * giving a role never asks the giver to hold it at the new place.
 */
export function withoutBaseChat<G extends { permission: string }>(grants: readonly G[]): G[] {
  return grants.filter((grant) => grant.permission !== BASE_CHAT_PERMISSION);
}
