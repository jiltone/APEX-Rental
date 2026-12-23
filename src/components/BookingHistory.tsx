import { StyleSheet, View } from 'react-native';
import type { Booking } from '../domain/types';
import { spacing } from '../theme/tokens';
import { Appear } from './Appear';
import { BookingCard } from './BookingCard';
import { Card } from './Card';
import { Text } from './Text';

export const newestFirst = (bookings: Booking[]) =>
  [...bookings].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

interface Props {
  bookings: Booking[];
  emptyMessage: string;
  onOpen: (id: string) => void;
}

export function BookingHistory({ bookings, emptyMessage, onOpen }: Props) {
  if (bookings.length === 0) {
    return (
      <Card>
        <Text color="textMuted">{emptyMessage}</Text>
      </Card>
    );
  }
  return (
    <View style={styles.list}>
      {newestFirst(bookings).map((booking, i) => (
        <Appear key={booking.id} index={i}>
          <BookingCard booking={booking} onPress={() => onOpen(booking.id)} />
        </Appear>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ list: { gap: spacing.md } });
