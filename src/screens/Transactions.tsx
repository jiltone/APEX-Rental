import { useState } from 'react';
import { Attachments } from '../components/Attachments';
import { Button } from '../components/Button';
import { Card, Divider, Row, Section } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Field } from '../components/Field';
import { EntryRow, ListRow } from '../components/ListRow';
import { NotFound } from '../components/NotFound';
import { FilterRow, PeriodPicker, usePeriod } from '../components/Period';
import { ListScreen, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { canReverse, reversedIds, reverseEntry } from '../domain/commands/money';
import { KIND_LABEL } from '../domain/insights';
import type { Entry, EntryKind } from '../domain/types';
import { formatDate } from '../lib/dates';
import { formatLKR } from '../lib/money';
import { useSubmit } from '../lib/useSubmit';
import type { ScreenProps } from '../navigation/types';
import { receiptHtml } from '../output/html';
import { sharePdf } from '../output/share';

const GROUPS: Record<string, { label: string; kinds?: EntryKind[] }> = {
  all: { label: 'All types' },
  customer: { label: 'Customer money', kinds: ['payment', 'refund', 'deposit_in', 'deposit_refund'] },
  expense: { label: 'Expenses', kinds: ['expense', 'supplier_payment'] },
  income: { label: 'Other income', kinds: ['other_income', 'cancellation'] },
  loan: { label: 'Loans', kinds: ['loan_in', 'loan_payment'] },
  bike: { label: 'Bike purchases and sales', kinds: ['bike_purchase', 'bike_sale'] },
  owner: { label: 'Owner and transfers', kinds: ['capital', 'drawings', 'transfer'] },
  other: {
    label: 'Adjustments',
    kinds: ['opening', 'manual', 'reversal', 'write_off', 'tax', 'tax_payment', 'depreciation', 'revenue', 'return'],
  },
};

const newestFirst = (a: Entry, b: Entry) =>
  b.date.localeCompare(a.date) || b.no.localeCompare(a.no, 'en', { numeric: true });

export function TransactionsScreen({ route, navigation }: ScreenProps<'Transactions'>) {
  const { state } = useApp();
  const period = usePeriod('month');
  const [group, setGroup] = useState(route.params?.customerMoney ? 'customer' : 'all');
  const [method, setMethod] = useState('any');
  const [bikeId, setBikeId] = useState('any');
  const [query, setQuery] = useState('');

  const text = query.trim().toLowerCase();
  const { from, to } = period.range;
  const { kinds } = GROUPS[group];
  const items = Object.values(state.entries)
    .filter((e) => e.date >= from && e.date <= to)
    .filter((e) => e.kind !== 'handover' && (!kinds || kinds.includes(e.kind)))
    .filter((e) => method === 'any' || e.method === method)
    .filter((e) => bikeId === 'any' || e.bikeId === bikeId)
    .filter(
      (e) =>
        !text ||
        [e.no, e.memo, e.reference, e.supplier, state.customers[e.customerId ?? '']?.name].some((v) =>
          v?.toLowerCase().includes(text),
        ),
    )
    .sort(newestFirst);

  return (
    <ListScreen
      controls={
        <>
          <Field
            label="Find"
            value={query}
            onChangeText={setQuery}
            placeholder="Customer, supplier, number or reference"
            autoCorrect={false}
          />
          <PeriodPicker period={period} presets={['month', 'day', 'week', 'lastMonth', 'year', 'any', 'custom']} />
          <FilterRow
            label="Type"
            value={group}
            onChange={setGroup}
            options={Object.entries(GROUPS).map(([id, { label }]) => ({ id, label }))}
          />
          <FilterRow
            label="Payment method"
            value={method}
            onChange={setMethod}
            options={[
              { id: 'any', label: 'Any method' },
              ...state.settings.main.paymentMethods.map((name) => ({ id: name, label: name })),
              { id: 'Unpaid', label: 'Unpaid' },
            ]}
          />
          <FilterRow
            label="Bike"
            value={bikeId}
            onChange={setBikeId}
            options={[
              { id: 'any', label: 'Any bike' },
              ...Object.values(state.bikes).map((b) => ({ id: b.id, label: b.registration })),
            ]}
          />
        </>
      }
      items={items}
      renderItem={(entry) => (
        <EntryRow entry={entry} onPress={() => navigation.navigate('EntryDetail', { id: entry.id })} />
      )}
      empty={
        <EmptyState
          icon="file-search-outline"
          title="No transactions found"
          message="Try a longer period or fewer filters."
        />
      }
    />
  );
}

const HAS_RECEIPT = new Set<EntryKind>([
  'payment', 'refund', 'deposit_in', 'deposit_refund', 'other_income', 'expense', 'supplier_payment', 'loan_payment',
]);

export function EntryDetailScreen({ route, navigation }: ScreenProps<'EntryDetail'>) {
  const { state, run } = useApp();
  const { submit, busy, error } = useSubmit();
  const [reversing, setReversing] = useState(false);
  const [reason, setReason] = useState('');
  const entry = state.entries[route.params.id];
  if (!entry) return <NotFound />;

  const entries = Object.values(state.entries);
  const reversal = entries.find((e) => e.reverses === entry.id);
  const related = [entry.relatedTo, entry.reverses, reversal?.id, ...entries.filter((e) => e.relatedTo === entry.id).map((e) => e.id)]
    .flatMap((id) => (id ? (state.entries[id] ?? []) : []));
  const reversed = reversedIds(entries);
  const category = state.settings.main.expenseCategories.find((c) => c.id === entry.category);
  const booking = state.bookings[entry.bookingId ?? ''];
  const bike = state.bikes[entry.bikeId ?? ''];
  const loan = state.loans[entry.loanId ?? ''];
  const optional: [string, string | undefined][] = [
    ['Category', category?.name],
    ['Supplier', entry.supplier],
    ['Payment method', entry.method],
    ['Reference', entry.reference],
    ['Instalment due', entry.dueDate && formatDate(entry.dueDate)],
    ['Notes', entry.notes],
  ];

  return (
    <Screen>
      <Card>
        <Text variant="label" color="textMuted">
          {KIND_LABEL[entry.kind]}
        </Text>
        <Text variant="title">{formatLKR(entry.amount)}</Text>
        <Text>{entry.memo}</Text>
        {reversal && <Text color="warning">{`Reversed by ${reversal.no}. It no longer counts.`}</Text>}
        <Divider />
        <Row label="Number" value={entry.no} />
        <Row label="Date" value={formatDate(entry.date)} />
        {optional.map(([label, value]) => value && <Row key={label} label={label} value={value} />)}
      </Card>

      {HAS_RECEIPT.has(entry.kind) && !reversal && (
        <Button
          label="Share receipt PDF"
          icon="receipt"
          disabled={busy}
          onPress={() => submit(() => sharePdf(`Receipt ${entry.no}`, receiptHtml(state, entry)))}
        />
      )}
      {error && <Text color="danger">{error}</Text>}

      {(booking || bike || loan || related.length > 0) && (
        <Section title="Linked to">
          {booking && (
            <ListRow
              icon="ticket-confirmation-outline"
              title={booking.no}
              subtitle={state.customers[booking.customerId]?.name}
              onPress={() => navigation.push('BookingDetail', { id: booking.id })}
            />
          )}
          {bike && (
            <ListRow
              icon="motorbike"
              title={bike.registration}
              onPress={() => navigation.push('BikeDetail', { id: bike.id })}
            />
          )}
          {loan && (
            <ListRow
              icon="bank-outline"
              title={loan.provider}
              subtitle={loan.no}
              onPress={() => navigation.push('LoanDetail', { id: loan.id })}
            />
          )}
          {related.map((e) => (
            <EntryRow key={e.id} entry={e} onPress={() => navigation.push('EntryDetail', { id: e.id })} />
          ))}
        </Section>
      )}

      <Section title="Accounting entry">
        <Card>
          {entry.lines.map((line, i) => (
            <Row
              key={i}
              label={`${line.debit > 0 ? 'Debit' : 'Credit'} ${state.accounts[line.accountId]?.name ?? ''}`}
              value={formatLKR(line.debit || line.credit)}
            />
          ))}
          <Divider />
          <Row strong label="Total each side" value={formatLKR(entry.totalDebit)} />
        </Card>
      </Section>

      <Attachments ownerType="entries" ownerId={entry.id} kinds={['receipt']} title="Receipts and bills" />

      {canReverse(entry, entries) && !reversed.has(entry.id) && (
        <Button label="Reverse this transaction" variant="danger" onPress={() => setReversing(true)} />
      )}
      <Sheet
        visible={reversing}
        title={`Reverse ${entry.no}?`}
        message="Use this to correct a mistake. The original stays in the books and an opposite entry cancels it. Then enter the correct transaction."
        confirmLabel="Reverse"
        danger
        onConfirm={async () => {
          await run((tx) => reverseEntry(tx, entry.id, reason));
          setReversing(false);
        }}
        onClose={() => setReversing(false)}>
        <Field label="Reason" value={reason} onChangeText={setReason} placeholder="Wrong amount" />
      </Sheet>
    </Screen>
  );
}
