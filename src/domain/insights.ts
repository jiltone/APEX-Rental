import { addDays, daysBetween, formatDate, maxDate, monthOf, monthStart, plural } from '../lib/dates';
import { formatLKR, type Cents } from '../lib/money';
import { loanOutstanding, nextDueDate } from './commands/money';
import { balances, bookingMoney } from './ledger';
import { profitAndLoss, type Range } from './statements';
import type { Bike, Booking, Customer, EntryKind, ReminderKind, State } from './types';

export type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'accent';

export interface Status {
  label: string;
  tone: Tone;
}

export type BikeStatus = 'available' | 'booked' | 'rented' | 'maintenance' | 'unavailable' | 'sold';

export const BIKE_STATUS: Record<BikeStatus, Status> = {
  available: { label: 'Available', tone: 'success' },
  booked: { label: 'Booked', tone: 'accent' },
  rented: { label: 'Rented', tone: 'warning' },
  maintenance: { label: 'Maintenance', tone: 'danger' },
  unavailable: { label: 'Unavailable', tone: 'neutral' },
  sold: { label: 'Sold', tone: 'neutral' },
};

/** Live status. A bike counts as booked from the day before its next pickup. */
export function bikeStatus(state: State, bike: Bike, today: string): BikeStatus {
  if (bike.state === 'sold') return 'sold';
  const own = Object.values(state.bookings).filter((b) => b.bikeId === bike.id);
  if (own.some((b) => b.status === 'active')) return 'rented';
  if (bike.state !== 'active') return bike.state;
  return own.some((b) => b.status === 'booked' && b.startDate <= addDays(today, 1)) ? 'booked' : 'available';
}

/** Badge text and stripe colour, based on status and how soon the booking needs attention. */
export function bookingStatus(booking: Booking, today: string): Status {
  if (booking.status === 'completed') return { label: 'Completed', tone: 'neutral' };
  if (booking.status === 'cancelled') return { label: 'Cancelled', tone: 'neutral' };
  if (booking.status === 'booked') {
    const until = daysBetween(today, booking.startDate);
    if (until > 0) return { label: until === 1 ? 'Pickup tomorrow' : 'Booked', tone: 'accent' };
    return until === 0 ? { label: 'Pickup today', tone: 'warning' } : { label: 'Pickup missed', tone: 'danger' };
  }
  const left = daysBetween(today, booking.endDate);
  if (left < 0) return { label: `Late ${plural(-left, 'day')}`, tone: 'danger' };
  if (left === 0) return { label: 'Due today', tone: 'warning' };
  return left === 1 ? { label: 'Due tomorrow', tone: 'warning' } : { label: 'Rented', tone: 'success' };
}

export const bikeName = (bike: Bike | undefined) => (bike ? `${bike.brand} ${bike.model}`.trim() : 'Unknown bike');

export function initials(name: Customer['name']): string {
  const words = name.trim().split(/\s+/);
  return (words[0].charAt(0) + (words.length > 1 ? words[words.length - 1].charAt(0) : '')).toUpperCase();
}

export const KIND_LABEL: Record<EntryKind, string> = {
  opening: 'Opening balance',
  payment: 'Rental payment',
  refund: 'Payment refund',
  deposit_in: 'Deposit received',
  deposit_refund: 'Deposit refund',
  revenue: 'Rental income earned',
  handover: 'Handover',
  return: 'Return settlement',
  cancellation: 'Cancellation fee',
  write_off: 'Balance written off',
  other_income: 'Other income',
  expense: 'Expense',
  supplier_payment: 'Supplier payment',
  bike_purchase: 'Bike purchase',
  bike_sale: 'Bike sale',
  depreciation: 'Depreciation',
  loan_in: 'New borrowing',
  loan_payment: 'Loan instalment',
  transfer: 'Transfer',
  capital: 'Owner money in',
  drawings: 'Owner money out',
  tax: 'Tax recorded',
  tax_payment: 'Tax paid',
  manual: 'Journal entry',
  reversal: 'Reversal',
};

