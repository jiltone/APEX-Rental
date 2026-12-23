import { addMonthsToDate, isDate, parts } from '../../lib/dates';
import { formatLKR, type Cents } from '../../lib/money';
import { cr, dr, RuleError, type Balances, type Tx } from '../ledger';
import type { Attachment, Entry, EntryKind, Line, Loan } from '../types';

export interface ExpenseInput {
  date: string;
  categoryId: string;
  description: string;
  amount: Cents;
  bikeId?: string;
  supplier: string;
  /** Empty means not paid yet, which creates a supplier bill. */
  accountId: string;
  method: string;
  reference: string;
  notes: string;
}

export function recordExpense(tx: Tx, input: ExpenseInput): Entry {
  const category = tx.settings.expenseCategories.find((c) => c.id === input.categoryId);
  if (!category) throw new RuleError('Choose a category.');
  if (input.amount <= 0) throw new RuleError('Enter an amount above zero.');
  if (!input.accountId && !input.supplier.trim()) throw new RuleError('Enter the supplier you owe.');
  const tags = input.bikeId ? { bikeId: tx.get('bikes', input.bikeId).id } : {};
  const entry = tx.post({
    ...tags,
    date: input.date,
    kind: 'expense',
    memo: input.description.trim() || category.name,
    amount: input.amount,
    category: category.id,
    supplier: input.supplier.trim(),
    method: input.accountId ? input.method : 'Unpaid',
    reference: input.reference.trim(),
    notes: input.notes.trim(),
    lines: [
      dr(category.accountId, input.amount, tags),
      cr(input.accountId ? tx.money(input.accountId) : 'payable', input.amount, tags),
    ],
  })!;
  tx.audit('Recorded expense', `${entry.no} ${category.name} ${formatLKR(input.amount)}`);
  return entry;
}

/** Ids of entries cancelled by a reversal. */
export const reversedIds = (entries: Entry[]) => new Set(entries.flatMap((e) => e.reverses ?? []));

const onAccount = (entry: Entry, accountId: string) =>
  entry.lines.reduce((sum, l) => sum + (l.accountId === accountId ? l.debit - l.credit : 0), 0);

/** Bills not fully paid: unpaid expenses, and bikes bought partly on credit. */
export function openBills(entries: Entry[]): { bill: Entry; due: Cents }[] {
  const reversed = reversedIds(entries);
  const settled = new Map<string, Cents>();
  for (const e of entries) {
    if (e.relatedTo && !reversed.has(e.id)) {
      settled.set(e.relatedTo, (settled.get(e.relatedTo) ?? 0) + onAccount(e, 'payable'));
    }
  }
  return entries
    .filter((e) => (e.kind === 'expense' || e.kind === 'bike_purchase') && !reversed.has(e.id))
    .map((bill) => ({ bill, due: -onAccount(bill, 'payable') - (settled.get(bill.id) ?? 0) }))
    .filter(({ due }) => due > 0);
}

function requireBill(tx: Tx, id: string, amount: Cents): Entry {
  const open = openBills(tx.all('entries')).find(({ bill }) => bill.id === id);
  if (!open) throw new RuleError('This bill is already paid.');
  if (amount > open.due) throw new RuleError(`This is more than the ${formatLKR(open.due)} owed.`);
  return open.bill;
}

export interface BillPaymentInput {
  billId: string;
  amount: Cents;
  date: string;
  accountId: string;
  method: string;
  reference: string;
}

export function paySupplier(tx: Tx, input: BillPaymentInput) {
  if (input.amount <= 0) throw new RuleError('Enter an amount above zero.');
  const bill = requireBill(tx, input.billId, input.amount);
  const entry = tx.post({
    date: input.date,
    kind: 'supplier_payment',
    memo: `Paid bill ${bill.no}`,
    amount: input.amount,
    supplier: bill.supplier,
    relatedTo: bill.id,
    method: input.method,
    reference: input.reference.trim(),
    lines: [dr('payable', input.amount), cr(tx.money(input.accountId), input.amount)],
  })!;
  tx.audit('Paid supplier', `${entry.no} ${bill.no} ${formatLKR(input.amount)}`);
}

