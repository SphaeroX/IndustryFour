-- Task_22: product ventures through a stage model (concept 8.1).
-- The stages are data (apps/server/stage-models); a venture stores where it
-- stands. Reports before the project starts are versions of their own,
-- unchangeable like document versions; the decision names the version and its
-- check value, so a later change makes it void.

-- Per company: the goal the tasks of ventures serve and how often market
-- research may propose a product by itself.
create table venture_settings (
  tenant_id uuid primary key references tenants (id),
  goal_id uuid not null,
  proposals_per_month integer not null check (proposals_per_month between 0 and 31),
  created_at timestamptz not null
);

create table ventures (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  model_code text not null check (model_code ~ '^[a-z][a-z0-9-]{1,40}$'),
  title text not null check (length(title) between 1 and 200),
  description text not null check (length(description) between 1 and 4000),
  product_kind text not null,
  origin text not null check (origin in ('human', 'agent')),
  created_by uuid not null,
  stage_key text not null,
  status text not null
    check (status in ('working', 'awaiting_decision', 'awaiting_lead', 'paused', 'rejected', 'done')),
  revisions integer not null check (revisions >= 0),
  submitted_version integer,
  submitted_hash text,
  -- The task of the current stage (market analysis, project lead).
  task_id uuid,
  decided_by uuid,
  reason text check (reason is null or length(reason) between 1 and 2000),
  project_id uuid,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  created_seq bigint generated always as identity,
  unique (tenant_id, id),
  check ((submitted_version is null) = (submitted_hash is null))
);
create index ventures_by_task on ventures (tenant_id, task_id) where task_id is not null;
create index ventures_by_project on ventures (tenant_id, project_id) where project_id is not null;

create table venture_reports (
  tenant_id uuid not null references tenants (id),
  venture_id uuid not null,
  version integer not null check (version >= 1),
  stage_key text not null,
  type_code text not null,
  fields jsonb not null,
  body text not null,
  content_hash text not null,
  author_id uuid not null,
  author_kind text not null check (author_kind in ('human', 'agent')),
  created_at timestamptz not null,
  primary key (tenant_id, venture_id, version),
  foreign key (tenant_id, venture_id) references ventures (tenant_id, id)
);

create function venture_reports_immutable() returns trigger
  language plpgsql
  as $$
begin
  raise exception 'venture reports are immutable: % is not allowed', tg_op
    using errcode = 'insufficient_privilege';
end;
$$;
create trigger venture_reports_no_update_or_delete
  before update or delete on venture_reports
  for each row execute function venture_reports_immutable();
create trigger venture_reports_no_truncate
  before truncate on venture_reports
  for each statement execute function venture_reports_immutable();

do $$
declare
  t text;
begin
  foreach t in array array['venture_settings', 'ventures', 'venture_reports'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
end
$$;

grant select, insert on venture_settings, venture_reports to industryfour_app;
grant select, insert, update on ventures to industryfour_app;
