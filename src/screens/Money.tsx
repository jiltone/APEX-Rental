import { useLayoutEffect, useState } from 'react';
import { Card, Divider, Row, Section } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { AmountField, Field } from '../components/Field';
import { Choice, DateField, Form, moneyAccounts, PaymentFields, usePayment } from '../components/Inputs';
import { ListRow } from '../components/ListRow';
import { MoneySheet } from '../components/MoneySheet';
import { PeriodPicker, usePeriod } from '../components/Period';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import {
  addCapital, openBills, otherIncome, paySupplier, payTax, recordExpense, recordTax, takeDrawings, transfer,
  type MoneyInput,
} from '../domain/commands/money';
import { balances, RuleError, type Tx } from '../domain/ledger';
import { profitAndLoss, taxToDate } from '../domain/statements';
import type { Entry } from '../domain/types';
import { formatDate } from '../lib/dates';
import { formatLKR, toCents, toInput } from '../lib/money';
import { usePatch } from '../lib/usePatch';
import type { MoneyKind, ScreenProps } from '../navigation/types';

const totalOwed = (bills: { due: number }[]) => bills.reduce((sum, b) => sum + b.due, 0);

export function IncomeExpensesScreen({ navigation }: ScreenProps<'IncomeExpenses'>) {
  const { state } = useApp();
  const period = usePeriod('month');
  const pl = profitAndLoss(state, period.range);
  const bills = openBills(Object.values(state.entries));

  return (
    <Screen>
      <PeriodPicker period={period} presets={['month', 'day', 'week', 'lastMonth', 'year', 'custom']} />
      <Card>
        <Row label="Income earned" value={formatLKR(pl.revenue)} />
        <Row label="Running costs" value={formatLKR(pl.operatingExpenses)} />
        <Row
          label="Loan and finance interest"
          value={formatLKR(pl.financeInterest + pl.loanInterest + pl.financeCharges)}
        />
        <Row label="Depreciation" value={formatLKR(pl.depreciation)} />
        {pl.tax !== 0 && <Row label="Income tax" value={formatLKR(pl.tax)} />}
        <Divider />
        <Row strong label="Net profit" value={formatLKR(pl.net)} color={pl.net < 0 ? 'danger' : 'text'} />
      </Card>

      <Section title="Record">
        <ListRow icon="cash-minus" title="Expense" onPress={() => navigation.navigate('ExpenseForm')} />
        <ListRow
          icon="cash-plus"
          title="Other income"
          subtitle="Rental payments are recorded on the booking"
          onPress={() => navigation.navigate('MoneyForm', { kind: 'other_income' })}
        />
        <ListRow
          icon="swap-horizontal"
          title="Transfer between accounts"
          subtitle="Such as banking your cash"
          onPress={() => navigation.navigate('MoneyForm', { kind: 'transfer' })}
        />
        <ListRow
          icon="account-arrow-right-outline"
          title="Owner puts money in"
          onPress={() => navigation.navigate('MoneyForm', { kind: 'capital' })}
        />
        <ListRow
          icon="account-arrow-left-outline"
          title="Owner takes money out"
          onPress={() => navigation.navigate('MoneyForm', { kind: 'drawings' })}
        />
      </Section>

      <Section title="Bills and tax">
        <ListRow
          icon="file-clock-outline"
          title="Unpaid bills"
          value={formatLKR(totalOwed(bills))}
          onPress={() => navigation.navigate('Bills')}
        />
        <ListRow
          icon="calculator"
          title="Record tax for the year"
          onPress={() => navigation.navigate('MoneyForm', { kind: 'tax' })}
        />
        <ListRow
          icon="bank-transfer-out"
          title="Pay tax"
          onPress={() => navigation.navigate('MoneyForm', { kind: 'tax_payment' })}
        />
      </Section>

      <Section title="By account">
        <Card>
          {[...pl.income, ...pl.operating].map(({ account, amount }) => (
            <Row key={account.id} label={account.name} value={formatLKR(amount)} />
          ))}
          {pl.income.length + pl.operating.length === 0 && <Text color="textMuted">Nothing in this period.</Text>}
        </Card>
      </Section>
    </Screen>
  );
}