export interface MoneyInput {
  date: string;
  amount: Cents;
  accountId: string;
  description: string;
  method: string;
  reference: string;
}

function simpleEntry(tx: Tx, kind: EntryKind, label: string, input: MoneyInput, lines: (money: string) => Line[]) {
  if (input.amount <= 0) throw new RuleError('Enter an amount above zero.');
  const entry = tx.post({
    date: input.date,
    kind,
    memo: input.description.trim() || label,
    amount: input.amount,
    method: input.method,
    reference: input.reference.trim(),
    lines: lines(tx.money(input.accountId)),
  })!;
  tx.audit(label, `${entry.no} ${formatLKR(input.amount)}`);
}

export const otherIncome = (tx: Tx, input: MoneyInput) =>
  simpleEntry(tx, 'other_income', 'Other income', input, (money) => [
    dr(money, input.amount),
    cr('other_income', input.amount),
  ]);

export const addCapital = (tx: Tx, input: MoneyInput) =>
  simpleEntry(tx, 'capital', 'Owner put money in', input, (money) => [
    dr(money, input.amount),
    cr('additional_capital', input.amount),
  ]);

export const takeDrawings = (tx: Tx, input: MoneyInput) =>
  simpleEntry(tx, 'drawings', 'Owner took money out', input, (money) => [
    dr('drawings', input.amount),
    cr(money, input.amount),
  ]);

export const payTax = (tx: Tx, input: MoneyInput) =>
  simpleEntry(tx, 'tax_payment', 'Tax paid', input, (money) => [
    dr('tax_payable', input.amount),
    cr(money, input.amount),
  ]);

export function transfer(tx: Tx, input: MoneyInput & { toAccountId: string }) {
  if (input.accountId === input.toAccountId) throw new RuleError('Choose two different accounts.');
  simpleEntry(tx, 'transfer', 'Transfer', input, (money) => [
    dr(tx.money(input.toAccountId), input.amount),
    cr(money, input.amount),
  ]);
}

export function recordTax(tx: Tx, input: { date: string; amount: Cents; description: string }) {
  if (input.amount <= 0) throw new RuleError('Enter an amount above zero.');
  const entry = tx.post({
    date: input.date,
    kind: 'tax',
    memo: input.description.trim() || 'Income tax',
    amount: input.amount,
    lines: [dr('tax_expense', input.amount), cr('tax_payable', input.amount)],
  })!;
  tx.audit('Recorded tax', `${entry.no} ${formatLKR(input.amount)}`);
}

export interface LoanInput extends Omit<Loan, 'id' | 'no' | 'createdAt' | 'rev' | 'closed'> {
  /** An existing debt, cash received now, or money paid straight to a bike's seller. */
  source: 'existing' | 'cash' | 'seller';
  /** Principal still owed, from the lender's statement. */
  outstanding: Cents;
  accountId: string;
  billId?: string;
}

const liability = (loan: Pick<Loan, 'kind'>) => (loan.kind === 'loan' ? 'loans' : 'finance');

export const loanOutstanding = (ledger: Balances, loan: Loan): Cents => -ledger.of(liability(loan), loan.id);

