import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp } from '../data/AppData';
import type { PaymentInfo } from '../domain/commands/bookings';
import type { State } from '../domain/types';
import { formatDate } from '../lib/dates';
import { usePatch } from '../lib/usePatch';
import { useSubmit } from '../lib/useSubmit';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Button } from './Button';
import { MonthGrid } from './Calendar';
import { Chip } from './Chip';
import { Field } from './Field';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Screen } from './Screen';
import { Sheet } from './Sheet';
import { Text } from './Text';

export interface Option<T extends string = string> {
  id: T;
  label: string;
  detail?: string;
  icon?: IconName;
  disabled?: boolean;
}

interface ChoiceProps<T extends string> {
  label?: string;
  options: Option<T>[];
  value: T | undefined;
  onChange: (id: T) => void;
  disabled?: boolean;
}

/** Pick one from a wrapping row of chips. */
export function Choice<T extends string>({ label, options, value, onChange, disabled }: ChoiceProps<T>) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.group}>
      {label && (
        <Text variant="label" color="textMuted">
          {label}
        </Text>
      )}
      <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map(({ id, ...option }) => (
          <Chip key={id} {...option} disabled={disabled || option.disabled} selected={id === value} onPress={() => onChange(id)} />
        ))}
      </View>
    </View>
  );
}

interface DateProps {
  label: string;
  value: string;
  onChange: (date: string) => void;
  optional?: boolean;
}

export function DateField({ label, value, onChange, optional }: DateProps) {
  const styles = useStyles(makeStyles);
  const { today } = useApp();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value || today);
  const shown = value ? formatDate(value) : 'Not set';

  const set = (date: string) => {
    onChange(date);
    setOpen(false);
  };

  return (
    <View style={styles.group}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <Pressable
        label={`${label}, ${shown}`}
        onPress={() => {
          setDraft(value || today);
          setOpen(true);
        }}
        style={styles.date}>
        <Text color={value ? 'text' : 'textFaint'}>{shown}</Text>
        <Icon name="calendar-blank-outline" color="textMuted" />
      </Pressable>
      <Sheet
        visible={open}
        title={label}
        confirmLabel={`Set ${formatDate(draft)}`}
        onConfirm={async () => set(draft)}
        onClose={() => setOpen(false)}>
        <MonthGrid initial={draft} isSelected={(day) => day === draft} onPick={setDraft} />
        {optional && value !== '' && <Button label="Clear date" variant="secondary" onPress={() => set('')} />}
      </Sheet>
    </View>
  );
}

interface TimeProps {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
}

export const TimeField = (props: TimeProps) => (
  <Field
    {...props}
    placeholder="09:30"
    keyboardType="numbers-and-punctuation"
    maxLength={5}
    hint="24-hour time, such as 14:30"
  />
);

export const moneyAccounts = (state: State) =>
  Object.values(state.accounts)
    .filter((a) => a.money && a.active)
    .sort((a, b) => a.code.localeCompare(b.code));

/** Suggests the cash account for cash, and a bank account for everything else. */
function accountFor(state: State, method: string, current: string): string {
  const wanted = method.toLowerCase() === 'cash' ? 'cash' : 'bank';
  const accounts = moneyAccounts(state);
  if (accounts.find((a) => a.id === current)?.money === wanted) return current;
  return accounts.find((a) => a.money === wanted)?.id ?? current;
}

export function usePayment(): [PaymentInfo, (patch: Partial<PaymentInfo>) => void] {
  const { state, today } = useApp();
  return usePatch<PaymentInfo>(() => {
    const method = state.settings.main.paymentMethods[0] ?? 'Cash';
    return { method, accountId: accountFor(state, method, 'cash'), reference: '', notes: '', date: today };
  });
}

interface PaymentProps {
  value: PaymentInfo;
  onChange: (patch: Partial<PaymentInfo>) => void;
  /** Wording for the account, e.g. "Paid into" or "Paid from". */
  accountLabel: string;
  hideDate?: boolean;
}

/** Method, account, date and reference for any money movement. */
export function PaymentFields({ value, onChange, accountLabel, hideDate }: PaymentProps) {
  const { state } = useApp();
  return (
    <>
      <Choice
        label="Payment method"
        options={state.settings.main.paymentMethods.map((name) => ({ id: name, label: name }))}
        value={value.method}
        onChange={(method) => onChange({ method, accountId: accountFor(state, method, value.accountId) })}
      />
      <Choice
        label={accountLabel}
        options={moneyAccounts(state).map((a) => ({ id: a.id, label: a.name }))}
        value={value.accountId}
        onChange={(accountId) => onChange({ accountId })}
      />
      {!hideDate && <DateField label="Date" value={value.date} onChange={(date) => onChange({ date })} />}
      <Field
        label="Reference (optional)"
        value={value.reference}
        onChangeText={(reference) => onChange({ reference })}
        placeholder="Slip or transfer number"
        autoCorrect={false}
      />
    </>
  );
}

interface FormProps {
  children: ReactNode;
  submitLabel: string;
  onSubmit: () => Promise<unknown>;
  scrollEnabled?: boolean;
}

/** Form body with one submit button. Problems are explained above the button. */
export function Form({ children, submitLabel, onSubmit, scrollEnabled }: FormProps) {
  const { submit, busy, error } = useSubmit();
  return (
    <Screen scrollEnabled={scrollEnabled}>
      {children}
      {error && (
        <Text color="danger" accessibilityLiveRegion="assertive">
          {error}
        </Text>
      )}
      <Button label={submitLabel} icon="check" disabled={busy} onPress={() => submit(onSubmit)} />
    </Screen>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    group: { gap: spacing.sm },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
    date: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      minHeight: sizes.control,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surface,
      borderRadius: radius.md,
      borderWidth: sizes.hairline,
      borderColor: colors.border,
    },
  });
