/**
 * Escalation chain of approvals (Task_08, concept 5.5): the decider is the next
 * human supervisor in the line of the requester who may decide (holds
 * `approval.decide` for the requester's place) and is active. Agents are never
 * deciders. The chain ends safely: at the top there is always an active human
 * (Task_05), who decides when nobody below may. The requester never decides his
 * own request.
 */

export interface DeciderCandidate {
  id: string;
  kind: 'human' | 'agent';
  /** Null only for the top. */
  supervisorId: string | null;
  active: boolean;
  /** Holds the permission to decide for the requester's place. */
  mayDecide: boolean;
}

function eligible(candidate: DeciderCandidate, requesterId: string): boolean {
  return (
    candidate.kind === 'human' &&
    candidate.active &&
    candidate.mayDecide &&
    candidate.id !== requesterId
  );
}

/** Walks up from `startId` (exclusive) and returns the first eligible decider. */
function walkUp(
  members: readonly DeciderCandidate[],
  requesterId: string,
  startId: string,
): string | null {
  const byId = new Map(members.map((member) => [member.id, member]));
  const seen = new Set<string>();
  let current = byId.get(startId);
  if (!current) return null;
  while (current.supervisorId !== null && !seen.has(current.id)) {
    seen.add(current.id);
    const next = byId.get(current.supervisorId);
    if (!next) return null;
    if (eligible(next, requesterId)) return next.id;
    current = next;
  }
  // Reached the top: it decides when nobody below may (always a human, Task_05).
  const top = current;
  if (top.id === startId || top.id === requesterId) return null;
  return top.kind === 'human' && top.active ? top.id : null;
}

/** The decider of a new request; null when the requester is the top (decided by itself). */
export function findDecider(
  members: readonly DeciderCandidate[],
  requesterId: string,
): string | null {
  return walkUp(members, requesterId, requesterId);
}

/** The next decider above the current one (deadline passed); null at the top. */
export function escalateFrom(
  members: readonly DeciderCandidate[],
  requesterId: string,
  currentDeciderId: string,
): string | null {
  return walkUp(members, requesterId, currentDeciderId);
}
