import { createActorAction } from '../actors/actions/create-actor.ts';
import { deactivateActorAction } from '../actors/actions/deactivate-actor.ts';
import { moveActorAction } from '../actors/actions/move-actor.ts';
import { createOrgUnitAction } from '../org-units/actions/create-org-unit.ts';
import { grantPermissionAction } from '../permissions/actions/grant-permission.ts';
import { revokePermissionAction } from '../permissions/actions/revoke-permission.ts';
import { createTenantAction } from '../tenants/actions/create-tenant.ts';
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
  return catalog;
}
