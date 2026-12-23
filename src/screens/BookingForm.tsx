import { useEffect, useLayoutEffect, useState } from 'react';
import { Button } from '../components/Button';
import { RangeCalendar } from '../components/Calendar';
import { Card, Divider, Row, Section } from '../components/Card';
import { AmountField, Field } from '../components/Field';
import { Choice, Form, PaymentFields, TimeField, usePayment } from '../components/Inputs';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { changeBooking, createBooking, findClash } from '../domain/commands/bookings';
import { missingIdPhotos } from '../domain/commands/customers';
import { insuranceProblem } from '../domain/commands/fleet';
import { Needed } from '../components/Needed';
import { bikeName } from '../domain/insights';
import { RuleError } from '../domain/ledger';
import { quote } from '../domain/pricing';
import { addDays, plural, timeOf } from '../lib/dates';
import { formatLKR, toCents, toInput } from '../lib/money';
import { usePatch } from '../lib/usePatch';
import type { ScreenProps } from '../navigation/types';
import { findCustomers } from './Customers';

const SUGGESTIONS = 6;

/** Creates a booking, or changes the dates and price of an open one. */
export function BookingFormScreen({ route, navigation }: ScreenProps<'BookingForm'>) {
  const { state, today, run } = useApp();
  const params = route.params ?? {};
  const booking = params.id ? state.bookings[params.id] : undefined;
  const [query, setQuery] = useState('');
  const [payment, setPayment] = usePayment();
  const [f, set] = usePatch(() => {
    const original = booking && quote(state.bikes[booking.bikeId].rates, booking.startDate, booking.endDate).total;
    return {
      customerId: booking?.customerId ?? params.customerId,
      bikeId: booking?.bikeId ?? params.bikeId,
      startDate: booking?.startDate ?? today,
      endDate: booking?.endDate ?? addDays(today, 1),
      time: booking?.time ?? timeOf(new Date()),
      price: booking && booking.gross !== original ? toInput(booking.gross) : '',
      discount: toInput(booking?.discount ?? 0),
      deposit: toInput(booking?.depositAgreed ?? state.settings.main.defaultDeposit),
      advance: '',
      depositNow: '',
      notes: booking?.notes ?? '',
    };
  });

  useLayoutEffect(() => {
    if (params.id) navigation.setOptions({ title: 'Change booking' });
  }, [params.id, navigation]);

  // The add-customer form returns here with the new customer.
  useEffect(() => {
    if (params.customerId) set({ customerId: params.customerId });
  }, [params.customerId]);

  const attachments = Object.values(state.attachments);
  const bikes = Object.values(state.bikes)
    .filter((b) => b.state !== 'sold')
    .sort((a, b) => a.no.localeCompare(b.no, 'en', { numeric: true }))
    .map((bike) => {
      const clash = findClash(Object.values(state.bookings), bike.id, f.startDate, f.endDate, today, params.id);
      const blocked = bike.state !== 'active' ? 'Not ready to rent' : clash && `Booked, ${clash.no}`;
      const detail = blocked || insuranceProblem(attachments, bike, f.startDate, f.endDate)?.short || bikeName(bike);
      return { id: bike.id, label: bike.registration, detail, disabled: !!blocked };
    });
  const bike = state.bikes[f.bikeId ?? ''];
  const blocked = bikes.find((b) => b.id === f.bikeId && b.disabled);
  const insurance = bike && !booking && insuranceProblem(attachments, bike, f.startDate, f.endDate);
  const customer = state.customers[f.customerId ?? ''];
  const matches = findCustomers(state, query).filter((c) => !c.erased);
  const missing = customer ? missingIdPhotos(attachments, customer.id) : [];

  const price = bike && quote(bike.rates, f.startDate, f.endDate);
  const gross = toCents(f.price) || (price?.total ?? 0);
  const discount = toCents(f.discount);
  const advance = toCents(f.advance);
  const depositNow = toCents(f.depositNow);
  const total = gross - discount;

  const save = async () => {
    const terms = { startDate: f.startDate, endDate: f.endDate, time: f.time, gross, discount, notes: f.notes };
    if (booking) {
      await run((tx) => changeBooking(tx, booking.id, terms));
      navigation.goBack();
      return;
    }
    if (!customer) throw new RuleError('Choose a customer.');
    if (!bike) throw new RuleError('Choose a bike.');
    const saved = await run((tx) =>
      createBooking(tx, {
        ...terms,
        customerId: customer.id,
        bikeId: bike.id,
        depositAgreed: toCents(f.deposit),
        advance,
        depositNow,
        payment,
      }),
    );
    navigation.replace('BookingDetail', { id: saved.id });
  };

  return (
    <Form submitLabel={booking ? 'Save changes' : 'Confirm booking'} onSubmit={save}>
      {booking ? (
        <Card>
          <Row label="Customer" value={customer?.name ?? ''} />
          <Row label="Bike" value={bike?.registration ?? ''} />
        </Card>
      ) : (
        <Section title="Customer">
          {customer ? (
            <Card>
              <Row strong label={customer.name} value={customer.phone} />
              {missing.length > 0 ? (
                <Needed
                  icon="card-account-details-outline"
                  text={`ID photos needed before booking: ${missing.join(', ')}.`}
                  action="Add ID photos"
                  onPress={() => navigation.navigate('CustomerForm', { id: customer.id, forBooking: true })}
                />
              ) : (
                <Row label="ID photos" value="Added" color="success" />
              )}
              <Button label="Choose someone else" variant="secondary" onPress={() => set({ customerId: undefined })} />
            </Card>
          ) : (
            <>
              {Object.keys(state.customers).length > SUGGESTIONS && (
                <Field
                  label="Find a customer"
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Name, phone or NIC"
                  autoCorrect={false}
                />
              )}
              <Choice
                options={matches.slice(0, SUGGESTIONS).map((c) => ({
                  id: c.id,
                  label: c.name,
                  detail: missingIdPhotos(attachments, c.id).length > 0 ? `${c.phone}, ID photos needed` : c.phone,
                }))}
                value={f.customerId}
                onChange={(customerId) => set({ customerId })}
              />
              {matches.length > SUGGESTIONS && (
                <Text variant="caption" color="textMuted">
                  {plural(matches.length - SUGGESTIONS, 'more customer')}. Search to find them.
                </Text>
              )}
              <Button
                label="Add new customer"
                icon="account-plus-outline"
                variant="secondary"
                onPress={() => navigation.navigate('CustomerForm', { forBooking: true })}
              />
            </>
          )}
        </Section>
      )}

      <Section title="Dates">
        <RangeCalendar
          startDate={f.startDate}
          endDate={f.endDate}
          lockStart={booking?.status === 'active'}
          onChange={(startDate, endDate) => set({ startDate, endDate })}
        />
        <TimeField label="Pickup and return time" value={f.time} onChangeText={(time) => set({ time })} />
      </Section>

      {!booking && (
        <Section title="Bike">
          {bikes.length > 0 ? (
            <Choice options={bikes} value={f.bikeId} onChange={(bikeId) => set({ bikeId })} />
          ) : (
            <Button label="Add your first bike" variant="secondary" onPress={() => navigation.navigate('BikeForm')} />
          )}
          {insurance && (
            <Needed
              icon="shield-alert-outline"
              text={insurance.message}
              action="Update insurance"
              actionIcon="pencil-outline"
              onPress={() => navigation.navigate('BikeForm', { id: bike.id })}
            />
          )}
        </Section>
      )}
      {blocked && <Text color="danger">{`${blocked.label} is not free on these dates. ${blocked.detail}.`}</Text>}

      <Section title="Price">
        <AmountField
          label="Agreed price"
          value={f.price}
          onChangeText={(text) => set({ price: text })}
          placeholder={price ? toInput(price.total) : '0'}
          hint={price ? `Leave empty to use your rates: ${formatLKR(price.total)}` : undefined}
        />
        <AmountField label="Discount" value={f.discount} onChangeText={(text) => set({ discount: text })} />
        {!booking && (
          <AmountField
            label="Security deposit to collect"
            value={f.deposit}
            onChangeText={(deposit) => set({ deposit })}
            hint="Refundable. Kept separate from rental income."
          />
        )}
      </Section>

      {!booking && (
        <Section title="Received now (optional)">
          <AmountField label="Advance payment" value={f.advance} onChangeText={(text) => set({ advance: text })} />
          <AmountField label="Deposit" value={f.depositNow} onChangeText={(text) => set({ depositNow: text })} />
          {advance + depositNow > 0 && <PaymentFields value={payment} onChange={setPayment} accountLabel="Paid into" />}
        </Section>
      )}

      <Field label="Notes (optional)" value={f.notes} onChangeText={(notes) => set({ notes })} multiline />

      {price && (
        <Card>
          {toCents(f.price) === 0 ? (
            price.lines.map((line) => <Row key={line.label} label={line.label} value={formatLKR(line.amount)} />)
          ) : (
            <Row label="Agreed price" value={formatLKR(gross)} />
          )}
          {discount > 0 && <Row label="Discount" value={formatLKR(-discount)} />}
          <Divider />
          <Row strong label={`Total for ${plural(price.days, 'day')}`} value={formatLKR(total)} />
          {advance > 0 && advance <= total && (
            <Row label="Balance after advance" value={formatLKR(total - advance)} color="warning" />
          )}
        </Card>
      )}
    </Form>
  );
}
