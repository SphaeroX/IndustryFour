-- Task_11: cost counting and operating budgets
-- (docs/research/Task_11-kostenzaehlung-budgets.md).
--
-- Money of model calls is counted in micro units of the currency (1 µ =
-- 0.000001) as whole numbers (`*_micros`); prices in micro units per million
-- tokens. Budgets run per calendar month in the time zone of the company.
--
-- tenants.time_zone: IANA name; the period of a budget is the month there.
-- model_prices: the price list of a company, append only; a newer entry with a
--   later `valid_from` replaces an older one from then on, never backwards for
--   a booked call (the booking keeps the rates it used).
-- operating_budgets: one budget per actor (agent) and at most one company cap
--   (actor_id null), in micro units per month.
-- budget_periods: spent and reserved per budget and month; reservations and
--   settlements lock this row, so parallel calls cannot overdraw it.
-- cost_reservations: the upper bound reserved before a call, until settled.
-- model_costs: one booking per call with flag measured / estimated / unknown.

alter table tenants add column time_zone text not null default 'Europe/Berlin';

create table model_prices (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  connector text not null check (connector in ('claude', 'local', 'test')),
  model text not null check (length(model) between 1 and 200),
  valid_from timestamptz not null,
  currency text not null check (currency = 'USD'),
  input_micros_per_mtok bigint not null check (input_micros_per_mtok >= 0),
  output_micros_per_mtok bigint not null check (output_micros_per_mtok >= 0),
  cache_write_5m_micros_per_mtok bigint not null check (cache_write_5m_micros_per_mtok >= 0),
  cache_write_1h_micros_per_mtok bigint not null check (cache_write_1h_micros_per_mtok >= 0),
  cache_read_micros_per_mtok bigint not null check (cache_read_micros_per_mtok >= 0),
  checked_on date not null,
  note text,
  created_by uuid references actors (id),
  created_at timestamptz not null
);
create index model_prices_lookup on model_prices (tenant_id, connector, model, valid_from desc);

create table operating_budgets (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  actor_id uuid references actors (id),
  limit_micros bigint not null check (limit_micros >= 0),
  currency text not null check (currency = 'USD'),
  updated_by uuid references actors (id),
  updated_at timestamptz not null
);
create unique index operating_budgets_actor on operating_budgets (tenant_id, actor_id)
  where actor_id is not null;
create unique index operating_budgets_company on operating_budgets (tenant_id)
  where actor_id is null;

create table budget_periods (
  tenant_id uuid not null references tenants (id),
  budget_id uuid not null references operating_budgets (id),
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  spent_micros bigint not null default 0 check (spent_micros >= 0),
  reserved_micros bigint not null default 0 check (reserved_micros >= 0),
  warned_at timestamptz,
  exhausted_at timestamptz,
  primary key (budget_id, period)
);

create table cost_reservations (
  tenant_id uuid not null references tenants (id),
  id uuid primary key,
  call_id uuid not null unique,
  budget_ids uuid[] not null,
  period text not null,
  amount_micros bigint not null check (amount_micros >= 0),
  -- What a booking needs if the server dies before it settles (see below).
  actor_id uuid references actors (id),
  caller_kind text not null check (caller_kind in ('human', 'agent', 'system')),
  caller_id uuid references actors (id),
  task_id uuid,
  connector text not null,
  model text not null,
  price_id uuid references model_prices (id),
  price_source text not null check (price_source in ('company', 'default')),
  rates jsonb not null,
  created_at timestamptz not null,
  settled_at timestamptz
);
create index cost_reservations_open on cost_reservations (tenant_id) where settled_at is null;

create table model_costs (
  tenant_id uuid not null references tenants (id),
  call_id uuid primary key,
  reservation_id uuid references cost_reservations (id),
  -- Whose budget the call counts against (helpers: their creator, Task_15).
  actor_id uuid references actors (id),
  caller_kind text not null check (caller_kind in ('human', 'agent', 'system')),
  caller_id uuid references actors (id),
  task_id uuid,
  -- Projects come with Task_16.
  project_id uuid,
  connector text not null,
  model text not null,
  period text not null,
  flag text not null check (flag in ('measured', 'estimated', 'unknown')),
  amount_micros bigint check (amount_micros >= 0),
  currency text not null check (currency = 'USD'),
  input_tokens integer,
  output_tokens integer,
  price_id uuid references model_prices (id),
  price_source text not null check (price_source in ('company', 'default', 'none')),
  rates jsonb,
  booked_at timestamptz not null,
  created_seq bigint generated always as identity,
  check ((flag = 'unknown') = (amount_micros is null))
);
create index model_costs_period on model_costs (tenant_id, period);

alter table model_prices enable row level security;
alter table operating_budgets enable row level security;
alter table budget_periods enable row level security;
alter table cost_reservations enable row level security;
alter table model_costs enable row level security;
create policy tenant_isolation on model_prices
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on operating_budgets
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on budget_periods
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on cost_reservations
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());
create policy tenant_isolation on model_costs
  using (tenant_id = app_current_tenant()) with check (tenant_id = app_current_tenant());

-- Prices and bookings are never changed or deleted, only added.
grant select, insert on model_prices, model_costs to industryfour_app;
grant select, insert, update on operating_budgets, budget_periods, cost_reservations
  to industryfour_app;

-- Companies with reservations still open, for the settlement at server start
-- (a crash between reserving and settling). Only ids leave the function; the
-- settlement itself runs inside each company through `model_cost.book`.
create function cost_reservations_open_tenants()
  returns setof uuid
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select distinct tenant_id from cost_reservations where settled_at is null
  $$;
revoke all on function cost_reservations_open_tenants() from public;
grant execute on function cost_reservations_open_tenants() to industryfour_app;
