-- supabase/budget_schulden.sql — debts and payment plans (Meer → Schulden).
-- Run after budget_features.sql. Safe to run twice.
-- Apply in: Supabase Dashboard > SQL Editor > New query > Run.
--
-- A debt is entered once with what's still owed on a given day (balance on
-- balance_date). Payments after that day come off it: transactions to the
-- counterparty are found by the app itself, and budget_debt_payments holds the
-- ones marked by hand ("al betaald", for a payment from an account KordaBudget
-- can't see). Updating the balance moves balance_date to today, so everything
-- before it is history.

create table if not exists public.budget_debts (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references public.budget_households(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 60),
  soort           text not null default 'regeling'
                  check (soort in ('regeling', 'lening', 'krediet', 'studieschuld', 'overig')),
  counterparty    text,                                   -- herkenning in transacties (lowercase)
  original_amount numeric(12,2) not null check (original_amount > 0),
  balance         numeric(12,2) not null check (balance >= 0),
  balance_date    date not null default current_date,
  monthly_payment numeric(12,2) not null check (monthly_payment > 0),
  day_of_month    integer not null default 1 check (day_of_month between 1 and 31),
  first_due_on    date,                                   -- eerste termijn, als die nog moet komen
  interest_rate   numeric(5,2) not null default 0 check (interest_rate between 0 and 99),  -- % per jaar
  scope           text not null default 'shared' check (scope in ('shared', 'personal')),
  owner_id        uuid references auth.users(id) on delete cascade,
  archived_at     timestamptz,                            -- afgelost of weggezet
  created_at      timestamptz not null default now(),
  check ((scope = 'personal') = (owner_id is not null))
);
-- Added after the first release: when the first instalment is (null: already running).
alter table public.budget_debts add column if not exists first_due_on date;
create index if not exists budget_debts_hh on public.budget_debts (household_id);
alter table public.budget_debts enable row level security;
drop policy if exists debts_all on public.budget_debts;
create policy debts_all on public.budget_debts for all
  using (budget_is_member(household_id) and (scope = 'shared' or owner_id = auth.uid()))
  with check (budget_is_member(household_id) and (scope = 'shared' or owner_id = auth.uid()));
grant select, insert, update, delete on public.budget_debts to authenticated;

-- A month's instalment marked as paid by hand. If the bank shows a payment to
-- the counterparty in the same month, that one counts instead (no double count).
create table if not exists public.budget_debt_payments (
  id           uuid primary key default gen_random_uuid(),
  debt_id      uuid not null references public.budget_debts(id) on delete cascade,
  household_id uuid not null references public.budget_households(id) on delete cascade,
  amount       numeric(12,2) not null check (amount > 0),
  paid_on      date not null default current_date,
  created_by   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists budget_debt_payments_debt on public.budget_debt_payments (debt_id);
alter table public.budget_debt_payments enable row level security;
drop policy if exists debt_payments_all on public.budget_debt_payments;
create policy debt_payments_all on public.budget_debt_payments for all
  using (exists (
    select 1 from public.budget_debts d
    where d.id = budget_debt_payments.debt_id and budget_is_member(d.household_id)
      and (d.scope = 'shared' or d.owner_id = auth.uid())
  ))
  with check (exists (
    select 1 from public.budget_debts d
    where d.id = budget_debt_payments.debt_id and d.household_id = budget_debt_payments.household_id and budget_is_member(d.household_id)
      and (d.scope = 'shared' or d.owner_id = auth.uid())
  ));
grant select, insert, update, delete on public.budget_debt_payments to authenticated;