export function ExpenseFormScreen({ route, navigation }: ScreenProps<'ExpenseForm'>) {
  const { state, run } = useApp();
  const [payment, setPayment] = usePayment();
  const [f, set] = usePatch(() => ({
    categoryId: undefined as string | undefined,
    amount: '',
    description: '',
    supplier: '',
    bikeId: route.params?.bikeId ?? 'none',
    paid: 'yes' as 'yes' | 'no',
    notes: '',
  }));

  const save = async () => {
    const { categoryId, bikeId, paid, amount, ...text } = f;
    if (!categoryId) throw new RuleError('Choose a category.');
    const entry = await run((tx) =>
      recordExpense(tx, {
        ...text,
        categoryId,
        amount: toCents(amount),
        bikeId: bikeId === 'none' ? undefined : bikeId,
        date: payment.date,
        accountId: paid === 'yes' ? payment.accountId : '',
        method: payment.method,
        reference: payment.reference,
      }),
    );
    navigation.replace('EntryDetail', { id: entry.id });
  };

  return (
    <Form submitLabel="Save expense" onSubmit={save}>
      <AmountField label="Amount" value={f.amount} onChangeText={(amount) => set({ amount })} />
      <Choice
        label="Category"
        options={state.settings.main.expenseCategories.filter((c) => c.active).map((c) => ({ id: c.id, label: c.name }))}
        value={f.categoryId}
        onChange={(categoryId) => set({ categoryId })}
      />
      <Choice
        label="For which bike?"
        options={[
          { id: 'none', label: 'Whole business' },
          ...Object.values(state.bikes)
            .filter((b) => b.state !== 'sold' || b.id === f.bikeId)
            .map((b) => ({ id: b.id, label: b.registration })),
        ]}
        value={f.bikeId}
        onChange={(bikeId) => set({ bikeId })}
      />
      <Field
        label="Description (optional)"
        value={f.description}
        onChangeText={(description) => set({ description })}
        placeholder="Front tyre"
      />
      <Field
        label={f.paid === 'yes' ? 'Supplier (optional)' : 'Supplier'}
        value={f.supplier}
        onChangeText={(supplier) => set({ supplier })}
      />
      <Choice
        label="Have you paid it?"
        options={[
          { id: 'yes', label: 'Paid' },
          { id: 'no', label: 'Not yet' },
        ]}
        value={f.paid}
        onChange={(paid) => set({ paid })}
      />
      {f.paid === 'yes' ? (
        <PaymentFields value={payment} onChange={setPayment} accountLabel="Paid from" />
      ) : (
        <DateField label="Bill date" value={payment.date} onChange={(date) => setPayment({ date })} />
      )}
      <Field label="Notes (optional)" value={f.notes} onChangeText={(notes) => set({ notes })} multiline />
      <Text variant="caption" color="textMuted">
        You can add a photo of the receipt after saving. Loan instalments go under Loans and finance.
      </Text>
    </Form>
  );
}

const MONEY_FORMS: Record<
  MoneyKind,
  { title: string; about: string; account?: string; save: (tx: Tx, input: MoneyInput, toAccountId: string) => void }
> = {
  other_income: {
    title: 'Other income',
    about: 'Business income that is not from a booking.',
    account: 'Paid into',
    save: otherIncome,
  },
  capital: {
    title: 'Owner puts money in',
    about: 'Your own money added to the business. This is not income.',
    account: 'Paid into',
    save: addCapital,
  },
  drawings: {
    title: 'Owner takes money out',
    about: 'Money you take for yourself. This is not an expense.',
    account: 'Paid from',
    save: takeDrawings,
  },
  transfer: {
    title: 'Transfer',
    about: 'Moving money between your accounts does not change profit.',
    account: 'From',
    save: (tx, input, toAccountId) => transfer(tx, { ...input, toAccountId }),
  },
  tax: {
    title: 'Record tax for the year',
    about: 'Records tax you owe. Enter the figure your accountant confirms.',
    save: recordTax,
  },
  tax_payment: {
    title: 'Pay tax',
    about: 'Pays tax that you have already recorded.',
    account: 'Paid from',
    save: payTax,
  },
};

