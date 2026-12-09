-- Task_09: model layer with data classes.
--
-- model_settings: per company, which connector may see which data class (its
-- ceiling: the highest class it may see, or none) and the model names for the
-- decision AI and for work. No row means the cautious default of the concept
-- (public and internal to Claude, confidential to the local model, nothing for
-- strictly confidential, test model off, no model names).
--
-- model_transcripts: the full wording of a model call, kept apart from the event
-- (which holds only figures and a reference) and labelled with its data class.
-- Append only: the application may insert and read, never change.

create table model_settings (
  tenant_id uuid primary key references tenants (id),
  claude_ceiling text not null
    check (claude_ceiling in ('none', 'public', 'internal', 'confidential', 'strictly_confidential')),
  local_ceiling text not null
    check (local_ceiling in ('none', 'public', 'internal', 'confidential', 'strictly_confidential')),
  test_ceiling text not null
    check (test_ceiling in ('none', 'public', 'internal', 'confidential', 'strictly_confidential')),
  claude_decision_model text check (claude_decision_model ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$'),
  claude_work_model text check (claude_work_model ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$'),
  local_decision_model text check (local_decision_model ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$'),
  local_work_model text check (local_work_model ~ '^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$'),
  updated_by uuid not null,
  updated_at timestamptz not null,
  foreign key (tenant_id, updated_by) references actors (tenant_id, id)
);

create table model_transcripts (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  data_class text not null
    check (data_class in ('public', 'internal', 'confidential', 'strictly_confidential')),
  connector text not null check (connector in ('claude', 'local', 'test')),
  model text not null,
  request jsonb not null,
  response jsonb not null,
  created_at timestamptz not null,
  unique (tenant_id, id)
);

create index model_transcripts_tenant_created on model_transcripts (tenant_id, created_at);

alter table model_settings enable row level security;
create policy tenant_isolation on model_settings
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
alter table model_transcripts enable row level security;
create policy tenant_isolation on model_transcripts
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

grant select, insert, update on model_settings to industryfour_app;
grant select, insert on model_transcripts to industryfour_app;
