// Test oracle of the rights model: the decision table of
// docs/research/Task_06-rechtemodell.md, section 9, as data. Tests check the
// implementation against these rows, never the other way round.

/** Org units of the sample company (name → parent name; null: below the company). */
export const UNITS: Record<string, string | null> = {
  Werk: null,
  'Halle 1': 'Werk',
  'Linie A': 'Halle 1',
  'Halle 2': 'Werk',
  Verwaltung: null,
};

/** A grant as written in the table: permission at a unit name, or `company`. */
export interface OracleGrant {
  permission: string;
  at: string;
}

export interface OracleActor {
  kind: 'human' | 'agent';
  /** Org unit name; null: no unit (company level). */
  unit: string | null;
  active: boolean;
  grants: OracleGrant[];
}

const ALL = [
  'actor.create',
  'actor.move',
  'actor.deactivate',
  'org_unit.create',
  'permission.grant',
  'permission.revoke',
  'permission.read',
  'audit.read',
  'tenant.update',
];

const foreman = (at: string, kind: 'human' | 'agent' = 'human'): OracleGrant[] =>
  // Task_08 (approved by the coordinating session): the foreman template got task.work.
  [
    'actor.create',
    'actor.move',
    'permission.grant',
    'permission.revoke',
    'permission.read',
    'task.work',
    // Chat for every template (decided for the user, 09.12.2026).
    'knowledge.search',
  ]
    .map((permission) => ({ permission, at }))
    // Messages across the company for every human template (decided for the user, 09.12.2026).
    .concat(kind === 'human' ? [{ permission: 'message.send', at: 'company' }] : []);

export const ACTORS: Record<string, OracleActor> = {
  ceo: {
    kind: 'human',
    unit: null,
    active: true,
    grants: ALL.map((permission) => ({ permission, at: 'company' })),
  },
  meister1: { kind: 'human', unit: 'Halle 1', active: true, grants: foreman('Halle 1') },
  meister1x: {
    kind: 'human',
    unit: 'Halle 1',
    active: true,
    grants: foreman('Halle 1').filter((grant) => grant.permission !== 'actor.create'),
  },
  meister2: { kind: 'human', unit: 'Halle 2', active: true, grants: foreman('Halle 2') },
  agent1: { kind: 'agent', unit: 'Halle 1', active: true, grants: foreman('Halle 1', 'agent') },
  leser: { kind: 'human', unit: 'Halle 1', active: true, grants: [] },
  ehemalig: { kind: 'human', unit: 'Halle 1', active: false, grants: foreman('Halle 1') },
  x: { kind: 'human', unit: 'Linie A', active: true, grants: [] },
  y: { kind: 'human', unit: 'Halle 2', active: true, grants: [] },
};

/** The top of the org chart (master user). */
export const TOP = 'ceo';

export type Expected = 'allow' | 'deny';

/** Before the row: units moved to another parent, grants given or lost. */
export interface Setup {
  moveUnit?: { unit: string; to: string | null };
  give?: { actor: string; grant: OracleGrant }[];
  take?: { actor: string; grant: OracleGrant }[];
}

export type OracleCase =
  | {
      id: string;
      kind: 'check';
      actor: string;
      permission: string;
      /** Places the action touches (unit names or `company`); empty: "anywhere at all". */
      locations: string[];
      setup?: Setup;
      expected: Expected;
    }
  | {
      id: string;
      kind: 'grant' | 'revoke';
      actor: string;
      target: string;
      grant: OracleGrant;
      setup?: Setup;
      expected: Expected;
    }
  | {
      id: string;
      kind: 'template';
      actor: string;
      /** Role template applied to a new actor in this unit. */
      template: string;
      unit: string;
      expected: Expected;
    };

