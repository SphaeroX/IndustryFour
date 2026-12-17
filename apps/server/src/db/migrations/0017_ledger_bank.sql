-- Task_18: ledger (double-entry, immutable), open items and the simulated bank
-- (docs/research/Task_18-hauptbuch-bank.md). Written only through actions of
-- the catalog (Grundregel 15). Nothing here is ever updated or deleted: a
-- mistake is corrected by a reversal, a balance is the sum of the rows.

create function ledger_immutable() returns trigger
  language plpgsql
  as $$
begin
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op
    using errcode = 'insufficient_privilege';
end;
$$;

-- A journal entry: one business event on the company's clock.
create table journal_entries (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  seq bigint generated always as identity,
  kind text not null check (kind in (
    'opening', 'purchase_invoice', 'payment_out', 'sales_invoice', 'payment_in',
    'payroll', 'payroll_payment', 'bank_fee', 'agent_costs', 'reversal')),
  booked_at timestamptz not null,
  text text not null check (length(text) between 1 and 300),
  -- Natural key of the business event: the same event is never booked twice.
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  -- A reversal names the entry it cancels; every entry is reversed at most once.
  reverses_id uuid,
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, idempotency_key),
  foreign key (tenant_id, reverses_id) references journal_entries (tenant_id, id),
  check ((kind = 'reversal') = (reverses_id is not null))
);
create unique index journal_entries_reversed_once on journal_entries (tenant_id, reverses_id)
  where reverses_id is not null;

-- Receivables and payables with a fixed amount; what is left is derived from
-- the journal lines that settle them.
create table open_items (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  side text not null check (side in ('receivable', 'payable')),
  account text not null check (account in ('1100', '3000', '3100')),
  counterparty text not null check (length(counterparty) between 1 and 200),
  reference text not null check (length(reference) between 1 and 100),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  entry_id uuid not null,
  created_at timestamptz not null,
  unique (tenant_id, id),
  unique (tenant_id, account, counterparty, reference),
  foreign key (tenant_id, entry_id) references journal_entries (tenant_id, id),
  check ((side = 'receivable') = (account = '1100'))
);

create table journal_lines (
  id uuid primary key,
  tenant_id uuid not null references tenants (id),
  entry_id uuid not null,
  line_no smallint not null check (line_no >= 1),
  account text not null check (account in (
    '1000', '1100', '2000', '3000', '3100', '4000', '5000', '6000', '6300', '6400')),
  debit_minor bigint not null check (debit_minor >= 0),
  credit_minor bigint not null check (credit_minor >= 0),
  -- The open item this line creates or settles.
  open_item_id uuid,
  unique (tenant_id, entry_id, line_no),
  foreign key (tenant_id, entry_id) references journal_entries (tenant_id, id),
  foreign key (tenant_id, open_item_id) references open_items (tenant_id, id),
  check ((debit_minor > 0) <> (credit_minor > 0))
);
create index journal_lines_account on journal_lines (tenant_id, account);
create index journal_lines_open_item on journal_lines (tenant_id, open_item_id)
  where open_item_id is not null;

-- Debit equals credit per entry, at least two lines: checked when the
-- transaction commits (the lines of an entry arrive one by one).
create function journal_entry_balanced() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
declare
  totals record;
begin
  select count(*) as lines, coalesce(sum(debit_minor), 0) as debit,
         coalesce(sum(credit_minor), 0) as credit
    into totals
    from journal_lines where tenant_id = new.tenant_id and entry_id = new.entry_id;
  if totals.lines < 2 or totals.debit <> totals.credit then
    raise exception 'journal entry % does not balance (debit %, credit %)',
      new.entry_id, totals.debit, totals.credit;
  end if;
  return null;
end;
$$;
create constraint trigger journal_lines_balanced
  after insert on journal_lines
  deferrable initially deferred
  for each row execute function journal_entry_balanced();

-- The simulated bank (outside world, connector "bank"): one account per
-- company, a statement of executed and rejected movements.
create table sim_bank_accounts (
  tenant_id uuid primary key references tenants (id),
  account_number text not null,
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- Fee per transfer to a supplier (scenario `bank.transferFeeMinor`).
  transfer_fee_minor bigint not null check (transfer_fee_minor >= 0),
  opened_at timestamptz not null
);

create table sim_bank_transactions (
  id uuid primary key,
  tenant_id uuid not null references sim_bank_accounts (tenant_id),
  seq bigint generated always as identity,
  booked_at timestamptz not null,
  kind text not null check (kind in (
    'opening', 'transfer', 'payroll', 'incoming', 'fee', 'direct_debit')),
  status text not null check (status in ('executed', 'rejected')),
  -- Signed: incoming positive, outgoing negative; zero for a rejected order.
  amount_minor bigint not null,
  requested_minor bigint not null check (requested_minor > 0),
  balance_after bigint not null check (balance_after >= 0),
  counterparty text not null check (length(counterparty) between 1 and 200),
  purpose text not null check (length(purpose) between 1 and 300),
  idempotency_key text not null check (length(idempotency_key) between 1 and 200),
  unique (tenant_id, idempotency_key),
  check ((status = 'rejected') = (amount_minor = 0)),
  check (status = 'executed' or kind <> 'incoming')
);

do $$
declare
  t text;
begin
  foreach t in array array['journal_entries', 'open_items', 'journal_lines',
                           'sim_bank_accounts', 'sim_bank_transactions'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format('create policy tenant_isolation on %I using (tenant_id = app_current_tenant()) '
                   'with check (tenant_id = app_current_tenant())', t);
    execute format('create trigger %I before update or delete on %I '
                   'for each row execute function ledger_immutable()', t || '_append_only', t);
    execute format('create trigger %I before truncate on %I '
                   'for each statement execute function ledger_immutable()', t || '_no_truncate', t);
  end loop;
end
$$;

grant select, insert on journal_entries, journal_lines, sim_bank_transactions
  to industryfour_app;
-- `update` only so that `select ... for update` can lock the row (deposit check
-- of the bank, settling an open item); the trigger refuses every real update.
grant select, insert, update on open_items, sim_bank_accounts to industryfour_app;
