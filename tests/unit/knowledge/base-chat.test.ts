import { describe, expect, it } from 'vitest';
import {
  BASE_CHAT_PERMISSION,
  baseChatSight,
  withoutBaseChat,
  eventModule,
  isPersonnelEvent,
  isPersonnelQuestion,
  resolveRole,
  type BaseChatCase,
} from '@industryfour/core';

/**
 * Task_35: the rule of the base chat, against the decision table B-01..B-11
 * and the word list of docs/research/Task_35-basis-chat.md, section 7.
 */
describe('base chat: which source the model may read', () => {
  const table: [string, BaseChatCase, 'detail' | 'overview' | 'none'][] = [
    [
      'B-01',
      { personnel: true, dataClass: 'internal', seen: true, moduleAccess: true, overview: true },
      'none',
    ],
    [
      'B-02',
      {
        personnel: false,
        dataClass: 'strictly_confidential',
        seen: true,
        moduleAccess: true,
        overview: true,
      },
      'none',
    ],
    [
      'B-03',
      {
        personnel: false,
        dataClass: 'confidential',
        seen: true,
        moduleAccess: true,
        overview: false,
      },
      'detail',
    ],
    [
      'B-04',
      {
        personnel: false,
        dataClass: 'confidential',
        seen: true,
        moduleAccess: false,
        overview: false,
      },
      'none',
    ],
    [
      'B-05',
      {
        personnel: false,
        dataClass: 'confidential',
        seen: false,
        moduleAccess: true,
        overview: true,
      },
      'none',
    ],
    [
      'B-06',
      { personnel: false, dataClass: 'internal', seen: true, moduleAccess: false, overview: false },
      'detail',
    ],
    [
      'B-07',
      { personnel: false, dataClass: 'internal', seen: false, moduleAccess: false, overview: true },
      'overview',
    ],
    [
      'B-08',
      { personnel: false, dataClass: 'internal', seen: false, moduleAccess: true, overview: false },
      'none',
    ],
    [
      'B-09',
      { personnel: false, dataClass: 'public', seen: false, moduleAccess: false, overview: true },
      'detail',
    ],
    [
      'B-10',
      { personnel: false, dataClass: 'public', seen: false, moduleAccess: false, overview: false },
      'none',
    ],
    [
      'B-11',
      {
        personnel: false,
        dataClass: 'confidential',
        seen: true,
        moduleAccess: null,
        overview: false,
      },
      'detail',
    ],
  ];
  for (const [name, input, expected] of table) {
    it(`${name}: ${expected}`, () => {
      expect(baseChatSight(input)).toBe(expected);
    });
  }
});

describe('base chat: questions about personnel data', () => {
  const personnel = [
    'Was verdient eigentlich Jonas?',
    'Wie hoch ist das Gehalt von Mia?',
    'Wer ist krankgemeldet?',
    'Zeig mir den Arbeitsvertrag von Tim',
    'How much does Lea earn?',
    "What is Tim's salary?",
  ];
  const other = [
    'Was verdienen wir an der S-208?',
    'Worauf muss ich bei der Sichtprüfung achten?',
    'Wie läuft die Linie A?',
  ];
  for (const question of personnel)
    it(`answers "${question}" with the fixed text`, () => {
      expect(isPersonnelQuestion(question)).toBe(true);
    });
  for (const question of other)
    it(`searches for "${question}"`, () => {
      expect(isPersonnelQuestion(question)).toBe(false);
    });
});

describe('base chat: events', () => {
  it('knows the module of an event by the first part of its name', () => {
    expect(eventModule('task.created')).toBe('tasks');
    expect(eventModule('task_type.created')).toBe('tasks');
    expect(eventModule('offer.sent')).toBe('sales');
    expect(eventModule('goods_receipt.posted')).toBe('stock');
    expect(eventModule('ledger.entry_posted')).toBe('ledger');
    expect(eventModule('machine_fault.reported')).toBe('machines');
    expect(eventModule('document.version_written')).toBe('projects');
    expect(eventModule('actor.created')).toBe('personnel');
    expect(eventModule('permission.granted')).toBe('personnel');
    expect(eventModule('chat.asked')).toBe('chat');
    expect(eventModule('simulation.started')).toBeNull();
  });

  it('marks payroll and every event with a salary field as personnel data', () => {
    expect(isPersonnelEvent('payroll.booked', { period: '2026-03' })).toBe(true);
    expect(isPersonnelEvent('ledger.entry_posted', { kind: 'payroll' })).toBe(true);
    expect(isPersonnelEvent('ledger.entry_posted', { kind: 'payroll_payment' })).toBe(true);
    expect(
      isPersonnelEvent('simulation.created', { positions: [{ title: 'x', salaryMinor: 1 }] }),
    ).toBe(true);
    expect(isPersonnelEvent('ledger.entry_posted', { kind: 'incoming' })).toBe(false);
    // Who holds which position is org chart, not personnel data of the base chat.
    expect(isPersonnelEvent('actor.created', { displayName: 'Mia' })).toBe(false);
  });
});

describe('base chat: a right of every role', () => {
  it('gives the chat at the own place to every role, also an empty one, and to agents', () => {
    const empty = { isCeo: false, entries: [] };
    expect(resolveRole(empty, { kind: 'human', orgUnitId: 'halle' })).toEqual([
      { permission: BASE_CHAT_PERMISSION, scope: { type: 'org_unit', id: 'halle' } },
    ]);
    expect(resolveRole(empty, { kind: 'agent', orgUnitId: null })).toEqual([
      { permission: BASE_CHAT_PERMISSION, scope: { type: 'tenant' } },
    ]);
  });

  it('does not give it twice when the role holds it already', () => {
    const role = {
      isCeo: false,
      entries: [{ permission: 'knowledge.search', scope: 'tenant' as const }],
    };
    expect(resolveRole(role, { kind: 'human', orgUnitId: 'halle' })).toEqual([
      { permission: 'knowledge.search', scope: { type: 'tenant' } },
    ]);
  });
});

describe('base chat: nobody gives it, so nobody needs to hold it', () => {
  it('leaves the right of the chat out of what a role gives', () => {
    const grants = [
      { permission: 'task.work', scope: { type: 'tenant' as const } },
      { permission: BASE_CHAT_PERMISSION, scope: { type: 'org_unit' as const, id: 'halle' } },
    ];
    expect(withoutBaseChat(grants)).toEqual([grants[0]]);
  });
});
