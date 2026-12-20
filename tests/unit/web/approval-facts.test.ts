import { describe, expect, it } from 'vitest';
import type { ApprovalDetailView } from '@industryfour/core';
import { de } from '../../../apps/web/src/i18n/messages.de.ts';
import { format } from '../../../apps/web/src/i18n/translate.ts';
import {
  approvalFacts,
  approvalTitle,
  approvalWhy,
  revisableFields,
} from '../../../apps/web/src/lib/approval-facts.ts';

// Task_08: the decision card shows the frozen values of the action itself,
// readable (names instead of ids, amounts in the currency), never a summary.

const t = (key: string, params?: Record<string, string | number>) =>
  format((de as Record<string, string>)[key]!, params);
const has = (key: string) => key in de;
const i18n = { t, has, language: 'de' as const };

const NINA_BOSS = '11111111-1111-4111-8111-111111111111';
const HALLE = '22222222-2222-4222-8222-222222222222';

function approval(overrides: Partial<ApprovalDetailView>): ApprovalDetailView {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    actionName: 'actor.create',
    approvalClass: 'personnel',
    state: 'pending',
    requester: { id: 'r', kind: 'human', displayName: 'Max Meister' },
    decider: { id: 'd', kind: 'human', displayName: 'Hans' },
    deadline: null,
    revision: 1,
    amount: null,
    createdAt: '2026-12-08T08:00:00.000Z',
    updatedAt: '2026-12-08T08:00:00.000Z',
    reason: 'action_class',
    standingMiss: null,
    input: {},
    names: {},
    checksum: 'a'.repeat(64),
    secretFields: [],
    executedAt: null,
    actions: { decide: true, resubmit: false },
    history: [],
    ...overrides,
  };
}

describe('facts of an approval', () => {
  it('names the action and shows every frozen value, ids as names', () => {
    const facts = approvalFacts(
      approval({
        input: {
          displayName: 'Nina Neu',
          roleTitle: 'Werkerin',
          supervisorId: NINA_BOSS,
          orgUnitId: HALLE,
          roleTemplate: 'foreman',
          kind: 'human',
        },
        names: { [NINA_BOSS]: 'Max Meister', [HALLE]: 'Halle' },
      }),
      i18n,
    );
    expect(facts).toEqual([
      { label: 'Aktion', value: 'Stelle besetzen', num: false },
      { label: 'Name', value: 'Nina Neu', num: false },
      { label: 'Rolle', value: 'Werkerin', num: false },
      { label: 'Vorgesetzt', value: 'Max Meister', num: false },
      { label: 'Bereich', value: 'Halle', num: false },
      // Task_42 (order of the user): the template's label is gender-neutral.
      { label: 'Rollenvorlage', value: 'Fertigungsleitung', num: false },
      { label: 'Art', value: 'Mensch', num: false },
    ]);
  });

  it('keeps the order of the form, whatever order the stored values come in', () => {
    // jsonb hands back its keys sorted by length and name, not as entered.
    const facts = approvalFacts(
      approval({
        input: {
          kind: 'human',
          roleTitle: 'Werkerin',
          loginName: 'nina',
          orgUnitId: HALLE,
          displayName: 'Nina Neu',
          supervisorId: NINA_BOSS,
        },
        names: { [NINA_BOSS]: 'Max Meister', [HALLE]: 'Halle' },
      }),
      i18n,
    );
    expect(facts.map((fact) => fact.label)).toEqual([
      'Aktion',
      'Name',
      'Rolle',
      'Vorgesetzt',
      'Bereich',
      'Art',
      'Anmeldename',
    ]);
  });

  it('shows amounts in the currency, from cent', () => {
    const facts = approvalFacts(
      approval({
        actionName: 'test_purchase.place',
        input: {
          amountMinor: 1_248_000,
          currency: 'EUR',
          counterparty: 'Stahlhandel Süd',
          purpose: 'Draht',
        },
      }),
      i18n,
    );
    expect(facts).toContainEqual({ label: 'Betrag', value: '12.480,00 €', num: true });
    expect(facts.map((fact) => fact.label)).not.toContain('Währung');
  });

  it('titles the request and explains why it needs a decision', () => {
    expect(approvalTitle(approval({ input: { displayName: 'Nina Neu' } }), i18n)).toBe(
      'Stelle für Nina Neu besetzen?',
    );
    expect(
      approvalWhy(
        approval({
          reason: 'action_class',
          approvalClass: 'money',
          standingMiss: 'over_use_limit',
        }),
        i18n,
      ),
    ).toContain('Dauerfreigabe');
  });

  it('has a text for every reason, miss, state and field the server knows', () => {
    for (const reason of ['action_class', 'permission_level', 'tenant_rule', 'agent'])
      expect(has(`approvals.why.${reason}`)).toBe(true);
    for (const state of ['pending', 'revision_requested', 'approved', 'rejected'])
      expect(has(`approvals.state.${state}`)).toBe(true);
    for (const miss of [
      'other_purpose',
      'other_counterparty',
      'other_currency',
      'over_use_limit',
      'over_period_limit',
      'expired',
      'revoked',
    ])
      expect(has(`approvals.miss.${miss}`)).toBe(true);
  });
});

describe('fields a requester changes on revision', () => {
  it('offers free text and amounts in form order, never ids, codes or the currency', () => {
    const fields = revisableFields({
      kind: 'human',
      roleTitle: 'Werkerin',
      loginName: 'rita',
      roleTemplate: 'employee',
      orgUnitId: HALLE,
      displayName: 'Rita Rohentwurf',
      supervisorId: NINA_BOSS,
      amountMinor: 500,
      currency: 'EUR',
    });
    expect(fields.map(([key]) => key)).toEqual([
      'displayName',
      'roleTitle',
      'loginName',
      'amountMinor',
    ]);
  });
});
