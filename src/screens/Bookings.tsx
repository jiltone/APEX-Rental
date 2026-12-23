import { useState } from 'react';
import { BookingCard } from '../components/BookingCard';
import { EmptyState } from '../components/EmptyState';
import { Field } from '../components/Field';
import { FilterRow, PeriodPicker, usePeriod } from '../components/Period';
import { ListScreen } from '../components/Screen';
import { useApp } from '../data/AppData';
import { balances, bookingMoney } from '../domain/ledger';
import type { Booking } from '../domain/types';
import { plural } from '../lib/dates';
import type { ScreenProps } from '../navigation/types';

type Filter = 'open' | 'active' | 'booked' | 'late' | 'unpaid' | 'paid' | 'completed' | 'cancelled' | 'all';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'active', label: 'Out now' },
  { id: 'booked', label: 'Upcoming' },
  { id: 'late', label: 'Late' },
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'paid', label: 'Paid' },
  { id: 'completed', label: 'Completed' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'all', label: 'All' },
];

/** The date that matters next: pickup for a booked bike, return for one that is out. */
const nextDate = (b: Booking) => (b.status === 'active' ? b.endDate : b.startDate);

export function BookingsScreen({ navigation }: ScreenProps<'Root'>) {
  const { state, today } = useApp();
  const [filter, setFilter] = useState<Filter>('open');
  const [query, setQuery] = useState('');
  const period = usePeriod('any');
  const ledger = balances(state);
  const all = Object.values(state.bookings);
  const isOpen = (b: Booking) => b.status === 'booked' || b.status === 'active';

  const tests: Record<Filter, (b: Booking) => boolean> = {
    open: isOpen,
    active: (b) => b.status === 'active',
    booked: (b) => b.status === 'booked',
    late: (b) => b.status === 'active' && b.endDate < today,
    unpaid: (b) => b.status !== 'cancelled' && bookingMoney(b, ledger).due > 0,
    paid: (b) => b.status !== 'cancelled' && bookingMoney(b, ledger).due <= 0,
    completed: (b) => b.status === 'completed',
    cancelled: (b) => b.status === 'cancelled',
    all: () => true,
  };
  const squash = (value: string) => value.toLowerCase().replace(/[\s-]/g, '');
  const text = squash(query);
  const { from, to } = period.range;
  const items = all
    .filter(tests[filter])
    .filter((b) => b.startDate <= to && b.endDate >= from)
    .filter((b) =>
      [b.no, state.customers[b.customerId]?.name ?? '', state.bikes[b.bikeId]?.registration ?? ''].some((value) =>
        squash(value).includes(text),
      ),
    )
    .sort((a, b) =>
      isOpen(a) && isOpen(b) ? nextDate(a).localeCompare(nextDate(b)) : b.startDate.localeCompare(a.startDate),
    );
  const add = { label: 'New booking', onPress: () => navigation.navigate('BookingForm') };
  const out = all.filter(tests.active).length;

  return (
    <ListScreen
      title="Bookings"
      subtitle={`${plural(out, 'bike')} out, ${all.filter(tests.booked).length} upcoming`}
      action={add}
      controls={
        all.length > 0 && (
          <>
            <Field
              label="Find a booking"
              value={query}
              onChangeText={setQuery}
              placeholder="Customer, bike or number"
              autoCorrect={false}
            />
            <FilterRow label="Status" options={FILTERS} value={filter} onChange={setFilter} />
            <PeriodPicker period={period} presets={['any', 'day', 'week', 'month', 'lastMonth', 'custom']} />
          </>
        )
      }
      items={items}
      renderItem={(booking) => (
        <BookingCard booking={booking} onPress={() => navigation.navigate('BookingDetail', { id: booking.id })} />
      )}
      empty={
        all.length === 0 ? (
          <EmptyState
            icon="ticket-confirmation-outline"
            title="No bookings yet"
            message="Book a bike for a customer to get started."
            action={add}
          />
        ) : (
          <EmptyState icon="ticket-outline" title="No bookings match" message="Try another filter, such as All." />
        )
      }
    />
  );
}
