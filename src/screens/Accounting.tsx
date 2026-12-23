import { useLayoutEffect, useState } from 'react';
import { Button } from '../components/Button';
import { Card, Divider, Row, Section } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { AmountField, Field } from '../components/Field';
import { Choice, DateField, Form, moneyAccounts } from '../components/Inputs';
import { ListRow } from '../components/ListRow';
import { NotFound } from '../components/NotFound';
import { PeriodPicker, usePeriod } from '../components/Period';
import { ListScreen, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { manualEntry } from '../domain/commands/money';
import { closePeriod, openingBalance, reconcile, saveAccount } from '../domain/commands/setup';
import { balances } from '../domain/ledger';
import { checkBooks } from '../domain/statements';
import type { Account, AccountType } from '../domain/types';
import { addMonths, dateOf, formatDate, monthOf, shortMonth, timeOf } from '../lib/dates';
import { formatLKR, toCents } from '../lib/money';
import { usePatch } from '../lib/usePatch';
import type { ScreenProps } from '../navigation/types';

const TYPES: { id: AccountType; label: string }[] = [
  { id: 'asset', label: 'Assets' },
  { id: 'liability', label: 'Liabilities' },
  { id: 'equity', label: 'Owner’s equity' },
  { id: 'income', label: 'Income' },
  { id: 'expense', label: 'Expenses' },
];

/** Balance with the sign people expect: credits are positive for liabilities, equity and income. */
const naturalSign = ({ type }: Account) => (type === 'asset' || type === 'expense' ? 1 : -1);
const byCode = (a: Account, b: Account) => a.code.localeCompare(b.code);

export function AccountingScreen({ navigation }: ScreenProps<'Accounting'>) {
  const { state, today, run } = useApp();
  const [closing, setClosing] = useState(false);
  const [problems, setProblems] = useState<string[]>();
  const ledger = balances(state);
  const { closedThrough } = state.settings.main;
  const lastMonth = addMonths(monthOf(today), -1);
  const canClose = !closedThrough || monthOf(closedThrough) < lastMonth;

  return (
    <Screen>
      <Section title="Work">
        <ListRow
          icon="notebook-edit-outline"
          title="Journal entry"
          subtitle="For adjustments your accountant asks for"
          onPress={() => navigation.navigate('JournalForm')}
        />
        <ListRow
          icon="bank-check"
          title="Reconcile cash or bank"
          subtitle="Compare the books with your statement"
          onPress={() => navigation.navigate('Reconcile')}
        />
        <ListRow
          icon="flag-outline"
          title="Opening balance"
          subtitle="Money and debts from before you used this app"
          onPress={() => navigation.navigate('OpeningBalance')}
        />
        <ListRow icon="history" title="Change history" onPress={() => navigation.navigate('AuditLog')} />
      </Section>

      <Section title="Control">
        <Card>
          <Row label="Books locked up to" value={closedThrough ? formatDate(closedThrough) : 'Not locked'} />
          {problems && (
            <Text color={problems.length ? 'danger' : 'success'}>
              {problems.length
                ? `Problems found: ${problems.join('. ')}. Restore your latest backup or ask for support.`
                : 'Every entry balances, and assets equal liabilities plus equity.'}
            </Text>
          )}
        </Card>
        <Button label="Check the books" variant="secondary" onPress={() => setProblems(checkBooks(state))} />
        {canClose && (
          <Button
            label={`Lock books up to ${shortMonth(lastMonth)} ${lastMonth.slice(0, 4)}`}
            variant="secondary"
            onPress={() => setClosing(true)}
          />
        )}
      </Section>

      {TYPES.map((type) => (
        <Section key={type.id} title={type.label}>
          {Object.values(state.accounts)
            .filter((a) => a.type === type.id)
            .sort(byCode)
            .map((account) => (
              <ListRow
                key={account.id}
                title={account.name}
                subtitle={account.active ? account.code : `${account.code}, not in use`}
                value={formatLKR(naturalSign(account) * ledger.of(account.id) + 0)}
                onPress={() => navigation.navigate('AccountDetail', { id: account.id })}
              />
            ))}
        </Section>
      ))}
      <Button label="Add account" icon="plus" variant="secondary" onPress={() => navigation.navigate('AccountForm')} />

      <Sheet
        visible={closing}
        title="Lock these books?"
        message="Entries in the locked months cannot be added to or reversed in place. This cannot be undone. Do it after your accountant has checked the figures."
        confirmLabel="Lock books"
        danger
        onConfirm={async () => {
          await run((tx) => closePeriod(tx, lastMonth));
          setClosing(false);
        }}
        onClose={() => setClosing(false)}
      />
    </Screen>
  );
}

export function AccountDetailScreen({ route, navigation }: ScreenProps<'AccountDetail'>) {
  const { state } = useApp();
  const period = usePeriod('month');
  const account = state.accounts[route.params.id];
  if (!account) return <NotFound />;

  const sign = naturalSign(account);
  const all = Object.values(state.entries)
    .map((entry) => ({
      id: entry.id,
      entry,
      change: sign * entry.lines.reduce((sum, l) => sum + (l.accountId === account.id ? l.debit - l.credit : 0), 0),
    }))
    .filter(({ entry }) => entry.lines.some((l) => l.accountId === account.id));
  const { from, to } = period.range;
  const total = (rows: typeof all) => rows.reduce((sum, r) => sum + r.change, 0);
  const items = all
    .filter(({ entry }) => entry.date >= from && entry.date <= to)
    .sort((a, b) => b.entry.date.localeCompare(a.entry.date) || b.entry.no.localeCompare(a.entry.no, 'en', { numeric: true }));

  return (
    <ListScreen
      controls={
        <>
          <Card>
            <Text variant="heading">{account.name}</Text>
            <Row label="Code" value={account.code} />
            <Row label="At start" value={formatLKR(total(all.filter(({ entry }) => entry.date < from)))} />
            <Row label="Change" value={formatLKR(total(items))} />
            <Divider />
            <Row strong label="At end" value={formatLKR(total(all.filter(({ entry }) => entry.date <= to)))} />
          </Card>
          <Button
            label="Edit account"
            variant="secondary"
            icon="pencil-outline"
            onPress={() => navigation.navigate('AccountForm', { id: account.id })}
          />
          <PeriodPicker period={period} presets={['month', 'lastMonth', 'year', 'any', 'custom']} />
        </>
      }
      items={items}
      renderItem={({ entry, change }) => (
        <ListRow
          title={entry.memo}
          subtitle={`${formatDate(entry.date)} · ${entry.no}`}
          value={formatLKR(change)}
          onPress={() => navigation.navigate('EntryDetail', { id: entry.id })}
        />
      )}
      empty={<EmptyState icon="book-open-outline" title="No entries" message="Nothing in this account for these dates." />}
    />
  );
}

export function AccountFormScreen({ route, navigation }: ScreenProps<'AccountForm'>) {
  const { state, run } = useApp();
  const id = route.params?.id;
  const account = id ? state.accounts[id] : undefined;
  const [f, set] = usePatch(() => ({
    code: account?.code ?? '',
    name: account?.name ?? '',
    type: account?.type ?? ('asset' as AccountType),
    money: account?.money ?? ('none' as 'none' | 'cash' | 'bank'),
    active: account?.active === false ? 'no' : ('yes' as 'yes' | 'no'),
  }));

  useLayoutEffect(() => {
    if (id) navigation.setOptions({ title: 'Edit account' });
  }, [id, navigation]);

  const save = async () => {
    const money = f.type === 'asset' && f.money !== 'none' ? f.money : null;
    await run((tx) => saveAccount(tx, { ...f, id, money, active: f.active === 'yes' }));
    navigation.goBack();
  };

  return (
    <Form submitLabel="Save account" onSubmit={save}>
      <Field label="Code" value={f.code} onChangeText={(code) => set({ code })} keyboardType="number-pad" />
      <Field label="Name" value={f.name} onChangeText={(name) => set({ name })} placeholder="Savings account" />
      {!account?.system && (
        <>
          <Choice label="Type" options={TYPES} value={f.type} onChange={(type) => set({ type })} />
          {f.type === 'asset' && (
            <Choice
              label="Does it hold money?"
              options={[
                { id: 'none', label: 'No' },
                { id: 'cash', label: 'Cash' },
                { id: 'bank', label: 'Bank' },
              ]}
              value={f.money}
              onChange={(money) => set({ money })}
            />
          )}
          <Choice
            label="In use"
            options={[
              { id: 'yes', label: 'Yes' },
              { id: 'no', label: 'No' },
            ]}
            value={f.active}
            onChange={(active) => set({ active })}
          />
        </>
      )}
      {account?.system && (
        <Text variant="caption" color="textMuted">
          Automatic entries use this account, so only its code and name can change.
        </Text>
      )}
    </Form>
  );
}

interface JournalLine {
  accountId: string | undefined;
  side: 'debit' | 'credit';
  amount: string;
}

export function JournalFormScreen({ navigation }: ScreenProps<'JournalForm'>) {
  const { state, today, run } = useApp();
  const [date, setDate] = useState(today);
  const [memo, setMemo] = useState('');
  const [lines, setLines] = useState<JournalLine[]>([
    { accountId: undefined, side: 'debit', amount: '' },
    { accountId: undefined, side: 'credit', amount: '' },
  ]);
  const [picking, setPicking] = useState<number>();
  const change = (index: number, patch: Partial<JournalLine>) =>
    setLines((all) => all.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  const total = (side: JournalLine['side']) =>
    lines.reduce((sum, l) => sum + (l.side === side ? toCents(l.amount) : 0), 0);
  const gap = total('debit') - total('credit');

  const save = async () => {
    const used = lines.filter((l) => l.accountId && toCents(l.amount) > 0);
    await run((tx) =>
      manualEntry(tx, {
        date,
        memo,
        lines: used.map(({ accountId, side, amount }) => ({
          accountId: accountId!,
          debit: side === 'debit' ? toCents(amount) : 0,
          credit: side === 'credit' ? toCents(amount) : 0,
        })),
      }),
    );
    navigation.goBack();
  };

  return (
    <Form submitLabel="Save entry" onSubmit={save}>
      <DateField label="Date" value={date} onChange={setDate} />
      <Field label="Description" value={memo} onChangeText={setMemo} />
      {lines.map((line, i) => (
        <Card key={i}>
          <Button
            label={line.accountId ? state.accounts[line.accountId].name : 'Choose account'}
            variant="secondary"
            onPress={() => setPicking(i)}
          />
          <Choice
            options={[
              { id: 'debit', label: 'Debit' },
              { id: 'credit', label: 'Credit' },
            ]}
            value={line.side}
            onChange={(side) => change(i, { side })}
          />
          <AmountField label="Amount" value={line.amount} onChangeText={(amount) => change(i, { amount })} />
        </Card>
      ))}
      <Button
        label="Add a line"
        icon="plus"
        variant="secondary"
        onPress={() => setLines((all) => [...all, { accountId: undefined, side: 'debit', amount: '' }])}
      />
      <Card>
        <Row label="Debits" value={formatLKR(total('debit'))} />
        <Row label="Credits" value={formatLKR(total('credit'))} />
        <Row strong label="Difference" value={formatLKR(gap)} color={gap === 0 ? 'success' : 'danger'} />
      </Card>
      <AccountPicker
        visible={picking !== undefined}
        onPick={(accountId) => {
          change(picking!, { accountId });
          setPicking(undefined);
        }}
        onClose={() => setPicking(undefined)}
      />
    </Form>
  );
}

interface PickerProps {
  visible: boolean;
  onPick: (accountId: string) => void;
  onClose: () => void;
}

function AccountPicker({ visible, onPick, onClose }: PickerProps) {
  const { state } = useApp();
  const [choice, setChoice] = useState<string>();
  return (
    <Sheet
      visible={visible}
      title="Choose account"
      confirmLabel="Use this account"
      confirmDisabled={!choice}
      onConfirm={async () => onPick(choice!)}
      onClose={onClose}>
      {TYPES.map((type) => (
        <Choice
          key={type.id}
          label={type.label}
          options={Object.values(state.accounts)
            .filter((a) => a.type === type.id && a.active)
            .sort(byCode)
            .map((a) => ({ id: a.id, label: a.name }))}
          value={choice}
          onChange={setChoice}
        />
      ))}
    </Sheet>
  );
}

const HAS_OWN_PAGE = new Set([
  'vehicles', 'accumulated', 'loans', 'finance', 'deposits', 'advances', 'unearned', 'receivable', 'capital',
]);

export function OpeningBalanceScreen({ navigation }: ScreenProps<'OpeningBalance'>) {
  const { state, run } = useApp();
  const [f, set] = usePatch({ accountId: 'cash', amount: '', notes: '' });
  const accounts = Object.values(state.accounts)
    .filter((a) => a.active && a.type !== 'income' && a.type !== 'expense' && !HAS_OWN_PAGE.has(a.id))
    .sort(byCode);

  const save = async () => {
    await run((tx) => openingBalance(tx, { ...f, amount: toCents(f.amount) }));
    navigation.goBack();
  };

  return (
    <Form submitLabel="Save opening balance" onSubmit={save}>
      <Text color="textMuted">
        {`Enter what you had on ${formatDate(state.settings.main.booksStart)}, when these books start. Enter bike values on each bike’s page and debts under Loans and finance.`}
      </Text>
      <Choice
        label="Account"
        options={accounts.map((a) => ({ id: a.id, label: a.name }))}
        value={f.accountId}
        onChange={(accountId) => set({ accountId })}
      />
      <AmountField label="Amount" value={f.amount} onChangeText={(amount) => set({ amount })} />
      <Field label="Notes (optional)" value={f.notes} onChangeText={(notes) => set({ notes })} />
    </Form>
  );
}

export function ReconcileScreen(_: ScreenProps<'Reconcile'>) {
  const { state, today, run } = useApp();
  const [f, set] = usePatch({ accountId: 'bank', date: today, balance: '', overdrawn: 'no' as 'no' | 'yes', notes: '' });
  const past = Object.values(state.reconciliations).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const books = Object.values(state.entries)
    .filter((e) => e.date <= f.date)
    .flatMap((e) => e.lines)
    .reduce((sum, l) => sum + (l.accountId === f.accountId ? l.debit - l.credit : 0), 0);
  const statement = (f.overdrawn === 'yes' ? -1 : 1) * toCents(f.balance);
  const gap = statement - books;

  const save = async () => {
    const { accountId, date, notes } = f;
    await run((tx) => reconcile(tx, { accountId, date, statementBalance: statement, notes }));
    set({ balance: '', notes: '' });
  };

  return (
    <Form submitLabel="Save this check" onSubmit={save}>
      <Choice
        label="Account"
        options={moneyAccounts(state).map((a) => ({ id: a.id, label: a.name }))}
        value={f.accountId}
        onChange={(accountId) => set({ accountId })}
      />
      <DateField label="Statement date" value={f.date} onChange={(date) => set({ date })} />
      <AmountField
        label="Balance on the statement, or cash counted"
        value={f.balance}
        onChangeText={(balance) => set({ balance })}
      />
      <Choice
        label="Is the account overdrawn?"
        options={[
          { id: 'no', label: 'No' },
          { id: 'yes', label: 'Yes' },
        ]}
        value={f.overdrawn}
        onChange={(overdrawn) => set({ overdrawn })}
      />
      <Card>
        <Row label="Balance in the books" value={formatLKR(books)} />
        <Divider />
        <Row strong label="Difference" value={formatLKR(gap)} color={gap === 0 ? 'success' : 'warning'} />
        {gap !== 0 && (
          <Text variant="caption" color="textMuted">
            Look for missing bank charges, interest, or payments not yet entered. Record them, then check again.
          </Text>
        )}
      </Card>
      <Field label="Notes (optional)" value={f.notes} onChangeText={(notes) => set({ notes })} />
      {past.length > 0 && (
        <Section title="Earlier checks">
          {past.map((r) => {
            const difference = r.statementBalance - r.bookBalance;
            return (
              <ListRow
                key={r.id}
                title={state.accounts[r.accountId]?.name ?? ''}
                subtitle={`${formatDate(r.date)} · ${formatLKR(r.statementBalance)}`}
                badge={
                  difference === 0
                    ? { label: 'Matched', tone: 'success' }
                    : { label: `${formatLKR(difference)} out`, tone: 'warning' }
                }
              />
            );
          })}
        </Section>
      )}
    </Form>
  );
}

export function AuditLogScreen(_: ScreenProps<'AuditLog'>) {
  const { state } = useApp();
  const period = usePeriod('month');
  const { from, to } = period.range;
  const items = Object.values(state.audit)
    .map((record) => ({ ...record, at: new Date(record.createdAt) }))
    .filter(({ at }) => dateOf(at) >= from && dateOf(at) <= to)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return (
    <ListScreen
      controls={<PeriodPicker period={period} presets={['month', 'day', 'lastMonth', 'any', 'custom']} />}
      items={items}
      renderItem={({ action, detail, at }) => (
        <ListRow title={action} subtitle={`${formatDate(dateOf(at))}, ${timeOf(at)} · ${detail}`} />
      )}
      empty={<EmptyState icon="history" title="No changes" message="Nothing was changed in this period." />}
    />
  );
}
