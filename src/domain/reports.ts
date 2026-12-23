import { addMonths, formatFullDate, monthEnd, monthOf, monthStart, shortMonth } from '../lib/dates';
import { formatPlain, type Cents } from '../lib/money';
import { loanOutstanding, loanPayments, nextDueDate } from './commands/money';
import { bikeName, bikePerformance, bookingStatus } from './insights';
import { balances, Balances, bookingMoney } from './ledger';
import {
  balanceSheet, cashFlow, entriesIn, financialYear, profitAndLoss, taxToDate, trialBalance, type Amount, type Range,
} from './statements';
import type { Entry, State } from './types';

export type Cell = string | number;

export interface Column {
  label: string;
  /** Money cells are cents. */
  type: 'text' | 'money' | 'number';
}

export interface Section {
  title?: string;
  columns: Column[];
  rows: { cells: Cell[]; strong?: boolean }[];
  empty?: string;
}

/** One structure that the screen, PDF and Excel outputs all render. */
export interface Report {
  title: string;
  period: string;
  sections: Section[];
  notes: string[];
}

const text = (label: string): Column => ({ label, type: 'text' });
const money = (label: string): Column => ({ label, type: 'money' });
const number = (label: string): Column => ({ label, type: 'number' });

const totalRow = (label: string, columns: number, values: Record<number, Cell>) => ({
  strong: true,
  cells: Array.from({ length: columns }, (_, i) => (i === 0 ? label : (values[i] ?? ''))),
});

const add = <T>(rows: T[], value: (row: T) => Cents) => rows.reduce((total, row) => total + value(row), 0);
const line = (label: string, amount: Cents, strong = false) => ({ cells: [label, amount], strong });
const accountRows = (rows: Amount[]) => rows.map((r) => line(`${r.account.code} ${r.account.name}`, r.amount));
const byDate = (a: Entry, b: Entry) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no, 'en', { numeric: true });
const spanLabel = (r: Range) => (r.from === r.to ? formatFullDate(r.from) : `${formatFullDate(r.from)} to ${formatFullDate(r.to)}`);
const AMOUNT = [text('Item'), money('Amount')];

type Builder = (state: State, range: Range, today: string) => Omit<Report, 'title' | 'period' | 'notes'> & { notes?: string[] };

const balancesAt = (state: State, date: string) => {
  const at = new Balances();
  for (const entry of entriesIn(state, { from: '', to: date })) at.add(entry);
  return at;
};

const business: Builder = (state, range, today) => {
  const pl = profitAndLoss(state, range);
  const cash = cashFlow(state, range);
  const bookings = Object.values(state.bookings);
  const inRange = (date?: string) => !!date && date >= range.from && date <= range.to;
  const entries = entriesIn(state, range).filter((e) => e.kind !== 'revenue' && e.kind !== 'handover').sort(byDate);
  return {
    sections: [
      {
        title: 'Summary',
        columns: AMOUNT,
        rows: [
          line('Income earned', pl.revenue),
          line('Expenses, interest, depreciation and tax', pl.revenue - pl.net),
          line('Net profit', pl.net, true),
          line('Cash and bank at start', cash.opening),
          line('Net cash movement', cash.net),
          line('Cash and bank at end', cash.closing, true),
        ],
      },
      {
        title: 'Rentals',
        columns: [text('Item'), number('Count')],
        rows: [
          { cells: ['New bookings', bookings.filter((b) => inRange(b.bookingDate)).length] },
          { cells: ['Bikes handed over', bookings.filter((b) => inRange(b.handover?.date)).length] },
          { cells: ['Bikes returned', bookings.filter((b) => inRange(b.returned?.date)).length] },
          { cells: ['Bikes out now', bookings.filter((b) => b.status === 'active').length] },
        ],
      },
      {
        title: 'Income by bike',
        columns: [text('Bike'), money('Income'), money('Direct costs')],
        rows: bikePerformance(state, range, today)
          .filter((r) => r.income !== 0 || r.expenses !== 0)
          .map((r) => ({ cells: [r.bike.registration, r.income, r.expenses] })),
        empty: 'No bike income or costs in this period.',
      },
      {
        title: 'Transactions',
        columns: [text('Date'), text('No.'), text('Details'), money('Amount')],
        rows: entries.map((e) => ({ cells: [formatFullDate(e.date), e.no, e.memo, e.amount] })),
        empty: 'No transactions in this period.',
      },
    ],
  };
};

