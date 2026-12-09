import { formatMinorUnits, type ApprovalDetailView, type JsonValue } from '@industryfour/core';

/**
 * The decision card shows exactly the frozen values of the action (Task_08):
 * every input field as a fact, ids resolved to names, amounts from cent in the
 * currency. Labels come from `approvals.field.<field>`; a field without a label
 * shows its code, so nothing frozen stays hidden.
 */

export interface FactsI18n {
  t: (key: string, params?: Record<string, string | number>) => string;
  has: (key: string) => boolean;
  language: string;
}

export interface Fact {
  label: string;
  value: string;
  /** Numbers are right-aligned in tabular figures. */
  num: boolean;
}

type Approval = Pick<ApprovalDetailView, 'actionName' | 'input' | 'names'> &
  Partial<Pick<ApprovalDetailView, 'reason' | 'standingMiss' | 'approvalClass'>>;

/** Fields whose values are codes with a text of their own. */
const CODED: Record<string, string> = {
  roleTemplate: 'roleTitle',
  permission: 'permission',
  kind: 'approvals.value.kind',
  level: 'approvals.value.level',
  scopeType: 'approvals.value.scopeType',
  period: 'approvals.value.period',
};

/** Order of the forms the values come from; unknown fields follow by name. */
const FIELD_ORDER = [
  'displayName',
  'name',
  'roleTitle',
  'supervisorId',
  'parentId',
  'orgUnitId',
  'roleTemplate',
  'kind',
  'loginName',
  'actorId',
  'permission',
  'scopeType',
  'scopeId',
  'level',
  'amountMinor',
  'currency',
  'counterparty',
  'purpose',
];

function rank(key: string): number {
  const index = FIELD_ORDER.indexOf(key);
  return index === -1 ? FIELD_ORDER.length : index;
}

function text(i18n: FactsI18n, key: string, fallback: string, params?: Record<string, string>) {
  return i18n.has(key) ? i18n.t(key, params) : fallback;
}

/** Name of the action for people: "Stelle besetzen" rather than the code. */
export function actionLabel(actionName: string, i18n: FactsI18n): string {
  return text(
    i18n,
    `approvals.action.${actionName}`,
    text(i18n, `action.${actionName}`, actionName),
  );
}

function valueText(key: string, value: JsonValue, approval: Approval, i18n: FactsI18n): string {
  if (typeof value === 'string') {
    const name = approval.names[value];
    if (name) return name;
    const prefix = CODED[key];
    return prefix ? text(i18n, `${prefix}.${value}`, value) : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

export function approvalFacts(approval: Approval, i18n: FactsI18n): Fact[] {
  const input = approval.input;
  const money = typeof input.amountMinor === 'number' && typeof input.currency === 'string';
  const facts: Fact[] = [
    {
      label: i18n.t('approvals.field.action'),
      value: actionLabel(approval.actionName, i18n),
      num: false,
    },
  ];
  const entries = Object.entries(input).sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  for (const [key, value] of entries) {
    if (money && key === 'currency') continue;
    const label = text(i18n, `approvals.field.${key}`, key);
    if (money && key === 'amountMinor') {
      facts.push({
        label,
        value: formatMinorUnits(value as number, input.currency as string, i18n.language),
        num: true,
      });
      continue;
    }
    facts.push({
      label,
      value: valueText(key, value, approval, i18n),
      num: typeof value === 'number',
    });
  }
  return facts;
}

/**
 * Fields the requester may change after a revision was asked for: free text and
 * amounts. Ids, codes and the currency stay as they were (a new choice there is
 * a new request).
 */
export function revisableFields(input: Record<string, JsonValue>): [string, JsonValue][] {
  return Object.entries(input)
    .filter(
      ([key, value]) =>
        (key === 'amountMinor' && typeof value === 'number') ||
        (typeof value === 'string' && !/Id$/.test(key) && !(key in CODED) && key !== 'currency'),
    )
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Title of the card and of the list entry: "Stelle für Nina Neu besetzen?". */
export function approvalTitle(approval: Approval, i18n: FactsI18n): string {
  const input = approval.input;
  const params: Record<string, string> = {
    action: actionLabel(approval.actionName, i18n),
    name: typeof input.displayName === 'string' ? input.displayName : '',
    counterparty: typeof input.counterparty === 'string' ? input.counterparty : '',
    amount:
      typeof input.amountMinor === 'number' && typeof input.currency === 'string'
        ? formatMinorUnits(input.amountMinor, input.currency, i18n.language)
        : '',
  };
  return text(
    i18n,
    `approvals.title.${approval.actionName}`,
    i18n.t('approvals.title.generic', params),
    params,
  );
}

/** "Warum eine Freigabe?": the rule that asked, and the frame that did not cover it. */
export function approvalWhy(approval: Approval, i18n: FactsI18n): string {
  const why = text(
    i18n,
    `approvals.why.${approval.reason ?? 'action_class'}`,
    approval.reason ?? '',
    {
      class: text(i18n, `approvals.class.${approval.approvalClass}`, approval.approvalClass ?? ''),
    },
  );
  if (!approval.standingMiss) return why;
  return `${why} ${text(i18n, `approvals.miss.${approval.standingMiss}`, approval.standingMiss)}`;
}
