-- Task_36: commission paths between roles
-- (docs/research/Task_36-beauftragungswege.md). A path from a role (every
-- holder) or from one person (special path) to a role lets give tasks and
-- write messages to that role. Paths are added and removed, each with an
-- event, never changed.

create table commission_paths (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  from_role_id uuid,
  from_actor_id uuid,
  to_role_id uuid not null,
  created_by uuid,
  created_at timestamptz not null,
  check ((from_role_id is null) <> (from_actor_id is null)),
  foreign key (tenant_id, from_role_id) references roles (tenant_id, id),
  foreign key (tenant_id, from_actor_id) references actors (tenant_id, id),
  foreign key (tenant_id, to_role_id) references roles (tenant_id, id)
);
create unique index commission_paths_unique_idx
  on commission_paths (tenant_id, coalesce(from_role_id, from_actor_id), to_role_id);

alter table commission_paths enable row level security;
create policy tenant_isolation on commission_paths
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, delete on commission_paths to industryfour_app;

-- A task or message given along a path keeps the role it went to; a task given
-- by an agent during a run keeps the length of its chain (loop guard).
alter table tasks add column commission_role_id uuid;
alter table tasks add column chain_depth integer not null default 0
  check (chain_depth between 0 and 100);
alter table messages add column commission_role_id uuid;
