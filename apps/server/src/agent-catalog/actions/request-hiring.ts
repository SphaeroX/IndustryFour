import { requestHiringInputSchema, type RequestHiringInput } from '@industryfour/core';
import {
  ActionDeniedError,
  defineAction,
  InvalidInputError,
  type InputSchema,
} from '../../actions/catalog.ts';
import { actorLocation } from '../../permissions/permission-repository.ts';
import { loadAgentCatalog } from '../template-files.ts';

/** The frozen form of a proposal: the budget the human decides on, in the template's currency. */
export interface FrozenHiringRequest extends RequestHiringInput {
  amountMinor?: number;
  currency?: string;
}

/**
 * Action "Einstellung vorschlagen" (Task_43, docs/research/Task_43-idee-bis-vertrieb.md):
 * an agent proposes a hiring from the agent catalog. Filling a position is a
 * decision of a human (concept 8.5), so the proposal always ends as a request
 * of class personnel; the decider sees template, name and budget. The approved
 * run only notes the yes: the hiring itself then runs through the catalog
 * (`HiringService.afterDecision`) with the rights of the human who approved it,
 * never with those of the agent. A human hires through the catalog directly.
 */
export function requestHiringAction(templatesDir?: string) {
  const input = requestHiringInputSchema as InputSchema<FrozenHiringRequest>;
  async function templateOf(code: string) {
    const { templates } = await loadAgentCatalog(templatesDir);
    return templates.find((template) => template.code === code) ?? null;
  }
  return defineAction({
    name: 'agent_hiring.request',
    description:
      'Proposes hiring a new agent from the agent catalog (templateCode, displayName, optional ' +
      'budgetMinor, reason). A human always decides; it reports to you unless supervisorId says ' +
      'otherwise.',
    input,
    permission: 'actor.create',
    // The new position hangs below its supervisor: the right must cover that place.
    async locate(scope, value, actor) {
      const supervisor = value.supervisorId ?? (actor.kind === 'system' ? null : actor.id);
      return supervisor ? [await actorLocation(scope, supervisor)] : [{ type: 'tenant' }];
    },
    events: ['agent_hiring.request_approved'],
    effect: 'write',
    external: false,
    approval: 'for_agents',
    approvalClass: 'personnel',
    // The decider sees the budget of the new position (template default if none was given).
    async seal(value) {
      const template = await templateOf(value.templateCode);
      return {
        input: {
          ...value,
          amountMinor: value.budgetMinor ?? template?.budget.amountMinor ?? 0,
          currency: template?.budget.currency ?? 'USD',
        },
        sealed: {},
      };
    },
    async handler(ctx, value) {
      if (ctx.actor.kind !== 'agent') throw new ActionDeniedError('use_catalog');
      if (!ctx.approvalId) {
        // The trial before the request is filed: only a template of the catalog.
        if (!(await templateOf(value.templateCode))) {
          throw new InvalidInputError({ templateCode: 'not_found' });
        }
        return { proposed: true };
      }
      await ctx.record({
        subject: { type: 'approval', id: ctx.approvalId },
        dataClass: 'internal',
        payload: {
          approvalId: ctx.approvalId,
          templateCode: value.templateCode,
          amountMinor: value.amountMinor ?? null,
        },
        details: {
          displayName: value.displayName,
          ...(value.reason ? { reason: value.reason } : {}),
        },
      });
      return { approvalId: ctx.approvalId };
    },
  });
}