const performance: Builder = (state, range, today) => {
  const rows = bikePerformance(state, range, today);
  return {
    sections: [
      {
        columns: [
          text('Bike'), number('Rentals'), number('Days out'), money('Income'), money('Direct costs'),
          money('Depreciation'), money('Profit'),
        ],
        rows: [
          ...rows.map((r) => ({
            cells: [
              `${r.bike.registration} ${bikeName(r.bike)}`, r.rentals, r.days, r.income, r.expenses, r.depreciation, r.profit,
            ],
          })),
          totalRow('Total', 7, {
            1: add(rows, (r) => r.rentals),
            2: add(rows, (r) => r.days),
            3: add(rows, (r) => r.income),
            4: add(rows, (r) => r.expenses),
            5: add(rows, (r) => r.depreciation),
            6: add(rows, (r) => r.profit),
          }),
        ],
      },
    ],
    notes: ['Loan interest and costs not linked to a bike are left out.'],
  };
};

const payments: Builder = (state, range) => {
  const rows = entriesIn(state, range)
    .map((entry) => ({ entry, source: entry.reverses ? state.entries[entry.reverses] : entry }))
    .filter(({ source }) => source && ['payment', 'refund'].includes(source.kind))
    .sort((a, b) => byDate(a.entry, b.entry))
    .map(({ entry, source }) => ({
      entry,
      method: source!.method ?? '',
      signed: source!.kind === 'refund' ? -entry.amount : entry.amount,
    }));
  return {
    sections: [
      {
        columns: [
          text('Date'), text('No.'), text('Customer'), text('Booking'), text('Method'), text('Reference'), money('Amount'),
        ],
        rows: [
          ...rows.map(({ entry: e, method, signed }) => ({
            cells: [
              formatFullDate(e.date), e.no, state.customers[e.customerId ?? '']?.name ?? '',
              state.bookings[e.bookingId ?? '']?.no ?? '', method, e.reference ?? '', signed,
            ],
          })),
          totalRow('Total received', 7, { 6: add(rows, (r) => r.signed) }),
        ],
        empty: 'No customer payments in this period.',
      },
    ],
    notes: ['Refunds and reversals are shown as negative amounts. Security deposits are in their own report.'],
  };
};

const outstanding: Builder = (state, _range, today) => {
  const ledger = balances(state);
  const rows = Object.values(state.bookings)
    .filter((b) => b.status !== 'cancelled')
    .map((booking) => ({ booking, ...bookingMoney(booking, ledger) }))
    .filter((r) => r.due > 0)
    .sort((a, b) => b.due - a.due);
  return {
    sections: [
      {
        columns: [
          text('Customer'), text('Phone'), text('Booking'), text('Status'), money('Total'), money('Paid'), money('Due'),
        ],
        rows: [
          ...rows.map((r) => {
            const customer = state.customers[r.booking.customerId];
            return {
              cells: [
                customer?.name ?? '', customer?.phone ?? '', r.booking.no, bookingStatus(r.booking, today).label,
                r.total, r.paid, r.due,
              ],
            };
          }),
          totalRow('Total', 7, { 6: add(rows, (r) => r.due) }),
        ],
        empty: 'Nothing is owed.',
      },
    ],
    notes: ['Shows balances as of today. Upcoming bookings are included.'],
  };
};