// One row per line, as in the table of the research document.
// prettier-ignore
export const CASES: OracleCase[] = [
  { id: 'O-01', kind: 'check', actor: 'ceo', permission: 'actor.create', locations: ['company'], expected: 'allow' },
  { id: 'O-02', kind: 'check', actor: 'meister1', permission: 'actor.create', locations: ['Halle 1'], expected: 'allow' },
  { id: 'O-03', kind: 'check', actor: 'meister1', permission: 'actor.create', locations: ['Linie A'], expected: 'allow' },
  { id: 'O-04', kind: 'check', actor: 'meister1', permission: 'actor.create', locations: ['Halle 2'], expected: 'deny' },
  { id: 'O-05', kind: 'check', actor: 'meister1', permission: 'actor.create', locations: ['Werk'], expected: 'deny' },
  { id: 'O-06', kind: 'check', actor: 'meister1', permission: 'actor.create', locations: ['company'], expected: 'deny' },
  { id: 'O-07', kind: 'check', actor: 'meister1x', permission: 'actor.create', locations: ['Halle 1'], expected: 'deny' },
  { id: 'O-08', kind: 'check', actor: 'meister2', permission: 'actor.create', locations: ['Halle 2'], expected: 'allow' },
  { id: 'O-09', kind: 'check', actor: 'agent1', permission: 'actor.create', locations: ['Halle 1'], expected: 'allow' },
  { id: 'O-10', kind: 'check', actor: 'agent1', permission: 'actor.create', locations: ['Halle 2'], expected: 'deny' },
  { id: 'O-11', kind: 'check', actor: 'leser', permission: 'actor.create', locations: ['Halle 1'], expected: 'deny' },
  { id: 'O-12', kind: 'check', actor: 'ehemalig', permission: 'actor.create', locations: ['Halle 1'], expected: 'deny' },
  { id: 'O-13', kind: 'check', actor: 'meister1', permission: 'actor.deactivate', locations: ['Halle 1'], expected: 'deny' },
  { id: 'O-14', kind: 'check', actor: 'meister1', permission: 'audit.read', locations: [], expected: 'deny' },
  { id: 'O-15', kind: 'check', actor: 'ceo', permission: 'audit.read', locations: [], expected: 'allow' },
  { id: 'O-16', kind: 'check', actor: 'ceo', permission: 'order.place', locations: ['company'], expected: 'deny' },
  { id: 'O-17', kind: 'check', actor: 'meister1', permission: 'actor.move', locations: ['Halle 1', 'Linie A'], expected: 'allow' },
  { id: 'O-18', kind: 'check', actor: 'meister1', permission: 'actor.move', locations: ['Halle 1', 'Halle 2'], expected: 'deny' },
  { id: 'O-19', kind: 'grant', actor: 'meister1', target: 'x', grant: { permission: 'actor.create', at: 'Linie A' }, expected: 'allow' },
  { id: 'O-20', kind: 'grant', actor: 'meister1', target: 'x', grant: { permission: 'actor.create', at: 'Halle 1' }, expected: 'allow' },
  { id: 'O-21', kind: 'grant', actor: 'meister1', target: 'x', grant: { permission: 'actor.create', at: 'Werk' }, expected: 'deny' },
  { id: 'O-22', kind: 'grant', actor: 'meister1', target: 'x', grant: { permission: 'actor.create', at: 'company' }, expected: 'deny' },
  { id: 'O-23', kind: 'grant', actor: 'meister1', target: 'x', grant: { permission: 'actor.deactivate', at: 'Linie A' }, expected: 'deny' },
  { id: 'O-24', kind: 'grant', actor: 'meister1', target: 'y', grant: { permission: 'actor.create', at: 'Halle 2' }, expected: 'deny' },
  { id: 'O-25', kind: 'grant', actor: 'meister1', target: 'meister1', grant: { permission: 'actor.create', at: 'Linie A' }, expected: 'deny' },
  { id: 'O-26', kind: 'grant', actor: 'meister1', target: 'x', grant: { permission: 'permission.grant', at: 'Linie A' }, expected: 'allow' },
  {
    id: 'O-27',
    kind: 'check',
    actor: 'meister1',
    permission: 'actor.create',
    locations: ['Linie A'],
    setup: { moveUnit: { unit: 'Linie A', to: 'Halle 2' } },
    expected: 'deny',
  },
  {
    id: 'O-28',
    kind: 'check',
    actor: 'meister2',
    permission: 'actor.create',
    locations: ['Linie A'],
    setup: { moveUnit: { unit: 'Linie A', to: 'Halle 2' } },
    expected: 'allow',
  },
  { id: 'O-29', kind: 'grant', actor: 'leser', target: 'x', grant: { permission: 'actor.create', at: 'Linie A' }, expected: 'deny' },
  {
    id: 'O-30',
    kind: 'check',
    actor: 'x',
    permission: 'actor.create',
    locations: ['Linie A'],
    setup: {
      give: [{ actor: 'x', grant: { permission: 'actor.create', at: 'Linie A' } }],
      take: [{ actor: 'meister1', grant: { permission: 'actor.create', at: 'Halle 1' } }],
    },
    expected: 'allow',
  },
  {
    id: 'O-31',
    kind: 'revoke',
    actor: 'meister1',
    target: 'x',
    grant: { permission: 'actor.create', at: 'Linie A' },
    setup: { give: [{ actor: 'x', grant: { permission: 'actor.create', at: 'Linie A' } }] },
    expected: 'allow',
  },
  { id: 'O-32', kind: 'revoke', actor: 'meister1', target: 'meister2', grant: { permission: 'actor.create', at: 'Halle 2' }, expected: 'deny' },
  { id: 'O-33', kind: 'revoke', actor: 'ceo', target: 'ceo', grant: { permission: 'audit.read', at: 'company' }, expected: 'deny' },
  { id: 'O-34', kind: 'grant', actor: 'ceo', target: 'y', grant: { permission: 'actor.deactivate', at: 'Halle 2' }, expected: 'allow' },
  { id: 'O-35', kind: 'check', actor: 'meister1', permission: 'actor.create', locations: [], expected: 'allow' },
  { id: 'O-36', kind: 'check', actor: 'leser', permission: 'actor.create', locations: [], expected: 'deny' },
  { id: 'O-37', kind: 'template', actor: 'meister1', template: 'foreman', unit: 'Linie A', expected: 'allow' },
  { id: 'O-38', kind: 'template', actor: 'meister1', template: 'manager', unit: 'Linie A', expected: 'deny' },
];
