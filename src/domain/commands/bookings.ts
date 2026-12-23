import { addDays, daysBetween, formatDate, formatFullDate, isDate, isTime, maxDate } from '../../lib/dates';
import { formatLKR, type Cents } from '../../lib/money';
import { bookingMoney, cr, dr, RuleError, type Tx } from '../ledger';
import { lateDays, rentalDays } from '../pricing';
import { missingIdPhotos } from './customers';
import { insuranceProblem } from './fleet';
import type { BikeReturn, Booking, Entry, Handover, State } from '../types';

export interface PaymentInfo {
  accountId: string;
  method: string;
  reference: string;
  notes: string;
  date: string;
}

const tagsOf = (b: Booking) => ({ bookingId: b.id, customerId: b.customerId, bikeId: b.bikeId });

const details = (b: Booking, pay: PaymentInfo) => ({
  ...tagsOf(b),
  date: pay.date,
  method: pay.method,
  reference: pay.reference.trim(),
  notes: pay.notes.trim(),
});

/** Where payments sit until earned: an advance before handover, unearned revenue after it. */
const aheadAccount = (b: Booking) => (b.status === 'booked' || b.status === 'cancelled' ? 'advances' : 'unearned');

const isOpen = (b: Booking) => b.status === 'booked' || b.status === 'active';

/**
 * Finds a booking that clashes with the dates. Ranges may share an edge, so a bike returned on
 * the 5th can go out again on the 5th. An overdue bike also blocks today.
 */
export function findClash(
  bookings: Booking[],
  bikeId: string,
  startDate: string,
  endDate: string,
  today: string,
  ignoreId?: string,
): Booking | undefined {
  const end = maxDate(endDate, addDays(startDate, 1));
  return bookings.find((b) => {
    if (b.id === ignoreId || b.bikeId !== bikeId || !isOpen(b)) return false;
    const agreedEnd = maxDate(b.endDate, addDays(b.startDate, 1));
    const bookedEnd = b.status === 'active' && agreedEnd <= today ? addDays(today, 1) : agreedEnd;
    return startDate < bookedEnd && b.startDate < end;
  });
}

function requireFree(tx: Tx, bikeId: string, startDate: string, endDate: string, ignoreId?: string) {
  const clash = findClash(tx.all('bookings'), bikeId, startDate, endDate, tx.today, ignoreId);
  if (clash) {
    throw new RuleError(
      `This bike is already booked from ${formatDate(clash.startDate)} to ${formatDate(clash.endDate)} (${clash.no}).`,
    );
  }
}

type Terms = Pick<Booking, 'startDate' | 'endDate' | 'time' | 'gross' | 'discount'>;

function checkTerms(input: Terms) {
  if (!isDate(input.startDate) || !isDate(input.endDate) || !isTime(input.time)) {
    throw new RuleError('Enter valid dates and a time such as 09:30.');
  }
  if (input.endDate < input.startDate) throw new RuleError('The return date is before the start date.');
  if (input.gross <= 0) throw new RuleError('Enter a rental price above zero.');
  if (input.discount < 0 || input.discount > input.gross) throw new RuleError('The discount is more than the price.');
}

export interface BookingInput extends Terms {
  customerId: string;
  bikeId: string;
  depositAgreed: Cents;
  notes: string;
  /** Rental money and deposit received with the booking. */
  advance: Cents;
  depositNow: Cents;
  payment: PaymentInfo;
}

function requireInsurance(tx: Tx, bikeId: string, start: string, end: string) {
  const problem = insuranceProblem(tx.all('attachments'), tx.get('bikes', bikeId), start, end);
  if (problem) throw new RuleError(problem.message);
}

export function createBooking(tx: Tx, input: BookingInput): Booking {
  const customer = tx.get('customers', input.customerId);
  const bike = tx.get('bikes', input.bikeId);
  checkTerms(input);
  if (customer.erased) throw new RuleError('This customer’s details were erased.');
  const missing = missingIdPhotos(tx.all('attachments'), customer.id);
  if (missing.length > 0)
    throw new RuleError(`Add ${customer.name}’s ID photos before booking. Missing: ${missing.join(', ')}.`);
  if (bike.state !== 'active') throw new RuleError(`${bike.registration} is not available for rent.`);
  requireInsurance(tx, bike.id, input.startDate, input.endDate);
  requireFree(tx, bike.id, input.startDate, input.endDate);

  const booking = tx.create('bookings', 'BK', {
    customerId: customer.id,
    bikeId: bike.id,
    bookingDate: tx.today,
    startDate: input.startDate,
    endDate: input.endDate,
    time: input.time,
    gross: input.gross,
    discount: input.discount,
    depositAgreed: Math.max(input.depositAgreed, input.depositNow),
    notes: input.notes.trim(),
    status: 'booked',
    handover: null,
    returned: null,
    cancelReason: '',
    earnedDays: 0,
    earnedGross: 0,
    earnedDiscount: 0,
  });
  tx.audit('Created booking', `${booking.no} ${formatLKR(booking.gross - booking.discount)}`);
  if (input.advance > 0) recordPayment(tx, booking.id, input.advance, input.payment);
  if (input.depositNow > 0) receiveDeposit(tx, booking.id, input.depositNow, input.payment);
  return booking;
}

/** Changes dates or price on an open booking, including extending a rental that is under way. */
export function changeBooking(tx: Tx, id: string, input: Terms & { notes: string }) {
  const booking = tx.get('bookings', id);
  if (!isOpen(booking)) throw new RuleError('This booking is closed.');
  checkTerms(input);
  if (booking.status === 'active' && input.startDate !== booking.startDate) {
    throw new RuleError('The start date cannot change after handover.');
  }
  if (input.endDate > booking.endDate) requireInsurance(tx, booking.bikeId, input.startDate, input.endDate);
  requireFree(tx, booking.bikeId, input.startDate, input.endDate, id);
  tx.put('bookings', { ...booking, ...input, notes: input.notes.trim() });
  tx.audit(
    'Changed booking',
    `${booking.no} ${input.startDate} to ${input.endDate}, ${formatLKR(input.gross - input.discount)}`,
  );
}

export function recordPayment(tx: Tx, bookingId: string, amount: Cents, pay: PaymentInfo): Entry {
  const booking = tx.get('bookings', bookingId);
  const { due } = bookingMoney(booking, tx.ledger);
  if (amount <= 0) throw new RuleError('Enter an amount above zero.');
  if (booking.status === 'cancelled') throw new RuleError('This booking was cancelled.');
  if (amount > due) throw new RuleError(`This is more than the ${formatLKR(Math.max(0, due))} due.`);
  const tags = tagsOf(booking);
  const entry = tx.post({
    ...details(booking, pay),
    kind: 'payment',
    memo: `${amount === due ? 'Full' : 'Part'} payment for ${booking.no}`,
    amount,
    lines: [dr(tx.money(pay.accountId), amount, tags), cr(aheadAccount(booking), amount, tags)],
  })!;
  tx.audit('Received payment', `${entry.no} ${booking.no} ${formatLKR(amount)}`);
  return entry;
}

/** Latest entry of a kind on a booking that still stands, so refunds point to what they refund. */
function latest(tx: Tx, bookingId: string, kind: Entry['kind']): string | undefined {
  const entries = tx.all('entries');
  const reversed = new Set(entries.map((e) => e.reverses));
  return entries
    .filter((e) => e.bookingId === bookingId && e.kind === kind && !reversed.has(e.id))
    .sort((a, b) => b.no.localeCompare(a.no, 'en', { numeric: true }))[0]?.id;
}

export function refundPayment(tx: Tx, bookingId: string, amount: Cents, pay: PaymentInfo): Entry {
  const booking = tx.get('bookings', bookingId);
  const { paid, due } = bookingMoney(booking, tx.ledger);
  const limit = isOpen(booking) ? paid : Math.max(0, -due);
  if (amount <= 0) throw new RuleError('Enter an amount above zero.');
  if (amount > limit) throw new RuleError(`Only ${formatLKR(limit)} can be refunded.`);
  const tags = tagsOf(booking);
  const entry = tx.post({
    ...details(booking, pay),
    kind: 'refund',
    memo: `Refund for ${booking.no}`,
    amount,
    relatedTo: latest(tx, bookingId, 'payment'),
    lines: [dr(aheadAccount(booking), amount, tags), cr(tx.money(pay.accountId), amount, tags)],
  })!;
  tx.audit('Refunded payment', `${entry.no} ${booking.no} ${formatLKR(amount)}`);
  return entry;
}

