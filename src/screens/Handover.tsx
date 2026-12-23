import { useState } from 'react';
import { Attachments } from '../components/Attachments';
import { BookingCard } from '../components/BookingCard';
import { Card, Divider, Row, Section } from '../components/Card';
import { AmountField, Field } from '../components/Field';
import { Choice, DateField, Form, PaymentFields, TimeField, usePayment } from '../components/Inputs';
import { NotFound } from '../components/NotFound';
import { SignaturePad } from '../components/SignaturePad';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { handOver, returnBike, suggestLateCharge } from '../domain/commands/bookings';
import { insuranceProblem } from '../domain/commands/fleet';
import { Needed } from '../components/Needed';
import { balances, bookingMoney } from '../domain/ledger';
import type { Fuel } from '../domain/types';
import { isTime, plural, timeOf } from '../lib/dates';
import { formatLKR, toCents, toInput } from '../lib/money';
import { toNumber } from '../lib/number';
import { usePatch } from '../lib/usePatch';
import type { ScreenProps } from '../navigation/types';
import { FUEL } from '../output/html';

interface FuelProps {
  value: Fuel | undefined;
  onChange: (fuel: Fuel) => void;
}

const FuelChoice = ({ value, onChange }: FuelProps) => (
  <Choice
    label="Fuel level"
    options={FUEL.map((label, i) => ({ id: String(i), label }))}
    value={value === undefined ? undefined : String(value)}
    onChange={(id) => onChange(Number(id) as Fuel)}
  />
);

interface MileageProps {
  value: string;
  onChange: (mileage: string) => void;
  hint: string;
}

const MileageField = ({ value, onChange, hint }: MileageProps) => (
  <Field
    label="Mileage (km)"
    value={value}
    onChangeText={(text) => onChange(text.replace(/\D/g, ''))}
    keyboardType="number-pad"
    hint={hint}
  />
);

export function HandoverScreen({ route, navigation }: ScreenProps<'Handover'>) {
  const { state, today, run } = useApp();
  const [drawing, setDrawing] = useState(false);
  const booking = state.bookings[route.params.id];
  const customer = state.customers[booking?.customerId];
  const bike = state.bikes[booking?.bikeId];
  const [f, set] = usePatch(() => ({
    date: today,
    time: timeOf(new Date()),
    mileage: '',
    fuel: 4 as Fuel,
    damage: '',
    accessories: 'Helmet',
    customerName: customer?.name ?? '',
    customerPath: '',
    ownerName: state.settings.main.ownerName,
    ownerPath: '',
  }));
  if (!booking || !bike) return <NotFound />;
  const insurance = insuranceProblem(Object.values(state.attachments), bike, f.date, booking.endDate);
  const { due, depositHeld } = bookingMoney(booking, balances(state));
  const depositDue = Math.max(0, booking.depositAgreed - depositHeld);

  const save = async () => {
    await run((tx) =>
      handOver(tx, booking.id, {
        date: f.date,
        time: f.time,
        mileage: toNumber(f.mileage),
        fuel: f.fuel,
        damage: f.damage.trim(),
        accessories: f.accessories.trim(),
        customerSignature: { name: f.customerName.trim(), path: f.customerPath },
        ownerSignature: { name: f.ownerName.trim(), path: f.ownerPath },
      }),
    );
    navigation.goBack();
  };

  return (
    <Form submitLabel="Complete handover" onSubmit={save} scrollEnabled={!drawing}>
      <BookingCard booking={booking} />
      {insurance && (
        <Card>
          <Needed
            icon="shield-alert-outline"
            text={insurance.message}
            action="Update insurance"
            actionIcon="pencil-outline"
            onPress={() => navigation.navigate('BikeForm', { id: bike.id })}
          />
        </Card>
      )}
      {due + depositDue > 0 && (
        <Card>
          {due > 0 && <Row label="Rental still to pay" value={formatLKR(due)} color="warning" />}
          {depositDue > 0 && <Row label="Deposit still to collect" value={formatLKR(depositDue)} color="warning" />}
          <Text variant="caption" color="textMuted">
            You can hand over now and record the money on the booking page.
          </Text>
        </Card>
      )}
      <DateField label="Handover date" value={f.date} onChange={(date) => set({ date })} />
      <TimeField label="Handover time" value={f.time} onChangeText={(time) => set({ time })} />

      <Section title="Condition">
        <MileageField
          value={f.mileage}
          onChange={(mileage) => set({ mileage })}
          hint={`Last reading ${bike.mileage.toLocaleString('en-US')} km`}
        />
        <FuelChoice value={f.fuel} onChange={(fuel) => set({ fuel })} />
        <Field
          label="Existing damage"
          value={f.damage}
          onChangeText={(damage) => set({ damage })}
          placeholder="Leave empty if there is none"
          multiline
        />
        <Field
          label="Helmet and accessories"
          value={f.accessories}
          onChangeText={(accessories) => set({ accessories })}
        />
      </Section>
      <Attachments title="Photos" ownerType="bookings" ownerId={booking.id} kinds={['handover_photo']} />

      <Section title="Agreement">
        <Card>
          <Text color="textMuted">{state.settings.main.agreementTerms}</Text>
        </Card>
        <Field
          label="Customer name"
          value={f.customerName}
          onChangeText={(customerName) => set({ customerName })}
          autoCapitalize="words"
        />
        <SignaturePad
          label="Customer signature"
          value={f.customerPath}
          onChange={(customerPath) => set({ customerPath })}
          onDrawing={setDrawing}
        />
        <Field
          label="Owner name"
          value={f.ownerName}
          onChangeText={(ownerName) => set({ ownerName })}
          autoCapitalize="words"
        />
        <SignaturePad
          label="Owner signature"
          value={f.ownerPath}
          onChange={(ownerPath) => set({ ownerPath })}
          onDrawing={setDrawing}
        />
      </Section>
    </Form>
  );
}

