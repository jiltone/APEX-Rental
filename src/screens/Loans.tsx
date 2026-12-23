import { useLayoutEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Attachments } from '../components/Attachments';
import { Button } from '../components/Button';
import { Card, Divider, Row, Section } from '../components/Card';
import { Chip } from '../components/Chip';
import { EmptyState } from '../components/EmptyState';
import { AmountField, Field } from '../components/Field';
import { Choice, DateField, Form, moneyAccounts, PaymentFields, usePayment } from '../components/Inputs';
import { EntryRow, ListRow } from '../components/ListRow';
import { NotFound } from '../components/NotFound';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import {
  addLoan, editLoan, loanOutstanding, loanPayments, nextDueDate, openBills, payLoan, suggestInterest, type LoanInput,
} from '../domain/commands/money';
import { reminderStatus } from '../domain/insights';
import { balances, RuleError } from '../domain/ledger';
import type { Loan } from '../domain/types';
import { formatDate } from '../lib/dates';
import { formatLKR, toCents, toInput } from '../lib/money';
import { toNumber } from '../lib/number';
import { usePatch } from '../lib/usePatch';
import type { ScreenProps } from '../navigation/types';
import { spacing } from '../theme/tokens';

const KINDS: { id: Loan['kind']; label: string }[] = [
  { id: 'loan', label: 'Bank or other loan' },
  { id: 'finance', label: 'Finance or leasing' },
];

export function LoansScreen({ navigation }: ScreenProps<'Loans'>) {
  const { state, today } = useApp();
  const ledger = balances(state);
  const entries = Object.values(state.entries);
  const loans = Object.values(state.loans).sort((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true }));
  const open = loans.filter((l) => !l.closed);
  const closed = loans.filter((l) => l.closed);

  if (loans.length === 0) {
    return (
      <Screen>
        <EmptyState
          icon="bank-outline"
          title="No loans recorded"
          message="You need the principal still owed on each loan. Find it on the lender’s latest statement. It is not the same as the monthly instalment."
          action={{ label: 'Add loan or finance', onPress: () => navigation.navigate('LoanForm') }}
        />
      </Screen>
    );
  }

  const row = (loan: Loan) => {
    const due = nextDueDate(loan, entries);
    return (
      <ListRow
        key={loan.id}
        icon="bank-outline"
        title={loan.provider}
        subtitle={loan.closed ? `${loan.no}, paid off` : `${formatLKR(loanOutstanding(ledger, loan))} owed, due ${formatDate(due)}`}
        badge={loan.closed ? undefined : reminderStatus({ date: due }, today)}
        onPress={() => navigation.navigate('LoanDetail', { id: loan.id })}
      />
    );
  };

  return (
    <Screen>
      <Card>
        <Row label="Loans outstanding" value={formatLKR(0 - ledger.of('loans'))} />
        <Row label="Finance outstanding" value={formatLKR(0 - ledger.of('finance'))} />
        <Divider />
        <Row
          strong
          label="Instalments each month"
          value={formatLKR(open.reduce((sum, l) => sum + l.instalment, 0))}
        />
      </Card>
      <Button
        label="Add loan or finance"
        icon="plus"
        variant="secondary"
        onPress={() => navigation.navigate('LoanForm')}
      />
      {open.length > 0 && <Section title="Being paid">{open.map(row)}</Section>}
      {closed.length > 0 && <Section title="Finished">{closed.map(row)}</Section>}
    </Screen>
  );
}

