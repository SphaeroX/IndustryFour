// Test oracle for the rights of time-limited helpers (Task_15, concept 5.6 and
// principle 5): a helper acts with the intersection of its own and its
// creator's rights, read at every action. Rows in the style of the decision
// table of Task_06 (tests/fixtures/permissions/decision-table.ts); units as
// there: Werk > Halle 1 > Linie A, Werk > Halle 2.

export interface HelperOracleGrant {
  permission: string;
  /** Unit name or `company`. */
  at: string;
  withApproval?: true;
}

export interface HelperCase {
  id: string;
  /** What it shows, in one line. */
  why: string;
  creator: HelperOracleGrant[];
  creatorActive?: false;
  helper: HelperOracleGrant[];
  permission: string;
  locations: string[];
  expected: 'allow' | 'allow_with_approval' | 'deny';
}

const work = (at: string): HelperOracleGrant => ({ permission: 'task.work', at });

export const HELPER_CASES: HelperCase[] = [
  {
    id: 'H-01',
    why: 'both hold it where the action happens',
    creator: [work('Halle 1')],
    helper: [work('Halle 1')],
    permission: 'task.work',
    locations: ['Linie A'],
    expected: 'allow',
  },
  {
    id: 'H-02',
    why: 'the helper holds it, the creator lost it (revoked later)',
    creator: [],
    helper: [work('Halle 1')],
    permission: 'task.work',
    locations: ['Linie A'],
    expected: 'deny',
  },
  {
    id: 'H-03',
    why: 'the helper holds it company-wide, the creator only in Halle 1',
    creator: [work('Halle 1')],
    helper: [work('company')],
    permission: 'task.work',
    locations: ['Halle 2'],
    expected: 'deny',
  },
  {
    id: 'H-04',
    why: 'the creator holds it, it was not passed to the helper',
    creator: [work('Halle 1')],
    helper: [],
    permission: 'task.work',
    locations: ['Halle 1'],
    expected: 'deny',
  },
  {
    id: 'H-05',
    why: 'an inactive creator stops every action of the helper',
    creator: [work('Halle 1')],
    creatorActive: false,
    helper: [work('Halle 1')],
    permission: 'task.work',
    locations: ['Halle 1'],
    expected: 'deny',
  },
  {
    id: 'H-06',
    why: 'the creator holds it only with approval: the helper needs one too',
    creator: [{ permission: 'test_purchase.place', at: 'company', withApproval: true }],
    helper: [{ permission: 'test_purchase.place', at: 'company' }],
    permission: 'test_purchase.place',
    locations: ['company'],
    expected: 'allow_with_approval',
  },
  {
    id: 'H-07',
    why: 'a narrower helper scope wins inside the creator scope',
    creator: [work('company')],
    helper: [work('Linie A')],
    permission: 'task.work',
    locations: ['Halle 2'],
    expected: 'deny',
  },
  {
    id: 'H-08',
    why: 'without locations: whether both hold it anywhere (a button)',
    creator: [work('Halle 1')],
    helper: [work('Halle 1')],
    permission: 'task.work',
    locations: [],
    expected: 'allow',
  },
];
