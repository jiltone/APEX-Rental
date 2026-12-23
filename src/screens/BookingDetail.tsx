import { useState } from 'react';
import { Appear } from '../components/Appear';
import { Attachments } from '../components/Attachments';
import { BookingCard } from '../components/BookingCard';
import { Button } from '../components/Button';
import { Card, Divider, Row, Section } from '../components/Card';
import { AmountField, Field } from '../components/Field';
import { EntryRow, ListRow } from '../components/ListRow';
import { MoneySheet } from '../components/MoneySheet';
import { NotFound } from '../components/NotFound';
import { Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import {
  cancelBooking, receiveDeposit, recordPayment, refundDeposit, refundPayment, writeOff,
} from '../domain/commands/bookings';
import { bikeName } from '../domain/insights';
import { balances, bookingMoney } from '../domain/ledger';
import { formatDateTime, plural } from '../lib/dates';
import { formatLKR, toCents } from '../lib/money';
import { useSubmit } from '../lib/useSubmit';
import type { ScreenProps } from '../navigation/types';
import { agreementHtml, fuelLabel } from '../output/html';
import { sharePdf } from '../output/share';

type SheetName = 'payment' | 'refund' | 'deposit' | 'depositRefund' | 'cancel' | 'writeOff';

export function BookingDetailScreen({ route, navigation }: ScreenProps<'BookingDetail'>) {
  const { state, run } = useApp();
  const { submit, busy, error } = useSubmit();
  const [sheet, setSheet] = useState<SheetName>();
  const [reason, setReason] = useState('');
  const [keep, setKeep] = useState('');
  const booking = state.bookings[route.params.id];
  if (!booking) return <NotFound />;

  const { id, handover, returned, status } = booking;
  const customer = state.customers[booking.customerId];
  const bike = state.bikes[booking.bikeId];
  const { total, paid, due, depositHeld, writtenOff } = bookingMoney(booking, balances(state));
  const open = status === 'booked' || status === 'active';
  const refundable = open ? paid : Math.max(0, -due);
  const entries = Object.values(state.entries)
    .filter((e) => e.bookingId === id && (e.amount !== 0 || e.kind === 'return'))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.no.localeCompare(a.no, 'en', { numeric: true }));
  const close = () => setSheet(undefined);
  const openReason = (name: SheetName) => {
    setReason('');
    setKeep('');
    setSheet(name);
  };

  return (
    <Screen>
      <Appear>
        <BookingCard booking={booking} />
      </Appear>

      {status === 'booked' && (
        <Button
          label="Hand over bike"
          icon="key-variant"
          onPress={() => navigation.navigate('Handover', { id })}
        />
      )}
      {status === 'active' && (
        <Button
          label="Return bike"
          icon="keyboard-return"
          onPress={() => navigation.navigate('Return', { id })}
        />
      )}
      {due > 0 && status !== 'cancelled' && (
        <Button
          label="Record payment"
          icon="cash-plus"
          variant={open ? 'secondary' : 'primary'}
          onPress={() => setSheet('payment')}
        />
      )}
      {open && (
        <Button
          label={status === 'active' ? 'Extend or change price' : 'Change dates or price'}
          icon="calendar-edit"
          variant="secondary"
          onPress={() => navigation.navigate('BookingForm', { id })}
        />
      )}
      <Button
        label="Share agreement PDF"
        icon="file-document-outline"
        variant="secondary"
        disabled={busy}
        onPress={() => submit(() => sharePdf(`Agreement ${booking.no}`, agreementHtml(state, id)))}
      />
      {error && <Text color="danger">{error}</Text>}

      <Section title="Money">
        <Card>
          <Row label={status === 'completed' ? 'Rental and charges' : 'Rental'} value={formatLKR(total)} />
          <Row label="Paid" value={formatLKR(paid)} />
          {writtenOff > 0 && <Row label="Written off" value={formatLKR(writtenOff)} />}
          <Divider />
          <Row
            strong
            label={due < 0 ? 'To refund' : 'Balance due'}
            value={formatLKR(Math.abs(due))}
            color={due === 0 ? 'text' : 'warning'}
          />
          <Divider />
          <Row label="Deposit held" value={formatLKR(depositHeld)} />
          {open && booking.depositAgreed > depositHeld && (
            <Row label="Deposit to collect" value={formatLKR(booking.depositAgreed - depositHeld)} color="warning" />
          )}
        </Card>
        {open && <Button label="Receive deposit" variant="secondary" onPress={() => setSheet('deposit')} />}
        {depositHeld > 0 && (
          <Button label="Refund deposit" variant="secondary" onPress={() => setSheet('depositRefund')} />
        )}
        {refundable > 0 && <Button label="Refund payment" variant="secondary" onPress={() => setSheet('refund')} />}
        {status === 'completed' && due > 0 && (
          <Button label="Write off balance" variant="secondary" onPress={() => openReason('writeOff')} />
        )}
      </Section>

      <Section title="Customer and bike">
        <ListRow
          icon="account-outline"
          title={customer?.name ?? ''}
          subtitle={customer?.phone}
          onPress={() => navigation.push('CustomerDetail', { id: booking.customerId })}
        />
        <ListRow
          icon="motorbike"
          title={bike?.registration ?? ''}
          subtitle={bikeName(bike)}
          onPress={() => navigation.push('BikeDetail', { id: booking.bikeId })}
        />
        {booking.notes !== '' && (
          <Card>
            <Text color="textMuted">{booking.notes}</Text>
          </Card>
        )}
      </Section>

      {handover && (
        <Section title="Handover">
          <Card>
            <Row label="Handed over" value={formatDateTime(handover.date, handover.time)} />
            <Row label="Mileage" value={`${handover.mileage.toLocaleString('en-US')} km`} />
            <Row label="Fuel" value={fuelLabel(handover.fuel)} />
            <Row label="Existing damage" value={handover.damage || 'None noted'} />
            <Row label="Accessories" value={handover.accessories || 'None noted'} />
          </Card>
        </Section>
      )}
      {returned && (
        <Section title="Return">
          <Card>
            <Row label="Returned" value={formatDateTime(returned.date, returned.time)} />
            <Row label="Mileage" value={`${returned.mileage.toLocaleString('en-US')} km`} />
            <Row label="Fuel" value={fuelLabel(returned.fuel)} />
            {returned.condition !== '' && <Row label="Condition" value={returned.condition} />}
            {returned.newDamage !== '' && <Row label="New damage" value={returned.newDamage} />}
            <Divider />
            {returned.lateDays > 0 && <Row label="Late" value={plural(returned.lateDays, 'day')} />}
            <Row label="Late charge" value={formatLKR(returned.lateCharge)} />
            <Row label="Damage charge" value={formatLKR(returned.damageCharge)} />
            <Row label="Other charges" value={formatLKR(returned.otherCharge)} />
            {returned.extraDiscount > 0 && <Row label="Extra discount" value={formatLKR(-returned.extraDiscount)} />}
            <Row label="Deposit used" value={formatLKR(returned.depositUsed)} />
          </Card>
        </Section>
      )}
      {status === 'cancelled' && (
        <Card>
          <Row label="Cancelled because" value={booking.cancelReason} />
        </Card>
      )}

      <Section title="Transactions">
        {entries.length === 0 && (
          <Card>
            <Text color="textMuted">No money received yet.</Text>
          </Card>
        )}
        {entries.map((entry) => (
          <EntryRow
            key={entry.id}
            entry={entry}
            onPress={() => navigation.navigate('EntryDetail', { id: entry.id })}
          />
        ))}
      </Section>

      <Attachments ownerType="bookings" ownerId={id} kinds={['handover_photo', 'return_photo', 'agreement', 'other']} />

      {status === 'booked' && (
        <Button label="Cancel booking" variant="danger" onPress={() => openReason('cancel')} />
      )}

      {sheet === 'payment' && (
        <MoneySheet
          title="Record payment"
          message={`${formatLKR(due)} is due on ${booking.no}.`}
          confirmLabel="Save payment"
          accountLabel="Paid into"
          amount={due}
          onSave={(amount, payment) => run((tx) => recordPayment(tx, id, amount, payment))}
          onClose={close}
        />
      )}
      {sheet === 'refund' && (
        <MoneySheet
          title="Refund payment"
          message={`Up to ${formatLKR(refundable)} can be refunded.`}
          confirmLabel="Save refund"
          accountLabel="Paid from"
          amount={open ? 0 : refundable}
          onSave={(amount, payment) => run((tx) => refundPayment(tx, id, amount, payment))}
          onClose={close}
        />
      )}
      {sheet === 'deposit' && (
        <MoneySheet
          title="Receive deposit"
          message="A deposit is money you owe back. It is not counted as income."
          confirmLabel="Save deposit"
          accountLabel="Paid into"
          amount={booking.depositAgreed - depositHeld}
          onSave={(amount, payment) => run((tx) => receiveDeposit(tx, id, amount, payment))}
          onClose={close}
        />
      )}
      {sheet === 'depositRefund' && (
        <MoneySheet
          title="Refund deposit"
          message={`${formatLKR(depositHeld)} is held.`}
          confirmLabel="Save refund"
          accountLabel="Paid from"
          amount={depositHeld}
          onSave={(amount, payment) => run((tx) => refundDeposit(tx, id, amount, payment))}
          onClose={close}
        />
      )}
      <Sheet
        visible={sheet === 'cancel'}
        title="Cancel this booking?"
        message={paid > 0 ? `${formatLKR(paid)} was paid in advance. Anything you do not keep can be refunded next.` : undefined}
        confirmLabel="Cancel booking"
        danger
        onConfirm={async () => {
          await run((tx) => cancelBooking(tx, id, reason, toCents(keep)));
          close();
        }}
        onClose={close}>
        <Field label="Reason" value={reason} onChangeText={setReason} />
        {paid > 0 && <AmountField label="Amount to keep" value={keep} onChangeText={setKeep} />}
      </Sheet>
      <Sheet
        visible={sheet === 'writeOff'}
        title="Write off this balance?"
        message={`${formatLKR(due)} is recorded as a loss, and the customer no longer owes it.`}
        confirmLabel="Write off"
        danger
        onConfirm={async () => {
          await run((tx) => writeOff(tx, id, reason));
          close();
        }}
        onClose={close}>
        <Field label="Reason" value={reason} onChangeText={setReason} />
      </Sheet>
    </Screen>
  );
}
