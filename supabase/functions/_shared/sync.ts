import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import type { RemovedTransaction, Transaction, AccountBase } from 'npm:plaid@48';

import { plaid, plaidErrorMessage } from './plaid.ts';
import { detectRecurring, type TxnForDetection } from './recurring.ts';

const CHUNK = 500;
const PAGE = 1000;
/** How much history recurring detection looks at (a bit over a year for annual charges). */
const DETECTION_LOOKBACK_DAYS = 400;

/**
 * Pulls everything new for one Plaid item using /transactions/sync and
 * writes accounts + transactions, then refreshes recurring charges.
 */
export async function syncItem(admin: SupabaseClient, itemId: string): Promise<void> {
  const { data: item, error } = await admin
    .from('plaid_items')
    .select('id, user_id, transactions_cursor')
    .eq('id', itemId)
    .single();
  if (error) throw error;

  const { data: accessToken, error: tokenError } = await admin.rpc('get_plaid_access_token', {
    p_item_id: itemId,
  });
  if (tokenError || !accessToken) throw tokenError ?? new Error('Missing access token');

  let pages;
  try {
    pages = await fetchAllPages(accessToken, item.transactions_cursor);
  } catch (err) {
    const code = (err as { response?: { data?: { error_code?: string } } })?.response?.data?.error_code;
    await admin
      .from('plaid_items')
      .update({ status: code === 'ITEM_LOGIN_REQUIRED' ? 'login_required' : 'error' })
      .eq('id', itemId);
    throw new Error(plaidErrorMessage(err));
  }

  const accountIds = await upsertAccounts(admin, item.user_id, itemId, pages.accounts);
  await upsertTransactions(admin, item.user_id, accountIds, [...pages.added, ...pages.modified]);
  await removeTransactions(admin, pages.removed);

  await admin
    .from('plaid_items')
    .update({ transactions_cursor: pages.cursor, last_synced_at: new Date().toISOString(), status: 'active' })
    .eq('id', itemId);

  await refreshRecurring(admin, item.user_id);
}

async function fetchAllPages(accessToken: string, startCursor: string | null) {
  // Plaid asks us to restart from the original cursor if data changes mid-pagination.
  for (let attempt = 0; attempt < 3; attempt++) {
    const added: Transaction[] = [];
    const modified: Transaction[] = [];
    const removed: RemovedTransaction[] = [];
    let accounts: AccountBase[] = [];
    let cursor = startCursor ?? undefined;
    try {
      let hasMore = true;
      while (hasMore) {
        const { data } = await plaid.transactionsSync({ access_token: accessToken, cursor, count: CHUNK });
        added.push(...data.added);
        modified.push(...data.modified);
        removed.push(...data.removed);
        accounts = data.accounts;
        cursor = data.next_cursor;
        hasMore = data.has_more;
      }
      return { added, modified, removed, accounts, cursor };
    } catch (err) {
      const code = (err as { response?: { data?: { error_code?: string } } })?.response?.data?.error_code;
      if (code !== 'TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION') throw err;
    }
  }
  throw new Error('Transactions kept changing during sync; try again shortly');
}

/** Returns a map of Plaid account id -> our account row id. */
async function upsertAccounts(
  admin: SupabaseClient,
  userId: string,
  itemId: string,
  accounts: AccountBase[],
): Promise<Map<string, string>> {
  if (accounts.length > 0) {
    const { error } = await admin.from('accounts').upsert(
      accounts.map((a) => ({
        user_id: userId,
        item_id: itemId,
        plaid_account_id: a.account_id,
        name: a.name,
        official_name: a.official_name,
        mask: a.mask,
        type: a.type,
        subtype: a.subtype,
        current_balance: a.balances.current,
        available_balance: a.balances.available,
        iso_currency_code: a.balances.iso_currency_code,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: 'plaid_account_id' },
    );
    if (error) throw error;
  }

  const { data, error } = await admin.from('accounts').select('id, plaid_account_id').eq('item_id', itemId);
  if (error) throw error;
  return new Map(data.map((a) => [a.plaid_account_id, a.id]));
}

async function upsertTransactions(
  admin: SupabaseClient,
  userId: string,
  accountIds: Map<string, string>,
  txns: Transaction[],
) {
  const rows = txns
    .filter((t) => accountIds.has(t.account_id))
    .map((t) => ({
      user_id: userId,
      account_id: accountIds.get(t.account_id)!,
      plaid_transaction_id: t.transaction_id,
      amount: t.amount,
      iso_currency_code: t.iso_currency_code,
      date: t.date,
      authorized_date: t.authorized_date,
      name: t.name,
      merchant_name: t.merchant_name ?? null,
      category_primary: t.personal_finance_category?.primary ?? null,
      category_detailed: t.personal_finance_category?.detailed ?? null,
      logo_url: t.logo_url ?? null,
      pending: t.pending,
    }));

  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await admin
      .from('transactions')
      .upsert(rows.slice(i, i + CHUNK), { onConflict: 'plaid_transaction_id' });
    if (error) throw error;
  }
}

async function removeTransactions(admin: SupabaseClient, removed: RemovedTransaction[]) {
  const ids = removed.map((r) => r.transaction_id).filter(Boolean) as string[];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { error } = await admin.from('transactions').delete().in('plaid_transaction_id', ids.slice(i, i + CHUNK));
    if (error) throw error;
  }
}

export async function refreshRecurring(admin: SupabaseClient, userId: string) {
  const since = new Date(Date.now() - DETECTION_LOOKBACK_DAYS * 86_400_000).toISOString().slice(0, 10);
  const txns: TxnForDetection[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await admin
      .from('transactions')
      .select('account_id, amount, date, name, merchant_name, logo_url, category_primary, pending')
      .eq('user_id', userId)
      .gte('date', since)
      .order('date')
      .range(from, from + PAGE - 1);
    if (error) throw error;
    txns.push(...data);
    if (data.length < PAGE) break;
  }

  const detected = detectRecurring(txns);
  if (detected.length > 0) {
    const { error } = await admin.from('recurring_charges').upsert(
      detected.map((c) => ({ ...c, user_id: userId, updated_at: new Date().toISOString() })),
      { onConflict: 'user_id,merchant_key' },
    );
    if (error) throw error;
  }

  // Anything we detected before but no longer see is no longer active.
  let stale = admin.from('recurring_charges').update({ is_active: false }).eq('user_id', userId);
  if (detected.length > 0) {
    stale = stale.not('merchant_key', 'in', `(${detected.map((c) => JSON.stringify(c.merchant_key)).join(',')})`);
  }
  const { error } = await stale;
  if (error) throw error;
}
