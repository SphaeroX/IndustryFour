-- Task_05: actors and org chart. Org units form their own tree; every actor has
-- one supervisor (the top has none), at most one org unit and a status.
-- Actors are never deleted, only deactivated: events, tasks and bookings refer
-- to them for good, and their addresses are never handed out again.

create table org_units (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  name text not null check (length(name) between 1 and 100),
  -- Null: a unit directly below the company.
  parent_id uuid,
  created_at timestamptz not null,
  unique (tenant_id, id),
  foreign key (tenant_id, parent_id) references org_units (tenant_id, id),
  check (parent_id is distinct from id)
);

-- Names are unique within a tenant, whatever the case.
create unique index org_units_name_idx on org_units (tenant_id, lower(name));

alter table actors
  add column supervisor_id uuid,
  add column org_unit_id uuid,
  add column status text not null default 'active' check (status in ('active', 'deactivated')),
  add column deactivated_at timestamptz,
  -- Order of creation, also for actors created in the same millisecond
  -- (siblings in the org chart appear in this order).
  add column created_seq bigint generated always as identity,
  add constraint actors_supervisor_fkey
    foreign key (tenant_id, supervisor_id) references actors (tenant_id, id),
  add constraint actors_org_unit_fkey
    foreign key (tenant_id, org_unit_id) references org_units (tenant_id, id),
  add constraint actors_not_own_supervisor check (supervisor_id is distinct from id),
  add constraint actors_deactivated_at
    check ((status = 'deactivated') = (deactivated_at is not null));

create index actors_supervisor_idx on actors (tenant_id, supervisor_id);

-- The master user becomes the top; actors created before hang below it.
update actors a
set supervisor_id = t.master_actor_id
from tenants t
where a.tenant_id = t.id
  and t.master_actor_id is not null
  and a.id <> t.master_actor_id
  and a.supervisor_id is null;

-- Kind, tenant and address of an actor never change: an address once given
-- stays with its actor, also after deactivation (the unique index keeps
-- anybody else from getting it).
create function actors_keep_identity() returns trigger
  language plpgsql
  as $$
begin
  if new.email is distinct from old.email
    or new.kind is distinct from old.kind
    or new.tenant_id is distinct from old.tenant_id then
    raise exception 'kind, tenant and address of an actor cannot be changed'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger actors_keep_identity
  before update on actors
  for each row execute function actors_keep_identity();

-- Only humans have a password; agents never log in.
create function credentials_only_for_humans() returns trigger
  language plpgsql
  as $$
begin
  if not exists (
    select 1 from actors
    where tenant_id = new.tenant_id and id = new.actor_id and kind = 'human'
  ) then
    raise exception 'only human actors have credentials'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger credentials_only_for_humans
  before insert or update on credentials
  for each row execute function credentials_only_for_humans();

-- Login and session only for active humans: a deactivated person is logged
-- out at the next request and cannot log in again.
create or replace function auth_find_login(p_email text)
  returns table (tenant_id uuid, actor_id uuid, password_hash text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select a.tenant_id, a.id, c.password_hash
    from actors a
    join credentials c on c.actor_id = a.id and c.tenant_id = a.tenant_id
    where a.email = lower(p_email) and a.kind = 'human' and a.status = 'active'
  $$;

create or replace function auth_find_session(p_token_hash text, p_now timestamptz)
  returns table (session_id uuid, tenant_id uuid, actor_id uuid)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select s.id, s.tenant_id, s.actor_id
    from sessions s
    join actors a on a.id = s.actor_id and a.tenant_id = s.tenant_id
    where s.token_hash = p_token_hash and s.expires_at > p_now and a.status = 'active'
  $$;

alter table org_units enable row level security;
create policy tenant_isolation on org_units
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

grant select, insert, update on org_units to industryfour_app;
