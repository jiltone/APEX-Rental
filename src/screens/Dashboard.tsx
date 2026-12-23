import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { LinearGradient } from 'expo-linear-gradient';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Appear } from '../components/Appear';
import { BarChart, RankChart } from '../components/BarChart';
import { BookingCard } from '../components/BookingCard';
import { Button } from '../components/Button';
import { Card, Divider, Row, Section } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Icon, type IconName } from '../components/Icon';
import { ListRow } from '../components/ListRow';
import { Pressable } from '../components/Pressable';
import { TabScreen } from '../components/Screen';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { cloudConfigured } from '../data/firebase';
import { bikePerformance, dashboard, dueReminders, reminderStatus } from '../domain/insights';
import { monthlyTrend } from '../domain/statements';
import { formatToday, greeting, monthEnd, monthOf, monthStart, shortMonth } from '../lib/dates';
import { formatLKR } from '../lib/money';
import type { ScreenProps, TabParams } from '../navigation/types';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Colors, type Theme } from '../theme/tokens';
import { REMINDER_ICON } from './More';

const TREND_MONTHS = 6;
const SHOWN_REMINDERS = 4;

export function DashboardScreen({ navigation }: ScreenProps<'Root'>) {
  const { gradients } = useTheme();
  const styles = useStyles(makeStyles);
  const { state, today, online } = useApp();
  const { figures, trend, ranking, reminders, out } = useMemo(() => {
    const month = { from: monthStart(monthOf(today)), to: monthEnd(monthOf(today)) };
    return {
      figures: dashboard(state, today),
      trend: monthlyTrend(state, today, TREND_MONTHS),
      ranking: bikePerformance(state, month, today).filter((r) => r.bike.state !== 'sold'),
      reminders: dueReminders(state, today),
      out: Object.values(state.bookings)
        .filter((b) => b.status === 'active')
        .sort((a, b) => a.endDate.localeCompare(b.endDate)),
    };
  }, [state, today]);
  const { counts, month, day } = figures;
  const openTab = (tab: 'Bikes' | 'Bookings') =>
    navigation.getParent<BottomTabNavigationProp<TabParams>>()?.navigate(tab, { screen: 'Root' });

  const stats: StatProps[] = [
    { label: 'Available', value: counts.available, icon: 'check-circle-outline', color: 'success' },
    { label: 'Rented', value: counts.rented, icon: 'key-variant', color: 'warning' },
    { label: 'Booked', value: counts.booked, icon: 'calendar-check-outline', color: 'accentText' },
    { label: 'Maintenance', value: counts.maintenance, icon: 'wrench-outline', color: 'danger' },
    { label: 'Total bikes', value: figures.fleet, icon: 'motorbike', color: 'textMuted' },
  ];
  const labels = trend.map((t) => shortMonth(t.month));
  const monthExpenses = month.revenue - month.net;
  const bikeValue = figures.bikesAtCost - figures.accumulated;

  return (
    <TabScreen title={greeting()} subtitle={`${state.settings.main.businessName} · ${formatToday()}`}>
      {!online && (
        <Notice icon="cloud-off-outline" text="No connection. You can look things up, but changes cannot be saved." />
      )}
      {!cloudConfigured && (
        <Notice icon="alert-outline" text="Your data is only on this phone. Save a backup file often, or set up cloud backup." />
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.stats}
        contentContainerStyle={styles.statsContent}>
        {stats.map((stat, i) => (
          <Appear key={stat.label} index={i}>
            <StatCard {...stat} onPress={() => openTab('Bikes')} />
          </Appear>
        ))}
      </ScrollView>

      <Appear index={2}>
        <View style={styles.hero}>
          <LinearGradient
            colors={gradients.accent}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <Text variant="label" color="onAccent">
            Profit this month
          </Text>
          <Text variant="display" color="onAccent" numberOfLines={1} adjustsFontSizeToFit>
            {formatLKR(month.net)}
          </Text>
          <Text variant="caption" color="onAccentMuted">
            {`Income ${formatLKR(month.revenue)}, expenses ${formatLKR(monthExpenses)}`}
          </Text>
          <Text variant="caption" color="onAccentMuted">
            {`Income earned today ${formatLKR(day.revenue)}`}
          </Text>
        </View>
      </Appear>

      <View style={styles.actions}>
        <Button
          label="New booking"
          icon="calendar-plus"
          onPress={() => navigation.navigate('BookingForm')}
          style={styles.action}
        />
        <Button
          label="Expense"
          icon="cash-minus"
          variant="secondary"
          onPress={() => navigation.navigate('ExpenseForm')}
          style={styles.action}
        />
      </View>

      {figures.fleet === 0 && (
        <EmptyState
          icon="motorbike"
          title="Set up your business"
          message="Add your bikes first. Then add opening balances and loans under More, so your reports are complete."
          action={{ label: 'Add motorcycle', onPress: () => navigation.navigate('BikeForm') }}
        />
      )}

      {reminders.length > 0 && (
        <Section title="Needs attention">
          {reminders.slice(0, SHOWN_REMINDERS).map((r) => (
            <ListRow
              key={r.id}
              icon={REMINDER_ICON[r.kind]}
              title={r.title}
              subtitle={r.detail}
              badge={reminderStatus(r, today)}
              onPress={() => navigation.navigate(r.link.screen, { id: r.link.id })}
            />
          ))}
          {reminders.length > SHOWN_REMINDERS && (
            <Button
              label={`See all ${reminders.length}`}
              variant="secondary"
              onPress={() => navigation.navigate('Reminders')}
            />
          )}
        </Section>
      )}

      <Section title="Money">
        <Card>
          {figures.money.map(({ account, balance }) => (
            <Row key={account.id} label={account.name} value={formatLKR(balance)} color={balance < 0 ? 'danger' : 'text'} />
          ))}
          <Divider />
          <Row
            label="Customers owe you"
            value={formatLKR(figures.owed)}
            color={figures.owed > 0 ? 'warning' : 'text'}
          />
          <Row label="Deposits held" value={formatLKR(figures.deposits + 0)} />
          <Row label="Loans outstanding" value={formatLKR(figures.loans + 0)} />
          <Row label="Finance outstanding" value={formatLKR(figures.finance + 0)} />
          <Divider />
          <Row label="Bikes at cost" value={formatLKR(figures.bikesAtCost)} />
          <Row label="Depreciation so far" value={formatLKR(figures.accumulated + 0)} />
          <Row strong label="Bike book value" value={formatLKR(bikeValue)} />
        </Card>
      </Section>

      <Section title="Last six months">
        <BarChart
          title="Income and expenses"
          labels={labels}
          series={[
            { name: 'Income', color: 'chartA', values: trend.map((t) => t.income) },
            { name: 'Expenses', color: 'chartB', values: trend.map((t) => t.expenses) },
          ]}
        />
        <BarChart
          title="Profit"
          labels={labels}
          series={[{ name: 'Profit', color: 'chartA', values: trend.map((t) => t.profit) }]}
        />
        {ranking.length > 0 && (
          <RankChart
            title="Income by bike this month"
            rows={ranking.map((r) => ({ id: r.bike.id, label: r.bike.registration, value: r.income }))}
            onPress={(id) => navigation.navigate('BikeDetail', { id })}
          />
        )}
      </Section>

      <Section title="Out now">
        {out.length === 0 ? (
          <Card>
            <Text color="textMuted">No bikes are out right now.</Text>
          </Card>
        ) : (
          out.map((booking) => (
            <BookingCard
              key={booking.id}
              booking={booking}
              onPress={() => navigation.navigate('BookingDetail', { id: booking.id })}
            />
          ))
        )}
      </Section>
    </TabScreen>
  );
}

function Notice({ icon, text }: { icon: IconName; text: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.notice}>
      <Icon name={icon} color="warning" />
      <Text variant="caption" style={styles.noticeText}>
        {text}
      </Text>
    </View>
  );
}

