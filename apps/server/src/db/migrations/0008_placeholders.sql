-- Task_10: placeholder method for model calls.
--
-- model_settings: per connector whether names and figures are replaced by
-- placeholders before the call. Default: on for Claude (cloud), off for the
-- self-hosted model and the test model.
--
-- placeholder_entries: the table of a conversation (or of a single call): which
-- placeholder stands for which plain text. It is the key to the protected data,
-- so it is strictly confidential, never part of an event or a transcript, and
-- never leaves the server. Append only: a placeholder, once given, keeps its
-- meaning for the whole conversation.

alter table model_settings
  add column claude_placeholders boolean not null default true,
  add column local_placeholders boolean not null default false,
  add column test_placeholders boolean not null default false;

create table placeholder_entries (
  tenant_id uuid not null references tenants (id),
  conversation_id uuid not null,
  placeholder text not null check (placeholder ~ '^\[[A-Z]+_[1-9][0-9]*\]$'),
  kind text not null,
  entity_key text not null,
  value text not null,
  data_class text not null default 'strictly_confidential'
    check (data_class = 'strictly_confidential'),
  created_at timestamptz not null,
  primary key (tenant_id, conversation_id, placeholder),
  unique (tenant_id, conversation_id, entity_key)
);

alter table placeholder_entries enable row level security;
create policy tenant_isolation on placeholder_entries
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

grant select, insert on placeholder_entries to industryfour_app;
