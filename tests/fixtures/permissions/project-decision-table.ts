// Test oracle of the scope "project" (Task_16): who sees and changes what in a
// project room. Written from the task and docs/research/Task_06-rechtemodell.md
// before the code; tests check the implementation against these rows.
//
// Sample company:
//   Werk ─┬─ Halle 1 ── Linie A
//         └─ Halle 2
// Projects: P1 in Halle 1 (lead: leiter), P2 in Halle 2, P0 without an org unit.
//
// Participation gives the participant the permissions of a participant for this
// one project (read, post, documents, tasks of the project); the lead also
// manages it. A project scope covers only its project, nothing else.

export const UNITS: Record<string, string | null> = {
  Werk: null,
  'Halle 1': 'Werk',
  'Linie A': 'Halle 1',
  'Halle 2': 'Werk',
};

/** Project name → org unit name (null: company level). */
export const PROJECTS: Record<string, string | null> = {
  P1: 'Halle 1',
  P2: 'Halle 2',
  P0: null,
};

/** A grant: permission at a unit name, a project name or `company`. */
export interface OracleGrant {
  permission: string;
  at: string;
}

export interface OracleActor {
  kind: 'human' | 'agent';
  unit: string | null;
  grants: OracleGrant[];
  /** Projects the actor takes part in (active participation only). */
  participates: { project: string; lead?: true }[];
  /** For a helper: the agent that created it (Task_15, intersection rule). */
  creator?: string;
}

const employee = (unit: string): OracleGrant[] => [
  { permission: 'task.work', at: unit },
  { permission: 'knowledge.search', at: unit },
  { permission: 'message.send', at: 'company' },
];

export const ACTORS: Record<string, OracleActor> = {
  ceo: {
    kind: 'human',
    unit: null,
    grants: [
      'project.read',
      'project.manage',
      'project.post',
      'document.write',
      'permission.grant',
    ].map((permission) => ({ permission, at: 'company' })),
    participates: [],
  },
  teilnehmer: {
    kind: 'human',
    unit: 'Halle 1',
    grants: employee('Halle 1'),
    participates: [{ project: 'P1' }],
  },
  kollege: { kind: 'human', unit: 'Halle 1', grants: employee('Halle 1'), participates: [] },
  /** Was a participant of P1 and was removed: no participation any more. */
  ehemaliger: { kind: 'human', unit: 'Halle 1', grants: employee('Halle 1'), participates: [] },
  leiter: {
    kind: 'human',
    unit: 'Halle 1',
    grants: employee('Halle 1'),
    participates: [{ project: 'P1', lead: true }],
  },
  agent: {
    kind: 'agent',
    unit: 'Halle 1',
    grants: [{ permission: 'task.work', at: 'Halle 1' }],
    participates: [{ project: 'P1' }],
  },
  agent2: {
    kind: 'agent',
    unit: 'Halle 1',
    grants: [{ permission: 'task.work', at: 'Halle 1' }],
    participates: [],
  },
  /** Helper of `agent`, not a participant itself. */
  helfer: {
    kind: 'agent',
    unit: 'Halle 1',
    grants: [{ permission: 'task.work', at: 'Halle 1' }],
    participates: [],
    creator: 'agent',
  },
  /** Helper of `agent`, added to P1 as well. */
  helferImRaum: {
    kind: 'agent',
    unit: 'Halle 1',
    grants: [],
    participates: [{ project: 'P1' }],
    creator: 'agent',
  },
  /** Helper of `agent2` (no participant), added to P1. */
  fremderHelfer: {
    kind: 'agent',
    unit: 'Halle 1',
    grants: [],
    participates: [{ project: 'P1' }],
    creator: 'agent2',
  },
  /** Head of Halle 1: reads projects of the unit and passes that on. */
  bereichsleitung: {
    kind: 'human',
    unit: 'Halle 1',
    grants: [
      { permission: 'project.read', at: 'Halle 1' },
      { permission: 'permission.grant', at: 'Halle 1' },
      { permission: 'task.read', at: 'Halle 1' },
    ],
    participates: [],
  },
  /** Reads P2 by an explicit grant with scope project. */
  pruefer: {
    kind: 'human',
    unit: 'Halle 1',
    grants: [{ permission: 'project.read', at: 'P2' }],
    participates: [],
  },
};