export function LoanDetailScreen({ route, navigation }: ScreenProps<'LoanDetail'>) {
  const { state } = useApp();
  const loan = state.loans[route.params.id];
  if (!loan) return <NotFound />;
  const entries = Object.values(state.entries);
  const payments = loanPayments(entries, loan.id).sort((a, b) => b.date.localeCompare(a.date));
  const outstanding = loanOutstanding(balances(state), loan);
  const paidTo = (...accounts: string[]) =>
    payments
      .flatMap((e) => e.lines)
      .reduce((sum, l) => sum + (accounts.includes(l.accountId) ? l.debit - l.credit : 0), 0);

  return (
    <Screen>
      <Card>
        <Text variant="heading">{loan.provider}</Text>
        <Row label={KINDS.find((k) => k.id === loan.kind)!.label} value={loan.no} />
        {loan.agreementNo !== '' && <Row label="Agreement number" value={loan.agreementNo} />}
        <Divider />
        <Row strong label="Principal still owed" value={formatLKR(outstanding)} />
        <Row label="Original amount" value={formatLKR(loan.originalAmount)} />
        <Row label="Instalment" value={formatLKR(loan.instalment)} />
        <Row label="Interest rate" value={`${loan.interestRatePct}% a year`} />
        <Row label="Started" value={formatDate(loan.startDate)} />
        {loan.endDate !== '' && <Row label="Ends" value={formatDate(loan.endDate)} />}
        {!loan.closed && <Row label="Next instalment" value={formatDate(nextDueDate(loan, entries))} />}
        {loan.notes !== '' && <Text color="textMuted">{loan.notes}</Text>}
      </Card>

      {!loan.closed && (
        <Button
          label="Pay instalment"
          icon="cash-minus"
          onPress={() => navigation.navigate('LoanPayment', { id: loan.id })}
        />
      )}
      <Button
        label="Edit details"
        icon="pencil-outline"
        variant="secondary"
        onPress={() => navigation.navigate('LoanForm', { id: loan.id })}
      />

      {loan.bikeIds.length > 0 && (
        <Section title="Bikes">
          {loan.bikeIds.map((id) => (
            <ListRow
              key={id}
              icon="motorbike"
              title={state.bikes[id]?.registration ?? ''}
              onPress={() => navigation.push('BikeDetail', { id })}
            />
          ))}
        </Section>
      )}

      <Section title="Paid so far">
        <Card>
          <Row label="Principal" value={formatLKR(paidTo('loans', 'finance'))} />
          <Row label="Interest" value={formatLKR(paidTo('loan_interest', 'finance_interest'))} />
          <Row label="Charges" value={formatLKR(paidTo('finance_charges'))} />
        </Card>
        {payments.map((entry) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            onPress={() => navigation.navigate('EntryDetail', { id: entry.id })}
          />
        ))}
      </Section>

      <Attachments ownerType="loans" ownerId={loan.id} kinds={['finance', 'other']} />
    </Screen>
  );
}

export function LoanFormScreen({ route, navigation }: ScreenProps<'LoanForm'>) {
  const { state, today, run } = useApp();
  const id = route.params?.id;
  const loan = id ? state.loans[id] : undefined;
  const bills = openBills(Object.values(state.entries));
  const [f, set] = usePatch(() => ({
    kind: loan?.kind ?? ('finance' as Loan['kind']),
    source: 'existing' as LoanInput['source'],
    provider: loan?.provider ?? '',
    agreementNo: loan?.agreementNo ?? '',
    bikeIds: loan?.bikeIds ?? [],
    originalAmount: '',
    outstanding: '',
    interestRatePct: loan ? String(loan.interestRatePct) : '',
    instalment: toInput(loan?.instalment ?? 0),
    startDate: today,
    endDate: loan?.endDate ?? '',
    firstDueDate: today,
    accountId: 'bank',
    billId: undefined as string | undefined,
    notes: loan?.notes ?? '',
  }));

  useLayoutEffect(() => {
    if (id) navigation.setOptions({ title: 'Edit loan' });
  }, [id, navigation]);

  const toggleBike = (bikeId: string) =>
    set({ bikeIds: f.bikeIds.includes(bikeId) ? f.bikeIds.filter((b) => b !== bikeId) : [...f.bikeIds, bikeId] });

  const save = async () => {
    const interestRatePct = toNumber(f.interestRatePct || '0');
    if (Number.isNaN(interestRatePct)) throw new RuleError('Enter a valid interest rate.');
    const terms = { ...f, interestRatePct, instalment: toCents(f.instalment) };
    if (loan) {
      const { provider, agreementNo, bikeIds, instalment, endDate, notes } = terms;
      if (!provider.trim()) throw new RuleError('Enter the lender or finance company.');
      await run((tx) =>
        editLoan(tx, loan.id, { provider, agreementNo, bikeIds, interestRatePct, instalment, endDate, notes }),
      );
      navigation.goBack();
      return;
    }
    const outstanding = toCents(f.outstanding);
    const saved = await run((tx) =>
      addLoan(tx, { ...terms, outstanding, originalAmount: toCents(f.originalAmount) || outstanding }),
    );
    navigation.replace('LoanDetail', { id: saved.id });
  };

  return (
    <Form submitLabel={loan ? 'Save changes' : 'Add loan'} onSubmit={save}>
      {!loan && (
        <>
          <Choice label="Type" options={KINDS} value={f.kind} onChange={(kind) => set({ kind })} />
          <Choice
            label="Is it new?"
            options={[
              { id: 'existing', label: 'Already being paid' },
              { id: 'cash', label: 'New, money received' },
              { id: 'seller', label: 'New, paid to a bike seller' },
            ]}
            value={f.source}
            onChange={(source) => set({ source })}
          />
        </>
      )}
      <Field
        label="Lender or finance company"
        value={f.provider}
        onChangeText={(provider) => set({ provider })}
        autoCapitalize="words"
      />
      <Field
        label="Agreement number (optional)"
        value={f.agreementNo}
        onChangeText={(agreementNo) => set({ agreementNo })}
        autoCorrect={false}
      />
      {!loan && (
        <>
          <AmountField
            label={f.source === 'existing' ? 'Principal still owed' : 'Amount borrowed'}
            value={f.outstanding}
            onChangeText={(outstanding) => set({ outstanding })}
            hint={
              f.source === 'existing'
                ? `As of ${formatDate(state.settings.main.booksStart)}, from the lender’s statement. Not the monthly instalment.`
                : undefined
            }
          />
          {f.source === 'existing' && (
            <AmountField
              label="Original amount (optional)"
              value={f.originalAmount}
              onChangeText={(originalAmount) => set({ originalAmount })}
            />
          )}
          {f.source === 'cash' && (
            <Choice
              label="Received into"
              options={moneyAccounts(state).map((a) => ({ id: a.id, label: a.name }))}
              value={f.accountId}
              onChange={(accountId) => set({ accountId })}
            />
          )}
          {f.source === 'seller' &&
            (bills.length > 0 ? (
              <Choice
                label="Which bill did it pay?"
                options={bills.map(({ bill, due }) => ({ id: bill.id, label: bill.memo, detail: `${formatLKR(due)} owed` }))}
                value={f.billId}
                onChange={(billId) => set({ billId })}
              />
            ) : (
              <Text color="warning">
                First add the bike’s purchase price on its own page, leaving the financed part unpaid.
              </Text>
            ))}
        </>
      )}
      <AmountField label="Monthly instalment" value={f.instalment} onChangeText={(instalment) => set({ instalment })} />
      <Field
        label="Interest rate (% a year)"
        value={f.interestRatePct}
        onChangeText={(interestRatePct) => set({ interestRatePct })}
        keyboardType="decimal-pad"
        hint="Used to suggest the interest part of each instalment"
      />
      {!loan && (
        <>
          <DateField label="Start date" value={f.startDate} onChange={(startDate) => set({ startDate })} />
          <DateField
            label="Next instalment due"
            value={f.firstDueDate}
            onChange={(firstDueDate) => set({ firstDueDate })}
          />
        </>
      )}
      <DateField optional label="End date" value={f.endDate} onChange={(endDate) => set({ endDate })} />
      <Section title="Bikes it covers">
        <View style={styles.chips}>
          {Object.values(state.bikes).map((bike) => (
            <Chip
              key={bike.id}
              label={bike.registration}
              selected={f.bikeIds.includes(bike.id)}
              onPress={() => toggleBike(bike.id)}
            />
          ))}
        </View>
      </Section>
      <Field label="Notes (optional)" value={f.notes} onChangeText={(notes) => set({ notes })} multiline />
    </Form>
  );
}