export function receiveDeposit(tx: Tx, bookingId: string, amount: Cents, pay: PaymentInfo): Entry {
  const booking = tx.get('bookings', bookingId);
  if (amount <= 0) throw new RuleError('Enter an amount above zero.');
  if (!isOpen(booking)) throw new RuleError('This booking is closed.');
  const tags = tagsOf(booking);
  const entry = tx.post({
    ...details(booking, pay),
    kind: 'deposit_in',
    memo: `Security deposit for ${booking.no}`,
    amount,
    lines: [dr(tx.money(pay.accountId), amount, tags), cr('deposits', amount, tags)],
  })!;
  tx.audit('Received deposit', `${entry.no} ${booking.no} ${formatLKR(amount)}`);
  return entry;
}

export function refundDeposit(tx: Tx, bookingId: string, amount: Cents, pay: PaymentInfo): Entry {
  const booking = tx.get('bookings', bookingId);
  const { depositHeld } = bookingMoney(booking, tx.ledger);
  if (amount <= 0) throw new RuleError('Enter an amount above zero.');
  if (amount > depositHeld) throw new RuleError(`Only ${formatLKR(depositHeld)} of deposit is held.`);
  const tags = tagsOf(booking);
  const entry = tx.post({
    ...details(booking, pay),
    kind: 'deposit_refund',
    memo: `Deposit refund for ${booking.no}`,
    amount,
    relatedTo: latest(tx, bookingId, 'deposit_in'),
    lines: [dr('deposits', amount, tags), cr(tx.money(pay.accountId), amount, tags)],
  })!;
  tx.audit('Refunded deposit', `${entry.no} ${booking.no} ${formatLKR(amount)}`);
  return entry;
}

/** Cancels before handover. Any advance the owner keeps becomes other income. */
export function cancelBooking(tx: Tx, id: string, reason: string, keep: Cents) {
  const booking = tx.get('bookings', id);
  if (booking.status !== 'booked')
    throw new RuleError('Only a booking that has not been handed over can be cancelled.');
  if (!reason.trim()) throw new RuleError('Enter a reason.');
  const { paid } = bookingMoney(booking, tx.ledger);
  if (keep < 0 || keep > paid) throw new RuleError(`You can keep up to ${formatLKR(paid)}.`);
  tx.put('bookings', { ...booking, status: 'cancelled', cancelReason: reason.trim() });
  if (keep > 0) {
    const tags = tagsOf(booking);
    tx.post({
      ...tags,
      date: tx.today,
      kind: 'cancellation',
      memo: `Advance kept on cancelled ${booking.no}`,
      amount: keep,
      lines: [dr('advances', keep, tags), cr('other_income', keep, tags)],
    });
  }
  tx.audit('Cancelled booking', `${booking.no}, kept ${formatLKR(keep)}`);
}

export function handOver(tx: Tx, id: string, input: Handover) {
  const booking = tx.get('bookings', id);
  const bike = tx.get('bikes', booking.bikeId);
  if (booking.status !== 'booked') throw new RuleError('This booking was already handed over.');
  if (bike.state !== 'active') throw new RuleError(`${bike.registration} is not ready to rent.`);
  requireInsurance(tx, bike.id, input.date, booking.endDate);
  if (tx.all('bookings').some((b) => b.bikeId === bike.id && b.status === 'active')) {
    throw new RuleError('This bike is still out with another customer.');
  }
  if (!isDate(input.date) || !isTime(input.time)) throw new RuleError('Enter a valid date and a time such as 09:30.');
  if (input.date > tx.today) throw new RuleError('The handover date cannot be in the future.');
  if (input.date >= maxDate(booking.endDate, addDays(booking.startDate, 1))) {
    throw new RuleError('The agreed return date has passed. Change the booking dates first.');
  }
  if (!Number.isFinite(input.mileage) || input.mileage < bike.mileage) {
    throw new RuleError(`Mileage cannot be below the last reading (${bike.mileage} km).`);
  }
  if (!input.customerSignature.path || !input.ownerSignature.path) throw new RuleError('Both signatures are needed.');

  tx.put('bookings', { ...booking, status: 'active', handover: input });
  tx.put('bikes', { ...bike, mileage: input.mileage });
  tx.post({
    ...tagsOf(booking),
    date: tx.openDate(input.date),
    kind: 'handover',
    memo: `${booking.no} handed over`,
    amount: bookingMoney(booking, tx.ledger).paid,
    lines: [],
    settle: [id],
  });
  tx.audit('Handed over bike', `${booking.no} ${bike.no}`);
}