const deposits: Builder = (state, range) => {
  const at = balancesAt(state, range.to);
  const held = Object.values(state.bookings)
    .map((b) => ({ booking: b, amount: -at.of('deposits', b.id) }))
    .filter((r) => r.amount !== 0);
  const moves = entriesIn(state, range)
    .map((e) => ({ e, change: add(e.lines, (l) => (l.accountId === 'deposits' ? l.credit - l.debit : 0)) }))
    .filter((r) => r.change !== 0)
    .sort((a, b) => byDate(a.e, b.e));
  return {
    sections: [
      {
        title: `Refundable deposits held on ${formatFullDate(range.to)}`,
        columns: [text('Customer'), text('Booking'), money('Held')],
        rows: [
          ...held.map((r) => ({
            cells: [state.customers[r.booking.customerId]?.name ?? '', r.booking.no, r.amount],
          })),
          totalRow('Total liability', 3, { 2: add(held, (r) => r.amount) }),
        ],
        empty: 'No deposits held.',
      },
      {
        title: 'Received, used and refunded',
        columns: [text('Date'), text('No.'), text('Details'), money('Change')],
        rows: moves.map(({ e, change }) => ({
          cells: [formatFullDate(e.date), e.no, e.notes ? `${e.memo}. ${e.notes}` : e.memo, change],
        })),
        empty: 'No deposit activity in this period.',
      },
    ],
  };
};

const expenses: Builder = (state, range) => {
  const names = new Map(state.settings.main.expenseCategories.map((c) => [c.id, c.name]));
  const rows = entriesIn(state, range)
    .filter((e) => e.kind === 'expense' || (e.reverses && state.entries[e.reverses]?.kind === 'expense'))
    .sort(byDate);
  const totals = new Map<string, Cents>();
  for (const e of rows) totals.set(e.category ?? '', (totals.get(e.category ?? '') ?? 0) + e.amount);
  return {
    sections: [
      {
        title: 'By category',
        columns: [text('Category'), money('Amount')],
        rows: [
          ...[...totals].sort((a, b) => b[1] - a[1]).map(([id, amount]) => ({ cells: [names.get(id) ?? 'Other', amount] })),
          totalRow('Total', 2, { 1: add(rows, (e) => e.amount) }),
        ],
        empty: 'No expenses in this period.',
      },
      {
        title: 'Details',
        columns: [
          text('Date'), text('No.'), text('Category'), text('Details'), text('Bike'), text('Supplier'), money('Amount'),
        ],
        rows: rows.map((e) => ({
          cells: [
            formatFullDate(e.date), e.no, names.get(e.category ?? '') ?? '', e.memo,
            state.bikes[e.bikeId ?? '']?.registration ?? '', e.supplier ?? '', e.amount,
          ],
        })),
        empty: 'No expenses in this period.',
      },
    ],
    notes: ['Loan interest, finance charges and depreciation are in the Profit and Loss Statement.'],
  };
};

const borrowing = (kind: 'loan' | 'finance'): Builder => (state, range) => {
  const at = balancesAt(state, range.to);
  const entries = Object.values(state.entries);
  const loans = Object.values(state.loans).filter((l) => l.kind === kind);
  const rows = loans.map((loan) => {
    const paid = loanPayments(entries, loan.id).filter((e) => e.date <= range.to);
    return {
      loan,
      outstanding: loanOutstanding(at, loan),
      interest: add(paid, (e) =>
        add(e.lines, (l) => (['loan_interest', 'finance_interest', 'finance_charges'].includes(l.accountId) ? l.debit : 0)),
      ),
    };
  });
  const payments = loans
    .flatMap((loan) => loanPayments(entries, loan.id).map((e) => ({ loan, e })))
    .filter(({ e }) => e.date >= range.from && e.date <= range.to)
    .sort((a, b) => byDate(a.e, b.e));
  const part = (e: Entry, ids: string[]) => add(e.lines, (l) => (ids.includes(l.accountId) ? l.debit : 0));
  return {
    sections: [
      {
        title: `Balances on ${formatFullDate(range.to)}`,
        columns: [
          text('Lender'), text('Bikes'), money('Original'), money('Instalment'), text('Next due'),
          money('Interest and charges paid'), money('Principal owed'),
        ],
        rows: [
          ...rows.map(({ loan, outstanding: owed, interest }) => ({
            cells: [
              loan.provider, loan.bikeIds.map((id) => state.bikes[id]?.registration).join(', '), loan.originalAmount,
              loan.instalment, owed > 0 ? formatFullDate(nextDueDate(loan, entries)) : 'Paid off', interest, owed,
            ],
          })),
          totalRow('Total', 7, { 5: add(rows, (r) => r.interest), 6: add(rows, (r) => r.outstanding) }),
        ],
        empty: 'None recorded.',
      },
      {
        title: 'Instalments paid',
        columns: [
          text('Paid'), text('Due'), text('Lender'), money('Principal'), money('Interest'), money('Charges'), text('Late'),
        ],
        rows: payments.map(({ loan, e }) => ({
          cells: [
            formatFullDate(e.date), formatFullDate(e.dueDate ?? e.date), loan.provider, part(e, ['loans', 'finance']),
            part(e, ['loan_interest', 'finance_interest']), part(e, ['finance_charges']),
            e.date > (e.dueDate ?? e.date) ? 'Yes' : '',
          ],
        })),
        empty: 'No instalments in this period.',
      },
    ],
  };
};

