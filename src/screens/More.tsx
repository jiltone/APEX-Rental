import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Button } from '../components/Button';
import { Section } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Field } from '../components/Field';
import type { IconName } from '../components/Icon';
import { ListRow } from '../components/ListRow';
import { ListScreen, Screen, TabScreen } from '../components/Screen';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { askForNotifications, notificationsAllowed, scheduleReminders } from '../data/notifications';
import { allReminders, dueReminders, reminderStatus, search, type Reminder } from '../domain/insights';
import { RuleError } from '../domain/ledger';
import type { ReminderKind } from '../domain/types';
import { formatDate } from '../lib/dates';
import { useSubmit } from '../lib/useSubmit';
import type { ScreenProps } from '../navigation/types';

export function MoreScreen({ navigation }: ScreenProps<'Root'>) {
  const { state, today } = useApp();
  const due = dueReminders(state, today).length;
  return (
    <TabScreen title="More" subtitle={state.settings.main.businessName}>
      <ListRow
        icon="magnify"
        title="Search"
        subtitle="Bikes, customers, bookings and payments"
        onPress={() => navigation.navigate('Search')}
      />
      <ListRow
        icon="bell-outline"
        title="Reminders"
        badge={due > 0 ? { label: `${due} due`, tone: 'warning' } : undefined}
        onPress={() => navigation.navigate('Reminders')}
      />
      <Section title="Money">
        <ListRow
          icon="cash-multiple"
          title="Customer payments"
          subtitle="Payments, deposits and refunds"
          onPress={() => navigation.navigate('Transactions', { customerMoney: true })}
        />
        <ListRow
          icon="chart-line"
          title="Income and expenses"
          subtitle="Record money in, money out and bills"
          onPress={() => navigation.navigate('IncomeExpenses')}
        />
        <ListRow
          icon="bank-outline"
          title="Loans and finance"
          subtitle="Balances and instalments"
          onPress={() => navigation.navigate('Loans')}
        />
        <ListRow
          icon="format-list-bulleted"
          title="All transactions"
          onPress={() => navigation.navigate('Transactions')}
        />
      </Section>
      <Section title="Records">
        <ListRow
          icon="file-chart-outline"
          title="Reports"
          subtitle="18 reports, as PDF or Excel"
          onPress={() => navigation.navigate('Reports')}
        />
        <ListRow
          icon="book-open-variant"
          title="Accounting"
          subtitle="Accounts, journal and checks"
          onPress={() => navigation.navigate('Accounting')}
        />
        <ListRow icon="cog-outline" title="Settings" onPress={() => navigation.navigate('Settings')} />
      </Section>
    </TabScreen>
  );
}

export const REMINDER_ICON: Record<ReminderKind, IconName> = {
  insurance: 'shield-check-outline',
  licence: 'card-text-outline',
  service: 'wrench-outline',
  return: 'keyboard-return',
  payment: 'cash-clock',
  loan: 'bank-outline',
};

export function RemindersScreen({ navigation }: ScreenProps<'Reminders'>) {
  const { state, today } = useApp();
  const { submit, busy, error } = useSubmit();
  const [allowed, setAllowed] = useState(true);
  const all = allReminders(state);
  const due = all.filter((r) => r.from <= today);
  const later = all.filter((r) => r.from > today);

  useEffect(() => {
    notificationsAllowed().then(setAllowed, () => setAllowed(false));
  }, []);

  const allow = async () => {
    if (!(await askForNotifications())) {
      throw new RuleError('Notifications are blocked. Allow them for APEX Rental in your phone’s settings.');
    }
    setAllowed(true);
    await scheduleReminders(all, state.settings.main.reminderHour);
  };
  const row = (r: Reminder) => (
    <ListRow
      key={r.id}
      icon={REMINDER_ICON[r.kind]}
      title={r.title}
      subtitle={`${r.detail}, ${formatDate(r.date)}`}
      badge={reminderStatus(r, today)}
      onPress={() => navigation.navigate(r.link.screen, { id: r.link.id })}
    />
  );

  return (
    <Screen>
      {!allowed && Platform.OS !== 'web' && (
        <Button label="Turn on phone notifications" icon="bell-ring-outline" disabled={busy} onPress={() => submit(allow)} />
      )}
      {error && <Text color="danger">{error}</Text>}
      {all.length === 0 && (
        <EmptyState
          icon="bell-check-outline"
          title="Nothing to remind you about"
          message="Add insurance, licence and service dates to your bikes and they will show here."
        />
      )}
      {due.length > 0 && <Section title="Due now">{due.map(row)}</Section>}
      {later.length > 0 && <Section title="Coming up">{later.map(row)}</Section>}
      <Button
        label="Reminder settings"
        variant="secondary"
        icon="cog-outline"
        onPress={() => navigation.navigate('ReminderSettings')}
      />
    </Screen>
  );
}

export function SearchScreen({ navigation }: ScreenProps<'Search'>) {
  const { state } = useApp();
  const [query, setQuery] = useState('');
  return (
    <ListScreen
      controls={
        <Field
          label="Search everything"
          value={query}
          onChangeText={setQuery}
          placeholder="Name, registration, phone or number"
          autoFocus
          autoCorrect={false}
        />
      }
      items={search(state, query)}
      renderItem={({ id, screen, title, subtitle }) => (
        <ListRow title={title} subtitle={subtitle} onPress={() => navigation.navigate(screen, { id })} />
      )}
      empty={
        query.trim().length < 2 ? (
          <EmptyState icon="magnify" title="Find any record" message="Type at least two letters or numbers." />
        ) : (
          <EmptyState icon="magnify-close" title="Nothing found" message="Check the spelling or try part of the number." />
        )
      }
    />
  );
}