/** Rental earned after a number of days, spread evenly with no rounding loss over the whole rental. */
function earnedAfter(booking: Booking, days: number): { gross: Cents; discount: Cents } {
  const share = Math.min(1, days / rentalDays(booking.startDate, booking.endDate));
  return { gross: Math.round(booking.gross * share), discount: Math.round(booking.discount * share) };
}

function earningLines(booking: Booking, gross: Cents, discount: Cents) {
  const tags = tagsOf(booking);
  return [dr('receivable', gross - discount, tags), dr('discounts', discount, tags), cr('rental', gross, tags)];
}

/** Records rental income for each day that has started, as one entry per day across all bikes. */
export function earnDailyIncome(tx: Tx) {
  if (tx.settings.revenuePolicy !== 'daily') return;
  const byDate = new Map<string, { booking: Booking; gross: Cents; discount: Cents }[]>();

  for (const booking of tx.all('bookings')) {
    if (booking.status !== 'active' || !booking.handover) continue;
    const total = rentalDays(booking.startDate, booking.endDate);
    const reached = Math.max(0, Math.min(total, daysBetween(booking.startDate, tx.today) + 1));
    let { earnedGross, earnedDiscount } = booking;
    // After a price or date change, the first pass also corrects what was already recorded.
    for (let day = Math.max(1, Math.min(booking.earnedDays + 1, reached)); day <= reached; day += 1) {
      const target = earnedAfter(booking, day);
      const gross = target.gross - earnedGross;
      const discount = target.discount - earnedDiscount;
      if (gross === 0 && discount === 0) continue;
      const date = tx.openDate(maxDate(addDays(booking.startDate, day - 1), booking.handover.date));
      byDate.set(date, [...(byDate.get(date) ?? []), { booking, gross, discount }]);
      earnedGross = target.gross;
      earnedDiscount = target.discount;
    }
    if (
      reached !== booking.earnedDays ||
      earnedGross !== booking.earnedGross ||
      earnedDiscount !== booking.earnedDiscount
    ) {
      tx.put('bookings', { ...booking, earnedDays: reached, earnedGross, earnedDiscount });
    }
  }

  for (const [date, items] of [...byDate].sort(([a], [b]) => a.localeCompare(b))) {
    tx.post({
      date,
      kind: 'revenue',
      memo: `Rental income earned, ${formatFullDate(date)}`,
      amount: items.reduce((sum, i) => sum + i.gross - i.discount, 0),
      lines: items.flatMap((i) => earningLines(i.booking, i.gross, i.discount)),
    });
  }
}

/** How late a return is and the charge to suggest. The owner can change the charge. */
export function suggestLateCharge(state: State, booking: Booking, date: string, time: string) {
  const { lateGraceHours, lateFeePerDay } = state.settings.main;
  const days = lateDays({ date: booking.endDate, time: booking.time }, { date, time }, lateGraceHours);
  return { days, charge: days * (lateFeePerDay || state.bikes[booking.bikeId].rates.daily) };
}

export interface ReturnInput extends Omit<BikeReturn, 'lateDays'> {
  needsMaintenance: boolean;
  /** Money handed back now. Zero leaves it held for later. */
  refundDeposit: Cents;
  refundOverpaid: Cents;
  payment: PaymentInfo;
}

