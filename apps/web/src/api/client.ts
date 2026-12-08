import type {
  ActorPermissionsView,
  ActorView,
  ApiError,
  CreateTenantInput,
  EventDetailView,
  EventPage,
  LoginInput,
  OrgChartView,
  OrgUnitView,
  OwnPermissionsView,
  Scope,
  SessionView,
} from '@industryfour/core';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; error: ApiError };

async function request<T>(method: string, url: string, body?: unknown): Promise<ApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, error: { error: 'internal_error' } };
  }
  if (response.status === 204) return { ok: true, data: undefined as T };
  const data: unknown = await response.json().catch(() => ({ error: 'internal_error' }));
  return response.ok
    ? { ok: true, data: data as T }
    : { ok: false, status: response.status, error: data as ApiError };
}

/** The web UI talks to the server only through these calls (HTTP, JSON). */
export const api = {
  getSession: () => request<SessionView>('GET', '/api/session'),
  login: (input: LoginInput) => request<SessionView>('POST', '/api/session', input),
  logout: () => request<void>('DELETE', '/api/session'),
  createTenant: (input: CreateTenantInput) => request<SessionView>('POST', '/api/tenants', input),
  listActors: () => request<ActorView[]>('GET', '/api/actors'),
  /** `query` comes from queryOfFilters() (lib/event-text.ts). */
  listEvents: (query: string) => request<EventPage>('GET', `/api/events${query}`),
  getEvent: (id: string) =>
    request<EventDetailView>('GET', `/api/events/${encodeURIComponent(id)}`),
  /** `root`: load the branch below this actor (collapsed branches load on demand). */
  getOrgChart: (root?: string) =>
    request<OrgChartView>(
      'GET',
      root ? `/api/org-chart?root=${encodeURIComponent(root)}` : '/api/org-chart',
    ),
  createActor: (input: Record<string, unknown>) =>
    request<{ actor: ActorView }>('POST', '/api/actors', input),
  moveActor: (id: string, input: { supervisorId?: string; orgUnitId?: string }) =>
    request<{ actor: ActorView }>('POST', `/api/actors/${encodeURIComponent(id)}/move`, input),
  deactivateActor: (id: string) =>
    request<{ actor: ActorView }>('POST', `/api/actors/${encodeURIComponent(id)}/deactivate`, {}),
  createOrgUnit: (input: { name: string; parentId?: string }) =>
    request<OrgUnitView>('POST', '/api/org-units', input),
  /** Rights (Task_06): one's own, an actor's as the viewer may change them, giving and taking. */
  getOwnPermissions: () => request<OwnPermissionsView>('GET', '/api/session/permissions'),
  getActorPermissions: (id: string) =>
    request<ActorPermissionsView>('GET', `/api/actors/${encodeURIComponent(id)}/permissions`),
  grantPermission: (id: string, permission: string, scope: Scope) =>
    request<unknown>(
      'POST',
      `/api/actors/${encodeURIComponent(id)}/permissions`,
      changeInput(permission, scope),
    ),
  revokePermission: (id: string, permission: string, scope: Scope) =>
    request<unknown>(
      'POST',
      `/api/actors/${encodeURIComponent(id)}/permissions/revoke`,
      changeInput(permission, scope),
    ),
};

function changeInput(permission: string, scope: Scope) {
  return scope.type === 'tenant'
    ? { permission, scopeType: 'tenant' }
    : { permission, scopeType: scope.type, scopeId: scope.id };
}
