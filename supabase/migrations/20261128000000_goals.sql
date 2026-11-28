-- Replace category budgets with a savings goal: "have at least $X in these
-- accounts (or across everything) by this date". The app derives weekly and
-- monthly spending allowances from it.

-- ---------------------------------------------------------------------------
-- Goals (one per user)
-- ---------------------------------------------------------------------------
create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() unique references auth.users (id) on delete cascade,
  target_amount numeric(14, 2) not null,
  target_date date not null,
  -- Accounts the goal covers. null = every account (net worth).
  account_ids uuid[] check (account_ids is null or cardinality(account_ids) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.goals enable row level security;

create policy "Users manage own goal" on public.goals
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Recurring charges remember which account they're paid from, so a goal on
-- one account only counts that account's bills. Filled in on the next sync.
-- ---------------------------------------------------------------------------
alter table public.recurring_charges
  add column account_id uuid references public.accounts (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Budgets are gone.
-- ---------------------------------------------------------------------------
drop table public.budgets;