/** Days a bike was out within a range, counting each 24 hours from pickup as one day. */
export function daysOut(booking: Booking, range: Range, today: string): number {
  if (!booking.handover) return 0;
  const start = maxDate(booking.handover.date, range.from);
  const finished = booking.returned ? maxDate(booking.returned.date, addDays(booking.handover.date, 1)) : addDays(today, 1);
  const limit = addDays(range.to, 1);
  return Math.max(0, daysBetween(start, finished < limit ? finished : limit));
}

export interface BikePerformance {
  bike: Bike;
  income: Cents;
  expenses: Cents;
  depreciation: Cents;
  profit: Cents;
  days: number;
  rentals: number;
}

/** Income and direct costs for each bike. Loan interest is not split between bikes. */
export function bikePerformance(state: State, range: Range, today: string): BikePerformance[] {
  const rows = new Map<string, BikePerformance>();
  for (const bike of Object.values(state.bikes)) {
    rows.set(bike.id, { bike, income: 0, expenses: 0, depreciation: 0, profit: 0, days: 0, rentals: 0 });
  }
  for (const entry of Object.values(state.entries)) {
    if (entry.date < range.from || entry.date > range.to) continue;
    for (const line of entry.lines) {
      const row = line.bikeId ? rows.get(line.bikeId) : undefined;
      if (!row) continue;
      const net = line.debit - line.credit;
      const type = state.accounts[line.accountId]?.type;
      if (type === 'income') row.income -= net;
      else if (line.accountId === 'depreciation') row.depreciation += net;
      else if (type === 'expense') row.expenses += net;
    }
  }
  for (const booking of Object.values(state.bookings)) {
    const row = rows.get(booking.bikeId);
    const days = daysOut(booking, range, today);
    if (!row || days === 0) continue;
    row.days += days;
    row.rentals += 1;
  }
  return [...rows.values()]
    .map((row) => ({ ...row, profit: row.income - row.expenses - row.depreciation }))
    .filter((row) => row.bike.state !== 'sold' || row.income !== 0 || row.expenses !== 0)
    .sort((a, b) => b.income - a.income);
}

export function dashboard(state: State, today: string) {
  const ledger = balances(state);
  const counts: Record<BikeStatus, number> = { available: 0, booked: 0, rented: 0, maintenance: 0, unavailable: 0, sold: 0 };
  for (const bike of Object.values(state.bikes)) counts[bikeStatus(state, bike, today)] += 1;
  const owed = Object.values(state.bookings)
    .filter((b) => b.status === 'active' || b.status === 'completed')
    .reduce((total, b) => total + Math.max(0, bookingMoney(b, ledger).due), 0);
  return {
    counts,
    fleet: Object.values(state.bikes).length - counts.sold,
    day: profitAndLoss(state, { from: today, to: today }),
    month: profitAndLoss(state, { from: monthStart(monthOf(today)), to: today }),
    owed,
    deposits: -ledger.of('deposits'),
    loans: -ledger.of('loans'),
    finance: -ledger.of('finance'),
    bikesAtCost: ledger.of('vehicles'),
    accumulated: -ledger.of('accumulated'),
    money: Object.values(state.accounts)
      .filter((a) => a.money && a.active)
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((account) => ({ account, balance: ledger.of(account.id) })),
  };
}

export interface Reminder {
  id: string;
  kind: ReminderKind;
  /** When it is due. */
  date: string;
  /** When to start showing it. */
  from: string;
  title: string;
  detail: string;
  link: { screen: 'BikeDetail' | 'BookingDetail' | 'LoanDetail'; id: string };
}

