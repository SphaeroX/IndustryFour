-- Task_24: costing and marketing of a venture, and the product that comes out
-- of them. Written only through actions of the catalog (Grundregel 15).

-- The ledger learns advertising: the budget of an approved campaign is paid
-- to the simulated agency and booked as expense (account 6500).
alter table journal_entries drop constraint journal_entries_kind_check;
alter table journal_entries add constraint journal_entries_kind_check check (kind in (
  'opening', 'purchase_invoice', 'payment_out', 'sales_invoice', 'payment_in',
  'payroll', 'payroll_payment', 'bank_fee', 'agent_costs', 'advertising', 'reversal'));
alter table journal_lines drop constraint journal_lines_account_check;
alter table journal_lines add constraint journal_lines_account_check check (account in (
  '1000', '1100', '2000', '3000', '3100', '4000', '5000', '6000', '6300', '6400', '6500'));

-- A product kind of the scenario may be known to the market but not launched
-- yet: market research sees it, customers ask for it only after its launch.
alter table market_product_kinds add column launched boolean not null default true;
grant update on market_product_kinds to industryfour_app;

-- Rates of the costing (scenario `ventures.costing`) and the simulated agency
-- that is paid the budget of a campaign (`ventures.agency`).
alter table venture_settings add column costing jsonb not null default '{}'::jsonb;
alter table venture_settings add column agency text not null default 'Werbeagentur (simuliert)'
  check (length(agency) between 1 and 200);

-- An approved campaign: its awareness reaches the market model day by day
-- (budget and period only, never the quality of the copy).
create table market_campaigns (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  product_kind text not null,
  venture_id uuid not null,
  start_day integer not null check (start_day >= 0),
  days integer not null check (days between 1 and 365),
  effect_permille integer not null check (effect_permille >= 0),
  budget_minor bigint not null check (budget_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  created_at timestamptz not null,
  unique (tenant_id, venture_id),
  foreign key (tenant_id, product_kind) references market_product_kinds (tenant_id, key)
);

-- The product of a venture: priced with the approved costing, sellable with
-- the approved marketing. The versions link the chain bill of materials →
-- routing → costing → price (and copy, campaign) for later tasks.
create table products (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  venture_id uuid not null,
  product_kind text not null,
  name text not null check (length(name) between 1 and 200),
  status text not null check (status in ('priced', 'launched')),
  bom_version integer not null check (bom_version >= 1),
  routing_version integer not null check (routing_version >= 1),
  costing_version integer not null check (costing_version >= 1),
  copy_version integer check (copy_version >= 1),
  campaign_version integer check (campaign_version >= 1),
  unit_cost_minor bigint not null check (unit_cost_minor >= 0),
  price_minor bigint not null check (price_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  price_per integer not null check (price_per >= 1),
  priced_by uuid not null,
  priced_at timestamptz not null,
  launched_at timestamptz,
  unique (tenant_id, id),
  unique (tenant_id, venture_id),
  foreign key (tenant_id, venture_id) references ventures (tenant_id, id),
  foreign key (tenant_id, product_kind) references market_product_kinds (tenant_id, key),
  check ((status = 'launched') = (launched_at is not null))
);

do $$
declare
  t text;
begin
  foreach t in array array['market_campaigns', 'products'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
  end loop;
end
$$;

grant select, insert on market_campaigns to industryfour_app;
grant select, insert, update on products to industryfour_app;