const depreciation: Builder = (state, range) => {
  const at = balancesAt(state, range.to);
  const rows = Object.values(state.bikes)
    .map((bike) => ({
      bike,
      cost: at.of('vehicles', bike.id),
      accumulated: -at.of('accumulated', bike.id),
      charge: add(entriesIn(state, range), (e) =>
        add(e.lines, (l) => (l.accountId === 'depreciation' && l.bikeId === bike.id ? l.debit - l.credit : 0)),
      ),
    }))
    .filter((r) => r.cost !== 0 || r.charge !== 0);
  return {
    sections: [
      {
        columns: [
          text('Bike'), text('Bought'), money('Original cost'), money('Residual'), money('This period'),
          money('Accumulated'), money('Book value'),
        ],
        rows: [
          ...rows.map((r) => ({
            cells: [
              r.bike.registration, r.bike.purchaseDate ? formatFullDate(r.bike.purchaseDate) : '', r.cost, r.bike.residual,
              r.charge, r.accumulated, r.cost - r.accumulated,
            ],
          })),
          totalRow('Total', 7, {
            2: add(rows, (r) => r.cost),
            4: add(rows, (r) => r.charge),
            5: add(rows, (r) => r.accumulated),
            6: add(rows, (r) => r.cost - r.accumulated),
          }),
        ],
        empty: 'Enter purchase prices on each bike’s page to see depreciation.',
      },
    ],
    notes: ['Depreciation is recorded after each month ends.'],
  };
};

const profitLoss: Builder = (state, range) => {
  const pl = profitAndLoss(state, range);
  return {
    sections: [
      { title: 'Revenue', columns: AMOUNT, rows: [...accountRows(pl.income), line('Total revenue', pl.revenue, true)] },
      {
        title: 'Operating expenses',
        columns: AMOUNT,
        rows: [...accountRows(pl.operating), line('Total operating expenses', pl.operatingExpenses, true)],
      },
      {
        title: 'Profit',
        columns: AMOUNT,
        rows: [
          line('Finance interest', -pl.financeInterest),
          line('Loan interest', -pl.loanInterest),
          line('Finance charges', -pl.financeCharges),
          line('Depreciation', -pl.depreciation),
          line('Profit before tax', pl.beforeTax, true),
          line('Tax', -pl.tax),
          line('Net profit after tax', pl.net, true),
        ],
      },
    ],
    notes: [
      state.settings.main.revenuePolicy === 'daily'
        ? 'Rental income is recorded day by day over each rental.'
        : 'Rental income is recorded when each bike is returned.',
      'Security deposits and unearned advances are not income.',
    ],
  };
};

