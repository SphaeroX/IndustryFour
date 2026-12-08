-- Task_06: rights model. Every actor holds single permissions with a scope
-- (whole company or an org unit with everything below it; machine and project
-- are prepared for Task_21 and Task_16). Role templates are copied into these
-- rows when an actor is created; afterwards only the rows count.

-- Informational only: which template the actor started with. Never used for a
-- decision (no role check anywhere, see docs/research/Task_06-rechtemodell.md).
alter table actors add column role_template text
  check (role_template is null or role_template ~ '^[a-zA-Z]+$');

create table actor_permissions (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  actor_id uuid not null,
  permission text not null check (permission ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  scope_type text not null check (scope_type in ('tenant', 'org_unit', 'machine', 'project')),
  -- Null exactly for the whole company. The application checks that the unit exists.
  scope_id uuid,
  -- Who gave it (null: given with the founding of the company or a role template
  -- at creation, see the event `actor.created`).
  granted_by uuid,
  granted_at timestamptz not null,
  foreign key (tenant_id, actor_id) references actors (tenant_id, id),
  foreign key (tenant_id, granted_by) references actors (tenant_id, id),
  check ((scope_type = 'tenant') = (scope_id is null))
);

-- One row per actor, permission and scope.
create unique index actor_permissions_unique_idx
  on actor_permissions (tenant_id, actor_id, permission, scope_type, scope_id) nulls not distinct;

alter table actor_permissions enable row level security;
create policy tenant_isolation on actor_permissions
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

-- Rows are given and taken away (each with an event), never changed.
grant select, insert, delete on actor_permissions to industryfour_app;

-- Role of the audit program (npm run audit:verify): reads the event chains of
-- all tenants and nothing else. No superuser, no BYPASSRLS: it sees all tenants
-- through its own read-only policies, not around row level security. Login and
-- password are set by the migration command from AUDIT_DATABASE_URL.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'industryfour_audit') then
    create role industryfour_audit nologin nosuperuser nobypassrls nocreatedb nocreaterole;
  end if;
end
$$;

alter role industryfour_audit set default_transaction_read_only = on;
grant usage on schema public to industryfour_audit;
grant select on tenants, events to industryfour_audit;
create policy audit_read on tenants for select to industryfour_audit using (true);
create policy audit_read on events for select to industryfour_audit using (true);