export function ReturnScreen({ route, navigation }: ScreenProps<'Return'>) {
  const { state, today, run } = useApp();
  const booking = state.bookings[route.params.id];
  const [payment, setPayment] = usePayment();
  // Undefined amounts follow the suggestion until they are edited.
  const [f, set] = usePatch(() => ({
    date: today,
    time: timeOf(new Date()),
    mileage: '',
    fuel: undefined as Fuel | undefined,
    condition: '',
    newDamage: '',
    late: undefined as string | undefined,
    damageCharge: '',
    otherCharge: '',
    extraDiscount: '',
    depositUsed: undefined as string | undefined,
    refund: 'now' as 'now' | 'later',
    next: 'ready' as 'ready' | 'maintenance',
  }));
  if (!booking?.handover) return <NotFound />;

  const money = bookingMoney(booking, balances(state));
  const late = isTime(f.time) ? suggestLateCharge(state, booking, f.date, f.time) : { days: 0, charge: 0 };
  const lateCharge = f.late === undefined ? late.charge : toCents(f.late);
  const damageCharge = toCents(f.damageCharge);
  const otherCharge = toCents(f.otherCharge);
  const extraDiscount = toCents(f.extraDiscount);
  const total = booking.gross - booking.discount - extraDiscount + lateCharge + damageCharge + otherCharge;
  const unpaid = Math.max(0, total - money.paid);
  const overpaid = Math.max(0, money.paid - total);
  const usable = Math.min(money.depositHeld, unpaid);
  const depositUsed = f.depositUsed === undefined ? usable : toCents(f.depositUsed);
  const depositLeft = Math.max(0, money.depositHeld - depositUsed);
  const toRefund = depositLeft + overpaid;
  const refundNow = f.refund === 'now';

  const save = async () => {
    await run((tx) =>
      returnBike(tx, booking.id, {
        date: f.date,
        time: f.time,
        mileage: toNumber(f.mileage),
        fuel: f.fuel ?? booking.handover!.fuel,
        condition: f.condition,
        newDamage: f.newDamage,
        lateCharge,
        damageCharge,
        otherCharge,
        extraDiscount,
        depositUsed,
        needsMaintenance: f.next === 'maintenance',
        refundDeposit: refundNow ? depositLeft : 0,
        refundOverpaid: refundNow ? overpaid : 0,
        payment: { ...payment, date: today },
      }),
    );
    navigation.goBack();
  };

  return (
    <Form submitLabel="Complete return" onSubmit={save}>
      <BookingCard booking={booking} />
      <DateField label="Return date" value={f.date} onChange={(date) => set({ date })} />
      <TimeField label="Return time" value={f.time} onChangeText={(time) => set({ time })} />

      <Section title="Condition">
        <MileageField
          value={f.mileage}
          onChange={(mileage) => set({ mileage })}
          hint={`At handover ${booking.handover.mileage.toLocaleString('en-US')} km`}
        />
        <FuelChoice value={f.fuel ?? booking.handover.fuel} onChange={(fuel) => set({ fuel })} />
        <Field
          label="Condition"
          value={f.condition}
          onChangeText={(condition) => set({ condition })}
          placeholder="Good"
        />
        <Field
          label="New damage"
          value={f.newDamage}
          onChangeText={(newDamage) => set({ newDamage })}
          placeholder="Leave empty if there is none"
          multiline
        />
        <Choice
          label="After this return the bike is"
          options={[
            { id: 'ready', label: 'Ready to rent' },
            { id: 'maintenance', label: 'In maintenance' },
          ]}
          value={f.next}
          onChange={(next) => set({ next })}
        />
      </Section>
      <Attachments title="Photos" ownerType="bookings" ownerId={booking.id} kinds={['return_photo']} />

      <Section title="Charges">
        <AmountField
          label="Late return"
          value={f.late ?? toInput(late.charge)}
          onChangeText={(text) => set({ late: text })}
          hint={
            late.days > 0 ? `${plural(late.days, 'day')} late, suggested ${formatLKR(late.charge)}` : 'Returned on time'
          }
        />
        <AmountField label="Damage" value={f.damageCharge} onChangeText={(text) => set({ damageCharge: text })} />
        <AmountField
          label="Other charges"
          value={f.otherCharge}
          onChangeText={(text) => set({ otherCharge: text })}
          hint="Such as missing fuel or a lost helmet"
        />
        <AmountField
          label="Extra discount"
          value={f.extraDiscount}
          onChangeText={(text) => set({ extraDiscount: text })}
        />
        {usable > 0 && (
          <AmountField
            label="Take from deposit"
            value={f.depositUsed ?? toInput(usable)}
            onChangeText={(text) => set({ depositUsed: text })}
            hint={`${formatLKR(money.depositHeld)} held. The charges above are recorded as the reason.`}
          />
        )}
      </Section>

      <Section title="Settlement">
        <Card>
          <Row label="Rental and charges" value={formatLKR(total)} />
          <Row label="Paid so far" value={formatLKR(money.paid)} />
          {depositUsed > 0 && <Row label="Taken from deposit" value={formatLKR(depositUsed)} />}
          <Divider />
          {toRefund > 0 && <Row strong label="To give back" value={formatLKR(toRefund)} color="success" />}
          {unpaid > depositUsed && (
            <Row strong label="Customer still owes" value={formatLKR(unpaid - depositUsed)} color="warning" />
          )}
          {toRefund === 0 && unpaid <= depositUsed && <Row strong label="Balance" value="Settled" />}
        </Card>
        {toRefund > 0 && (
          <Choice
            label="Refund to the customer"
            options={[
              { id: 'now', label: 'Paid back now' },
              { id: 'later', label: 'I will refund later' },
            ]}
            value={f.refund}
            onChange={(refund) => set({ refund })}
          />
        )}
        {toRefund > 0 && refundNow && (
          <PaymentFields value={payment} onChange={setPayment} accountLabel="Paid from" hideDate />
        )}
        {unpaid > depositUsed && (
          <Text variant="caption" color="textMuted">
            Record the customer’s payment on the booking page after this.
          </Text>
        )}
      </Section>
    </Form>
  );
}
