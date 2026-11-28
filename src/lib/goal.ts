// Turns a savings goal ("have at least $X across these accounts by this
// date") into spending allowances for this week and this month.
//
// The goal's balance is the cash in its accounts minus what's owed on any of
// its credit cards. Money moving to an account outside the goal (savings,
// a loan, an investment account) counts as leaving.
//
// From the transaction history on the goal's accounts we:
//   1. drop transfers between two of the goal's accounts (paying off one of
//      its cards from its checking account), since they don't change the total,
//   2. find what repeats on a schedule in both directions: paychecks and
//      other regular deposits coming in, bills, subscriptions, rent and loan
//      payments going out,
//   3. treat everything else going out as everyday spending.
//
//   available = balance now + recurring money in before the date
//             - recurring money out before the date
//             - target
//
// is what can go on everyday spending between today and the goal date. It is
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
  formatDate,
  formatMoney,
  startOfMonth,
  startOfWeek,
} from '@/lib/format';

const LIABILITY_TYPES = new Set(['credit', 'loan']);
/** Accounts an older goal without its own list covers: cash and cards. */
const SPENDABLE_TYPES = new Set(['depository', 'credit']);
/** Categories that mark one side of a move between accounts. */
const TRANSFER_CATEGORIES = new Set(['TRANSFER_IN', 'TRANSFER_OUT', 'LOAN_PAYMENTS']);
/** One-off money coming in that isn't a refund, so it isn't negative spending. */
const NOT_REFUNDS = new Set(['INCOME', 'TRANSFER_IN']);
/** Both halves of a transfer between your accounts post within this many days. */
const TRANSFER_MATCH_DAYS = 5;

type Frequency = RecurringCharge['frequency'];

const BANDS: { frequency: Frequency; min: number; max: number; minOccurrences: number }[] = [
  { frequency: 'weekly', min: 6, max: 8, minOccurrences: 4 },
  { frequency: 'biweekly', min: 13, max: 17, minOccurrences: 3 },
  { frequency: 'monthly', min: 26, max: 35, minOccurrences: 3 },
  { frequency: 'quarterly', min: 84, max: 98, minOccurrences: 2 },
];
/** Share of gaps between charges that must fit the frequency. */
const INTERVAL_AGREEMENT = 0.7;
/** How much amounts may vary (spread / mean). Paychecks and utilities vary more than subscriptions. */
const MAX_VARIATION = { in: 0.4, out: 0.35 };
/** Only the latest occurrences, so a raise or price change doesn't break detection. */
const WINDOW = 8;

const FREQUENCY_STEP: Record<Frequency, (date: string) => string> = {
  weekly: (d) => addDays(d, 7),
  biweekly: (d) => addDays(d, 14),
  monthly: (d) => addMonths(d, 1),
  quarterly: (d) => addMonths(d, 3),
  yearly: (d) => addMonths(d, 12),
};

export type Occurrence = { name: string; date: string; amount: number };

/** Something that repeats on a schedule: money in (`in`) or out (`out`). */
export type RecurringFlow = {
  key: string;
  name: string;
  direction: 'in' | 'out';
  frequency: Frequency;
  /** Typical amount, always positive. */
  amount: number;
  next: string;
};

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
  daysLeft: number;
  /** Cash minus card balances, across the goal's accounts. */
  balance: number;
  income: Occurrence[];
  incomeTotal: number;
  bills: Occurrence[];
  billsTotal: number;
  target: number;
  /** What can go on everyday spending from today until the goal date. */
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

/** The accounts a goal covers. */
export function goalAccounts(goal: Pick<Goal, 'account_ids'>, accounts: Account[]): Account[] {
  return goal.account_ids
    ? accounts.filter((a) => goal.account_ids!.includes(a.id))
    : accounts.filter((a) => SPENDABLE_TYPES.has(a.type));
}

/**
 * Where a goal's money is: "Checking", "Checking and Savings", "Checking,
 * Savings and 2 more". Credit cards are left out, since money isn't kept "in"
 * a card (what's owed on them still counts against the goal). A goal on cards
 * alone reads "your credit cards".
 */
