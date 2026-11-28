-- Users can have several goals, each on the accounts they picked in the goal
-- walkthrough (credit cards are picked explicitly now, not found by matching
-- payments, so include_linked_cards is no longer read).
alter table public.goals drop constraint if exists goals_user_id_key;

create index if not exists goals_user_id_idx on public.goals (user_id);

alter table public.goals alter column include_linked_cards set default false;
