import { dateOf, isDate, maxDate, addDays } from '../lib/dates';
import { formatLKR, type Cents } from '../lib/money';
import { BOOKING_INCOME } from './accounts';
import { COLLECTIONS, type Booking, type CollectionName, type Collections, type Entry, type Line, type Settings, type State } from './types';

/** An expected problem whose message is safe to show to the user. */
export class RuleError extends Error {}

type Dimension = 'bookingId' | 'bikeId' | 'loanId';
const DIMENSIONS: Dimension[] = ['bookingId', 'bikeId', 'loanId'];

/** Running account balances, overall and per booking, bike and loan. Debits are positive. */
export class Balances {
  private totals: Map<string, Cents>;

  constructor(source?: Balances) {
    this.totals = new Map(source?.totals);
  }

  add(entry: Pick<Entry, 'lines'>) {
    for (const line of entry.lines) {
      const net = line.debit - line.credit;
      this.bump(line.accountId, net);
      for (const dim of DIMENSIONS) if (line[dim]) this.bump(`${line.accountId}|${line[dim]}`, net);
    }
  }

  private bump(key: string, by: Cents) {
    this.totals.set(key, (this.totals.get(key) ?? 0) + by);
  }

  /** Net debit balance of an account, optionally for one booking, bike or loan. */
  of(accountId: string, recordId?: string): Cents {
    return this.totals.get(recordId ? `${accountId}|${recordId}` : accountId) ?? 0;
  }
}

const cache = new WeakMap<State['entries'], Balances>();

export function balances(state: Pick<State, 'entries'>): Balances {
  let found = cache.get(state.entries);
  if (!found) {
    found = new Balances();
    for (const id in state.entries) found.add(state.entries[id]);
    cache.set(state.entries, found);
  }
  return found;
}

export interface BookingMoney {
  /** Agreed rental plus any charges, after discounts. */
  total: Cents;
  /** Payments less refunds, plus any deposit used for charges. Excludes deposits still held. */
  paid: Cents;
  /** What the customer still owes. Negative means they have overpaid. */
  due: Cents;
  depositHeld: Cents;
  writtenOff: Cents;
}

/** Works out a booking's money position from its ledger lines alone. */
export function bookingMoney(booking: Booking, ledger: Balances): BookingMoney {
  const of = (account: string) => ledger.of(account, booking.id);
  const credit = -(of('advances') + of('unearned') + of('receivable'));
  const billed = -BOOKING_INCOME.reduce((sum, account) => sum + of(account), 0);
  const open = booking.status === 'booked' || booking.status === 'active';
  const total = open ? booking.gross - booking.discount : billed;
  const writtenOff = of('overheads');
  const paid = credit + billed - writtenOff;
  return { total, paid, due: total - paid - writtenOff, depositHeld: 0 - of('deposits'), writtenOff };
}

type Tags = Pick<Line, 'bookingId' | 'customerId' | 'bikeId' | 'loanId'>;

/** Debit line. A negative amount becomes a credit. */
export const dr = (accountId: string, amount: Cents, tags: Tags = {}): Line => ({
  accountId,
  debit: Math.max(0, amount),
  credit: Math.max(0, -amount),
  ...tags,
});
export const cr = (accountId: string, amount: Cents, tags: Tags = {}): Line => dr(accountId, -amount, tags);

export interface Clock {
  now: Date;
  newId: () => string;
}

type Posting = Pick<Entry, 'date' | 'kind' | 'memo' | 'amount'> &
  Partial<Omit<Entry, 'id' | 'no' | 'createdAt' | 'lines' | 'totalDebit' | 'totalCredit'>> & {
    lines: Line[];
    /** Extra bookings to settle even when no line mentions them. */
    settle?: string[];
  };

const clean = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Collects the changes made by one command. Nothing is saved until the whole command succeeds. */
export class Tx {
  readonly changes: { [K in CollectionName]?: Record<string, Collections[K]> } = {};
  readonly counters: Record<string, number>;
  readonly ledger: Balances;
  readonly today: string;
  readonly now: string;
  private draft: State;

  constructor(state: State, readonly clock: Clock) {
    this.draft = { ...state };
    this.counters = { ...state.meta.counters };
    this.ledger = new Balances(balances(state));
    this.today = dateOf(clock.now);
    this.now = clock.now.toISOString();
  }

  get settings(): Settings {
    return this.get('settings', 'main');
  }

