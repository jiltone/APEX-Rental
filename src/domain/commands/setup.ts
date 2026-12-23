import { isDate, monthEnd, monthOf } from '../../lib/dates';
import { formatLKR, type Cents } from '../../lib/money';
import { CHART, EXPENSE_CATEGORIES } from '../accounts';
import { cr, dr, RuleError, type Tx } from '../ledger';
import { COLLECTIONS, type Account, type Settings, type State } from '../types';

const AGREEMENT = `1. The customer holds a valid driving licence and will obey all traffic laws.
2. The motorcycle will not be lent, sub-let or used for racing or any unlawful purpose.
3. The customer pays for traffic fines, and for loss or damage during the rental period.
4. The motorcycle will be returned on or before the agreed date. Late returns are charged.
5. The security deposit is refunded after inspection, less any charges owed.`;

export function emptyState(): State {
  const state = { meta: { rev: 0, lastCommit: '', counters: {}, touched: {} } } as unknown as State;
  for (const name of COLLECTIONS) state[name] = {};
  return state;
}

/** Creates the settings and chart of accounts for a new business. */
export function initialise(tx: Tx) {
  const base = { createdAt: tx.now };
  for (const [id, code, name, type, money] of CHART) {
    tx.put('accounts', { ...base, id, no: code, code, name, type, money: money ?? null, system: true, active: true });
  }
  tx.put('settings', {
    ...base,
    id: 'main',
    no: 'SETTINGS',
    businessName: 'Apex Bike Rental',
    ownerName: '',
    phone: '',
    email: '',
    address: '',
    currency: 'LKR',
    rates: { daily: 2000_00, weekly: 12000_00, monthly: 36000_00 },
    defaultDeposit: 0,
    lateGraceHours: 2,
    lateFeePerDay: 0,
    agreementTerms: AGREEMENT,
    revenuePolicy: 'daily',
    financialYearStart: 4,
    booksStart: tx.today,
    closedThrough: '',
    depreciation: { method: 'straight_line', lifeMonths: 48, reducingRatePct: 25 },
    taxBands: [],
    taxAddBackDepreciation: false,
    expenseCategories: EXPENSE_CATEGORIES.map(([id, name, accountId]) => ({ id, name, accountId, active: true })),
    paymentMethods: ['Cash', 'Bank Transfer', 'Card', 'Other'],
    reminders: {
      insurance: { on: true, leadDays: 14 },
      licence: { on: true, leadDays: 14 },
      service: { on: true, leadDays: 7 },
      return: { on: true, leadDays: 1 },
      payment: { on: true, leadDays: 0 },
      loan: { on: true, leadDays: 3 },
    },
    reminderHour: 8,
    lockMinutes: 5,
  });
  tx.audit('Set up', 'Created settings and chart of accounts');
}

export function saveSettings(tx: Tx, patch: Partial<Settings>) {
  const before = tx.settings;
  if (patch.booksStart && patch.booksStart !== before.booksStart) {
    if (!isDate(patch.booksStart) || patch.booksStart > tx.today) {
      throw new RuleError('Enter a start date that is not in the future.');
    }
    if (tx.all('entries').length > 0) throw new RuleError('The start date cannot change once transactions are recorded.');
  }
  if (patch.closedThrough !== undefined && patch.closedThrough !== before.closedThrough) {
    throw new RuleError('Use Close period to lock the books.');
  }
  tx.put('settings', { ...before, ...patch });
  const fields = (Object.keys(patch) as (keyof Settings)[]).filter(
    (key) => JSON.stringify(before[key]) !== JSON.stringify(patch[key]),
  );
  if (fields.length) tx.audit('Changed settings', fields.join(', '));
}

/** Locks every entry up to the end of a month. */
export function closePeriod(tx: Tx, month: string) {
  const end = monthEnd(month);
  if (end >= tx.today) throw new RuleError('Only a finished month can be closed.');
  if (end <= tx.settings.closedThrough) throw new RuleError('That month is already closed.');
  tx.put('settings', { ...tx.settings, closedThrough: end });
  tx.audit('Closed period', `Up to ${end}`);
}

export interface AccountInput {
  id?: string;
  code: string;
  name: string;
  type: Account['type'];
  money: Account['money'];
  active: boolean;
}

export function saveAccount(tx: Tx, input: AccountInput) {
  const code = input.code.trim();
  const name = input.name.trim();
  if (!code || !name) throw new RuleError('Enter an account code and name.');
  if (tx.all('accounts').some((a) => a.code === code && a.id !== input.id)) throw new RuleError('That code is already used.');
  if (input.money && input.type !== 'asset') throw new RuleError('Cash and bank accounts must be assets.');

  if (!input.id) {
    const id = tx.clock.newId();
    tx.put('accounts', { ...input, id, no: code, code, name, system: false, createdAt: tx.now });
  } else {
    const before = tx.get('accounts', input.id);
    const used = tx.all('entries').some((e) => e.lines.some((l) => l.accountId === before.id));
    if ((before.system || used) && (before.type !== input.type || before.money !== input.money)) {
      throw new RuleError('The type cannot change on an account that is in use.');
    }
    if (before.system && !input.active) throw new RuleError('This account is used by automatic entries and must stay active.');
    if (!input.active && tx.ledger.of(before.id) !== 0) throw new RuleError('Bring the balance to zero before closing this account.');
    tx.put('accounts', { ...before, code, name, type: input.type, money: input.money, active: input.active, no: code });
  }
  tx.audit('Saved account', `${code} ${name}`);
}

/** Records balances the business already had. The other side goes to owner's capital. */
export function openingBalance(tx: Tx, input: { accountId: string; amount: Cents; notes: string }) {
  const account = tx.get('accounts', input.accountId);
  if (input.amount <= 0) throw new RuleError('Enter an amount above zero.');
  if (account.type === 'income' || account.type === 'expense' || account.id === 'capital') {
    throw new RuleError('Opening balances are for assets and liabilities.');
  }
  if (['vehicles', 'accumulated'].includes(account.id)) throw new RuleError('Enter bike values on each bike’s page.');
  if (['loans', 'finance'].includes(account.id)) throw new RuleError('Add the loan itself, marked as an existing balance.');
  if (['deposits', 'advances', 'unearned', 'receivable'].includes(account.id)) {
    throw new RuleError('These balances come from bookings. Create the booking instead.');
  }
  const entry = tx.post({
    date: tx.openDate(tx.settings.booksStart),
    kind: 'opening',
    memo: `Opening balance: ${account.name}`,
    amount: input.amount,
    notes: input.notes,
    lines:
      account.type === 'asset'
        ? [dr(account.id, input.amount), cr('capital', input.amount)]
        : [dr('capital', input.amount), cr(account.id, input.amount)],
  });
  tx.audit('Opening balance', `${entry?.no} ${account.code} ${formatLKR(input.amount)}`);
}

export function reconcile(tx: Tx, input: { accountId: string; date: string; statementBalance: Cents; notes: string }) {
  tx.money(input.accountId);
  if (!isDate(input.date) || input.date > tx.today) throw new RuleError('Enter a valid statement date.');
  const bookBalance = tx
    .all('entries')
    .filter((e) => e.date <= input.date)
    .flatMap((e) => e.lines)
    .reduce((sum, l) => sum + (l.accountId === input.accountId ? l.debit - l.credit : 0), 0);
  const saved = tx.create('reconciliations', 'REC', { ...input, bookBalance });
  tx.audit(
    'Reconciled account',
    `${saved.no} ${monthOf(input.date)} difference ${formatLKR(input.statementBalance - bookBalance)}`,
  );
}