const position: Builder = (state, range) => {
  const bs = balanceSheet(state, range.to);
  return {
    sections: [
      { title: 'Assets', columns: AMOUNT, rows: [...accountRows(bs.assets), line('Total assets', bs.totalAssets, true)] },
      {
        title: 'Liabilities',
        columns: AMOUNT,
        rows: [...accountRows(bs.liabilities), line('Total liabilities', bs.totalLiabilities, true)],
      },
      {
        title: 'Owner’s equity',
        columns: AMOUNT,
        rows: [
          ...accountRows(bs.equity),
          line('Accumulated profits', bs.accumulatedProfit),
          line('Total owner’s equity', bs.totalEquity, true),
          line('Liabilities plus equity', bs.totalLiabilities + bs.totalEquity, true),
        ],
      },
    ],
    notes: [
      bs.difference === 0
        ? 'Balanced: assets equal liabilities plus owner’s equity.'
        : `Not balanced. Difference: LKR ${formatPlain(bs.difference)}.`,
    ],
  };
};

const cash: Builder = (state, range) => {
  const cf = cashFlow(state, range);
  const part = (title: string, label: string, rows: { label: string; amount: Cents }[]) => ({
    title,
    columns: AMOUNT,
    rows: [...rows.map((r) => line(r.label, r.amount)), line(label, add(rows, (r) => r.amount), true)],
  });
  return {
    sections: [
      part('Operating activities', 'Net cash from operations', cf.sections.operating),
      part('Investing activities', 'Net cash from investing', cf.sections.investing),
      part('Financing activities', 'Net cash from financing', cf.sections.financing),
      {
        title: 'Cash and bank',
        columns: AMOUNT,
        rows: [
          line('Balance at start', cf.opening),
          line('Net cash flow', cf.net),
          line('Balance at end', cf.closing, true),
        ],
      },
    ],
    notes: ['Money moved between your own cash and bank accounts is not counted.'],
  };
};

const trial: Builder = (state, range) => {
  const tb = trialBalance(state, range.to);
  return {
    sections: [
      {
        columns: [text('Account'), money('Debit'), money('Credit')],
        rows: [
          ...tb.rows.map((r) => ({ cells: [`${r.account.code} ${r.account.name}`, r.debit, r.credit] })),
          totalRow('Total', 3, { 1: tb.debit, 2: tb.credit }),
        ],
        empty: 'No entries yet.',
      },
    ],
  };
};

const ledgerReport: Builder = (state, range) => {
  const before = balancesAt(state, range.from > '0' ? dayBefore(range.from) : '');
  const entries = entriesIn(state, range).sort(byDate);
  const accounts = Object.values(state.accounts).sort((a, b) => a.code.localeCompare(b.code));
  const sections = accounts.flatMap((account): Section[] => {
    let balance = before.of(account.id);
    const opening = balance;
    const rows = entries.flatMap((e) => {
      const debit = add(e.lines, (l) => (l.accountId === account.id ? l.debit : 0));
      const credit = add(e.lines, (l) => (l.accountId === account.id ? l.credit : 0));
      if (debit === 0 && credit === 0) return [];
      balance += debit - credit;
      return [{ cells: [formatFullDate(e.date), e.no, e.memo, debit, credit, balance] }];
    });
    if (rows.length === 0 && opening === 0) return [];
    return [
      {
        title: `${account.code} ${account.name}`,
        columns: [text('Date'), text('No.'), text('Details'), money('Debit'), money('Credit'), money('Balance')],
        rows: [{ cells: ['', '', 'Opening balance', 0, 0, opening] }, ...rows],
      },
    ];
  });
  return { sections, notes: ['Positive balances are debits. Negative balances are credits.'] };
};

const dayBefore = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