  all<K extends CollectionName>(name: K): Collections[K][] {
    return Object.values(this.draft[name]) as Collections[K][];
  }

  get<K extends CollectionName>(name: K, id: string): Collections[K] {
    const doc = this.draft[name][id] as Collections[K] | undefined;
    if (!doc) throw new RuleError('That record could not be found.');
    return doc;
  }

  put<K extends CollectionName>(name: K, doc: Collections[K]): Collections[K] {
    const saved = clean(doc);
    this.draft = { ...this.draft, [name]: { ...this.draft[name], [saved.id]: saved } };
    (this.changes as Record<string, Record<string, unknown>>)[name] = { ...this.changes[name], [saved.id]: saved };
    return saved;
  }

  /** New record with its id, reference number and creation time filled in. */
  create<K extends CollectionName>(
    name: K,
    prefix: string,
    values: Omit<Collections[K], 'id' | 'no' | 'createdAt' | 'rev'>,
  ): Collections[K] {
    const count = (this.counters[prefix] ?? 0) + 1;
    this.counters[prefix] = count;
    const no = `${prefix}-${String(count).padStart(4, '0')}`;
    return this.put(name, { ...values, id: this.clock.newId(), no, createdAt: this.now } as unknown as Collections[K]);
  }

  /** Earliest date automatic entries may use: inside the books and after any closed period. */
  openDate(date: string): string {
    const { booksStart, closedThrough } = this.settings;
    return maxDate(date, booksStart, closedThrough ? addDays(closedThrough, 1) : '');
  }

  /** Saves a balanced entry. Returns undefined when there is nothing to record. */
  post({ settle = [], lines: input, ...details }: Posting): Entry | undefined {
    const { booksStart, closedThrough } = this.settings;
    if (!isDate(details.date)) throw new RuleError('Enter a valid date.');
    if (details.date > this.today) throw new RuleError('The date cannot be in the future.');
    if (details.date < booksStart) throw new RuleError(`The date is before your books start (${booksStart}).`);
    if (closedThrough && details.date <= closedThrough) {
      throw new RuleError(`The books are closed up to ${closedThrough}. Use a later date.`);
    }

    const lines = input.filter((line) => line.debit !== 0 || line.credit !== 0);
    for (const line of lines) {
      this.get('accounts', line.accountId);
      if (!Number.isSafeInteger(line.debit) || !Number.isSafeInteger(line.credit)) throw new RuleError('Enter a valid amount.');
    }
    const bookingIds = new Set([...settle, ...lines.flatMap((line) => line.bookingId ?? [])]);
    const after = new Balances(this.ledger);
    after.add({ lines });
    for (const id of bookingIds) lines.push(...settleBooking(this.get('bookings', id), after));
    if (lines.length === 0) return undefined;

    const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
    const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);
    if (totalDebit !== totalCredit) {
      throw new RuleError(`Debits and credits differ by ${formatLKR(Math.abs(totalDebit - totalCredit))}.`);
    }

    this.ledger.add({ lines });
    return this.create('entries', 'TXN', { ...details, lines, totalDebit, totalCredit });
  }

  /** Throws unless the account is a cash or bank account in use. */
  money(accountId: string): string {
    const account = this.draft.accounts[accountId];
    if (!account?.money || !account.active) throw new RuleError('Choose a cash or bank account.');
    return accountId;
  }

  audit(action: string, detail: string) {
    this.create('audit', 'LOG', { action, detail });
  }

  get changed(): boolean {
    return COLLECTIONS.some((name) => this.changes[name]);
  }
}

/**
 * Money a customer has paid ahead and money they owe must never both be open on one booking.
 * Returns the lines that offset them. After handover, advances become unearned revenue.
 */
function settleBooking(booking: Booking, ledger: Balances): Line[] {
  const of = (account: string) => ledger.of(account, booking.id);
  const credit = -(of('advances') + of('unearned') + of('receivable'));
  const aheadAccount = booking.status === 'booked' || booking.status === 'cancelled' ? 'advances' : 'unearned';
  const target: Record<string, Cents> = {
    advances: 0,
    unearned: 0,
    receivable: Math.max(0, -credit),
    [aheadAccount]: -Math.max(0, credit),
  };
  const tags = { bookingId: booking.id, customerId: booking.customerId, bikeId: booking.bikeId };
  return Object.entries(target)
    .map(([account, wanted]) => dr(account, wanted - of(account), tags))
    .filter((line) => line.debit !== 0 || line.credit !== 0);
}
