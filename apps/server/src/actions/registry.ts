import { createActorAction } from '../actors/actions/create-actor.ts';
import { deactivateActorAction } from '../actors/actions/deactivate-actor.ts';
import { moveActorAction } from '../actors/actions/move-actor.ts';
import { createOrgUnitAction } from '../org-units/actions/create-org-unit.ts';
import { grantPermissionAction } from '../permissions/actions/grant-permission.ts';
import { revokePermissionAction } from '../permissions/actions/revoke-permission.ts';
import { createTenantAction } from '../tenants/actions/create-tenant.ts';
import { createGoalAction } from '../goals/actions/create-goal.ts';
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
import { createActionCatalog, type ActionCatalog, type CatalogOptions } from './catalog.ts';

/** All actions of the application. A new action is registered here (Roadmap/README.md). */
export function buildActionCatalog(options: CatalogOptions): ActionCatalog {
  const catalog = createActionCatalog(options);
  catalog.register(createTenantAction);
  catalog.register(createActorAction);
  catalog.register(moveActorAction);
  catalog.register(deactivateActorAction);
  catalog.register(createOrgUnitAction);
  catalog.register(grantPermissionAction);
  catalog.register(revokePermissionAction);
  catalog.register(createGoalAction);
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
  return catalog;
}
