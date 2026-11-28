// Flags purchases that are unusually large for the account they were made on.
//
// For each purchase, the account's other purchases form the baseline: their
// mean and standard deviation (leave-one-out, so one huge charge can't hide
// itself by inflating the baseline). A purchase is unusual when it sits at
// least Z_THRESHOLD standard deviations above that mean. That's a one-sided
// p < 0.002 under a normal model. Spending is right-skewed, so in practice
// it's stricter than that.

import type { Transaction } from '@/lib/api';

const Z_THRESHOLD = 3;
/** Fewer purchases than this and an account's baseline isn't meaningful. */
const MIN_SAMPLE = 10;
/** Moving money around isn't spending. */
const NOT_SPENDING = new Set(['TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_PAYMENTS', 'INCOME']);

export type UnusualTransaction = {
  transaction: Transaction;
  /** Average of the account's other purchases. */
  typical: number;
  /** Standard deviations above `typical`. */
  z: number;
};

export function findUnusual(transactions: Transaction[]): UnusualTransaction[] {
  const byAccount = new Map<string, Transaction[]>();
  for (const t of transactions) {
    if (t.amount <= 0 || NOT_SPENDING.has(t.category_primary ?? '')) continue;
    const list = byAccount.get(t.account_id);
    if (list) list.push(t);
    else byAccount.set(t.account_id, [t]);
  }

  const out: UnusualTransaction[] = [];
  for (const list of byAccount.values()) {
    const n = list.length;
    if (n < MIN_SAMPLE) continue;
    const total = list.reduce((s, t) => s + t.amount, 0);
    const totalSq = list.reduce((s, t) => s + t.amount * t.amount, 0);

    for (const t of list) {
      const x = t.amount;
      const mean = (total - x) / (n - 1);
      const variance = (totalSq - x * x - (n - 1) * mean * mean) / (n - 2);
      // Floor the spread so an account of identical charges doesn't flag
      // every slightly bigger one.
      const sd = Math.max(Math.sqrt(Math.max(variance, 0)), mean * 0.1, 1);
      const z = (x - mean) / sd;
      if (z >= Z_THRESHOLD) out.push({ transaction: t, typical: mean, z });
    }
  }
  return out.sort((a, b) => b.transaction.date.localeCompare(a.transaction.date));
}
