import { StyleSheet, View } from 'react-native';
import { useApp } from '../data/AppData';
import { bikeName, bookingStatus } from '../domain/insights';
import { balances, bookingMoney } from '../domain/ledger';
import { rentalDays } from '../domain/pricing';
import type { Booking } from '../domain/types';
import { formatDate, plural } from '../lib/dates';
import { formatLKR } from '../lib/money';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Badge, toneColor } from './Badge';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface Props {
  booking: Booking;
  /** Omit to render a static ticket, as on the booking detail screen. */
  onPress?: () => void;
}

/** Boarding-pass style ticket. The side stripe shows status and urgency. */
export function BookingCard({ booking, onPress }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const { state, today } = useApp();
  const status = bookingStatus(booking, today);
  const { total, due } = bookingMoney(booking, balances(state));
  const bike = state.bikes[booking.bikeId];
  const customer = state.customers[booking.customerId]?.name ?? '';
  const balance =
    due > 0 ? `${formatLKR(due)} due` : due < 0 ? `${formatLKR(-due)} to refund` : booking.status === 'cancelled' ? 'Cancelled' : 'Paid in full';
  const days = plural(rentalDays(booking.startDate, booking.endDate), 'day');

  const ticket = (
    <>
      <View style={[styles.stripe, { backgroundColor: colors[toneColor[status.tone]] }]} />
      <View style={styles.body}>
        <View style={styles.top}>
          <View style={styles.names}>
            <Text variant="heading" numberOfLines={2}>
              {bike?.registration}
            </Text>
            <Text variant="caption" color="textMuted" numberOfLines={1}>
              {customer}, {bikeName(bike)}
            </Text>
          </View>
          <Badge {...status} />
        </View>

        <View style={styles.route}>
          <View>
            <Text variant="caption" color="textFaint">
              Pickup
            </Text>
            <Text variant="bodyStrong">{formatDate(booking.startDate)}</Text>
          </View>
          <View style={styles.path}>
            <View style={styles.line} />
            <Text variant="caption" color="textMuted" numberOfLines={1} style={styles.days}>
              {days}
            </Text>
            <View style={styles.line} />
            <Icon name="chevron-right" size="iconSm" color="textFaint" />
          </View>
          <View>
            <Text variant="caption" color="textFaint" style={styles.right}>
              Return
            </Text>
            <Text variant="bodyStrong" style={styles.right}>
              {formatDate(booking.endDate)}
            </Text>
          </View>
        </View>

        <View>
          <View style={styles.tear}>
            <View style={styles.perforation} />
          </View>
          <View style={styles.notch} />
        </View>

        <View style={styles.bottom}>
          <View>
            <Text variant="caption" color="textFaint">
              {booking.no}
            </Text>
            <Text variant="heading">{formatLKR(total)}</Text>
          </View>
          <Text variant="label" color={due === 0 ? 'success' : 'warning'} style={styles.balance}>
            {balance}
          </Text>
        </View>
      </View>
    </>
  );

  if (!onPress) return <View style={styles.card}>{ticket}</View>;
  return (
    <Pressable
      onPress={onPress}
      label={`${booking.no}, ${bike?.registration}, ${customer}, ${status.label}, ${balance}`}
      style={styles.card}>
      {ticket}
    </Pressable>
  );
}

const makeStyles = ({ colors, elevation }: Theme) =>
  StyleSheet.create({
    card: {
      flexDirection: 'row',
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      overflow: 'hidden',
      ...elevation,
    },
    stripe: { width: sizes.stripe },
    body: { flex: 1, padding: spacing.lg, gap: spacing.md },
    top: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
    names: { flex: 1 },
    route: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    path: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    days: { flexShrink: 0 },
    line: { flex: 1, height: sizes.hairline, backgroundColor: colors.borderStrong },
    right: { textAlign: 'right' },
    // Android only draws dashes on a full border, so a clipped box stands in for a dashed line.
    tear: { height: sizes.hairline, overflow: 'hidden' },
    perforation: {
      height: spacing.sm,
      borderWidth: sizes.hairline,
      borderStyle: 'dashed',
      borderColor: colors.borderStrong,
    },
    // Half of the circle falls outside the card and is clipped, leaving a punched notch.
    notch: {
      position: 'absolute',
      right: -(spacing.lg + sizes.notch / 2),
      top: -sizes.notch / 2,
      width: sizes.notch,
      height: sizes.notch,
      borderRadius: radius.pill,
      backgroundColor: colors.bg,
    },
    bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
    balance: { flexShrink: 1, textAlign: 'right' },
  });