export function addLoan(tx: Tx, input: LoanInput): Loan {
  const { source, outstanding, accountId, billId, ...terms } = input;
  if (!terms.provider.trim()) throw new RuleError('Enter the lender or finance company.');
  if (outstanding <= 0) throw new RuleError('Enter the principal still owed.');
  if (terms.originalAmount < outstanding) throw new RuleError('The original amount is less than the balance.');
  if (!isDate(terms.startDate) || !isDate(terms.firstDueDate)) throw new RuleError('Enter the start date and next due date.');
  if (terms.endDate && !isDate(terms.endDate)) throw new RuleError('Enter a valid end date.');
  if (!(terms.interestRatePct >= 0)) throw new RuleError('Enter a valid interest rate.');
  const bill = source === 'seller' ? requireBill(tx, billId ?? '', outstanding) : undefined;

  const loan = tx.create('loans', 'LN', { ...terms, provider: terms.provider.trim(), closed: false });
  const tags = { loanId: loan.id };
  const from = { existing: 'capital', cash: source === 'cash' ? tx.money(accountId) : '', seller: 'payable' }[source];
  const entry = tx.post({
    ...tags,
    date: source === 'existing' ? tx.openDate(tx.settings.booksStart) : terms.startDate,
    kind: source === 'existing' ? 'opening' : 'loan_in',
    memo: `${source === 'existing' ? 'Opening balance' : 'New borrowing'}: ${loan.provider}`,
    amount: outstanding,
    relatedTo: bill?.id,
    lines: [dr(from, outstanding, tags), cr(liability(loan), outstanding, tags)],
  });
  tx.audit('Added loan', `${loan.no} ${entry?.no} ${formatLKR(outstanding)}`);
  return loan;
}

export type LoanPatch = Partial<
  Pick<Loan, 'provider' | 'agreementNo' | 'bikeIds' | 'interestRatePct' | 'instalment' | 'endDate' | 'notes'>
>;

/** Updates loan details. Balances only change through transactions. */
export function editLoan(tx: Tx, id: string, patch: LoanPatch) {
  const loan = tx.put('loans', { ...tx.get('loans', id), ...patch });
  tx.audit('Edited loan', loan.no);
}

export function loanPayments(entries: Entry[], loanId: string): Entry[] {
  const reversed = reversedIds(entries);
  return entries.filter((e) => e.loanId === loanId && e.kind === 'loan_payment' && !reversed.has(e.id));
}

/** Next instalment date: one month after the latest instalment paid. */
export function nextDueDate(loan: Loan, entries: Entry[]): string {
  const paid = loanPayments(entries, loan.id).map((e) => e.dueDate ?? e.date).sort().at(-1);
  return paid ? addMonthsToDate(paid, 1, parts(loan.firstDueDate).day) : loan.firstDueDate;
}

/** One month's interest on the balance, as a starting point to check against the statement. */
export const suggestInterest = (loan: Loan, outstanding: Cents): Cents =>
  Math.round((outstanding * loan.interestRatePct) / 1200);

export interface LoanPaymentInput {
  loanId: string;
  date: string;
  dueDate: string;
  principal: Cents;
  interest: Cents;
  charges: Cents;
  accountId: string;
  method: string;
  reference: string;
}

/** Principal reduces the debt. Only interest and charges are expenses. */
export function payLoan(tx: Tx, input: LoanPaymentInput): Entry {
  const loan = tx.get('loans', input.loanId);
  const outstanding = loanOutstanding(tx.ledger, loan);
  const total = input.principal + input.interest + input.charges;
  if (total <= 0) throw new RuleError('Enter an amount above zero.');
  if (input.principal > outstanding) throw new RuleError(`Principal is more than the ${formatLKR(outstanding)} still owed.`);
  if (!isDate(input.dueDate)) throw new RuleError('Enter the instalment due date.');
  const tags = { loanId: loan.id };
  const entry = tx.post({
    ...tags,
    date: input.date,
    kind: 'loan_payment',
    memo: `Instalment to ${loan.provider}`,
    amount: total,
    dueDate: input.dueDate,
    method: input.method,
    reference: input.reference.trim(),
    lines: [
      dr(liability(loan), input.principal, tags),
      dr(loan.kind === 'loan' ? 'loan_interest' : 'finance_interest', input.interest, tags),
      dr('finance_charges', input.charges, tags),
      cr(tx.money(input.accountId), total, tags),
    ],
  })!;
  if (input.principal === outstanding) tx.put('loans', { ...loan, closed: true });
  tx.audit('Paid instalment', `${entry.no} ${loan.no} ${formatLKR(total)}`);
  return entry;
}

