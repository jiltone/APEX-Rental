import { useEffect, useState } from 'react';
import { Button } from '../components/Button';
import { Card, Section } from '../components/Card';
import { AmountField, Field } from '../components/Field';
import type { IconName } from '../components/Icon';
import { Choice, DateField, Form, type Option } from '../components/Inputs';
import { ListRow } from '../components/ListRow';
import { Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { saveSettings } from '../domain/commands/setup';
import { RuleError } from '../domain/ledger';
import type { ExpenseCategory, ReminderKind, Settings } from '../domain/types';
import { formatDate, shortMonth } from '../lib/dates';
import { toCents, toInput } from '../lib/money';
import { toNumber } from '../lib/number';
import { useSubmit } from '../lib/useSubmit';
import { usePatch } from '../lib/usePatch';
import type { ScreenProps, StackParams } from '../navigation/types';
import { useThemeChoice, type ThemeChoice } from '../theme/ThemeContext';
import { METHODS } from './Bikes';
import { phoneHasLock } from './Gate';

/** Current settings, and a save that returns to the previous screen. */
function useSettings(goBack: () => void) {
  const { state, run } = useApp();
  const save = async (patch: Partial<Settings>) => {
    await run((tx) => saveSettings(tx, patch));
    goBack();
  };
  return { settings: state.settings.main, save };
}

const YES_NO = [
  { id: 'yes', label: 'Yes' },
  { id: 'no', label: 'No' },
] as const;

type SettingsPage = Extract<keyof StackParams, `${string}Settings` | 'Backup'>;

const MENU: { screen: Exclude<SettingsPage, 'Settings'>; icon: IconName; title: string; about: string }[] = [
  { screen: 'BusinessSettings', icon: 'store-outline', title: 'Business and agreement', about: 'Name, contacts and rental terms' },
  { screen: 'RentalSettings', icon: 'cash-multiple', title: 'Rates and charges', about: 'Default rates, deposit and late fees' },
  { screen: 'AccountingSettings', icon: 'calculator', title: 'Accounting and tax', about: 'Financial year, depreciation and tax rates' },
  { screen: 'ListSettings', icon: 'tag-outline', title: 'Categories and methods', about: 'Expense categories and payment methods' },
  { screen: 'ReminderSettings', icon: 'bell-outline', title: 'Reminders', about: 'What to remind you about, and when' },
  { screen: 'SecuritySettings', icon: 'lock-outline', title: 'App lock', about: 'How soon the app locks itself' },
  { screen: 'Backup', icon: 'cloud-outline', title: 'Backup and account', about: 'Backup files and sign-out' },
];

const THEMES: Option<ThemeChoice>[] = [
  { id: 'dark', label: 'Dark', icon: 'weather-night' },
  { id: 'light', label: 'Light', icon: 'white-balance-sunny' },
  { id: 'system', label: 'Same as phone', icon: 'cellphone' },
];

export function SettingsScreen({ navigation }: ScreenProps<'Settings'>) {
  const { choice, choose } = useThemeChoice();
  return (
    <Screen>
      <Choice label="Theme" options={THEMES} value={choice} onChange={choose} />
      {MENU.map(({ screen, icon, title, about }) => (
        <ListRow key={screen} icon={icon} title={title} subtitle={about} onPress={() => navigation.navigate(screen)} />
      ))}
    </Screen>
  );
}

export function BusinessSettingsScreen({ navigation }: ScreenProps<'BusinessSettings'>) {
  const { settings, save } = useSettings(navigation.goBack);
  const { businessName, ownerName, phone, email, address, agreementTerms } = settings;
  const [f, set] = usePatch({ businessName, ownerName, phone, email, address, agreementTerms });
  return (
    <Form
      submitLabel="Save"
      onSubmit={async () => {
        if (!f.businessName.trim()) throw new RuleError('Enter the business name.');
        await save(f);
      }}>
      <Field label="Business name" value={f.businessName} onChangeText={(text) => set({ businessName: text })} />
      <Field label="Owner name" value={f.ownerName} onChangeText={(text) => set({ ownerName: text })} autoCapitalize="words" />
      <Field label="Phone" value={f.phone} onChangeText={(text) => set({ phone: text })} keyboardType="phone-pad" />
      <Field
        label="Email"
        value={f.email}
        onChangeText={(text) => set({ email: text })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Field label="Address" value={f.address} onChangeText={(text) => set({ address: text })} multiline />
      <Field
        label="Rental agreement terms"
        value={f.agreementTerms}
        onChangeText={(text) => set({ agreementTerms: text })}
        multiline
        hint="Printed on every agreement. Ask a lawyer to check them."
      />
    </Form>
  );
}

export function RentalSettingsScreen({ navigation }: ScreenProps<'RentalSettings'>) {
  const { settings, save } = useSettings(navigation.goBack);
  const [f, set] = usePatch({
    daily: toInput(settings.rates.daily),
    weekly: toInput(settings.rates.weekly),
    monthly: toInput(settings.rates.monthly),
    deposit: toInput(settings.defaultDeposit),
    lateFee: toInput(settings.lateFeePerDay),
    grace: String(settings.lateGraceHours),
  });

  const submit = async () => {
    const rates = { daily: toCents(f.daily), weekly: toCents(f.weekly), monthly: toCents(f.monthly) };
    if (Object.values(rates).some((rate) => rate <= 0)) throw new RuleError('Enter daily, weekly and monthly rates.');
    const lateGraceHours = toNumber(f.grace);
    if (!(lateGraceHours >= 0 && lateGraceHours < 24)) throw new RuleError('Enter grace hours from 0 to 23.');
    await save({ rates, defaultDeposit: toCents(f.deposit), lateFeePerDay: toCents(f.lateFee), lateGraceHours });
  };

  return (
    <Form submitLabel="Save" onSubmit={submit}>
      <Section title="Rates for new bikes">
        <Text variant="caption" color="textMuted">
          Bikes you already added keep their own rates. Change those on each bike’s page.
        </Text>
        <AmountField label="Daily" value={f.daily} onChangeText={(daily) => set({ daily })} />
        <AmountField label="Weekly (7 days)" value={f.weekly} onChangeText={(weekly) => set({ weekly })} />
        <AmountField label="Monthly (30 days)" value={f.monthly} onChangeText={(monthly) => set({ monthly })} />
      </Section>
      <AmountField
        label="Usual security deposit"
        value={f.deposit}
        onChangeText={(deposit) => set({ deposit })}
      />
      <Section title="Late returns">
        <AmountField
          label="Late fee per day"
          value={f.lateFee}
          onChangeText={(lateFee) => set({ lateFee })}
          hint="Leave empty to charge the bike’s daily rate"
        />
        <Field
          label="Grace period (hours)"
          value={f.grace}
          onChangeText={(grace) => set({ grace })}
          keyboardType="number-pad"
          hint="No late fee within this time"
        />
      </Section>
    </Form>
  );
}

export function AccountingSettingsScreen({ navigation }: ScreenProps<'AccountingSettings'>) {
  const { state } = useApp();
  const { settings, save } = useSettings(navigation.goBack);
  const started = Object.keys(state.entries).length > 0;
  const [f, set] = usePatch(() => ({
    booksStart: settings.booksStart,
    yearStart: String(settings.financialYearStart),
    policy: settings.revenuePolicy,
    method: settings.depreciation.method,
    life: String(settings.depreciation.lifeMonths),
    reducing: String(settings.depreciation.reducingRatePct),
    addBack: settings.taxAddBackDepreciation ? ('yes' as const) : ('no' as const),
    bands: settings.taxBands.map((b) => ({ width: b.width === null ? '' : toInput(b.width), rate: String(b.ratePct) })),
  }));
  const band = (index: number, patch: { width?: string; rate?: string }) =>
    set({ bands: f.bands.map((b, i) => (i === index ? { ...b, ...patch } : b)) });

  const submit = async () => {
    const depreciation = { method: f.method, lifeMonths: toNumber(f.life), reducingRatePct: toNumber(f.reducing) };
    if (!(depreciation.lifeMonths >= 1)) throw new RuleError('Enter a useful life of at least one month.');
    if (!(depreciation.reducingRatePct > 0 && depreciation.reducingRatePct <= 100)) {
      throw new RuleError('Enter a yearly depreciation rate between 0 and 100%.');
    }
    const taxBands = f.bands.map((b, i) => {
      const last = i === f.bands.length - 1;
      const ratePct = toNumber(b.rate);
      if (!(ratePct >= 0 && ratePct <= 100)) throw new RuleError(`Enter a rate from 0 to 100% for tax band ${i + 1}.`);
      if (!last && toCents(b.width) <= 0) throw new RuleError(`Enter the income covered by tax band ${i + 1}.`);
      return { width: toCents(b.width) || null, ratePct };
    });
    await save({
      booksStart: f.booksStart,
      financialYearStart: Number(f.yearStart),
      revenuePolicy: f.policy,
      depreciation,
      taxBands,
      taxAddBackDepreciation: f.addBack === 'yes',
    });
  };

  return (
    <Form submitLabel="Save" onSubmit={submit}>
      <Text color="textMuted">Check these with your accountant before you start entering transactions.</Text>
      {started ? (
        <Card>
          <Text>{`Books start on ${formatDate(settings.booksStart)}`}</Text>
          <Text variant="caption" color="textMuted">
            This is fixed once transactions are recorded.
          </Text>
        </Card>
      ) : (
        <DateField label="Books start on" value={f.booksStart} onChange={(booksStart) => set({ booksStart })} />
      )}
      <Choice
        label="Financial year starts in"
        options={Array.from({ length: 12 }, (_, i) => ({
          id: String(i + 1),
          label: shortMonth(`2000-${String(i + 1).padStart(2, '0')}`),
        }))}
        value={f.yearStart}
        onChange={(yearStart) => set({ yearStart })}
      />
      <Choice
        label="Count rental income"
        options={[
          { id: 'daily', label: 'Each day of the rental' },
          { id: 'on_return', label: 'When the bike is returned' },
        ]}
        value={f.policy}
        onChange={(policy) => set({ policy })}
      />
      <Section title="Depreciation for new bikes">
        <Choice options={METHODS} value={f.method} onChange={(method) => set({ method })} />
        <Field
          label="Useful life (months)"
          value={f.life}
          onChangeText={(life) => set({ life })}
          keyboardType="number-pad"
        />
        <Field
          label="Yearly rate, if % of book value"
          value={f.reducing}
          onChangeText={(reducing) => set({ reducing })}
          keyboardType="decimal-pad"
        />
      </Section>
      <Section title="Income tax">
        <Text variant="caption" color="textMuted">
          No tax rates are built in, because they change. Enter the current yearly bands from your accountant, lowest
          first. Leave the last band’s income empty so it covers everything above.
        </Text>
        {f.bands.map((b, i) => (
          <Card key={i}>
            <AmountField
              label={`Band ${i + 1}: income covered`}
              value={b.width}
              onChangeText={(width) => band(i, { width })}
              placeholder="Everything above"
            />
            <Field
              label="Rate (%)"
              value={b.rate}
              onChangeText={(rate) => band(i, { rate })}
              keyboardType="decimal-pad"
            />
            <Button
              label="Remove band"
              variant="secondary"
              onPress={() => set({ bands: f.bands.filter((_, n) => n !== i) })}
            />
          </Card>
        ))}
        <Button
          label="Add tax band"
          icon="plus"
          variant="secondary"
          onPress={() => set({ bands: [...f.bands, { width: '', rate: '' }] })}
        />
        <Choice
          label="Add depreciation back before working out tax?"
          options={[...YES_NO]}
          value={f.addBack}
          onChange={(addBack) => set({ addBack })}
        />
      </Section>
    </Form>
  );
}

type EditedCategory = Pick<ExpenseCategory, 'name' | 'accountId' | 'active'> & { id?: string };

export function ListSettingsScreen(_: ScreenProps<'ListSettings'>) {
  const { state, run } = useApp();
  const { expenseCategories, paymentMethods } = state.settings.main;
  const [category, setCategory] = useState<EditedCategory>();
  const [method, setMethod] = useState<{ old?: string; name: string }>();
  const accounts = Object.values(state.accounts).filter(
    (a) => a.type === 'expense' && a.active && !['depreciation', 'tax_expense'].includes(a.id),
  );

  const saveCategory = async () => {
    const { id, ...values } = category!;
    const name = values.name.trim();
    if (!name) throw new RuleError('Enter a name.');
    await run((tx) =>
      saveSettings(tx, {
        expenseCategories: id
          ? expenseCategories.map((c) => (c.id === id ? { ...c, ...values, name } : c))
          : [...expenseCategories, { ...values, name, id: tx.clock.newId() }],
      }),
    );
    setCategory(undefined);
  };
  const saveMethods = async (next: string[]) => {
    if (next.some((name) => !name.trim())) throw new RuleError('Enter a name.');
    if (new Set(next.map((name) => name.trim().toLowerCase())).size < next.length) {
      throw new RuleError('That method is already listed.');
    }
    await run((tx) => saveSettings(tx, { paymentMethods: next.map((name) => name.trim()) }));
    setMethod(undefined);
  };

  return (
    <Screen>
      <Section title="Expense categories">
        {expenseCategories.map((c) => (
          <ListRow
            key={c.id}
            title={c.name}
            subtitle={c.active ? state.accounts[c.accountId]?.name : 'Hidden'}
            onPress={() => setCategory(c)}
          />
        ))}
        <Button
          label="Add category"
          icon="plus"
          variant="secondary"
          onPress={() => setCategory({ name: '', accountId: 'overheads', active: true })}
        />
      </Section>
      <Section title="Payment methods">
        {paymentMethods.map((name) => (
          <ListRow key={name} title={name} onPress={() => setMethod({ old: name, name })} />
        ))}
        <Button label="Add payment method" icon="plus" variant="secondary" onPress={() => setMethod({ name: '' })} />
      </Section>

      {category && (
        <Sheet
          visible
          title={category.id ? 'Edit category' : 'Add category'}
          confirmLabel="Save category"
          onConfirm={saveCategory}
          onClose={() => setCategory(undefined)}>
          <Field label="Name" value={category.name} onChangeText={(name) => setCategory({ ...category, name })} />
          <Choice
            label="Account it is recorded in"
            options={accounts.map((a) => ({ id: a.id, label: a.name }))}
            value={category.accountId}
            onChange={(accountId) => setCategory({ ...category, accountId })}
          />
          <Choice
            label="Show when recording expenses"
            options={[...YES_NO]}
            value={category.active ? 'yes' : 'no'}
            onChange={(id) => setCategory({ ...category, active: id === 'yes' })}
          />
        </Sheet>
      )}
      {method && (
        <Sheet
          visible
          title={method.old ? 'Edit payment method' : 'Add payment method'}
          confirmLabel="Save method"
          onConfirm={() =>
            saveMethods(
              method.old
                ? paymentMethods.map((name) => (name === method.old ? method.name : name))
                : [...paymentMethods, method.name],
            )
          }
          onClose={() => setMethod(undefined)}>
          <Field label="Name" value={method.name} onChangeText={(name) => setMethod({ ...method, name })} />
          {method.old && paymentMethods.length > 1 && (
            <RemoveMethod onRemove={() => saveMethods(paymentMethods.filter((name) => name !== method.old))} />
          )}
        </Sheet>
      )}
    </Screen>
  );
}

function RemoveMethod({ onRemove }: { onRemove: () => Promise<void> }) {
  const { submit, busy, error } = useSubmit();
  return (
    <>
      <Button label="Remove this method" variant="danger" disabled={busy} onPress={() => submit(onRemove)} />
      {error && <Text color="danger">{error}</Text>}
    </>
  );
}

const KINDS: { id: ReminderKind; label: string }[] = [
  { id: 'insurance', label: 'Insurance expiry' },
  { id: 'licence', label: 'Revenue licence expiry' },
  { id: 'service', label: 'Service due' },
  { id: 'return', label: 'Bike due back' },
  { id: 'payment', label: 'Unpaid balances' },
  { id: 'loan', label: 'Loan instalments' },
];
const LEAD_DAYS = [0, 1, 3, 7, 14, 30];
const HOURS = [6, 7, 8, 9, 10, 18, 20];

export function ReminderSettingsScreen({ navigation }: ScreenProps<'ReminderSettings'>) {
  const { settings, save } = useSettings(navigation.goBack);
  const [reminders, setReminders] = useState(settings.reminders);
  const [reminderHour, setHour] = useState(settings.reminderHour);
  return (
    <Form submitLabel="Save" onSubmit={() => save({ reminders, reminderHour })}>
      {KINDS.map(({ id, label }) => {
        const { on, leadDays } = reminders[id];
        return (
          <Choice
            key={id}
            label={label}
            options={[
              { id: 'off', label: 'Off' },
              ...LEAD_DAYS.map((days) => ({ id: String(days), label: days === 0 ? 'On the day' : `${days} before` })),
            ]}
            value={on ? String(leadDays) : 'off'}
            onChange={(value) =>
              setReminders({
                ...reminders,
                [id]: value === 'off' ? { on: false, leadDays } : { on: true, leadDays: Number(value) },
              })
            }
          />
        );
      })}
      <Choice
        label="Time of day"
        options={HOURS.map((hour) => ({ id: String(hour), label: `${String(hour).padStart(2, '0')}:00` }))}
        value={String(reminderHour)}
        onChange={(hour) => setHour(Number(hour))}
      />
    </Form>
  );
}

const LOCK_MINUTES = [1, 5, 15, 30, 60];

export function SecuritySettingsScreen({ navigation }: ScreenProps<'SecuritySettings'>) {
  const { settings, save } = useSettings(navigation.goBack);
  const [lockMinutes, setMinutes] = useState(settings.lockMinutes);
  const [secured, setSecured] = useState(true);
  useEffect(() => {
    phoneHasLock().then(setSecured);
  }, []);
  return (
    <Form submitLabel="Save" onSubmit={() => save({ lockMinutes })}>
      {!secured && (
        <Text color="warning">
          This phone has no PIN, fingerprint or face unlock, so the app cannot lock itself. Set one up in your phone’s
          settings to protect customer details.
        </Text>
      )}
      <Choice
        label="Lock after this long without use"
        options={LOCK_MINUTES.map((m) => ({ id: String(m), label: m === 60 ? '1 hour' : `${m} min` }))}
        value={String(lockMinutes)}
        onChange={(m) => setMinutes(Number(m))}
      />
      <Text variant="caption" color="textMuted">
        The app also locks each time it is opened fresh. It opens with your phone’s own fingerprint, face or PIN.
      </Text>
    </Form>
  );
}
