-- Task_03: tenants, the first actors (master user), login credentials and sessions.
-- Every table with tenant data carries tenant_id and is protected by row level security.
-- The application connects as industryfour_app, which owns nothing and cannot bypass it.

-- Tenant of the current transaction, set by the application with
-- set_config('app.tenant_id', <uuid>, true). Unset means: no rows at all.
create function app_current_tenant() returns uuid
  language sql stable
  as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

create table tenants (
  id uuid primary key,
  name text not null check (length(name) between 1 and 200),
  mail_domain text not null unique,
  operating_mode text not null check (operating_mode in ('simulation', 'live')),
  created_at timestamptz not null default now()
);

-- The operating mode is fixed at creation (never simulation and live at the same time).
create function tenants_keep_operating_mode() returns trigger
  language plpgsql
  as $$
begin
  if new.operating_mode is distinct from old.operating_mode then
    raise exception 'operating_mode of a tenant cannot be changed'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger tenants_keep_operating_mode
  before update on tenants
  for each row execute function tenants_keep_operating_mode();

-- Humans and AI agents share one table (Task_05 adds supervisor, org unit, status).
create table actors (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  kind text not null check (kind in ('human', 'agent')),
  display_name text not null check (length(display_name) between 1 and 200),
  -- Address in the tenant's mail domain; for humans it is also the login.
  email text not null unique check (email = lower(email)),
  role_title text not null,
  created_at timestamptz not null default now(),
  unique (tenant_id, id)
);

-- Only humans log in; agents never get a row here.
create table credentials (
  actor_id uuid primary key,
  tenant_id uuid not null,
  password_hash text not null,
  created_at timestamptz not null default now(),
  foreign key (tenant_id, actor_id) references actors (tenant_id, id)
);

create table sessions (
  id uuid primary key,
  tenant_id uuid not null,
  actor_id uuid not null,
  -- SHA-256 of the session token; the token itself is only in the cookie.
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  foreign key (tenant_id, actor_id) references actors (tenant_id, id)
);

create index sessions_actor_idx on sessions (tenant_id, actor_id);

alter table tenants enable row level security;
alter table actors enable row level security;
alter table credentials enable row level security;
alter table sessions enable row level security;

create policy tenant_isolation on tenants
  using (id = app_current_tenant()) with check (id = app_current_tenant());
create policy tenant_isolation on actors
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on credentials
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on sessions
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

-- The two lookups that happen before the tenant is known. They run with the
-- rights of the owner, return only what the login and session check need and
-- are the only way around row level security for the application role.
create function auth_find_login(p_email text)
  returns table (tenant_id uuid, actor_id uuid, password_hash text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select a.tenant_id, a.id, c.password_hash
    from actors a
    join credentials c on c.actor_id = a.id and c.tenant_id = a.tenant_id
    where a.email = lower(p_email) and a.kind = 'human'
  $$;

create function auth_find_session(p_token_hash text)
  returns table (session_id uuid, tenant_id uuid, actor_id uuid)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select s.id, s.tenant_id, s.actor_id
    from sessions s
    where s.token_hash = p_token_hash and s.expires_at > now()
  $$;

revoke all on function auth_find_login(text) from public;
revoke all on function auth_find_session(text) from public;

grant usage on schema public to industryfour_app;
grant execute on function app_current_tenant() to industryfour_app;
grant execute on function auth_find_login(text) to industryfour_app;
grant execute on function auth_find_session(text) to industryfour_app;
grant select, insert, update on tenants to industryfour_app;
grant select, insert, update on actors to industryfour_app;
grant select, insert, update on credentials to industryfour_app;
grant select, insert, delete on sessions to industryfour_app;
