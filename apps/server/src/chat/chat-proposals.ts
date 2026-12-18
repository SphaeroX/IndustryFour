import { chatProposalConfirmSchema, type FieldErrorCode } from '@industryfour/core';
import type { ActionCatalog } from '../actions/catalog.ts';
import { withTenant, type Database } from '../db/database.ts';
import { findOwnEntry } from './chat-repository.ts';

export type ConfirmOutcome =
  | { status: 'done' | 'pending_approval' }
  | { status: 'not_found' }
  | { status: 'invalid'; errors: Record<string, FieldErrorCode> }
  | { status: 'denied' };

class Rollback extends Error {
  readonly outcome: ConfirmOutcome;
  constructor(outcome: ConfirmOutcome) {
    super('rollback');
    this.outcome = outcome;
  }
}

/**
 * Confirming a proposal of the chat (Task_13): the proposed action runs as a
 * normal action of the asker through the catalog (his permissions, the
 * approval gate), and the proposal is marked with its result in the same
 * transaction. The chat itself never runs it.
 */
export async function confirmProposal(
  db: Database,
  catalog: ActionCatalog,
  tenantId: string,
  askerId: string,
  entryId: string,
  body: Record<string, unknown>,
): Promise<ConfirmOutcome> {
  const invocation = { actor: { kind: 'human' as const, id: askerId } };
  try {
    return await withTenant(db, tenantId, async (scope) => {
      const entry = await findOwnEntry(scope, askerId, entryId, { lock: true });
      if (!entry?.proposal || entry.proposal.state !== 'open') return { status: 'not_found' };
      const { proposal } = entry;
      let input: Record<string, unknown>;
      if (proposal.action === 'venture.create') {
        // Task_22: a product idea needs no goal; the venture has its own.
        input = {
          title: proposal.title,
          description: proposal.description,
          productKind: proposal.productKind,
        };
      } else {
        const confirmation = chatProposalConfirmSchema.parse(body);
        if (!confirmation.ok) return { status: 'invalid', errors: confirmation.errors };
        input = {
          title: proposal.title,
          goalId: confirmation.value.goalId,
          ...(proposal.description ? { description: proposal.description } : {}),
          ...(proposal.assigneeId ? { assigneeId: proposal.assigneeId } : {}),
        };
      }
      const created = await catalog.execute(scope, invocation, proposal.action, input);
      if (created.status === 'invalid') return { status: 'invalid', errors: created.errors };
      if (created.status === 'denied' || created.status === 'approval_required') {
        return { status: 'denied' };
      }
      const settled = await catalog.execute(scope, invocation, 'chat_proposal.settle', {
        entryId,
        decision: 'confirmed',
        ...(created.status === 'done' && proposal.action === 'task.create'
          ? { taskId: (created.result as { taskId: string }).taskId }
          : {}),
        ...(created.status === 'done' && proposal.action === 'venture.create'
          ? { ventureId: (created.result as { ventureId: string }).ventureId }
          : {}),
      });
      if (settled.status !== 'done') throw new Rollback({ status: 'denied' });
      return { status: created.status };
    });
  } catch (error) {
    if (error instanceof Rollback) return error.outcome;
    throw error;
  }
}
