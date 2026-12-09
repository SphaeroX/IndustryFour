-- Task_13: central chat with knowledge retrieval. Questions and answers are
-- private to the asker (owner_id); written only through actions of the catalog.
create table chat_entries (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  owner_id uuid not null,
  -- Answers name the question they answer.
  question_id uuid references chat_entries (id),
  role text not null check (role in ('question', 'answer')),
  body text check (length(body) <= 2000),
  status text check (status in ('answered', 'no_hit', 'no_model', 'no_budget',
    'budget_exhausted', 'price_missing', 'guard', 'failed', 'bad_placeholder')),
  -- The answer as shown: text, citations of passed hits, figures read by the system.
  segments jsonb not null default '[]',
  sources jsonb not null default '[]',
  -- A proposed action (task.create): open until the asker confirms or dismisses it.
  proposal jsonb,
  created_at timestamptz not null,
  created_seq bigint generated always as identity,
  foreign key (tenant_id, owner_id) references actors (tenant_id, id),
  check ((role = 'question') = (body is not null)),
  check ((role = 'answer') = (status is not null))
);
create index chat_entries_owner on chat_entries (tenant_id, owner_id, created_seq);

alter table chat_entries enable row level security;
create policy tenant_isolation on chat_entries
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
grant select, insert, update on chat_entries to industryfour_app;

-- Full-text search in German and English (no further component). The search
-- builds exactly these expressions, so the indexes are used.
create index tasks_fts_german on tasks using gin (to_tsvector('german',
  title || ' ' || coalesce(description, '') || ' ' || coalesce(documentation, '')));
create index tasks_fts_english on tasks using gin (to_tsvector('english',
  title || ' ' || coalesce(description, '') || ' ' || coalesce(documentation, '')));
create index events_fts_german on events using gin (to_tsvector('german',
  replace(name, '.', ' ') || ' ' || (details::text)));
create index events_fts_english on events using gin (to_tsvector('english',
  replace(name, '.', ' ') || ' ' || (details::text)));
