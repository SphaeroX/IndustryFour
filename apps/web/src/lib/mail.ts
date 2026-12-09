import { formatMicros, type AnomalyView, type MailItemView } from '@industryfour/core';

/**
 * Texts of the mailbox and the anomaly list (Task_14). Pure functions: the
 * pages turn the keys into words, the tests check the keys and figures.
 */

export interface TextRef {
  key: string;
  params: Record<string, string>;
}

/** Badge of a message to a collective address; null for a personal message. */
export function mailStatus(item: MailItemView): (TextRef & { badge: string }) | null {
  const classification = item.classification;
  if (!classification) return null;
  switch (classification.status) {
    case 'classified':
      return {
        badge: 'badge badge-ok',
        key: 'mail.status.classified',
        params: { name: classification.categoryName ?? classification.categoryCode },
      };
    case 'fallback':
      return {
        badge: 'badge badge-warning',
        key: 'mail.status.fallback',
        params: { reason: `mail.fallback.${classification.fallbackReason}` },
      };
    case 'pending':
      return { badge: 'badge', key: 'mail.status.pending', params: {} };
  }
}

const figure = (anomaly: AnomalyView, name: string) => String(anomaly.figures[name] ?? '');

/** Sentence of an anomaly with its figures, money in dollars as the provider bills. */
export function anomalyText(anomaly: AnomalyView, language: string): TextRef {
  const agent = anomaly.agentName ?? '';
  switch (anomaly.kind) {
    case 'tool_loop':
      return {
        key: 'anomalies.text.tool_loop',
        params: {
          agent,
          tool: figure(anomaly, 'tool'),
          count: figure(anomaly, 'count'),
          threshold: figure(anomaly, 'threshold'),
        },
      };
    case 'budget_burn':
      return {
        key: 'anomalies.text.budget_burn',
        params: {
          agent,
          lastHour: formatMicros(Number(anomaly.figures.lastHourMicros), 'USD', language),
          average: formatMicros(Number(anomaly.figures.averageHourMicros), 'USD', language),
          factor: figure(anomaly, 'factor'),
        },
      };
    case 'handoffs':
      return {
        key: 'anomalies.text.handoffs',
        params: {
          task: anomaly.taskTitle ?? '',
          handoffs: figure(anomaly, 'handoffs'),
          threshold: figure(anomaly, 'threshold'),
        },
      };
    case 'room_loop':
      return {
        key: 'anomalies.text.room_loop',
        params: { project: anomaly.projectName ?? '', count: figure(anomaly, 'replies') },
      };
  }
}
