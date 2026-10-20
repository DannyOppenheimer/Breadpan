import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createPlaidLinkSession, type LinkSuccess } from 'react-native-plaid-link-sdk';

import { startOfMonth } from '@/lib/format';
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
  display_name: string;
  logo_url: string | null;
  average_amount: number;
  last_amount: number;
  frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';
  next_expected_date: string;
  is_active: boolean;
};

export type Budget = {
  id: string;
  category_primary: string;
  monthly_limit: number;
};

const keys = {
  items: ['plaid_items'],
  accounts: ['accounts'],
  transactions: ['transactions'],
  monthSpending: ['transactions', 'month'],
  recurring: ['recurring_charges'],
  budgets: ['budgets'],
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

const TXN_COLUMNS = 'id, amount, iso_currency_code, date, name, merchant_name, category_primary, logo_url, pending';

export function useTransactions(limit = 200) {
  return useQuery({
    queryKey: [...keys.transactions, limit],
    queryFn: async () =>
      unwrap<Transaction[]>(
        await supabase.from('transactions').select(TXN_COLUMNS).order('date', { ascending: false }).limit(limit),
      ),
  });
}

/** All of this month's transactions, for spending totals and budgets. */
export function useMonthTransactions() {
  return useQuery({
    queryKey: keys.monthSpending,
    queryFn: async () =>
      unwrap<Transaction[]>(await supabase.from('transactions').select(TXN_COLUMNS).gte('date', startOfMonth())),
  });
}

export function useRecurring() {
  return useQuery({
    queryKey: keys.recurring,
    queryFn: async () =>
      unwrap<RecurringCharge[]>(
        await supabase
          .from('recurring_charges')
          .select('id, display_name, logo_url, average_amount, last_amount, frequency, next_expected_date, is_active')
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

export function useBudgets() {
  return useQuery({
    queryKey: keys.budgets,
    queryFn: async () =>
      unwrap<Budget[]>(await supabase.from('budgets').select('id, category_primary, monthly_limit').order('category_primary')),
  });
}

export function useUpsertBudget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (b: { category_primary: string; monthly_limit: number }) =>
      unwrap(await supabase.from('budgets').upsert(b, { onConflict: 'user_id,category_primary' })),
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.budgets }),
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
