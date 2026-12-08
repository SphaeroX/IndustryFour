import { createActorAction } from '../actors/actions/create-actor.ts';
import { createTenantAction } from '../tenants/actions/create-tenant.ts';
import { createActionCatalog, type ActionCatalog, type CatalogOptions } from './catalog.ts';

/** All actions of the application. A new action is registered here (Roadmap/README.md). */
export function buildActionCatalog(options: CatalogOptions): ActionCatalog {
  const catalog = createActionCatalog(options);
  catalog.register(createTenantAction);
  catalog.register(createActorAction);
  return catalog;
}