/** Finishes a rental: earns the rest of the price, adds charges, uses the deposit and frees the bike. */
export function returnBike(tx: Tx, id: string, input: ReturnInput) {
  const booking = tx.get('bookings', id);
  const bike = tx.get('bikes', booking.bikeId);
  if (booking.status !== 'active' || !booking.handover) throw new RuleError('This bike is not out on this booking.');
  if (!isDate(input.date) || !isTime(input.time)) throw new RuleError('Enter a valid date and a time such as 09:30.');
  if (input.date < booking.handover.date) throw new RuleError('The return is before the handover.');
  if (!Number.isFinite(input.mileage) || input.mileage < booking.handover.mileage) {
    throw new RuleError(`Mileage cannot be below the handover reading (${booking.handover.mileage} km).`);
  }
  if (input.damageCharge > 0 && !input.newDamage.trim()) throw new RuleError('Describe the damage being charged for.');
  if (input.extraDiscount > booking.gross - booking.discount) {
    throw new RuleError('The extra discount is more than the rental price.');
  }

  const { gross } = booking;
  const discount = booking.discount + input.extraDiscount;
  const charges = input.lateCharge + input.damageCharge + input.otherCharge;
  const total = gross - discount + charges;
  const before = bookingMoney(booking, tx.ledger);
  const usable = Math.min(before.depositHeld, Math.max(0, total - before.paid));
  if (input.depositUsed < 0 || input.depositUsed > usable) {
    throw new RuleError(`Up to ${formatLKR(usable)} of the deposit can be used.`);
  }

  tx.put('bookings', {
    ...booking,
    status: 'completed',
    discount,
    earnedDays: rentalDays(booking.startDate, booking.endDate),
    earnedGross: gross,
    earnedDiscount: discount,
    returned: {
      date: input.date,
      time: input.time,
      mileage: input.mileage,
      fuel: input.fuel,
      condition: input.condition.trim(),
      newDamage: input.newDamage.trim(),
      lateDays: lateDays({ date: booking.endDate, time: booking.time }, input, tx.settings.lateGraceHours),
      lateCharge: input.lateCharge,
      damageCharge: input.damageCharge,
      otherCharge: input.otherCharge,
      extraDiscount: input.extraDiscount,
      depositUsed: input.depositUsed,
    },
  });
  const tags = tagsOf(booking);
  tx.post({
    ...tags,
    date: tx.openDate(input.date),
    kind: 'return',
    memo: `${booking.no} returned${input.depositUsed ? `, ${formatLKR(input.depositUsed)} of deposit used` : ''}`,
    notes: input.newDamage.trim(),
    amount: total,
    lines: [
      ...earningLines(booking, gross - booking.earnedGross, discount - booking.earnedDiscount),
      dr('receivable', charges, tags),
      cr('late', input.lateCharge, tags),
      cr('damage', input.damageCharge, tags),
      cr('other_income', input.otherCharge, tags),
      dr('deposits', input.depositUsed, tags),
      cr('receivable', input.depositUsed, tags),
    ],
    settle: [id],
  });
  tx.put('bikes', { ...bike, mileage: input.mileage, state: input.needsMaintenance ? 'maintenance' : 'active' });
  tx.audit('Returned bike', `${booking.no} ${bike.no}, charges ${formatLKR(charges)}`);
  if (input.refundDeposit > 0) refundDeposit(tx, id, input.refundDeposit, input.payment);
  if (input.refundOverpaid > 0) refundPayment(tx, id, input.refundOverpaid, input.payment);
}

/** Gives up on an unpaid balance and records it as a bad debt expense. */
export function writeOff(tx: Tx, id: string, reason: string) {
  const booking = tx.get('bookings', id);
  const { due } = bookingMoney(booking, tx.ledger);
  if (booking.status !== 'completed' || due <= 0) throw new RuleError('There is no unpaid balance to write off.');
  if (!reason.trim()) throw new RuleError('Enter a reason.');
  const tags = tagsOf(booking);
  const entry = tx.post({
    ...tags,
    date: tx.today,
    kind: 'write_off',
    memo: `Unpaid balance written off, ${booking.no}`,
    notes: reason.trim(),
    amount: due,
    lines: [dr('overheads', due, tags), cr('receivable', due, tags)],
  })!;
  tx.audit('Wrote off balance', `${entry.no} ${booking.no} ${formatLKR(due)}`);
}
