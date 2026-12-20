import { PURCHASING_ACTIONS } from '../purchasing/actions/purchasing-actions.ts';
import { MARKET_ACTIONS } from '../market/actions/market-actions.ts';
import { ATTACK_ACTIONS } from '../sales/actions/attack-actions.ts';
import { FULFILMENT_ACTIONS } from '../sales/actions/fulfilment-actions.ts';
import { OFFER_ACTIONS } from '../sales/actions/offer-actions.ts';
import { PRODUCTION_ACTIONS } from '../production/actions/production-actions.ts';
import { ventureActions } from '../ventures/actions/venture-actions.ts';
import { LEDGER_ACTIONS } from '../ledger/actions/ledger-actions.ts';
import { SYSTEM_PERMISSIONS } from '@industryfour/core';
import {
  configureAgentAction,
  configureRuntimeAction,
  resumeAgentsAction,
  stopAgentsAction,
  writeMemoryAction,
} from '../agents/actions/agent-control.ts';
import {
  finishRunAction,
  recordStepAction,
  startRunAction,
  takeOverRunAction,
  wakeAgentAction,
} from '../agents/actions/agent-runs.ts';
import {
  answerChatAction,
  askChatAction,
  readFigureAction,
  searchKnowledgeAction,
  settleProposalAction,
} from '../chat/actions/chat.ts';
import { createHelperAction, endHelperAction } from '../agents/actions/helpers.ts';
import { advanceHiringAction, fileHiringAction } from '../agent-catalog/actions/hiring.ts';
import { requestHiringAction } from '../agent-catalog/actions/request-hiring.ts';
import { readMessagesAction, sendMessageAction } from '../messages/actions/messages.ts';
import { handOverTaskAction, viewTaskAction } from '../tasks/actions/agent-task-steps.ts';
import { createApprovalDesk } from '../approvals/actions/approval-desk.ts';
import { createApprovalRuleAction } from '../approvals/actions/create-approval-rule.ts';
import {
  approveApprovalAction,
  rejectApprovalAction,
  requestRevisionAction,
} from '../approvals/actions/decide-approval.ts';
import { escalateApprovalAction } from '../approvals/actions/escalate-approval.ts';
import { placeTestPurchaseAction } from '../approvals/actions/place-test-purchase.ts';
import {
  createStandingApprovalAction,
  revokeStandingApprovalAction,
} from '../approvals/actions/standing-approval.ts';
import { createActorAction } from '../actors/actions/create-actor.ts';
import { deactivateActorAction } from '../actors/actions/deactivate-actor.ts';
import { moveActorAction } from '../actors/actions/move-actor.ts';
import { bookModelCostAction } from '../costs/actions/book-model-cost.ts';
import { reserveModelCostAction } from '../costs/actions/reserve-model-cost.ts';
import { setModelPriceAction } from '../costs/actions/set-model-price.ts';
import { setOperatingBudgetAction } from '../costs/actions/set-operating-budget.ts';
import { recordModelCallAction } from '../models/actions/record-model-call.ts';
import { updateModelSettingsAction } from '../models/actions/update-model-settings.ts';
import { extendPlaceholderMapAction } from '../placeholders/actions/extend-placeholder-map.ts';
import { createOrgUnitAction } from '../org-units/actions/create-org-unit.ts';
import { grantPermissionAction } from '../permissions/actions/grant-permission.ts';
import { revokePermissionAction } from '../permissions/actions/revoke-permission.ts';
import { ROLE_ACTIONS } from '../permissions/actions/role-actions.ts';
import { MODULE_ACCESS_ACTIONS } from '../permissions/actions/module-access-actions.ts';
import { COMMISSION_ACTIONS } from '../tasks/actions/commission-actions.ts';
import { createTenantAction } from '../tenants/actions/create-tenant.ts';
import { createGoalAction } from '../goals/actions/create-goal.ts';
import { GOAL_ACTIONS } from '../goals/actions/goal-actions.ts';
import { arrangeCanvasAction } from '../canvas/actions/arrange-canvas.ts';
import { assignTaskAction } from '../tasks/actions/assign-task.ts';
import { cancelTaskAction } from '../tasks/actions/cancel-task.ts';
import { createTaskAction } from '../tasks/actions/create-task.ts';
import { documentTaskAction } from '../tasks/actions/document-task.ts';
import { expireTaskAction } from '../tasks/actions/expire-task.ts';
import { rejectTaskAction } from '../tasks/actions/reject-task.ts';
import {
  acceptTaskAction,
  completeTaskAction,
  startTaskAction,
} from '../tasks/actions/task-transitions.ts';
import { createTaskTypeAction } from '../task-types/actions/create-task-type.ts';
import {
  createMailGroupAction,
  createMessageCategoryAction,
  receiveMessageAction,
  reportAnomalyAction,
  routeMessageAction,
  sendGroupMessageAction,
  updateDecisionSettingsAction,
} from '../inbox/actions/inbox-actions.ts';
import { documentActions } from '../projects/actions/document-actions.ts';
import {
  addParticipantAction,
  createProjectAction,
  postProjectMessageAction,
  removeParticipantAction,
  updateProjectAction,
  viewProjectAction,
} from '../projects/actions/project-actions.ts';
import { registerSimulationActions } from '../simulation/actions/simulation-actions.ts';
import { simulationTimeOf } from '../simulation/company-time.ts';
import { createActionCatalog, type ActionCatalog, type CatalogOptions } from './catalog.ts';

