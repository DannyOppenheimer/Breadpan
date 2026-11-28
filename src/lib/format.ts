const currencyFormatters = new Map<string, Intl.NumberFormat>();

export function formatMoney(amount: number, currency = 'USD'): string {
  let fmt = currencyFormatters.get(currency);
  if (!fmt) {
    fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency });
    currencyFormatters.set(currency, fmt);
  }
  return fmt.format(amount);
}

/** Formats a YYYY-MM-DD date without timezone shifting it a day. */
export function formatDate(date: string, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' }) {
  return new Date(`${date}T12:00:00`).toLocaleDateString('en-US', opts);
}

/** "FOOD_AND_DRINK" -> "Food and drink" */
export function formatCategory(category: string | null): string {
  if (!category) return 'Uncategorized';
  const words = category.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

// Calendar dates are YYYY-MM-DD strings in the user's local time zone. Math
// on them goes through UTC so daylight saving never shifts a day.

const DAY_MS = 86_400_000;

/** A local Date as YYYY-MM-DD. */
export function toISODate(d: Date): string {
  return d.toLocaleDateString('en-CA');
}

export function today(): string {
  return toISODate(new Date());
}

function parseUTC(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number): string {
  const d = parseUTC(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function addMonths(date: string, months: number): string {
  const d = parseUTC(date);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `a` to `b` (negative if `b` is earlier). */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseUTC(b).getTime() - parseUTC(a).getTime()) / DAY_MS);
}

/** Monday of the week containing `date`. */
export function startOfWeek(date: string): string {
  const weekday = parseUTC(date).getUTCDay(); // 0 = Sunday
  return addDays(date, -((weekday + 6) % 7));
}

export function startOfMonth(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

export function endOfMonth(date: string): string {
  return addDays(addMonths(startOfMonth(date), 1), -1);
}

/** A YYYY-MM-DD string as a local Date (noon, so it's the same day everywhere). */
export function fromISODate(date: string): Date {
  return new Date(`${date}T12:00:00`);
}

/** Converts a recurring charge to its approximate monthly cost. */
export const MONTHLY_FACTOR: Record<string, number> = {
  weekly: 52 / 12,
  biweekly: 26 / 12,
  monthly: 1,
  quarterly: 1 / 3,
  yearly: 1 / 12,
};