export function LoanPaymentScreen({ route, navigation }: ScreenProps<'LoanPayment'>) {
  const { state, run } = useApp();
  const loan = state.loans[route.params.id];
  const [payment, setPayment] = usePayment();
  const outstanding = loan ? loanOutstanding(balances(state), loan) : 0;
  const [f, set] = usePatch(() => {
    const interest = loan ? suggestInterest(loan, outstanding) : 0;
    return {
      total: toInput(loan?.instalment ?? 0),
      interest: toInput(interest),
      charges: '',
      dueDate: loan ? nextDueDate(loan, Object.values(state.entries)) : '',
    };
  });
  if (!loan) return <NotFound />;

  const interest = toCents(f.interest);
  const charges = toCents(f.charges);
  const principal = toCents(f.total) - interest - charges;

  const save = async () => {
    if (principal < 0) throw new RuleError('Interest and charges are more than the amount paid.');
    await run((tx) => payLoan(tx, { ...payment, loanId: loan.id, dueDate: f.dueDate, principal, interest, charges }));
    navigation.goBack();
  };

  return (
    <Form submitLabel="Save payment" onSubmit={save}>
      <Card>
        <Text variant="heading">{loan.provider}</Text>
        <Row label="Principal still owed" value={formatLKR(outstanding)} />
      </Card>
      <AmountField label="Total paid" value={f.total} onChangeText={(total) => set({ total })} />
      <AmountField
        label="Interest part"
        value={f.interest}
        onChangeText={(text) => set({ interest: text })}
        hint="Suggested from the rate. Check it against the lender’s statement."
      />
      <AmountField label="Charges or late fees" value={f.charges} onChangeText={(text) => set({ charges: text })} />
      <Card>
        <Row label="Reduces your debt" value={formatLKR(Math.max(0, principal))} />
        <Row label="Counts as an expense" value={formatLKR(interest + charges)} />
      </Card>
      <DateField label="Instalment due date" value={f.dueDate} onChange={(dueDate) => set({ dueDate })} />
      <PaymentFields value={payment} onChange={setPayment} accountLabel="Paid from" />
    </Form>
  );
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } });
