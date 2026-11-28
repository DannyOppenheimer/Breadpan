import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createPlaidLinkSession, type LinkSuccess } from 'react-native-plaid-link-sdk';

import { addDays, today } from '@/lib/format';
import { supabase } from '@/lib/supabase';

// Row shapes the app reads. Regenerate full types later with
// `npx supabase gen types typescript --linked > src/lib/database.types.ts`.
export type PlaidItem = {
  id: string;
  institution_name: string | null;
  status: 'active' | 'login_required' | 'error';
  last_synced_at: string | null;
};

export type Account = {
  id: string;
  item_id: string;
  name: string;
  mask: string | null;
  type: string;
  subtype: string | null;
  current_balance: number | null;
  iso_currency_code: string | null;
};

export type Transaction = {
  id: string;
  account_id: string;
  amount: number;
  iso_currency_code: string | null;
  date: string;
  name: string;
  merchant_name: string | null;
  category_primary: string | null;
  logo_url: string | null;
  pending: boolean;
};

export type RecurringCharge = {
  id: string;
  merchant_key: string;
  /** Account the latest charge came from (null until the first sync after it was added). */
  account_id: string | null;
  display_name: string;
  logo_url: string | null;
  average_amount: number;
  last_amount: number;
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  next_expected_date: string;
  is_active: boolean;
};

export type Goal = {
  id: string;
  target_amount: number;
  target_date: string;
  /** Accounts the goal covers. null (older goals) = every checking, savings and card account. */
  account_ids: string[] | null;
};

/** A new goal has no id yet; saving one with an id updates it. */
export type GoalInput = Omit<Goal, 'id'> & { id?: string };

const keys = {
  items: ['plaid_items'],
  accounts: ['accounts'],
  history: ['transactions', 'history'],
  recurring: ['recurring_charges'],
  goals: ['goals'],
} as const;

function unwrap<T>({ data, error }: { data: T | null; error: unknown }): T {
  if (error) throw error;
  return data as T;
}

export function useItems() {
  return useQuery({
    queryKey: keys.items,
    queryFn: async () =>
      unwrap<PlaidItem[]>(
        await supabase.from('plaid_items').select('id, institution_name, status, last_synced_at').order('created_at'),
      ),
  });
}

export function useAccounts() {
  return useQuery({
    queryKey: keys.accounts,
    queryFn: async () =>
      unwrap<Account[]>(
        await supabase
          .from('accounts')
          .select('id, item_id, name, mask, type, subtype, current_balance, iso_currency_code')
          .order('name'),
      ),
  });
}

const TXN_COLUMNS = 'id, account_id, amount, iso_currency_code, date, name, merchant_name, category_primary, logo_url, pending';
const PAGE = 1000;

/** How far back the app looks: enough for per-account spending stats and paycheck detection. */
export const HISTORY_DAYS = 180;

/** Every transaction from the last HISTORY_DAYS days, newest first. */
export function useHistory() {
  return useQuery({
    queryKey: keys.history,
    queryFn: async () => {
      const since = addDays(today(), -HISTORY_DAYS);
      const rows: Transaction[] = [];
      // PostgREST caps each response, so page through.
      for (let from = 0; ; from += PAGE) {
        const page = unwrap<Transaction[]>(
          await supabase
            .from('transactions')
            .select(TXN_COLUMNS)
            .gte('date', since)
            .order('date', { ascending: false })
            .order('id')
            .range(from, from + PAGE - 1),
        );
        rows.push(...page);
        if (page.length < PAGE) return rows;
      }
    },
  });
}

export function useRecurring() {
  return useQuery({
    queryKey: keys.recurring,
    queryFn: async () =>
      unwrap<RecurringCharge[]>(
        await supabase
          .from('recurring_charges')
          .select('id, merchant_key, account_id, display_name, logo_url, average_amount, last_amount, frequency, next_expected_date, is_active')
          .eq('is_dismissed', false)
          .order('next_expected_date'),
      ),
  });
}

export function useDismissRecurring() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(await supabase.from('recurring_charges').update({ is_dismissed: true }).eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.recurring }),
  });
}

/** Every goal, oldest first (the order they're numbered on the dashboard). */
export function useGoals() {
  return useQuery({
    queryKey: keys.goals,
    queryFn: async () =>
      unwrap<Goal[]>(
        await supabase.from('goals').select('id, target_amount, target_date, account_ids').order('created_at'),
      ),
  });
}

export function useSaveGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...goal }: GoalInput) => {
      const row = { ...goal, include_linked_cards: false, updated_at: new Date().toISOString() };
      return unwrap(
        id
          ? await supabase.from('goals').update(row).eq('id', id)
          : await supabase.from('goals').insert(row),
      );
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.goals }),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.from('goals').delete().eq('id', id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.goals }),
  });
}

/** Asks the backend to pull fresh data from Plaid, then refetches everything. */
export function useSync() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.functions.invoke('plaid-sync')),
    onSettled: () => qc.invalidateQueries(),
  });
}

/**
 * Opens Plaid Link. Resolves after the bank is linked and the first sync ran,
 * or with `null` if the user backed out.
 */
export function useLinkBank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { link_token } = unwrap<{ link_token: string }>(await supabase.functions.invoke('plaid-link-token'));

      const success = await new Promise<LinkSuccess | null>((resolve, reject) => {
        createPlaidLinkSession({
          token: link_token,
          onSuccess: resolve,
          onExit: (exit) => (exit.error ? reject(new Error(exit.error.displayMessage ?? exit.error.errorMessage)) : resolve(null)),
          onEvent: () => {},
        })
          .then((session) => session.open())
          .catch(reject);
      });
      if (!success) return null;

      return unwrap(
        await supabase.functions.invoke('plaid-exchange-token', {
          body: { public_token: success.publicToken, institution: success.metadata.institution },
        }),
      );
    },
    onSuccess: () => qc.invalidateQueries(),
  });
}
