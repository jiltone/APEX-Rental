import { addMonths, monthEnd, monthOf, monthStart } from '../lib/dates';
import type { Cents } from '../lib/money';
import type { Account, Entry, Settings, State, TaxBand } from './types';

export interface Range {
  from: string;
  to: string;
}

export const entriesIn = (state: State, range: Range) =>
  Object.values(state.entries).filter((e) => e.date >= range.from && e.date <= range.to);

/** Net debit movement per account. */
export function movements(entries: Entry[]): Map<string, Cents> {
  const totals = new Map<string, Cents>();
  for (const entry of entries) {
    for (const line of entry.lines) {
      totals.set(line.accountId, (totals.get(line.accountId) ?? 0) + line.debit - line.credit);
    }
  }
  return totals;
}

export interface Amount {
  account: Account;
  amount: Cents;
}

const byCode = (a: Amount, b: Amount) => a.account.code.localeCompare(b.account.code);
const sum = (rows: Amount[]) => rows.reduce((total, row) => total + row.amount, 0);

/** Non-zero amounts for accounts passing the test. `sign` -1 shows credits as positive. */
function pick(state: State, totals: Map<string, Cents>, sign: 1 | -1, test: (a: Account) => boolean): Amount[] {
  return Object.values(state.accounts)
    .filter((account) => test(account) && totals.get(account.id))
    .map((account) => ({ account, amount: sign * totals.get(account.id)! }))
    .sort(byCode);
}

export interface ProfitAndLoss {
  income: Amount[];
  operating: Amount[];
  revenue: Cents;
  operatingExpenses: Cents;
  financeInterest: Cents;
  loanInterest: Cents;
  financeCharges: Cents;
  depreciation: Cents;
  beforeTax: Cents;
  tax: Cents;
  net: Cents;
}

const SEPARATE = ['finance_interest', 'loan_interest', 'finance_charges', 'depreciation', 'tax_expense'];

export function profitAndLoss(state: State, range: Range): ProfitAndLoss {
  const totals = movements(entriesIn(state, range));
  const of = (id: string) => totals.get(id) ?? 0;
  const income = pick(state, totals, -1, (a) => a.type === 'income');
  const operating = pick(state, totals, 1, (a) => a.type === 'expense' && !SEPARATE.includes(a.id));
  const revenue = sum(income);
  const operatingExpenses = sum(operating);
  const financeInterest = of('finance_interest');
  const loanInterest = of('loan_interest');
  const financeCharges = of('finance_charges');
  const depreciation = of('depreciation');
  const beforeTax = revenue - operatingExpenses - financeInterest - loanInterest - financeCharges - depreciation;
  const tax = of('tax_expense');
  return {
    income, operating, revenue, operatingExpenses, financeInterest, loanInterest, financeCharges, depreciation,
    beforeTax, tax, net: beforeTax - tax,
  };
}

export interface BalanceSheet {
  assets: Amount[];
  liabilities: Amount[];
  equity: Amount[];
  accumulatedProfit: Cents;
  totalAssets: Cents;
  totalLiabilities: Cents;
  totalEquity: Cents;
  /** Always zero when the books are right. */
  difference: Cents;
}

export function balanceSheet(state: State, date: string): BalanceSheet {
  const totals = movements(entriesIn(state, { from: '', to: date }));
  const assets = pick(state, totals, 1, (a) => a.type === 'asset');
  const liabilities = pick(state, totals, -1, (a) => a.type === 'liability');
  const equity = pick(state, totals, -1, (a) => a.type === 'equity');
  const accumulatedProfit = sum(pick(state, totals, -1, (a) => a.type === 'income' || a.type === 'expense'));
  const totalAssets = sum(assets);
  const totalLiabilities = sum(liabilities);
  const totalEquity = sum(equity) + accumulatedProfit;
  return {
    assets, liabilities, equity, accumulatedProfit, totalAssets, totalLiabilities, totalEquity,
    difference: totalAssets - totalLiabilities - totalEquity,
  };
}

export type CashSection = 'operating' | 'investing' | 'financing';

export interface CashFlow {
  opening: Cents;
  sections: Record<CashSection, { label: string; amount: Cents }[]>;
  net: Cents;
  closing: Cents;
}

type CashLabel = [CashSection, string];

/** Decides where the cash effect of one non-cash line belongs. Reversals follow the original entry. */
function classify(state: State, entry: Entry, accountId: string): CashLabel {
  const source = entry.reverses ? (state.entries[entry.reverses] ?? entry) : entry;
  const bill = source.relatedTo ? state.entries[source.relatedTo] : undefined;
  if (source.kind === 'bike_purchase' || (source.kind === 'supplier_payment' && bill?.kind === 'bike_purchase')) {
    return ['investing', 'Motorcycle purchases'];
  }
  if (source.kind === 'bike_sale') return ['investing', 'Motorcycle sales'];
  switch (accountId) {
    case 'advances':
    case 'unearned':
    case 'receivable':
      return ['operating', 'Rental collections, less refunds'];
    case 'deposits':
      return ['operating', 'Security deposits, received less refunded'];
    case 'payable':
      return ['operating', 'Business expenses paid'];
    case 'tax_payable':
    case 'tax_expense':
      return ['operating', 'Tax paid'];
    case 'loans':
    case 'finance':
      return source.kind === 'loan_in' ? ['financing', 'Loans received'] : ['financing', 'Loan principal repayments'];
    case 'loan_interest':
    case 'finance_interest':
    case 'finance_charges':
      return ['financing', 'Interest and finance charges'];
    case 'drawings':
      return ['financing', 'Owner withdrawals'];
  }
  const type = state.accounts[accountId]?.type;
  if (type === 'equity') return ['financing', 'Owner capital added'];
  if (type === 'income') return ['operating', 'Other income received'];
  if (type === 'expense') return ['operating', 'Business expenses paid'];
  return ['operating', 'Other'];
}