/** All actions of the application. A new action is registered here (Roadmap/README.md). */
export function buildActionCatalog(
  options: CatalogOptions & {
    /** Task_16: folder of the document types (default: apps/server/document-types). */
    documentTypesDir?: string;
    /** Task_43: folder of the agent catalog (default: apps/server/agent-templates). */
    agentTemplatesDir?: string;
  },
): ActionCatalog {
  const { documentTypesDir, agentTemplatesDir, ...catalogOptions } = options;
  // Task_08: the approval desk is always there; it is the only way to run an
  // action that needs a human decision.
  // Task_17: in a simulated company every action runs on the simulation clock.
  const catalog = createActionCatalog({
    approvals: createApprovalDesk(),
    simulationTime: simulationTimeOf,
    ...catalogOptions,
  });
  catalog.register(createTenantAction);
  // Task_18: ledger and the simulated bank.
  for (const action of LEDGER_ACTIONS) catalog.register(action);
  for (const action of PURCHASING_ACTIONS) catalog.register(action);
  for (const action of MARKET_ACTIONS) catalog.register(action);
  // Task_25: offers and orders.
  for (const action of OFFER_ACTIONS) catalog.register(action);
  // Task_26: from the order to the payment.
  for (const action of FULFILMENT_ACTIONS) catalog.register(action);
  for (const action of ATTACK_ACTIONS) catalog.register(action);
  for (const action of PRODUCTION_ACTIONS) catalog.register(action);
  for (const action of ventureActions({ documentTypesDir })) catalog.register(action);
  catalog.register(createActorAction);
  catalog.register(moveActorAction);
  catalog.register(deactivateActorAction);
  catalog.register(createOrgUnitAction);
  catalog.register(grantPermissionAction);
  catalog.register(revokePermissionAction);
  // Task_33: roles.
  for (const action of ROLE_ACTIONS) catalog.register(action);
  for (const action of MODULE_ACCESS_ACTIONS) catalog.register(action);
  // Task_36: commission paths and commissioning along them.
  for (const action of COMMISSION_ACTIONS) catalog.register(action);
  catalog.register(createGoalAction);
  for (const action of GOAL_ACTIONS) catalog.register(action);
  catalog.register(arrangeCanvasAction);
  catalog.register(createTaskTypeAction);
  catalog.register(createTaskAction);
  catalog.register(assignTaskAction);
  catalog.register(acceptTaskAction);
  catalog.register(rejectTaskAction);
  catalog.register(expireTaskAction);
  catalog.register(startTaskAction);
  catalog.register(documentTaskAction);
  catalog.register(completeTaskAction);
  catalog.register(cancelTaskAction);
  catalog.register(approveApprovalAction);
  catalog.register(rejectApprovalAction);
  catalog.register(requestRevisionAction);
  catalog.register(escalateApprovalAction);
  catalog.register(createApprovalRuleAction);
  catalog.register(createStandingApprovalAction);
  catalog.register(revokeStandingApprovalAction);
  catalog.register(placeTestPurchaseAction);
  catalog.register(updateModelSettingsAction);
  catalog.register(recordModelCallAction);
  catalog.register(extendPlaceholderMapAction);
  catalog.register(reserveModelCostAction);
  catalog.register(bookModelCostAction);
  catalog.register(setOperatingBudgetAction);
  catalog.register(setModelPriceAction);
  // Task_12: agent runtime, messages and the task tools of agents.
  catalog.register(viewTaskAction);
  catalog.register(handOverTaskAction);
  catalog.register(sendMessageAction);
  catalog.register(readMessagesAction);
  catalog.register(wakeAgentAction);
  catalog.register(startRunAction);
  catalog.register(recordStepAction);
  catalog.register(takeOverRunAction);
  catalog.register(finishRunAction);
  catalog.register(configureAgentAction);
  catalog.register(stopAgentsAction);
  catalog.register(resumeAgentsAction);
  catalog.register(configureRuntimeAction);
  catalog.register(writeMemoryAction);
  // Task_13: central chat with knowledge retrieval.
  catalog.register(searchKnowledgeAction);
  catalog.register(readFigureAction);
  catalog.register(askChatAction);
  catalog.register(answerChatAction);
  catalog.register(settleProposalAction);
  // Task_14: mailbox and decision AI.
  catalog.register(createMailGroupAction);
  catalog.register(createMessageCategoryAction);
  catalog.register(sendGroupMessageAction);
  catalog.register(receiveMessageAction);
  catalog.register(routeMessageAction);
  catalog.register(reportAnomalyAction);
  // Task_15: time-limited helpers of agents.
  catalog.register(createHelperAction);
  catalog.register(endHelperAction);
  // Task_15: hiring from the agent catalog (bookkeeping; the hiring runs the normal actions).
  catalog.register(fileHiringAction);
  catalog.register(advanceHiringAction);
  // Task_43: an agent proposes a hiring; a human decides, the catalog then hires.
  catalog.register(requestHiringAction(agentTemplatesDir));
  // Task_16: project rooms and handoff documents.
  catalog.register(createProjectAction);
  catalog.register(addParticipantAction);
  catalog.register(removeParticipantAction);
  catalog.register(updateProjectAction);
  catalog.register(postProjectMessageAction);
  catalog.register(viewProjectAction);
  const documents = documentActions(documentTypesDir);
  catalog.register(documents.createDocumentAction);
  catalog.register(documents.writeDocumentVersionAction);
  catalog.register(documents.submitDocumentAction);
  catalog.register(documents.approveDocumentAction);
  catalog.register(documents.readDocumentAction);
  // Task_17: simulation clock and runs.
  registerSimulationActions(catalog);
  // The decision AI rates only actions an actor can call (no system actions).
  catalog.register(
    updateDecisionSettingsAction(() =>
      catalog
        .describe()
        .filter((action) => !(SYSTEM_PERMISSIONS as readonly string[]).includes(action.permission))
        .map((action) => action.name),
    ),
  );
  return catalog;
}
