import { daysBetween, plural } from '../lib/dates';
import { formatLKR, type Cents } from '../lib/money';
import type { Rates } from './types';

const WEEK = 7;
const MONTH = 30;

export interface Quote {
  days: number;
  total: Cents;
  lines: { label: string; amount: Cents }[];
}

/** Chargeable days: each 24 hours is one day, and a same-day return is one day. */
export const rentalDays = (startDate: string, endDate: string) => Math.max(1, daysBetween(startDate, endDate));

/**
 * Prices whole months (30 days), then weeks, then days. Leftover days never cost more than the
 * next longer period, so 27 days is charged as one month when that is cheaper.
 */
export function quote(rates: Rates, startDate: string, endDate: string): Quote {
  const days = rentalDays(startDate, endDate);
  let months = Math.floor(days / MONTH);
  let weeks = Math.floor((days % MONTH) / WEEK);
  let single = (days % MONTH) % WEEK;

  if (single * rates.daily > rates.weekly) [weeks, single] = [weeks + 1, 0];
  if (weeks * rates.weekly + single * rates.daily > rates.monthly) [months, weeks, single] = [months + 1, 0, 0];

  const lines = (
    [
      [months, 'month', rates.monthly],
      [weeks, 'week', rates.weekly],
      [single, 'day', rates.daily],
    ] as const
  )
    .filter(([count]) => count > 0)
    .map(([count, noun, rate]) => ({ label: `${plural(count, noun)} × ${formatLKR(rate)}`, amount: count * rate }));

  return { days, lines, total: lines.reduce((sum, line) => sum + line.amount, 0) };
}

/** Whole days late after the grace period. Any part of a day counts as a day. */
export function lateDays(
  due: { date: string; time: string },
  actual: { date: string; time: string },
  graceHours: number,
): number {
  const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const late = daysBetween(due.date, actual.date) * 1440 + minutes(actual.time) - minutes(due.time);
  return late <= graceHours * 60 ? 0 : Math.ceil(late / 1440);
}
