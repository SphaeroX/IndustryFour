import { describe, expect, it } from 'vitest';
import type { AnomalyView, MailItemView } from '@industryfour/core';
import { anomalyText, mailStatus } from '../../../apps/web/src/lib/mail.ts';

// Task_14: what the mailbox and the anomaly list show for each state.

const item = (classification: MailItemView['classification']): MailItemView => ({
  id: 'm1',
  origin: 'external',
  from: { actorId: null, name: null, address: 'kunde@example.com' },
  to: { actorId: null, groupId: 'g1', name: 'Vertrieb', address: 'vertrieb@firma.example' },
  direction: 'in',
  body: 'Anfrage',
  sentAt: '2026-12-09T08:00:00.000Z',
  taskId: null,
  classification,
});

describe('mailStatus', () => {
  it('names the category of a classified message', () => {
    expect(
      mailStatus(
        item({
          status: 'classified',
          categoryCode: 'inquiry',
          categoryName: 'Anfrage',
          reason: 'Preisanfrage',
          fields: {},
          model: 'test',
          taskId: 't1',
        }),
      ),
    ).toEqual({
      badge: 'badge badge-ok',
      key: 'mail.status.classified',
      params: { name: 'Anfrage' },
    });
  });

  it('says that a human got it unclassified, with the reason', () => {
    expect(
      mailStatus(item({ status: 'fallback', fallbackReason: 'budget', taskId: 't1' })),
    ).toEqual({
      badge: 'badge badge-warning',
      key: 'mail.status.fallback',
      params: { reason: 'mail.fallback.budget' },
    });
  });

  it('shows a pending classification neutrally and nothing for a personal message', () => {
    expect(mailStatus(item({ status: 'pending' }))).toEqual({
      badge: 'badge',
      key: 'mail.status.pending',
      params: {},
    });
    expect(mailStatus(item(null))).toBeNull();
  });
});

describe('anomalyText', () => {
  const base: AnomalyView = {
    id: 'a1',
    kind: 'tool_loop',
    agentId: 'x',
    agentName: 'Einkauf-Agent',
    taskId: null,
    taskTitle: null,
    runId: null,
    figures: { tool: 'message.read', count: 4, threshold: 4 },
    detectedAt: '2026-12-09T08:00:00.000Z',
  };

  it('describes a tool loop with its figures', () => {
    expect(anomalyText(base, 'de')).toEqual({
      key: 'anomalies.text.tool_loop',
      params: { agent: 'Einkauf-Agent', tool: 'message.read', count: '4', threshold: '4' },
    });
  });

  it('describes a budget burn in dollars', () => {
    expect(
      anomalyText(
        {
          ...base,
          kind: 'budget_burn',
          figures: { lastHourMicros: 600_000, averageHourMicros: 100_000, factor: 3 },
        },
        'de',
      ),
    ).toEqual({
      key: 'anomalies.text.budget_burn',
      params: { agent: 'Einkauf-Agent', lastHour: '0,60 $', average: '0,10 $', factor: '3' },
    });
  });

  it('describes a task handed on too often', () => {
    expect(
      anomalyText(
        {
          ...base,
          kind: 'handoffs',
          agentId: null,
          agentName: null,
          taskId: 't1',
          taskTitle: 'Lieferung prüfen',
          figures: { handoffs: 4, threshold: 4 },
        },
        'en',
      ),
    ).toEqual({
      key: 'anomalies.text.handoffs',
      params: { task: 'Lieferung prüfen', handoffs: '4', threshold: '4' },
    });
  });
});
