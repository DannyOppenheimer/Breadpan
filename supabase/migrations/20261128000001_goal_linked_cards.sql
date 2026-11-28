-- A goal on specific accounts (e.g. checking) also counts the credit cards
-- those accounts pay off, so card spending isn't invisible until the bill.
alter table public.goals
  add column include_linked_cards boolean not null default true;
