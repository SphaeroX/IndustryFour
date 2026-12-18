import type { EventView } from '@industryfour/core';
import { de, type MessageKey } from '../i18n/messages.de.ts';

/** Event names this version has texts for (filter "Ereignis" of the audit trail). */
export const EVENT_NAMES = [
  'tenant.created',
  'actor.created',
  'actor.logged_in',
  'actor.login_failed',
  'actor.logged_out',
  'actor.moved',
  'actor.deactivated',
  'org_unit.created',
  'permission.granted',
  'permission.revoked',
  'goal.created',
  'task_type.created',
  'task.created',
  'task.assigned',
  'task.accepted',
  'task.rejected',
  'task.expired',
  'task.started',
  'task.documented',
  'task.completed',
  'task.cancelled',
  'approval.requested',
  'approval.resubmitted',
  'approval.escalated',
  'approval.approved',
  'approval.rejected',
  'approval.revision_requested',
  'approval_rule.created',
  'standing_approval.granted',
  'standing_approval.revoked',
  'standing_approval.used',
  'test_purchase.placed',
  'model_settings.updated',
  'model_call.completed',
  'model_call.failed',
  'model_call.refused',
  'placeholder_map.extended',
  'model_cost.reserved',
  'model_cost.booked',
  'operating_budget.changed',
  'operating_budget.warning_reached',
  'operating_budget.exhausted',
  'model_price.added',
  'chat.asked',
  'chat.answered',
  'chat_proposal.confirmed',
  'chat_proposal.dismissed',
  'message.sent',
  'message.received',
  'message.routed',
  'mail_group.created',
  'message_category.created',
  'decision_settings.updated',
  'anomaly.reported',
  // Task_16: project rooms and handoff documents.
  'project.created',
  'project.updated',
  'project.viewed',
  'project.participant_added',
  'project.participant_removed',
  'project.message_posted',
  'project.reply_limit_reached',
  'document.created',
  'document.version_written',
  'document.submitted',
  'document.approved',
  'document.read',
  // Task_17: simulation clock and runs.
  'simulation_run.created',
  'simulation_clock.started',
  'simulation_clock.paused',
  'simulation_clock.tempo_set',
  'simulation_clock.step_requested',
  'simulation_clock.advanced',
  'simulation_clock.ticked',
  'simulation_clock.halted',
  'simulation_run.reset',
  // Task_28: comparison firms.
  'simulation_run.comparison_linked',
  // Task_18: ledger and simulated bank.
  'bank.account_opened',
  'bank.fee_charged',
  'bank.order_rejected',
  'ledger.entry_posted',
  'ledger.entry_reversed',
  'invoice.recorded',
  'payment.received',
  'payment.executed',
  'payment.rejected',
  'payroll.booked',
  'payroll.paid',
  'agent_costs.collected',
  // Task_19: purchasing.
  'supplier.registered',
  'stock_item.registered',
  'stock.opened',
  'stock.below_minimum',
  'stock.recovered',
  'stock.issued',
  'stock.corrected',
  'stock.received',
  'stock.viewed',
  'supplier_catalog.viewed',
  'purchasing.viewed',
  'purchase_order.placed',
  'purchase_order.delayed',
  'purchase_order.lost',
  'goods_receipt.posted',
  'supplier_invoice.received',
  'supplier_invoice.booked',
  'supplier_invoice.flagged',
  'supplier_invoice.resolved',
  'supplier.bank_details_changed',
  'supplier_message.sent',
  'supplier_message.answered',
  'supplier_price.changed',
  'supplier.failed',
  // Task_20: market and customers.
  'market.opened',
  'market.viewed',
  'customer_request.received',
  'customer_request.answered',
  'customer_request.expired',
  'customer_request.viewed',
  'market_offer.set',
  'market_data.viewed',
  // Task_21: production, faults and maintenance.
  'machine.registered',
  'machine.data_recorded',
  'machine.viewed',
  'production.viewed',
  'production_order.created',
  'production_order.completed',
  'machine_fault.raised',
  'machine_fault.reported',
  'machine_fault.repair_started',
  'machine_fault.resolved',
  'machine_fault.history_viewed',
  'machine_maintenance.requested',
  'machine_maintenance.started',
  'machine_maintenance.finished',
  // Task_22: ventures of product development.
  'venture.set_up',
  'venture.created',
  'venture.viewed',
  'venture.report_written',
  // Task_23: documents of the stages construction to marketing.
  'venture.document_written',
  'venture.report_submitted',
  'venture.decided',
  'venture.project_started',
  // Task_24: costing, return by the target price, product and launch.
  'venture.returned',
  'product.priced',
  'product.launched',
  // Task_25: offers to customers and orders.
  'offer.drafted',
  'offer.revised',
  'offer.discounted',
  'offer.sent',
  'offer.viewed',
  'offer.listed',
  'offer.accepted',
  'offer.declined',
  'sales_order.created',
] as const;