const tax: Builder = (state, range, today) => {
  const settings = state.settings.main;
  const year = financialYear(settings, range.to);
  const months = Array.from({ length: 12 }, (_, i) => addMonths(monthOf(year.from), i)).filter((m) => monthStart(m) <= today);
  let previous = 0;
  const rows = months.map((month) => {
    const span = { from: monthStart(month), to: monthEnd(month) };
    const toDate = taxToDate(state, span.to);
    const estimate = toDate.tax - previous;
    previous = toDate.tax;
    const pl = profitAndLoss(state, span);
    return { cells: [`${shortMonth(month)} ${month.slice(0, 4)}`, pl.beforeTax, toDate.taxable, estimate, pl.tax] as Cell[] };
  });
  const column = (i: number) => rows.reduce((t, r) => t + (r.cells[i] as number), 0);
  return {
    sections: [
      {
        title: `Financial year ${formatFullDate(year.from)} to ${formatFullDate(year.to)}`,
        columns: [
          text('Month'), money('Profit before tax'), money('Taxable income, year to date'), money('Estimated tax'),
          money('Tax recorded'),
        ],
        rows: [...rows, totalRow('Total', 5, { 1: column(1), 3: column(3), 4: column(4) })],
      },
      {
        title: 'Tax owed',
        columns: AMOUNT,
        rows: [line('Tax recorded but not yet paid', -balancesAt(state, range.to).of('tax_payable'), true)],
      },
      {
        title: 'Rates used',
        columns: [text('Yearly income'), text('Rate')],
        rows: settings.taxBands.map((b) => ({
          cells: [b.width === null ? 'Everything above' : `Next LKR ${formatPlain(b.width)}`, `${b.ratePct}%`],
        })),
        empty: 'No tax rates are set. Ask your accountant for them, then enter them in Settings.',
      },
    ],
    notes: ['This is an estimate from the rates in Settings. Confirm the final figure with your accountant.'],
  };
};

export type PeriodType = 'day' | 'week' | 'month' | 'year' | 'any' | 'asOf' | 'now';

export interface ReportType {
  id: string;
  title: string;
  about: string;
  /** Period the report opens with. */
  period: PeriodType;
  build: Builder;
}

export const REPORTS: ReportType[] = [
  { id: 'daily', title: 'Daily Business Report', about: 'One day’s rentals and money', period: 'day', build: business },
  { id: 'weekly', title: 'Weekly Business Report', about: 'The last seven days', period: 'week', build: business },
  { id: 'monthly', title: 'Monthly Business Report', about: 'One month’s rentals and money', period: 'month', build: business },
  { id: 'annual', title: 'Annual Business Report', about: 'A full financial year', period: 'year', build: business },
  { id: 'bikes', title: 'Motorcycle Performance', about: 'Income, costs and days out per bike', period: 'month', build: performance },
  { id: 'payments', title: 'Customer Payments', about: 'Payments and refunds', period: 'month', build: payments },
  { id: 'outstanding', title: 'Outstanding Payments', about: 'Who owes you money', period: 'now', build: outstanding },
  { id: 'deposits', title: 'Security Deposits', about: 'Deposits held, used and refunded', period: 'month', build: deposits },
  { id: 'expenses', title: 'Expenses', about: 'Spending by category', period: 'month', build: expenses },
  { id: 'loans', title: 'Loans', about: 'Balances and instalments', period: 'month', build: borrowing('loan') },
  { id: 'finance', title: 'Finance', about: 'Finance facilities and instalments', period: 'month', build: borrowing('finance') },
  { id: 'depreciation', title: 'Depreciation', about: 'Bike cost, depreciation and book value', period: 'month', build: depreciation },
  { id: 'profit', title: 'Profit and Loss Statement', about: 'Income less expenses', period: 'month', build: profitLoss },
  { id: 'balance', title: 'Balance Sheet', about: 'What you own and owe', period: 'asOf', build: position },
  { id: 'cash', title: 'Cash Flow Statement', about: 'Where money came from and went', period: 'month', build: cash },
  { id: 'trial', title: 'Trial Balance', about: 'Every account’s balance', period: 'asOf', build: trial },
  { id: 'ledger', title: 'General Ledger', about: 'Every entry by account', period: 'month', build: ledgerReport },
  { id: 'tax', title: 'Tax Report', about: 'Estimated tax and tax recorded', period: 'year', build: tax },
];

export function buildReport(state: State, id: string, range: Range, today: string): Report {
  const type = REPORTS.find((r) => r.id === id)!;
  const period =
    type.period === 'now' ? `As of ${formatFullDate(today)}`
    : type.period === 'asOf' ? `As of ${formatFullDate(range.to)}`
    : spanLabel(range);
  return { title: type.title, period, notes: [], ...type.build(state, range, today) };
}
