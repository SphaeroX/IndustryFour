/**
 * Assignment of tasks (Task_07, concept 5.4). A task type names a rule; the
 * rule orders the candidates of its pool (an org unit or a role) once, when the
 * task is created, and the order is stored with the task. Each rejection or
 * expired deadline goes to the next candidate not asked yet; after the last
 * one the task goes up the line of supervisors, which ends at the top (always an
 * active human). Nobody is asked twice.
 */
export const ASSIGNMENT_RULES = ['human_first', 'agent_first', 'by_workload'] as const;
export type AssignmentRule = (typeof ASSIGNMENT_RULES)[number];
export const DEFAULT_ASSIGNMENT_RULE: AssignmentRule = 'human_first';

/** Default time to accept or reject an assigned task (task assumption: one day). */
export const DEFAULT_ACCEPT_HOURS = 24;

export interface CandidateInfo {
  id: string;
  kind: 'human' | 'agent';
  /**
   * Open accepted tasks (accepted, in progress, documented). The system counts
   * them (concept, principle 7); the number serves the assignment only and is
   * never shown as a ranking of people (concept, section 9).
   */
  workload: number;
  /** Place in the org chart (order of creation); breaks ties. */
  order: number;
}

/** The candidate ids in the order the rule asks them. */
export function orderCandidates(
  rule: AssignmentRule,
  candidates: readonly CandidateInfo[],
): string[] {
  const byOrder = (a: CandidateInfo, b: CandidateInfo) => a.order - b.order;
  const sorted = [...candidates].sort(byOrder);
  const humans = sorted.filter((candidate) => candidate.kind === 'human');
  const agents = sorted.filter((candidate) => candidate.kind === 'agent');
  const ordered =
    rule === 'human_first'
      ? [...humans, ...agents]
      : rule === 'agent_first'
        ? [...agents, ...humans]
        : [...candidates].sort((a, b) => a.workload - b.workload || byOrder(a, b));
  return ordered.map((candidate) => candidate.id);
}

/** An actor as the chain of supervisors sees it. */
export interface ChainMember {
  id: string;
  supervisorId: string | null;
  active: boolean;
  /** Holds the permission to work on tasks (`task.work`) at its own place. */
  canWork: boolean;
}

export interface NextRecipientInput {
  /** Order of the rule, stored with the task. */
  candidateIds: readonly string[];
  /** Everybody asked so far, in order. */
  askedIds: readonly string[];
  /** Start of the chain when nobody was asked yet; null for tasks of the system. */
  creatorId: string | null;
  members: readonly ChainMember[];
}

export interface Recipient {
  id: string;
  /** `rule`: a candidate of the rule; `supervisor`: up the line after the candidates. */
  via: 'rule' | 'supervisor';
}

/**
 * Who gets the task next: the first candidate not asked yet who is active and
 * may work on tasks; otherwise the first such actor up the line from the last
 * one asked (from the creator, or the top, when nobody was asked). Null when
 * nobody is left: the task then stays where it is.
 */
export function nextRecipient(input: NextRecipientInput): Recipient | null {
  const members = new Map(input.members.map((member) => [member.id, member]));
  const asked = new Set(input.askedIds);
  const available = (id: string) => {
    const member = members.get(id);
    return member !== undefined && member.active && member.canWork && !asked.has(id);
  };

  const candidate = input.candidateIds.find(available);
  if (candidate) return { id: candidate, via: 'rule' };

  const top = input.members.find((member) => member.supervisorId === null)?.id ?? null;
  let current: string | null = input.askedIds.at(-1) ?? input.creatorId ?? top;
  for (let step = 0; current !== null && step <= input.members.length; step++) {
    if (available(current)) return { id: current, via: 'supervisor' };
    current = members.get(current)?.supervisorId ?? null;
  }
  return null;
}

/** End of the time to accept: now plus the hours of the task type (default one day). */
export function acceptDeadline(now: Date, hours: number | null): Date {
  return new Date(now.getTime() + (hours ?? DEFAULT_ACCEPT_HOURS) * 60 * 60 * 1000);
}

/**
 * Task_43: how a position's title fits the title a task type asks for. Exact
 * (ignoring case and spaces at the ends), or the wanted title as a whole word
 * inside it ("Teamleitung Marktforschung" for "Marktforschung"), or not at all.
 */
export function roleMatch(roleTitle: string, wanted: string): 'exact' | 'word' | null {
  const title = roleTitle.trim().toLowerCase();
  const word = wanted.trim().toLowerCase();
  if (!word) return null;
  if (title === word) return 'exact';
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(title)
    ? 'word'
    : null;
}

/**
 * Task_43: the pool of a role title: the exact holders; only without any of
 * them the positions holding the title as a whole word (the lead does it herself).
 */
export function poolByRole<T extends { roleTitle: string }>(
  people: readonly T[],
  wanted: string,
): T[] {
  const exact = people.filter((person) => roleMatch(person.roleTitle, wanted) === 'exact');
  if (exact.length > 0) return exact;
  return people.filter((person) => roleMatch(person.roleTitle, wanted) === 'word');
}