/** Object types this version can name (filter "Objekt"). */
export const SUBJECT_TYPES = [
  'tenant',
  'actor',
  'org_unit',
  'task',
  'goal',
  'task_type',
  'approval',
  'standing_approval',
  'test_purchase',
  'approval_rule',
  'model_settings',
  'model_call',
  'placeholder_map',
  'operating_budget',
  'model_price',
  'chat_entry',
  'message',
  'mail_group',
  'message_category',
  'decision_settings',
  'anomaly',
  'project',
  'document',
  'journal_entry',
  'open_item',
  'stock_item',
  'supplier',
  'purchase_order',
  'supplier_invoice',
  'bank_account',
  'market',
  'customer_request',
  'machine',
  'production_order',
  'venture',
  'venture_settings',
  'product',
  'offer',
  'sales_order',
  'attack',
] as const;

function isKey(key: string): key is MessageKey {
  return key in de;
}

export interface Sentence {
  key: MessageKey;
  /** Values of the placeholders; `actor` and `subject` are names, shown in bold. */
  names: Record<string, string>;
}

/** The sentence of an entry: "Petra Lang hat die Firma angelegt". */
export function eventSentence(event: EventView): Sentence {
  const names: Record<string, string> = {
    actor: event.actor.displayName ?? event.actor.id ?? 'System',
    subject: event.subject.label ?? event.subject.id,
  };
  if (event.name === 'actor.created' && event.subject.id === event.actor.id) {
    return { key: 'event.text.actor.created.self', names };
  }
  // C8: the top approved her own version by submitting it (only the detail has the payload).
  if (
    event.name === 'document.approved' &&
    'payload' in event &&
    (event as { payload?: Record<string, unknown> }).payload?.selfApprovedByTop === true
  ) {
    return { key: 'event.text.document.approved.byTop', names };
  }
  const key = `event.text.${event.name}`;
  if (isKey(key)) return { key, names };
  return { key: 'event.text.unknown', names: { ...names, code: event.name } };
}

/** Label under the sentence: the action that recorded the event, else its kind. */
export function eventLabelKey(event: EventView): MessageKey | null {
  const candidates = event.action ? [`action.${event.action}`] : [`event.kind.${event.name}`];
  return candidates.find(isKey) ?? null;
}

export type Segment = { text: string; placeholder?: string };

/** Splits a translated text into plain parts and filled placeholders (for bold names). */
export function segmentsOf(template: string, values: Record<string, string>): Segment[] {
  const segments: Segment[] = [];
  let rest = 0;
  for (const match of template.matchAll(/\{([a-zA-Z0-9]+)\}/g)) {
    const placeholder = match[1]!;
    if (match.index > rest) segments.push({ text: template.slice(rest, match.index) });
    segments.push({ placeholder, text: values[placeholder] ?? '' });
    rest = match.index + match[0].length;
  }
  if (rest < template.length) segments.push({ text: template.slice(rest) });
  return segments;
}

/** The filter fields of the audit trail, as they stand in the address bar. */
export interface EventFilters {
  /** Dates as in `<input type="date">` (YYYY-MM-DD), whole days in local time. */
  from?: string;
  to?: string;
  actor?: string;
  subjectType?: string;
  subjectId?: string;
  name?: string;
  cursor?: string;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local midnight at the start of a day, `days` later. */
function startOfDay(value: string | undefined, days = 0): string | undefined {
  const match = value ? DAY.exec(value) : null;
  if (!match) return undefined;
  const [, year, month, day] = match;
  return new Date(Number(year), Number(month) - 1, Number(day) + days).toISOString();
}

/** Query string of GET /api/events for the filters ("to" includes the whole day). */
export function queryOfFilters(filters: EventFilters): string {
  const params = new URLSearchParams();
  const entries: [string, string | undefined][] = [
    ['from', startOfDay(filters.from)],
    ['to', startOfDay(filters.to, 1)],
    ['actor', filters.actor],
    ['subjectType', filters.subjectType],
    ['subjectId', filters.subjectId],
    ['name', filters.name],
    ['cursor', filters.cursor],
  ];
  for (const [key, value] of entries) if (value) params.set(key, value);
  const query = params.toString();
  return query ? `?${query}` : '';
}