interface StatProps {
  label: string;
  value: number;
  icon: IconName;
  color: keyof Colors;
}

function StatCard({ label, value, icon, color, onPress }: StatProps & { onPress: () => void }) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable onPress={onPress} label={`${label}: ${value}`} style={styles.stat}>
      <Icon name={icon} size="iconLg" color={color} />
      <View>
        <Text variant="display">{value}</Text>
        <Text variant="caption" color="textMuted" numberOfLines={1}>
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const makeStyles = ({ colors, elevation }: Theme) =>
  StyleSheet.create({
    // Runs edge to edge so cards slide under the screen margin.
    stats: { marginHorizontal: -spacing.xl, flexGrow: 0 },
    statsContent: { paddingHorizontal: spacing.xl, gap: spacing.md },
    stat: {
      width: sizes.statCard,
      padding: spacing.lg,
      gap: spacing.md,
      borderRadius: radius.lg,
      borderWidth: sizes.hairline,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    hero: { borderRadius: radius.lg, overflow: 'hidden', padding: spacing.xl, gap: spacing.sm, ...elevation },
    actions: { flexDirection: 'row', gap: spacing.md },
    action: { flex: 1, paddingHorizontal: spacing.md },
    notice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      padding: spacing.md,
      borderRadius: radius.sm,
      backgroundColor: colors.warningSoft,
    },
    noticeText: { flex: 1 },
  });
