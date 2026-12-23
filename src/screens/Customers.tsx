import { useLayoutEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Attachments } from '../components/Attachments';
import { IdPhotos, useSaveIdPhotos, type IdChanges } from '../components/IdPhotos';
import { BookingHistory } from '../components/BookingHistory';
import { Button } from '../components/Button';
import { Card, Divider, Row, Section } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Field } from '../components/Field';
import { Form } from '../components/Inputs';
import { EntryRow } from '../components/ListRow';
import { NotFound } from '../components/NotFound';
import { ListScreen, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TileCard, TileHeader } from '../components/TileCard';
import { useApp } from '../data/AppData';
import { eraseCustomer, saveCustomer } from '../domain/commands/customers';
import { initials } from '../domain/insights';
import { balances, bookingMoney, type BookingMoney } from '../domain/ledger';
import type { Customer, State } from '../domain/types';
import { formatDate, plural } from '../lib/dates';
import { formatLKR } from '../lib/money';
import { usePatch } from '../lib/usePatch';
import { useSubmit } from '../lib/useSubmit';
import type { ScreenProps } from '../navigation/types';

/** Matches on name, customer number, NIC or phone. */
export function findCustomers(state: State, query: string): Customer[] {
  const squash = (text: string) => text.toLowerCase().replace(/[\s-]/g, '');
  const text = squash(query);
  return Object.values(state.customers)
    .filter((c) => [c.name, c.no, c.nic, c.phone].some((value) => squash(value).includes(text)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function CustomersScreen({ navigation }: ScreenProps<'Root'>) {
  const { state } = useApp();
  const [query, setQuery] = useState('');
  const total = Object.keys(state.customers).length;
  const add = {
    label: 'Add customer',
    onPress: () => navigation.navigate('CustomerForm'),
  };
  const rentals = new Map<string, number>();
  for (const { customerId } of Object.values(state.bookings))
    rentals.set(customerId, (rentals.get(customerId) ?? 0) + 1);

  return (
    <ListScreen
      title="Customers"
      subtitle={plural(total, 'customer')}
      action={add}
      controls={
        total > 0 && (
          <Field
            label="Find a customer"
            value={query}
            onChangeText={setQuery}
            placeholder="Name, phone or NIC"
            autoCorrect={false}
          />
        )
      }
      items={findCustomers(state, query)}
      renderItem={(customer) => (
        <TileCard
          label={`${customer.name}, ${customer.phone}`}
          leading={
            <Text variant="heading" color="accentText">
              {initials(customer.name)}
            </Text>
          }
          title={customer.name}
          subtitle={`${customer.phone || customer.no}, ${plural(rentals.get(customer.id) ?? 0, 'rental')}`}
          onPress={() => navigation.navigate('CustomerDetail', { id: customer.id })}
        />
      )}
      empty={
        total === 0 ? (
          <EmptyState
            icon="account-plus-outline"
            title="No customers yet"
            message="Add a customer before their first booking."
            action={add}
          />
        ) : (
          <EmptyState
            icon="account-search-outline"
            title="No match"
            message="Check the spelling or try the phone number."
          />
        )
      }
    />
  );
}

export function CustomerDetailScreen({ route, navigation }: ScreenProps<'CustomerDetail'>) {
  const { state, run, purge } = useApp();
  const { submit, error } = useSubmit();
  const [erasing, setErasing] = useState(false);
  const saveIdPhotos = useSaveIdPhotos();
  const customer = state.customers[route.params.id];
  if (!customer) return <NotFound />;

  const ledger = balances(state);
  const bookings = Object.values(state.bookings).filter((b) => b.customerId === customer.id);
  const sum = (pick: (money: BookingMoney) => number, from = bookings) =>
    from.reduce((total, b) => total + pick(bookingMoney(b, ledger)), 0);
  const owed = sum(
    (m) => Math.max(0, m.due),
    bookings.filter((b) => b.status !== 'cancelled'),
  );
  const damaged = bookings.filter((b) => b.returned && (b.returned.newDamage || b.returned.damageCharge > 0));
  const payments = Object.values(state.entries)
    .filter((e) => e.customerId === customer.id && e.method)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const call = (phone: string) => submit(() => Linking.openURL(`tel:${phone.replace(/[^\d+]/g, '')}`));

  return (
    <Screen>
      <Card>
        <TileHeader
          leading={
            <Text variant="heading" color="accentText">
              {initials(customer.name)}
            </Text>
          }
          title={customer.name}
          subtitle={customer.no}
        />
        {!customer.erased && (
          <>
            <Divider />
            <Row label="Phone" value={customer.phone} />
            <Row label="NIC or passport" value={customer.nic || 'Not set'} />
            <Row label="Driving licence" value={customer.licenceNo || 'Not set'} />
            {customer.email !== '' && <Row label="Email" value={customer.email} />}
            {customer.address !== '' && <Row label="Address" value={customer.address} />}
            <Row
              label="Emergency contact"
              value={[customer.emergencyName, customer.emergencyPhone].filter(Boolean).join(', ') || 'Not set'}
            />
            {customer.notes !== '' && <Text color="textMuted">{customer.notes}</Text>}
          </>
        )}
      </Card>

      {!customer.erased && (
        <>
          <Button
            label="New booking"
            icon="calendar-plus"
            onPress={() => navigation.navigate('BookingForm', { customerId: customer.id })}
          />
          <Button label="Call customer" icon="phone" variant="secondary" onPress={() => call(customer.phone)} />
          {customer.emergencyPhone !== '' && (
            <Button
              label="Call emergency contact"
              icon="phone-alert"
              variant="secondary"
              onPress={() => call(customer.emergencyPhone)}
            />
          )}
          <Button
            label="Edit details"
            icon="pencil-outline"
            variant="secondary"
            onPress={() => navigation.navigate('CustomerForm', { id: customer.id })}
          />
          {error && <Text color="danger">{error}</Text>}
          <IdPhotos
            customerId={customer.id}
            changes={{}}
            onChange={(slot, photo) => saveIdPhotos(customer.id, { [slot]: photo })}
          />
        </>
      )}

      <Section title="Account">
        <Card>
          <Row label="Rentals" value={String(bookings.length)} />
          <Row label="Paid for rentals" value={formatLKR(sum((m) => m.paid))} />
          <Row label="Deposits held" value={formatLKR(sum((m) => m.depositHeld))} />
          <Divider />
          <Row strong label="Balance due" value={formatLKR(owed)} color={owed > 0 ? 'warning' : 'text'} />
        </Card>
      </Section>

      {damaged.length > 0 && (
        <Section title="Damage records">
          <Card>
            {damaged.map((b) => (
              <Row
                key={b.id}
                label={`${formatDate(b.returned!.date)}, ${b.returned!.newDamage || 'Damage'}`}
                value={formatLKR(b.returned!.damageCharge)}
              />
            ))}
          </Card>
        </Section>
      )}

      <Section title="Rental history">
        <BookingHistory
          bookings={bookings}
          emptyMessage="No rentals yet."
          onOpen={(id) => navigation.navigate('BookingDetail', { id })}
        />
      </Section>

      {payments.length > 0 && (
        <Section title="Payment history">
          {payments.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              onPress={() => navigation.navigate('EntryDetail', { id: entry.id })}
            />
          ))}
        </Section>
      )}

      {!customer.erased && (
        <>
          <Attachments
            ownerType="customers"
            ownerId={customer.id}
            kinds={['customer_photo', 'nic', 'driving_licence', 'other']}
            title="Other documents"
          />
          <Button label="Erase personal details" variant="danger" onPress={() => setErasing(true)} />
        </>
      )}

      <Sheet
        visible={erasing}
        title="Erase personal details?"
        message="Use this when a customer asks for their data to be removed. Their name, NIC, licence, contact details, signature and documents are deleted and cannot be brought back. Payments and bookings stay under a customer number, because they are financial records."
        confirmLabel="Erase permanently"
        danger
        onConfirm={async () => {
          const files = await run((tx) => eraseCustomer(tx, customer.id));
          setErasing(false);
          await purge(files);
        }}
        onClose={() => setErasing(false)}
      />
    </Screen>
  );
}

export function CustomerFormScreen({ route, navigation }: ScreenProps<'CustomerForm'>) {
  const { state, run } = useApp();
  const { id, forBooking } = route.params ?? {};
  const customer = id ? state.customers[id] : undefined;
  const [f, set] = usePatch(() => ({
    name: customer?.name ?? '',
    phone: customer?.phone ?? '',
    nic: customer?.nic ?? '',
    licenceNo: customer?.licenceNo ?? '',
    address: customer?.address ?? '',
    email: customer?.email ?? '',
    emergencyName: customer?.emergencyName ?? '',
    emergencyPhone: customer?.emergencyPhone ?? '',
    notes: customer?.notes ?? '',
  }));
  const [idChanges, setIdChanges] = useState<IdChanges>({});
  const saveIdPhotos = useSaveIdPhotos();

  useLayoutEffect(() => {
    if (id) navigation.setOptions({ title: 'Edit customer' });
  }, [id, navigation]);

  const save = async () => {
    const saved = await run((tx) => saveCustomer(tx, f, id));
    await saveIdPhotos(saved.id, idChanges);
    if (forBooking) navigation.popTo('BookingForm', { customerId: saved.id }, { merge: true });
    else if (id) navigation.goBack();
    else navigation.replace('CustomerDetail', { id: saved.id });
  };

  return (
    <Form submitLabel={id ? 'Save changes' : 'Add customer'} onSubmit={save}>
      <Field label="Full name" value={f.name} onChangeText={(name) => set({ name })} autoCapitalize="words" />
      <Field
        label="Phone"
        value={f.phone}
        onChangeText={(phone) => set({ phone })}
        placeholder="077 123 4567"
        keyboardType="phone-pad"
      />
      <Field
        label="NIC or passport number"
        value={f.nic}
        onChangeText={(nic) => set({ nic })}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <Field
        label="Driving licence number"
        value={f.licenceNo}
        onChangeText={(licenceNo) => set({ licenceNo })}
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <Field label="Address" value={f.address} onChangeText={(address) => set({ address })} multiline />
      <Field
        label="Email (optional)"
        value={f.email}
        onChangeText={(email) => set({ email })}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Section title="Emergency contact">
        <Field
          label="Contact name"
          value={f.emergencyName}
          onChangeText={(emergencyName) => set({ emergencyName })}
          autoCapitalize="words"
        />
        <Field
          label="Contact phone"
          value={f.emergencyPhone}
          onChangeText={(emergencyPhone) => set({ emergencyPhone })}
          keyboardType="phone-pad"
        />
      </Section>
      <Field label="Notes (optional)" value={f.notes} onChangeText={(notes) => set({ notes })} multiline />
      <IdPhotos
        customerId={id}
        changes={idChanges}
        onChange={(slot, photo) => setIdChanges((all) => ({ ...all, [slot]: photo }))}
      />
    </Form>
  );
}