export type ProjectCase =
  | {
      id: string;
      kind: 'check';
      actor: string;
      permission: string;
      /** Unit name, project name or `company`. */
      at: string;
      expected: 'allow' | 'deny';
    }
  | {
      id: string;
      kind: 'grant';
      actor: string;
      target: string;
      grant: OracleGrant;
      expected: 'allow' | 'deny';
    };

const check = (
  id: string,
  actor: string,
  permission: string,
  at: string,
  expected: 'allow' | 'deny',
): ProjectCase => ({ id, kind: 'check', actor, permission, at, expected });

export const CASES: ProjectCase[] = [
  // Participant: sees room, tasks and documents of its project, nothing else.
  check('PR-01', 'teilnehmer', 'project.read', 'P1', 'allow'),
  check('PR-02', 'teilnehmer', 'project.post', 'P1', 'allow'),
  check('PR-03', 'teilnehmer', 'document.write', 'P1', 'allow'),
  check('PR-04', 'teilnehmer', 'task.create', 'P1', 'allow'),
  check('PR-05', 'teilnehmer', 'project.read', 'P2', 'deny'),
  check('PR-06', 'teilnehmer', 'project.manage', 'P1', 'deny'),
  check('PR-07', 'teilnehmer', 'task.create', 'Halle 1', 'deny'),
  check('PR-08', 'teilnehmer', 'task.read', 'Halle 1', 'deny'),
  check('PR-09', 'teilnehmer', 'project.read', 'company', 'deny'),
  // Not a participant of the same unit: nothing.
  check('PR-10', 'kollege', 'project.read', 'P1', 'deny'),
  check('PR-11', 'kollege', 'project.post', 'P1', 'deny'),
  // Removed from the project: nothing any more.
  check('PR-12', 'ehemaliger', 'project.read', 'P1', 'deny'),
  check('PR-13', 'ehemaliger', 'document.write', 'P1', 'deny'),
  // Lead: manages its project only.
  check('PR-14', 'leiter', 'project.manage', 'P1', 'allow'),
  check('PR-15', 'leiter', 'project.manage', 'P2', 'deny'),
  check('PR-16', 'leiter', 'project.manage', 'Halle 1', 'deny'),
  // Agent as participant: the same as a human participant.
  check('PR-17', 'agent', 'project.post', 'P1', 'allow'),
  check('PR-18', 'agent', 'document.write', 'P1', 'allow'),
  check('PR-19', 'agent', 'project.read', 'P2', 'deny'),
  // Helpers (Task_15): the intersection with the creator.
  check('PR-20', 'helfer', 'project.read', 'P1', 'deny'),
  check('PR-21', 'helferImRaum', 'project.read', 'P1', 'allow'),
  check('PR-22', 'helferImRaum', 'project.post', 'P1', 'allow'),
  check('PR-23', 'fremderHelfer', 'project.read', 'P1', 'deny'),
  // Read permission of a unit covers the projects of the unit (read only).
  check('PR-24', 'bereichsleitung', 'project.read', 'P1', 'allow'),
  check('PR-25', 'bereichsleitung', 'project.read', 'P2', 'deny'),
  check('PR-26', 'bereichsleitung', 'project.post', 'P1', 'deny'),
  check('PR-27', 'bereichsleitung', 'project.read', 'P0', 'deny'),
  // The whole company covers every project, also one without unit.
  check('PR-28', 'ceo', 'project.read', 'P0', 'allow'),
  // An explicit project scope covers exactly its project.
  check('PR-29', 'pruefer', 'project.read', 'P2', 'allow'),
  check('PR-30', 'pruefer', 'project.read', 'P1', 'deny'),
  check('PR-31', 'pruefer', 'project.read', 'Halle 2', 'deny'),
  check('PR-32', 'pruefer', 'task.read', 'Halle 2', 'deny'),
  // Delegation: only what one holds, in a scope at least as large.
  {
    id: 'PR-33',
    kind: 'grant',
    actor: 'bereichsleitung',
    target: 'kollege',
    grant: { permission: 'project.read', at: 'P1' },
    expected: 'allow',
  },
  {
    id: 'PR-34',
    kind: 'grant',
    actor: 'bereichsleitung',
    target: 'kollege',
    grant: { permission: 'project.read', at: 'P2' },
    expected: 'deny',
  },
  // A participant cannot pass on its participation as a permission.
  {
    id: 'PR-35',
    kind: 'grant',
    actor: 'teilnehmer',
    target: 'kollege',
    grant: { permission: 'project.read', at: 'P1' },
    expected: 'deny',
  },
];