export function describeAccounts(accounts: Pick<Account, 'name' | 'type'>[]): string {
  const names = accounts.filter((a) => a.type !== 'credit').map((a) => a.name);
  if (names.length === 0) {
    return accounts.length === 1 ? 'your credit card' : accounts.length > 1 ? 'your credit cards' : 'no accounts';
  }
  if (names.length === 1) return names[0];
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

/** "the end of the week", "the end of the month", or "December 24th" (with the year if it isn't this one). */
export function describeDate(date: string, today: string): string {
  if (date === addDays(startOfWeek(today), 6)) return 'the end of the week';
  if (date === endOfMonth(today)) return 'the end of the month';
  const day = Number(date.slice(8, 10));
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][day % 10] ?? 'th';
  const month = formatDate(date, { month: 'long' });
  return `${month} ${day}${suffix}${date.slice(0, 4) === today.slice(0, 4) ? '' : `, ${date.slice(0, 4)}`}`;
}

/** "$300" for whole dollars, "$300.50" otherwise. */
export function formatGoalAmount(amount: number): string {
  return formatMoney(amount).replace(/\.00$/, '');
}

/** "Have at least $300 in Checking by the end of the month" */
export function describeGoal(goal: Goal, accounts: Account[], today: string): string {
  return `Have at least ${formatGoalAmount(goal.target_amount)} in ${describeAccounts(goalAccounts(goal, accounts))} by ${describeDate(goal.target_date, today)}`;
}

/**
 * Returns null once the goal date has passed.
 * `today` is a parameter so the math is testable.
 *
 * `recurring` is the backend's list of detected charges. It sees further back
 * than the app's history, so it fills in bills the app can't spot on its own
 * (quarterly and yearly ones).
 */