export function MoneyFormScreen({ route, navigation }: ScreenProps<'MoneyForm'>) {
  const { state, today, run } = useApp();
  const { kind } = route.params;
  const { title, about, account, save: record } = MONEY_FORMS[kind];
  const [payment, setPayment] = usePayment();
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [toAccountId, setToAccount] = useState('bank');
  const estimate = kind === 'tax' ? taxToDate(state, today).tax : 0;
  const owed = kind === 'tax_payment' ? 0 - balances(state).of('tax_payable') : 0;

  useLayoutEffect(() => navigation.setOptions({ title }), [navigation, title]);

  const save = async () => {
    await run((tx) => record(tx, { ...payment, amount: toCents(amount), description }, toAccountId));
    navigation.goBack();
  };

  return (
    <Form submitLabel="Save" onSubmit={save}>
      <Text color="textMuted">{about}</Text>
      <AmountField
        label="Amount"
        value={amount}
        onChangeText={setAmount}
        placeholder={toInput(Math.max(estimate, owed)) || '0'}
        hint={
          estimate > 0
            ? `Estimate for this year so far: ${formatLKR(estimate)}`
            : owed > 0
              ? `${formatLKR(owed)} is owed`
              : undefined
        }
      />
      {kind === 'transfer' && (
        <Choice
          label="To"
          options={moneyAccounts(state).map((a) => ({ id: a.id, label: a.name }))}
          value={toAccountId}
          onChange={setToAccount}
        />
      )}
      {account ? (
        <PaymentFields value={payment} onChange={setPayment} accountLabel={account} />
      ) : (
        <DateField label="Date" value={payment.date} onChange={(date) => setPayment({ date })} />
      )}
      <Field label="Description (optional)" value={description} onChangeText={setDescription} />
    </Form>
  );
}

export function BillsScreen({ navigation }: ScreenProps<'Bills'>) {
  const { state, run } = useApp();
  const [paying, setPaying] = useState<{ bill: Entry; due: number }>();
  const bills = openBills(Object.values(state.entries)).sort((a, b) => a.bill.date.localeCompare(b.bill.date));

  if (bills.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="check-circle-outline"
          title="No unpaid bills"
          message="Expenses you mark as not paid yet are listed here."
          action={{ label: 'Record expense', onPress: () => navigation.navigate('ExpenseForm') }}
        />
      </Screen>
    );
  }
  return (
    <Screen>
      <Card>
        <Row strong label="Owed to suppliers" value={formatLKR(totalOwed(bills))} color="warning" />
      </Card>
      <Section title="Tap a bill to pay it">
        {bills.map((item) => (
          <ListRow
            key={item.bill.id}
            title={item.bill.supplier || item.bill.memo}
            subtitle={`${formatDate(item.bill.date)} · ${item.bill.no} · ${item.bill.memo}`}
            value={formatLKR(item.due)}
            onPress={() => setPaying(item)}
          />
        ))}
      </Section>
      {paying && (
        <MoneySheet
          title={`Pay ${paying.bill.supplier || paying.bill.no}`}
          message={`${formatLKR(paying.due)} is owed on ${paying.bill.no}.`}
          confirmLabel="Save payment"
          accountLabel="Paid from"
          amount={paying.due}
          onSave={(amount, payment) => run((tx) => paySupplier(tx, { ...payment, billId: paying.bill.id, amount }))}
          onClose={() => setPaying(undefined)}
        />
      )}
    </Screen>
  );
}