/** Accounts whose balance is tracked per booking, bike, loan or bill. */
const CONTROLLED = new Set([
  'deposits', 'advances', 'unearned', 'receivable', 'loans', 'finance', 'vehicles', 'accumulated', 'payable',
]);

export interface ManualInput {
  date: string;
  memo: string;
  lines: { accountId: string; debit: Cents; credit: Cents }[];
}

export function manualEntry(tx: Tx, input: ManualInput) {
  if (!input.memo.trim()) throw new RuleError('Describe this entry.');
  for (const line of input.lines) {
    if (CONTROLLED.has(line.accountId)) {
      const { name } = tx.get('accounts', line.accountId);
      throw new RuleError(`${name} is kept per booking, bike, loan or bill. Use that record’s own page instead.`);
    }
  }
  const total = input.lines.reduce((sum, l) => sum + l.debit, 0);
  if (total <= 0) throw new RuleError('Enter at least one debit and one credit.');
  const entry = tx.post({ date: input.date, kind: 'manual', memo: input.memo.trim(), amount: total, lines: input.lines })!;
  tx.audit('Journal entry', `${entry.no} ${formatLKR(total)}`);
}

const REVERSIBLE = new Set<EntryKind>([
  'payment', 'refund', 'deposit_in', 'deposit_refund', 'other_income', 'expense', 'supplier_payment', 'loan_payment',
  'transfer', 'capital', 'drawings', 'tax', 'tax_payment', 'manual', 'write_off',
]);

export function canReverse(entry: Entry, entries: Entry[]): boolean {
  const plainOpening = entry.kind === 'opening' && !entry.bikeId && !entry.loanId;
  return (REVERSIBLE.has(entry.kind) || plainOpening) && !reversedIds(entries).has(entry.id);
}

/** Cancels a transaction with an opposite entry. The original stays in the books. */
export function reverseEntry(tx: Tx, id: string, reason: string) {
  const entry = tx.get('entries', id);
  const entries = tx.all('entries');
  if (!canReverse(entry, entries)) throw new RuleError('This entry cannot be reversed.');
  if (!reason.trim()) throw new RuleError('Enter a reason.');
  const reversed = reversedIds(entries);
  if (entries.some((e) => e.relatedTo === id && !reversed.has(e.id))) {
    throw new RuleError('Reverse the refunds or payments made against this entry first.');
  }
  const { bookingId, customerId, bikeId, loanId, category } = entry;
  const reversal = tx.post({
    bookingId,
    customerId,
    bikeId,
    loanId,
    category,
    date: tx.today,
    kind: 'reversal',
    memo: `Reversal of ${entry.no}: ${reason.trim()}`,
    amount: -entry.amount,
    reverses: entry.id,
    lines: entry.lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })),
  })!;
  if (bookingId && tx.ledger.of('deposits', bookingId) > 0) {
    throw new RuleError('Part of this deposit was already used or refunded.');
  }
  if (loanId) tx.put('loans', { ...tx.get('loans', loanId), closed: false });
  tx.audit('Reversed transaction', `${reversal.no} cancels ${entry.no}`);
}

export type AttachmentInput = Pick<Attachment, 'kind' | 'ownerType' | 'ownerId' | 'fileName' | 'mime' | 'side'>;

export function addAttachment(tx: Tx, input: AttachmentInput): Attachment {
  const owner = tx.get(input.ownerType, input.ownerId);
  const saved = tx.create('attachments', 'DOC', { ...input, uploaded: false, deleted: false });
  tx.audit('Added document', `${saved.no} to ${owner.no}`);
  return saved;
}

export function markUploaded(tx: Tx, id: string) {
  tx.put('attachments', { ...tx.get('attachments', id), uploaded: true });
}

export function removeAttachment(tx: Tx, id: string) {
  const file = tx.put('attachments', { ...tx.get('attachments', id), deleted: true });
  tx.audit('Removed document', file.no);
}