/** Every dated obligation that is switched on, soonest first, including ones not yet in their lead time. */
export function allReminders(state: State): Reminder[] {
  const settings = state.settings.main;
  const ledger = balances(state);
  const entries = Object.values(state.entries);
  const list: Reminder[] = [];
  const add = (kind: ReminderKind, date: string, title: string, detail: string, link: Reminder['link']) => {
    const rule = settings.reminders[kind];
    if (rule.on && date) {
      list.push({ id: `${kind}-${link.id}`, kind, date, from: addDays(date, -rule.leadDays), title, detail, link });
    }
  };

  for (const bike of Object.values(state.bikes)) {
    if (bike.state === 'sold') continue;
    const link = { screen: 'BikeDetail', id: bike.id } as const;
    add('insurance', bike.insuranceExpiry, 'Insurance expires', bike.registration, link);
    add('licence', bike.licenceExpiry, 'Revenue licence expires', bike.registration, link);
    add('service', bike.serviceDueDate, 'Service due', bike.registration, link);
  }
  for (const booking of Object.values(state.bookings)) {
    const link = { screen: 'BookingDetail', id: booking.id } as const;
    const who = `${state.bikes[booking.bikeId]?.registration}, ${state.customers[booking.customerId]?.name}`;
    if (booking.status === 'active') add('return', booking.endDate, 'Bike due back', who, link);
    if (booking.status === 'completed' && booking.returned) {
      const { due } = bookingMoney(booking, ledger);
      if (due > 0) add('payment', booking.returned.date, `${formatLKR(due)} unpaid`, who, link);
    }
  }
  for (const loan of Object.values(state.loans)) {
    if (loan.closed || loanOutstanding(ledger, loan) <= 0) continue;
    add('loan', nextDueDate(loan, entries), 'Instalment due', `${loan.provider}, ${formatLKR(loan.instalment)}`, {
      screen: 'LoanDetail',
      id: loan.id,
    });
  }
  return list.sort((a, b) => a.date.localeCompare(b.date));
}

export const dueReminders = (state: State, today: string) => allReminders(state).filter((r) => r.from <= today);

export function reminderStatus(reminder: Pick<Reminder, 'date'>, today: string): Status {
  const days = daysBetween(today, reminder.date);
  if (days < 0) return { label: `${plural(-days, 'day')} overdue`, tone: 'danger' };
  if (days === 0) return { label: 'Today', tone: 'warning' };
  return { label: `In ${plural(days, 'day')}`, tone: 'accent' };
}

export interface SearchHit {
  id: string;
  screen: 'BikeDetail' | 'BookingDetail' | 'CustomerDetail' | 'EntryDetail' | 'LoanDetail';
  title: string;
  subtitle: string;
}

const MAX_HITS = 50;

/** Finds records by registration, name, NIC, phone, reference number or payment reference. */
export function search(state: State, text: string): SearchHit[] {
  const query = text.trim().toLowerCase();
  if (query.length < 2) return [];
  const squash = (value: string) => value.toLowerCase().replace(/[\s-]/g, '');
  const matches = (...values: (string | undefined)[]) =>
    values.some((v) => v && (v.toLowerCase().includes(query) || squash(v).includes(squash(query))));
  const hits: SearchHit[] = [];

  for (const b of Object.values(state.bikes)) {
    if (matches(b.registration, b.no, b.brand, b.model, b.engineNo, b.chassisNo)) {
      hits.push({ id: b.id, screen: 'BikeDetail', title: b.registration, subtitle: `${b.no}, ${bikeName(b)}` });
    }
  }
  for (const c of Object.values(state.customers)) {
    if (matches(c.name, c.no, c.nic, c.phone, c.licenceNo)) {
      hits.push({ id: c.id, screen: 'CustomerDetail', title: c.name, subtitle: `${c.no}, ${c.phone}` });
    }
  }
  for (const b of Object.values(state.bookings)) {
    const customer = state.customers[b.customerId]?.name;
    const registration = state.bikes[b.bikeId]?.registration;
    if (matches(b.no, customer, registration)) {
      hits.push({
        id: b.id,
        screen: 'BookingDetail',
        title: `${b.no}, ${customer}`,
        subtitle: `${registration}, ${formatDate(b.startDate)} to ${formatDate(b.endDate)}`,
      });
    }
  }
  for (const l of Object.values(state.loans)) {
    if (matches(l.no, l.provider, l.agreementNo)) {
      hits.push({ id: l.id, screen: 'LoanDetail', title: l.provider, subtitle: `${l.no} ${l.agreementNo}`.trim() });
    }
  }
  for (const e of Object.values(state.entries)) {
    if (matches(e.no, e.reference, e.supplier, e.memo)) {
      hits.push({
        id: e.id,
        screen: 'EntryDetail',
        title: `${e.no}, ${formatLKR(e.amount)}`,
        subtitle: `${formatDate(e.date)}, ${e.memo}`,
      });
    }
  }
  return hits.slice(0, MAX_HITS);
}
