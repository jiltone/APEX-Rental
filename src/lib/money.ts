/** Every amount in the app is a whole number of cents, so sums are always exact. */
export type Cents = number;

/** "LKR 2,000" or "LKR 2,000.50". The space is non-breaking so amounts never wrap. */
export function formatLKR(cents: Cents): string {
  return `${cents < 0 ? '-' : ''}LKR\u00A0${formatPlain(Math.abs(cents))}`;
}

/** "2,000" or "2,000.50", for tables that already name the currency. */
export function formatPlain(cents: Cents): string {
  const whole = String(Math.floor(Math.abs(cents) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const rest = Math.abs(cents) % 100;
  return `${cents < 0 ? '-' : ''}${whole}${rest ? `.${String(rest).padStart(2, '0')}` : ''}`;
}

/** Short form for chart axes: 1.2M, 36k, 500. */
export function formatCompact(cents: Cents): string {
  const n = cents / 100;
  const size = Math.abs(n);
  if (size >= 1e6) return `${+(n / 1e6).toFixed(1)}M`;
  if (size >= 1e3) return `${+(n / 1e3).toFixed(1)}k`;
  return String(Math.round(n));
}

const MAX_WHOLE_DIGITS = 10;

/** Keeps typed or pasted text to a valid amount with at most two decimals. */
export function sanitizeAmount(text: string): string {
  const [whole, ...decimals] = text.replace(/[^\d.]/g, '').split('.');
  const clean = whole.replace(/^0+(?=\d)/, '').slice(0, MAX_WHOLE_DIGITS);
  return decimals.length > 0 ? `${clean || '0'}.${decimals.join('').slice(0, 2)}` : clean;
}

export function toCents(text: string): Cents {
  const [whole, decimals = ''] = sanitizeAmount(text).split('.');
  return Number(whole || 0) * 100 + Number(decimals.padEnd(2, '0') || 0);
}

/** Cents back to editable text. Zero becomes empty so placeholders show. */
export function toInput(cents: Cents): string {
  if (cents === 0) return '';
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}
