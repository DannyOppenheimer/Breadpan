// Turns a savings goal ("have at least $X in these accounts by this date")
// into spending allowances for this week and this month.
//
//   available = balance now + paychecks expected before the date
//             - recurring charges expected before the date
//             - target
//
// is what can go on everything else between today and the goal date. It is
// spread evenly per day. A period's allowance is that daily rate times the
// period's days, measured from the start of the period, so what was already
// spent this week counts against this week:
//
//   rate = (available + spent so far in period) / (days already gone in period + days left to goal)
//   left = rate * (days in period) - spent so far in period
//
// Overspending lowers the rate for every day after it, and underspending
// raises it, so the numbers self-correct as the date approaches.

import type { Account, Goal, RecurringCharge, Transaction } from '@/lib/api';
import {
  addDays,
  addMonths,
  daysBetween,
  endOfMonth,
  startOfMonth,
  startOfWeek,
} from '@/lib/format';

const LIABILITY_TYPES = new Set(['credit', 'loan']);
/** Money moving between your own accounts, or debt principal: not spending. */
const NOT_SPENDING = new Set(['TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_PAYMENTS', 'INCOME']);
/** How far back paycheck detection looks. */
const INCOME_LOOKBACK_DAYS = 120;
/** A card payment leaves the bank and lands on the card within this many days. */
const PAYMENT_MATCH_DAYS = 5;

export type Occurrence = { name: string; date: string; amount: number };

export type Allowance = {
  /** First and last day of the period that count toward the goal. */
  start: string;
  end: string;
  budget: number;
  spent: number;
  left: number;
};

export type GoalPlan = {
  today: string;
  /** Credit cards added to the goal because its accounts pay them off. */
  linkedCards: Account[];
  daysLeft: number;
  balance: number;
  income: Occurrence[];
  incomeTotal: number;
  bills: Occurrence[];
  billsTotal: number;
  target: number;
  /** What can be spent on everything else from today until the goal date. */
  available: number;
  week: Allowance;
  month: Allowance;
};

/** Signed value of an account: assets count up, debts count down. */
export function accountValue(a: Account): number {
  const balance = a.current_balance ?? 0;
  return LIABILITY_TYPES.has(a.type) ? -balance : balance;
}

