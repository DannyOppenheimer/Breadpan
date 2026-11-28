// Detects subscriptions and bills from raw transaction history.
//
// Approach: group outflows by a normalized merchant key, then look for a
// consistent interval between charges and a consistent amount. This is a
// heuristic starting point; tune the thresholds against real data.

export type TxnForDetection = {
  account_id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  name: string;
  merchant_name: string | null;
  logo_url: string | null;
  category_primary: string | null;
  pending: boolean;
};

export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';

export type DetectedCharge = {
  merchant_key: string;
  /** Account the most recent charge came from. */
  account_id: string;
  display_name: string;
  logo_url: string | null;
  category_primary: string | null;
  average_amount: number;
  last_amount: number;
  frequency: Frequency;
  last_date: string;
  next_expected_date: string;
  occurrences: number;
  is_active: boolean;
};

const BANDS: { frequency: Frequency; min: number; max: number; minOccurrences: number }[] = [
  { frequency: 'weekly', min: 6, max: 8, minOccurrences: 4 },
  { frequency: 'biweekly', min: 13, max: 16, minOccurrences: 3 },
  { frequency: 'monthly', min: 26, max: 35, minOccurrences: 3 },
  { frequency: 'quarterly', min: 84, max: 98, minOccurrences: 2 },
  { frequency: 'yearly', min: 350, max: 380, minOccurrences: 2 },
];

const EXCLUDED_CATEGORIES = new Set(['TRANSFER_IN', 'TRANSFER_OUT', 'INCOME', 'BANK_FEES']);

/** Share of intervals that must fall inside the frequency band. */
const INTERVAL_AGREEMENT = 0.75;
/** Max coefficient of variation for amounts (utilities vary, subscriptions don't). */
const MAX_AMOUNT_VARIATION = 0.3;
/** Only look at the most recent charges so price changes don't break detection. */
const WINDOW = 8;

const DAY_MS = 86_400_000;

export function merchantKey(t: Pick<TxnForDetection, 'merchant_name' | 'name'>): string {
  return (t.merchant_name ?? t.name)
    .toLowerCase()
    .replace(/[0-9#*]+/g, ' ')
    .replace(/[^a-z& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function detectRecurring(txns: TxnForDetection[], today = new Date()): DetectedCharge[] {
  const groups = new Map<string, TxnForDetection[]>();
  for (const t of txns) {
    if (t.pending || t.amount <= 0) continue;
    if (t.category_primary && EXCLUDED_CATEGORIES.has(t.category_primary)) continue;
    const key = merchantKey(t);
    if (!key) continue;
    const list = groups.get(key);
    if (list) list.push(t);
    else groups.set(key, [t]);
  }

  const results: DetectedCharge[] = [];
  for (const [key, all] of groups) {
    const list = all.sort((a, b) => a.date.localeCompare(b.date)).slice(-WINDOW);
    if (list.length < 2) continue;

    const intervals: number[] = [];
    for (let i = 1; i < list.length; i++) {
      intervals.push((Date.parse(list[i].date) - Date.parse(list[i - 1].date)) / DAY_MS);
    }
    const typical = median(intervals);
    const band = BANDS.find((b) => typical >= b.min && typical <= b.max);
    if (!band || list.length < band.minOccurrences) continue;

    const inBand = intervals.filter((d) => d >= band.min && d <= band.max).length;
    if (inBand / intervals.length < INTERVAL_AGREEMENT) continue;

    const amounts = list.map((t) => t.amount);
    const mean = amounts.reduce((s, a) => s + a, 0) / amounts.length;
    const stdDev = Math.sqrt(amounts.reduce((s, a) => s + (a - mean) ** 2, 0) / amounts.length);
    if (stdDev / mean > MAX_AMOUNT_VARIATION) continue;

    const last = list[list.length - 1];
    const next = nextDate(last.date, band.frequency);
    // Treat it as cancelled once it is overdue by more than half a cycle.
    const graceMs = ((band.min + band.max) / 4) * DAY_MS;

    results.push({
      merchant_key: key,
      account_id: last.account_id,
      display_name: last.merchant_name ?? last.name,
      logo_url: last.logo_url,
      category_primary: last.category_primary,
      average_amount: round2(mean),
      last_amount: last.amount,
      frequency: band.frequency,
      last_date: last.date,
      next_expected_date: next,
      occurrences: all.length,
      is_active: today.getTime() <= Date.parse(next) + graceMs,
    });
  }
  return results;
}

function nextDate(date: string, frequency: Frequency): string {
  const d = new Date(`${date}T00:00:00Z`);
  switch (frequency) {
    case 'weekly':
      d.setUTCDate(d.getUTCDate() + 7);
      break;
    case 'biweekly':
      d.setUTCDate(d.getUTCDate() + 14);
      break;
    case 'monthly':
      d.setUTCMonth(d.getUTCMonth() + 1);
      break;
    case 'quarterly':
      d.setUTCMonth(d.getUTCMonth() + 3);
      break;
    case 'yearly':
      d.setUTCFullYear(d.getUTCFullYear() + 1);
      break;
  }
  return d.toISOString().slice(0, 10);
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
