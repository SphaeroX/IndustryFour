-- Task_37: goals as a tree with responsible positions
-- (docs/research/Task_37-ziele.md). A goal may hang below another goal (any
-- depth, never in a cycle; the action checks that), carries a description and
-- a state. Positions responsible for a goal are linked and unlinked, each with
-- an event, never changed.

alter table goals add column parent_id uuid;
alter table goals add foreign key (tenant_id, parent_id) references goals (tenant_id, id);
alter table goals add column description text check (char_length(description) <= 2000);
alter table goals add column state text not null default 'open'
  check (state in ('open', 'achieved', 'dropped'));
grant update (parent_id, description, state) on goals to industryfour_app;

create table goal_owners (
  tenant_id uuid not null references tenants (id),
  goal_id uuid not null,
  actor_id uuid not null,
  assigned_by uuid,
  assigned_at timestamptz not null,
  primary key (tenant_id, goal_id, actor_id),
  foreign key (tenant_id, goal_id) references goals (tenant_id, id),
  foreign key (tenant_id, actor_id) references actors (tenant_id, id)
);

alter table goal_owners enable row level security;
create policy tenant_isolation on goal_owners
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, delete on goal_owners to industryfour_app;
