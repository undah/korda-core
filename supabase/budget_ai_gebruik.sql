-- supabase/budget_ai_gebruik.sql — what Korda AI costs, for Meer → Korda AI-gebruik.
-- Safe to run twice. Apply in: Supabase Dashboard > SQL Editor > New query > Run.
--
-- One row per job: a question (however many lookups it took), a set of
-- insights, or a batch of sorting suggestions. Written by the server only
-- (functions/_shared/kordaGebruik.js, service role); everyone in the household
-- can read their household's rows. `kosten_usd` is an estimate at the price of
-- the moment, stored with the row so a later price change doesn't rewrite
-- history; the invoice from Anthropic is what counts.

create table if not exists public.budget_ai_gebruik (
  id                 bigint generated always as identity primary key,
  household_id       uuid not null references public.budget_households(id) on delete cascade,
  -- Who asked; null for the background jobs (insights, sorting).
  user_id            uuid references auth.users(id) on delete set null,
  soort              text not null check (soort in ('vraag', 'inzichten', 'indelen')),
  model              text not null,
  -- API calls in this job: a question with lookups makes several.
  aanroepen          integer not null default 1,
  -- Input not read from the cache, input written to it, input read from it.
  input_tokens       integer not null default 0,
  cache_write_tokens integer not null default 0,
  cache_read_tokens  integer not null default 0,
  -- Output, thinking included.
  output_tokens      integer not null default 0,
  kosten_usd         numeric(12, 6) not null default 0,
  at                 timestamptz not null default now()
);

create index if not exists budget_ai_gebruik_hh_at on public.budget_ai_gebruik (household_id, at desc);

alter table public.budget_ai_gebruik enable row level security;
drop policy if exists ai_gebruik_lezen on public.budget_ai_gebruik;
create policy ai_gebruik_lezen on public.budget_ai_gebruik for select
  using (budget_is_member(household_id));
grant select on public.budget_ai_gebruik to authenticated;

-- Per day (Dutch time) and kind, so the screen reads a few rows instead of every job.
-- security_invoker: the policy above still decides who sees what.
create or replace view public.budget_ai_gebruik_per_dag with (security_invoker = true) as
  select
    household_id,
    (at at time zone 'Europe/Amsterdam')::date as dag,
    soort,
    count(*)::integer                as keer,
    sum(aanroepen)::integer          as aanroepen,
    sum(input_tokens)::bigint        as input_tokens,
    sum(cache_write_tokens)::bigint  as cache_write_tokens,
    sum(cache_read_tokens)::bigint   as cache_read_tokens,
    sum(output_tokens)::bigint       as output_tokens,
    sum(kosten_usd)                  as kosten_usd
  from public.budget_ai_gebruik
  group by household_id, (at at time zone 'Europe/Amsterdam')::date, soort;
grant select on public.budget_ai_gebruik_per_dag to authenticated;
