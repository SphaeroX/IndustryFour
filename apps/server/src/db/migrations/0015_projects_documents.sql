-- Task_16: projects, their rooms and handoff documents. Written only through
-- actions of the catalog (Grundregel 15). Row level security separates the
-- companies; who in a company sees a project (participants, read permission)
-- the application decides with the rights model (docs/architecture.md).

create table projects (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  name text not null check (length(name) between 1 and 120),
  objective text not null check (length(objective) between 1 and 1000),
  goal_id uuid not null,
  lead_id uuid not null,
  org_unit_id uuid,
  state text not null default 'active' check (state in ('active', 'completed', 'cancelled')),
  -- Agent replies in a row before the room stops agents (and reports to the lead).
  agent_reply_limit integer not null default 6 check (agent_reply_limit between 1 and 50),
  agent_streak integer not null default 0 check (agent_streak >= 0),
  created_by uuid not null,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  foreign key (tenant_id, goal_id) references goals (tenant_id, id),
  foreign key (tenant_id, lead_id) references actors (tenant_id, id),
  foreign key (tenant_id, org_unit_id) references org_units (tenant_id, id),
  foreign key (tenant_id, created_by) references actors (tenant_id, id)
);

-- Participation; leaving keeps the row (removed_at), taking part again adds one.
create table project_participants (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  project_id uuid not null,
  actor_id uuid not null,
  added_by uuid,
  added_at timestamptz not null,
  removed_at timestamptz,
  foreign key (tenant_id, project_id) references projects (tenant_id, id),
  foreign key (tenant_id, actor_id) references actors (tenant_id, id)
);
create unique index project_participants_active
  on project_participants (tenant_id, project_id, actor_id) where removed_at is null;
create index project_participants_actor
  on project_participants (tenant_id, actor_id) where removed_at is null;

-- Messages of the room: one conversation for all who take part.
create table project_messages (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  project_id uuid not null,
  author_id uuid not null,
  author_kind text not null check (author_kind in ('human', 'agent')),
  body text not null check (length(body) between 1 and 4000),
  mentions uuid[] not null default '{}',
  created_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  foreign key (tenant_id, project_id) references projects (tenant_id, id),
  foreign key (tenant_id, author_id) references actors (tenant_id, id)
);
create index project_messages_room on project_messages (tenant_id, project_id, created_seq);
create index project_messages_fts_german on project_messages using gin (to_tsvector('german', body));
create index project_messages_fts_english on project_messages using gin (to_tsvector('english', body));

-- Handoff documents: the type is data (apps/server/document-types), the
-- content lives in versions. The approved version is set only by the action
-- `document.approve`, after a human decided.
create table documents (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  project_id uuid not null,
  type_code text not null check (type_code ~ '^[a-z][a-z0-9-]{1,40}$'),
  title text not null check (length(title) between 1 and 200),
  data_class text not null
    check (data_class in ('public', 'internal', 'confidential', 'strictly_confidential')),
  created_by uuid not null,
  current_version integer not null check (current_version >= 1),
  approved_version integer check (approved_version >= 1 and approved_version <= current_version),
  created_at timestamptz not null,
  updated_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  foreign key (tenant_id, project_id) references projects (tenant_id, id),
  foreign key (tenant_id, created_by) references actors (tenant_id, id)
);
create index documents_project on documents (tenant_id, project_id, created_seq);

-- A version is never changed or deleted, by any role (the owner included).
create table document_versions (
  tenant_id uuid not null references tenants (id),
  document_id uuid not null,
  version integer not null check (version >= 1),
  fields jsonb not null,
  -- Searchable text of the fields (labels and values), written with the version.
  body text not null,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  author_id uuid not null,
  author_kind text not null check (author_kind in ('human', 'agent')),
  created_at timestamptz not null,
  primary key (tenant_id, document_id, version),
  foreign key (tenant_id, document_id) references documents (tenant_id, id),
  foreign key (tenant_id, author_id) references actors (tenant_id, id)
);
create index document_versions_fts_german on document_versions using gin (to_tsvector('german', body));
create index document_versions_fts_english on document_versions using gin (to_tsvector('english', body));

create function document_versions_immutable() returns trigger
  language plpgsql
  as $$
begin
  raise exception 'document versions are immutable: % is not allowed', tg_op
    using errcode = 'insufficient_privilege';
end;
$$;
create trigger document_versions_no_update_or_delete
  before update or delete on document_versions
  for each row execute function document_versions_immutable();
create trigger document_versions_no_truncate
  before truncate on document_versions
  for each statement execute function document_versions_immutable();

-- Tasks of a project: the project (which serves a goal) is purpose enough.
alter table tasks alter column goal_id drop not null;
alter table tasks add column project_id uuid;
alter table tasks add constraint tasks_project_fk
  foreign key (tenant_id, project_id) references projects (tenant_id, id);
alter table tasks add constraint tasks_goal_or_project
  check (goal_id is not null or project_id is not null);
create index tasks_project on tasks (tenant_id, project_id) where project_id is not null;

-- Model costs per project (the column exists since 0009; now with its reference).
alter table model_costs add constraint model_costs_project_fk
  foreign key (tenant_id, project_id) references projects (tenant_id, id);

-- Agents wake in a room only when named, when given a task or a document.
alter table agent_wakeups drop constraint agent_wakeups_reason_check;
alter table agent_wakeups add constraint agent_wakeups_reason_check check (reason in
  ('task_assigned', 'message', 'approval_decided', 'schedule', 'resumed', 'helper_started',
   'project_mention', 'document_submitted'));
alter table agent_wakeups add column project_message_id uuid;
alter table agent_wakeups add column document_id uuid;

-- Agents answering each other in a room without end: reported to the lead.
alter table anomalies drop constraint anomalies_kind_check;
alter table anomalies add constraint anomalies_kind_check
  check (kind in ('tool_loop', 'budget_burn', 'handoffs', 'room_loop'));
alter table anomalies add column project_id uuid;

alter table projects enable row level security;
alter table project_participants enable row level security;
alter table project_messages enable row level security;
alter table documents enable row level security;
alter table document_versions enable row level security;
create policy tenant_isolation on projects
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on project_participants
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on project_messages
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on documents
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on document_versions
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update on projects, project_participants, documents to industryfour_app;
grant select, insert on project_messages, document_versions to industryfour_app;
