const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_MS = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

/** Builds a YYYY-MM-DD string from local calendar parts (month is 0-based and may overflow). */
export function isoDate(year: number, month: number, day: number): string {
  const d = new Date(year, month, day);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dateOf(d: Date): string {
  return isoDate(d.getFullYear(), d.getMonth(), d.getDate());
}

export const today = () => dateOf(new Date());

export const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const { year, month, day } = parts(text);
  return isoDate(year, month, day) === text;
}

export const isTime = (text: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(text);

/** Months are YYYY-MM. */
export const monthOf = (iso: string) => iso.slice(0, 7);

export function addMonths(month: string, by: number): string {
  const [year, m] = month.split('-').map(Number);
  return isoDate(year, m - 1 + by, 1).slice(0, 7);
}

export const monthStart = (month: string) => `${month}-01`;
export const monthEnd = (month: string) => addDays(monthStart(addMonths(month, 1)), -1);

/** Same day next month, held to the last day of shorter months. */
export function addMonthsToDate(iso: string, by: number, anchorDay = parts(iso).day): string {
  const end = monthEnd(addMonths(monthOf(iso), by));
  return `${end.slice(0, 8)}${pad(Math.min(anchorDay, parts(end).day))}`;
}

export const maxDate = (...dates: string[]) => dates.reduce((a, b) => (a > b ? a : b));

export function parts(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  return { year, month: month - 1, day };
}

export function addDays(iso: string, days: number): string {
  const { year, month, day } = parts(iso);
  return isoDate(year, month, day + days);
}

/** Whole calendar days from a to b, immune to timezone and DST shifts. */
export function daysBetween(a: string, b: string): number {
  const p = parts(a);
  const q = parts(b);
  return Math.round((Date.UTC(q.year, q.month, q.day) - Date.UTC(p.year, p.month, p.day)) / DAY_MS);
}

/** "18 Dec 2026", for documents and anything saved. */
export function formatFullDate(iso: string): string {
  const { year, month, day } = parts(iso);
  return `${day} ${MONTHS[month]} ${year}`;
}

/** "18 Dec" on screen, with the year added when it is not the current one. */
export function formatDate(iso: string): string {
  const { year, month, day } = parts(iso);
  return year === new Date().getFullYear() ? `${day} ${MONTHS[month]}` : formatFullDate(iso);
}

export function formatMonth(year: number, month: number): string {
  return `${MONTHS_LONG[month]} ${year}`;
}

export function formatToday(): string {
  const d = new Date();
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS_LONG[d.getMonth()]}`;
}

export function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export const shortMonth = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1];

export function formatDateTime(iso: string, time: string): string {
  return `${formatFullDate(iso)}, ${time}`;
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}
