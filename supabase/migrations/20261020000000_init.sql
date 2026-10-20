-- Breadpan core schema: linked institutions, accounts, transactions,
-- detected recurring charges and budgets. Every table is scoped to a user
-- with row level security. Plaid-sourced tables are written only by Edge
-- Functions (service role), so users get read-only policies on them.

-- ---------------------------------------------------------------------------
-- Plaid items (one per linked institution login)
-- ---------------------------------------------------------------------------
create table public.plaid_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plaid_item_id text not null unique,
  institution_id text,
  institution_name text,
  -- Vault secret holding the Plaid access token. The token itself never
  -- touches a table the API exposes.
  access_token_secret_id uuid not null,
  transactions_cursor text,
  status text not null default 'active' check (status in ('active', 'login_required', 'error')),
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

create index plaid_items_user_id_idx on public.plaid_items (user_id);

-- ---------------------------------------------------------------------------
-- Accounts
-- ---------------------------------------------------------------------------
create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id uuid not null references public.plaid_items (id) on delete cascade,
  plaid_account_id text not null unique,
  name text not null,
  official_name text,
  mask text,
  type text not null,
  subtype text,
  current_balance numeric(14, 2),
  available_balance numeric(14, 2),
  iso_currency_code text,
  updated_at timestamptz not null default now()
);

create index accounts_user_id_idx on public.accounts (user_id);

-- ---------------------------------------------------------------------------
-- Transactions. Plaid convention: positive amount = money leaving the account.
-- ---------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  plaid_transaction_id text not null unique,
  amount numeric(14, 2) not null,
  iso_currency_code text,
  date date not null,
  authorized_date date,
  name text not null,
  merchant_name text,
  category_primary text,
  category_detailed text,
  logo_url text,
  pending boolean not null default false,
  created_at timestamptz not null default now()
);

create index transactions_user_date_idx on public.transactions (user_id, date desc);
create index transactions_account_id_idx on public.transactions (account_id);

-- ---------------------------------------------------------------------------
-- Recurring charges (subscriptions, bills) detected from transaction history
-- ---------------------------------------------------------------------------
create table public.recurring_charges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  merchant_key text not null,
  display_name text not null,
  logo_url text,
  category_primary text,
  average_amount numeric(14, 2) not null,
  last_amount numeric(14, 2) not null,
  frequency text not null check (frequency in ('weekly', 'biweekly', 'monthly', 'quarterly', 'yearly')),
  last_date date not null,
  next_expected_date date not null,
  occurrences int not null,
  is_active boolean not null default true,
  -- User marked this as "not a subscription"; detection keeps it hidden.
  is_dismissed boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (user_id, merchant_key)
);

-- ---------------------------------------------------------------------------
-- Budgets (monthly limit per Plaid personal finance category)
-- ---------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_primary text not null,
  monthly_limit numeric(14, 2) not null check (monthly_limit > 0),
  created_at timestamptz not null default now(),
  unique (user_id, category_primary)
);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.plaid_items enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.recurring_charges enable row level security;
alter table public.budgets enable row level security;

create policy "Users read own items" on public.plaid_items
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Users read own accounts" on public.accounts
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Users read own transactions" on public.transactions
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Users read own recurring charges" on public.recurring_charges
  for select to authenticated using ((select auth.uid()) = user_id);

-- Users may only flip the dismissed flag on their recurring charges.
create policy "Users update own recurring charges" on public.recurring_charges
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke update on public.recurring_charges from authenticated;
grant update (is_dismissed) on public.recurring_charges to authenticated;

create policy "Users manage own budgets" on public.budgets
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- Hide the vault pointer from clients; only Edge Functions need it.
revoke select on public.plaid_items from authenticated, anon;
grant select (id, user_id, plaid_item_id, institution_id, institution_name, status, last_synced_at, created_at)
  on public.plaid_items to authenticated;

-- ---------------------------------------------------------------------------
-- Vault helpers for Plaid access tokens (service role only)
-- ---------------------------------------------------------------------------
create function public.store_plaid_access_token(p_plaid_item_id text, p_access_token text)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select vault.create_secret(p_access_token, 'plaid_item_' || p_plaid_item_id, 'Plaid access token');
$$;

create function public.get_plaid_access_token(p_item_id uuid)
returns text
language sql
security definer
set search_path = ''
as $$
  select s.decrypted_secret
  from public.plaid_items i
  join vault.decrypted_secrets s on s.id = i.access_token_secret_id
  where i.id = p_item_id;
$$;

revoke execute on function public.store_plaid_access_token(text, text) from public, anon, authenticated;
revoke execute on function public.get_plaid_access_token(uuid) from public, anon, authenticated;
grant execute on function public.store_plaid_access_token(text, text) to service_role;
grant execute on function public.get_plaid_access_token(uuid) to service_role;