export function planGoal(
  goal: Pick<Goal, 'target_amount' | 'target_date' | 'account_ids'>,
  accounts: Account[],
  transactions: Transaction[],
  recurring: RecurringCharge[],
  today: string,
): GoalPlan | null {
  const daysLeft = daysBetween(today, goal.target_date) + 1; // today counts
  if (daysLeft <= 0) return null;

  const scope = goalAccounts(goal, accounts);
  const inScope = new Set(scope.map((a) => a.id));
  const balance = sum(scope.map(accountValue));
  const external = externalFlows(scope, transactions);

  const flows = detectFlows(external, today);
  const known = new Set(flows.map((f) => `${f.direction}:${f.key}`));
  for (const r of recurring) {
    if (!r.is_active || !r.account_id || !inScope.has(r.account_id) || known.has(`out:${r.merchant_key}`)) continue;
    flows.push({
      key: r.merchant_key,
      name: r.display_name,
      direction: 'out',
      frequency: r.frequency,
      amount: r.average_amount,
      next: r.next_expected_date,
    });
  }

  // Occurrences still to come before the goal date. One that's a few days
  // late is counted once, today: it hasn't hit the balance yet.
  const income: Occurrence[] = [];
  const bills: Occurrence[] = [];
  for (const f of flows) {
    const list = f.direction === 'in' ? income : bills;
    for (let d = f.next; d <= goal.target_date; d = FREQUENCY_STEP[f.frequency](d)) {
      list.push({ name: f.name, date: d < today ? today : d, amount: f.amount });
    }
  }

  const incomeTotal = sum(income.map((i) => i.amount));
  const billsTotal = sum(bills.map((b) => b.amount));
  const available = balance + incomeTotal - billsTotal - goal.target_amount;

  // Everyday spending: what's left once recurring flows are budgeted above.
  // Refunds net out; one-off deposits (a bonus, a friend paying you back)
  // already show in the balance, so they don't count as negative spending.
  const recurringKeys = new Set(flows.map((f) => f.key));
  const everyday = external.filter(
    (t) => !recurringKeys.has(merchantKey(t)) && !(t.amount < 0 && NOT_REFUNDS.has(t.category_primary ?? '')),
  );

  const allowance = (periodStart: string, periodEnd: string): Allowance => {
    const end = periodEnd < goal.target_date ? periodEnd : goal.target_date;
    const spent = sum(everyday.filter((t) => t.date >= periodStart && t.date <= today).map((t) => t.amount));
    const elapsed = daysBetween(periodStart, today);
    const rate = (available + spent) / (elapsed + daysLeft);
    const budget = rate * (daysBetween(periodStart, end) + 1);
    return { start: periodStart, end, budget, spent, left: budget - spent };
  };

  return {
    today,
    daysLeft,
    balance,
    income: income.sort((a, b) => a.date.localeCompare(b.date)),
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
 * Transactions on `accounts` that move money in or out of them as a whole:
 * everything except transfers between two of them. A transfer to an account
 * outside the list counts as money leaving. A transfer shows up twice,
 * leaving one account and arriving in another for the same amount within a
 * few days, and at least one side is labeled a transfer or payment.
 */
export function externalFlows(accounts: Account[], transactions: Transaction[]): Transaction[] {
  const ids = new Set(accounts.map((a) => a.id));
  const txns = transactions.filter((t) => ids.has(t.account_id));

  const internal = new Set<string>();
  const incoming = txns.filter((t) => t.amount < 0);
  for (const out of txns) {
    if (out.amount <= 0 || internal.has(out.id)) continue;
    const match = incoming.find(
      (inc) =>
        !internal.has(inc.id) &&
        inc.account_id !== out.account_id &&
        Math.abs(out.amount + inc.amount) < 0.01 &&
        Math.abs(daysBetween(out.date, inc.date)) <= TRANSFER_MATCH_DAYS &&
        (TRANSFER_CATEGORIES.has(out.category_primary ?? '') || TRANSFER_CATEGORIES.has(inc.category_primary ?? '')),
    );
    if (match) {
      internal.add(out.id);
      internal.add(match.id);
    }
  }
  return txns.filter((t) => !internal.has(t.id));
}

/**
 * Finds money that moves on a schedule, in either direction: same merchant
 * (or payer), a steady gap between dates, and a steady amount. Streams that
 * have stopped (overdue by more than half a cycle) are left out.
 */
export function detectFlows(txns: Transaction[], today: string): RecurringFlow[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of txns) {
    if (t.pending || t.amount === 0) continue;
    const key = merchantKey(t);
    if (!key) continue;
    const group = `${t.amount < 0 ? 'in' : 'out'}:${key}`;
    const list = groups.get(group);
    if (list) list.push(t);
    else groups.set(group, [t]);
  }

  const flows: RecurringFlow[] = [];
  for (const [group, all] of groups) {
    const direction = group.startsWith('in:') ? 'in' : 'out';
    const list = all.sort((a, b) => a.date.localeCompare(b.date)).slice(-WINDOW);
    if (list.length < 2) continue;

    const intervals = list.slice(1).map((t, i) => daysBetween(list[i].date, t.date));
    const typical = median(intervals);
    const band = BANDS.find((b) => typical >= b.min && typical <= b.max);
    if (!band || list.length < band.minOccurrences) continue;
    const fits = intervals.filter((d) => d >= band.min && d <= band.max).length;
    if (fits / intervals.length < INTERVAL_AGREEMENT) continue;

    const amounts = list.map((t) => Math.abs(t.amount));
    const mean = sum(amounts) / amounts.length;
    const spread = Math.sqrt(sum(amounts.map((a) => (a - mean) ** 2)) / amounts.length);
    if (spread / mean > MAX_VARIATION[direction]) continue;

    const last = list[list.length - 1];
    const next = FREQUENCY_STEP[band.frequency](last.date);
    if (daysBetween(next, today) > (band.min + band.max) / 4) continue;

    flows.push({
      key: group.slice(group.indexOf(':') + 1),
      name: last.merchant_name ?? last.name,
      direction,
      frequency: band.frequency,
      // Recent amounts, so a raise or price change shows up right away.
      amount: median(amounts.slice(-3)),
      next,
    });
  }
  return flows;
}

function sum(xs: number[]): number {
  return xs.reduce((s, x) => s + x, 0);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