/** Same normalization the backend uses to group recurring charges. */
export function merchantKey(t: Pick<Transaction, 'merchant_name' | 'name'>): string {
  return (t.merchant_name ?? t.name)
    .toLowerCase()
    .replace(/[0-9#*]+/g, ' ')
    .replace(/[^a-z& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const FREQUENCY_STEP: Record<RecurringCharge['frequency'], (date: string) => string> = {
  weekly: (d) => addDays(d, 7),
  biweekly: (d) => addDays(d, 14),
  monthly: (d) => addMonths(d, 1),
  quarterly: (d) => addMonths(d, 3),
  yearly: (d) => addMonths(d, 12),
};

/**
 * Returns null once the goal date has passed.
 * `today` is a parameter so the math is testable.
 */
export function planGoal(
  goal: Goal,
  accounts: Account[],
  transactions: Transaction[],
  recurring: RecurringCharge[],
  today: string,
): GoalPlan | null {
  const daysLeft = daysBetween(today, goal.target_date) + 1; // today counts
  if (daysLeft <= 0) return null;

  const allAccounts = goal.account_ids === null;
  const linkedCards =
    goal.account_ids && goal.include_linked_cards ? cardsPaidFrom(goal.account_ids, accounts, transactions) : [];
  const scope = new Set([...(goal.account_ids ?? accounts.map((a) => a.id)), ...linkedCards.map((c) => c.id)]);
  const inScope = (accountId: string | null) => (accountId === null ? allAccounts : scope.has(accountId));

  const balance = accounts.filter((a) => scope.has(a.id)).reduce((sum, a) => sum + accountValue(a), 0);
  const scopedTxns = transactions.filter((t) => inScope(t.account_id));

  // Recurring charges still to come before the goal date. One that's a few
  // days late (still active) is counted once: it hasn't hit the balance yet.
  const activeCharges = recurring.filter((r) => r.is_active && inScope(r.account_id));
  const bills: Occurrence[] = [];
  for (const r of activeCharges) {
    for (let d = r.next_expected_date; d <= goal.target_date; d = FREQUENCY_STEP[r.frequency](d)) {
      bills.push({ name: r.display_name, date: d, amount: r.average_amount });
    }
  }

  const income = projectIncome(scopedTxns, today, goal.target_date);

  const billsTotal = sum(bills.map((b) => b.amount));
  const incomeTotal = sum(income.map((i) => i.amount));
  const available = balance + incomeTotal - billsTotal - goal.target_amount;

  // Spending that the allowance covers: not transfers or income, and not a
  // recurring charge (those are already budgeted above). Refunds net out.
  const billKeys = new Set(activeCharges.map((r) => r.merchant_key));
  const discretionary = scopedTxns.filter(
    (t) => !NOT_SPENDING.has(t.category_primary ?? '') && !billKeys.has(merchantKey(t)),
  );

  const allowance = (periodStart: string, periodEnd: string): Allowance => {
    const end = periodEnd < goal.target_date ? periodEnd : goal.target_date;
    const spent = sum(discretionary.filter((t) => t.date >= periodStart && t.date <= today).map((t) => t.amount));
    const elapsed = daysBetween(periodStart, today);
    const rate = (available + spent) / (elapsed + daysLeft);
    const budget = rate * (daysBetween(periodStart, end) + 1);
    return { start: periodStart, end, budget, spent, left: budget - spent };
  };

  return {
    today,
    linkedCards,
    daysLeft,
    balance,
    income,
    incomeTotal,
    bills: bills.sort((a, b) => a.date.localeCompare(b.date)),
    billsTotal,
    target: goal.target_amount,
    available,
    week: allowance(startOfWeek(today), addDays(startOfWeek(today), 6)),
    month: allowance(startOfMonth(today), endOfMonth(today)),
  };
}

/**
 * Credit cards (not already in `accountIds`) that those accounts pay off.
 * Found by matching payments: money leaving one of the accounts and the same
 * amount arriving on the card within a few days. Spending on such a card
 * will come out of these accounts when the bill is paid, so a goal on them
 * should count it as it happens.
 */
export function cardsPaidFrom(accountIds: string[], accounts: Account[], transactions: Transaction[]): Account[] {
  const scope = new Set(accountIds);
  const cards = accounts.filter((a) => a.type === 'credit' && !scope.has(a.id));
  if (cards.length === 0) return [];

  const payments = transactions.filter(
    (t) =>
      scope.has(t.account_id) &&
      t.amount > 0 &&
      (t.category_primary === 'LOAN_PAYMENTS' || t.category_primary === 'TRANSFER_OUT'),
  );
  return cards.filter((card) =>
    transactions.some(
      (received) =>
        received.account_id === card.id &&
        received.amount < 0 &&
        payments.some(
          (paid) =>
            Math.abs(paid.amount + received.amount) < 0.01 &&
            Math.abs(daysBetween(paid.date, received.date)) <= PAYMENT_MATCH_DAYS,
        ),
    ),
  );
}

/**
 * Finds regular paychecks (deposits Plaid labels INCOME that repeat every
 * 5–35 days) and projects them up to `until`. A paycheck that's late isn't
 * counted, so the budget errs on the cautious side.
 */
export function projectIncome(txns: Transaction[], today: string, until: string): Occurrence[] {
  const since = addDays(today, -INCOME_LOOKBACK_DAYS);
  const groups = new Map<string, Transaction[]>();
  for (const t of txns) {
    if (t.pending || t.amount >= 0 || t.category_primary !== 'INCOME' || t.date < since) continue;
    const key = merchantKey(t);
    const list = groups.get(key);
    if (list) list.push(t);
    else groups.set(key, [t]);
  }

  const out: Occurrence[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    const intervals = list.slice(1).map((t, i) => daysBetween(list[i].date, t.date));
    const interval = Math.round(median(intervals));
    if (interval < 5 || interval > 35) continue;

    const last = list[list.length - 1];
    // Stopped? (No deposit for more than one and a half cycles.)
    if (daysBetween(last.date, today) > interval * 1.5) continue;

    const amount = median(list.slice(-3).map((t) => -t.amount));
    let d = addDays(last.date, interval);
    while (d < today) d = addDays(d, interval);
    for (; d <= until; d = addDays(d, interval)) {
      out.push({ name: last.merchant_name ?? last.name, date: d, amount });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function sum(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
