import { scopeKey, type Grant, type PermissionChangeInput, type Scope } from '@industryfour/core';
import { InvalidInputError } from '../../actions/catalog.ts';
import type { TenantScope } from '../../db/database.ts';
import { findProject } from '../../projects/project-repository.ts';
import {
  actorLocation,
  findActorPlace,
  listGrants,
  listUnitNodes,
  type ActorPlace,
  type StoredGrant,
} from '../permission-repository.ts';

/** Shared by `permission.grant` and `permission.revoke`: the actor whose rights change. */
export async function locateTarget(
  scope: TenantScope,
  input: PermissionChangeInput,
): Promise<Scope[]> {
  return [await actorLocation(scope, input.actorId)];
}

/** Checks target and scope of a change and returns the target with its grants before. */
export async function prepareChange(
  scope: TenantScope,
  input: PermissionChangeInput,
): Promise<{ target: ActorPlace; before: StoredGrant[] }> {
  const target = await findActorPlace(scope, input.actorId);
  if (!target) throw new InvalidInputError({ actorId: 'not_found' });
  if (!target.active) throw new InvalidInputError({ actorId: 'inactive' });
  if (input.scopeType === 'org_unit') {
    const units = await listUnitNodes(scope);
    if (!units.some((unit) => unit.id === input.scopeId)) {
      throw new InvalidInputError({ scopeId: 'not_found' });
    }
  }
  if (input.scopeType === 'project' && !(await findProject(scope, input.scopeId!))) {
    throw new InvalidInputError({ scopeId: 'not_found' });
  }
  return { target, before: await listGrants(scope, target.id) };
}

/** `actor.create:org_unit:<id>`: how grants appear in events (codes and ids only). */
export function grantKey(grant: Grant): string {
  const level = grant.level === 'with_approval' ? ':with_approval' : '';
  return `${grant.permission}:${scopeKey(grant.scope)}${level}`;
}
