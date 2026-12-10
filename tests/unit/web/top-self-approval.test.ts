import { describe, expect, it } from 'vitest';
import type { EventDetailView } from '@industryfour/core';
import { eventSentence } from '../../../apps/web/src/lib/event-text.ts';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';
import { en } from '../../../apps/web/src/i18n/messages.en.ts';

// Nacharbeiten zum Agentenkern (C8): the top of the company approves her own
// document version by submitting it; the audit trail says so in words.

function approved(payload: Record<string, unknown>): EventDetailView {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    seq: 9,
    name: 'document.approved',
    occurredAt: '2026-12-10T08:00:00.000Z',
    simulatedAt: null,
    actor: { kind: 'human', id: 'petra', displayName: 'Petra Lang' },
    subject: { type: 'document', id: 'doc', label: 'Lastenheft' },
    causedBy: null,
    dataClass: 'internal',
    action: 'document.approve',
    payload: payload as never,
    details: {},
    prevHash: '',
    hash: '',
    cause: null,
  };
}

describe('approval of a document by the top herself', () => {
  it('says that the top approved it herself', () => {
    const { key } = eventSentence(approved({ version: 1, selfApprovedByTop: true }));
    expect(key).toBe('event.text.document.approved.byTop');
    expect(de[key]).toContain('selbst freigegeben');
    expect(en[key]).toContain('herself');
  });

  it('keeps the normal sentence for every other approval', () => {
    expect(eventSentence(approved({ version: 1 })).key).toBe('event.text.document.approved');
  });
});