export function cashFlow(state: State, range: Range): CashFlow {
  const isMoney = (id: string) => !!state.accounts[id]?.money;
  const totals = new Map<string, { section: CashSection; label: string; amount: Cents }>();
  let opening = 0;
  let net = 0;

  for (const entry of Object.values(state.entries)) {
    if (entry.date > range.to) continue;
    const cash = entry.lines.reduce((t, l) => t + (isMoney(l.accountId) ? l.debit - l.credit : 0), 0);
    const source = entry.reverses ? state.entries[entry.reverses] : entry;
    // Balances brought into the books are where the period starts, not cash received in it.
    if (entry.date < range.from || source?.kind === 'opening') {
      opening += cash;
      continue;
    }
    if (!entry.lines.some((l) => isMoney(l.accountId))) continue;
    net += cash;
    for (const line of entry.lines) {
      if (isMoney(line.accountId)) continue;
      const [section, label] = classify(state, entry, line.accountId);
      const row = totals.get(label) ?? { section, label, amount: 0 };
      row.amount += line.credit - line.debit;
      totals.set(label, row);
    }
  }

  const sections: CashFlow['sections'] = { operating: [], investing: [], financing: [] };
  for (const { section, label, amount } of totals.values()) if (amount !== 0) sections[section].push({ label, amount });
  return { opening, sections, net, closing: opening + net };
}

export function trialBalance(state: State, date: string) {
  const totals = movements(entriesIn(state, { from: '', to: date }));
  const rows = pick(state, totals, 1, () => true).map(({ account, amount }) => ({
    account,
    debit: Math.max(0, amount),
    credit: Math.max(0, -amount),
  }));
  return {
    rows,
    debit: rows.reduce((t, r) => t + r.debit, 0),
    credit: rows.reduce((t, r) => t + r.credit, 0),
  };
}

/** First day of the financial year that contains a date. */
export function yearStart(settings: Settings, date: string): string {
  const start = String(settings.financialYearStart).padStart(2, '0');
  const year = Number(date.slice(0, 4)) - (date.slice(5, 7) < start ? 1 : 0);
  return `${year}-${start}-01`;
}

export function financialYear(settings: Settings, date: string): Range {
  const from = yearStart(settings, date);
  return { from, to: monthEnd(addMonths(monthOf(from), 11)) };
}

/** Applies yearly tax bands to an income. Losses are not taxed. */
export function taxOn(bands: TaxBand[], income: Cents): Cents {
  let left = Math.max(0, income);
  let tax = 0;
  for (const { width, ratePct } of bands) {
    const taxed = width === null ? left : Math.min(left, width);
    tax += (taxed * ratePct) / 100;
    left -= taxed;
  }
  return Math.round(tax);
}

/** Profit from the start of the financial year to a date, with the accountant's adjustment. */
export function taxToDate(state: State, date: string) {
  const settings = state.settings.main;
  const { beforeTax, depreciation } = profitAndLoss(state, { from: yearStart(settings, date), to: date });
  const taxable = beforeTax + (settings.taxAddBackDepreciation ? depreciation : 0);
  return { beforeTax, taxable, tax: taxOn(settings.taxBands, taxable) };
}

/** The last `count` months, oldest first, ending with the month of `date`. */
export function monthlyTrend(state: State, date: string, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(monthOf(date), i - count + 1);
    const pl = profitAndLoss(state, { from: monthStart(month), to: monthEnd(month) });
    return { month, income: pl.revenue, expenses: pl.revenue - pl.net, profit: pl.net };
  });
}

/** Re-adds every entry from scratch. Anything listed here means the stored data is damaged. */
export function checkBooks(state: State): string[] {
  const problems: string[] = [];
  for (const entry of Object.values(state.entries)) {
    const debit = entry.lines.reduce((t, l) => t + l.debit, 0);
    const credit = entry.lines.reduce((t, l) => t + l.credit, 0);
    if (debit !== credit || debit !== entry.totalDebit || credit !== entry.totalCredit) {
      problems.push(`${entry.no} does not balance`);
    }
    if (entry.lines.some((l) => !state.accounts[l.accountId])) problems.push(`${entry.no} uses a missing account`);
  }
  if (balanceSheet(state, '9999-12-31').difference !== 0) problems.push('Assets do not equal liabilities plus equity');
  return problems;
}
