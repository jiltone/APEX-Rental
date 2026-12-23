import { useLayoutEffect, useState } from 'react';
import { Attachments } from '../components/Attachments';
import { BikePhotos, useSaveBikePhotos, type BikePhotoChanges } from '../components/BikePhotos';
import { Badge } from '../components/Badge';
import { BookingHistory } from '../components/BookingHistory';
import { Button } from '../components/Button';
import { Card, Divider, Row, Section } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { AmountField, Field } from '../components/Field';
import { Choice, DateField, Form, PaymentFields, usePayment } from '../components/Inputs';
import { EntryRow } from '../components/ListRow';
import { MoneySheet } from '../components/MoneySheet';
import { NotFound } from '../components/NotFound';
import { FilterRow } from '../components/Period';
import { ListScreen, Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { TileCard, TileHeader } from '../components/TileCard';
import { useApp } from '../data/AppData';
import {
  changeDepreciation,
  recordAsset,
  saveBike,
  sellBike,
  setBikeState,
  type AssetInput,
} from '../domain/commands/fleet';
import { BIKE_STATUS, bikeName, bikePerformance, bikeStatus, type BikeStatus } from '../domain/insights';
import { balances } from '../domain/ledger';
import type { BikeState, DepreciationMethod } from '../domain/types';
import { formatDate, plural } from '../lib/dates';
import { formatLKR, toCents, toInput } from '../lib/money';
import { toNumber } from '../lib/number';
import { usePatch } from '../lib/usePatch';
import type { ScreenProps } from '../navigation/types';

const STATUSES = Object.keys(BIKE_STATUS) as BikeStatus[];

export function BikesScreen({ navigation }: ScreenProps<'Root'>) {
  const { state, today } = useApp();
  const [filter, setFilter] = useState<BikeStatus | 'all'>('all');
  const bikes = Object.values(state.bikes)
    .map((bike) => ({ id: bike.id, bike, status: bikeStatus(state, bike, today) }))
    .sort((a, b) => a.bike.no.localeCompare(b.bike.no, 'en', { numeric: true }));
  const count = (status: BikeStatus) => bikes.filter((b) => b.status === status).length;
  const shown = bikes.filter((b) => (filter === 'all' ? b.status !== 'sold' : b.status === filter));
  const fleet = bikes.length - count('sold');
  const add = { label: 'Add motorcycle', onPress: () => navigation.navigate('BikeForm') };

  return (
    <ListScreen
      title="Motorcycles"
      subtitle={`${plural(fleet, 'bike')}, ${count('available')} available`}
      action={add}
      controls={
        bikes.length > 0 && (
          <FilterRow
            label="Status"
            value={filter}
            onChange={setFilter}
            options={[
              { id: 'all', label: 'All' },
              ...STATUSES.filter((s) => count(s) > 0).map((s) => ({
                id: s,
                label: `${BIKE_STATUS[s].label} ${count(s)}`,
              })),
            ]}
          />
        )
      }
      items={shown}
      renderItem={({ bike, status }) => (
        <TileCard
          label={`${bike.registration}, ${bikeName(bike)}, ${BIKE_STATUS[status].label}`}
          title={bike.registration}
          subtitle={`${bikeName(bike)}, ${formatLKR(bike.rates.daily)} a day`}
          trailing={<Badge {...BIKE_STATUS[status]} />}
          onPress={() => navigation.navigate('BikeDetail', { id: bike.id })}
        />
      )}
      empty={
        bikes.length === 0 ? (
          <EmptyState
            icon="motorbike"
            title="No motorcycles yet"
            message="Add your bikes to start taking bookings."
            action={add}
          />
        ) : (
          <EmptyState
            icon="motorbike"
            title="None with this status"
            message="Choose another filter to see your bikes."
          />
        )
      }
    />
  );
}

type Settable = Exclude<BikeState, 'sold'>;

const STATES: { id: Settable; label: string }[] = [
  { id: 'active', label: 'Ready to rent' },
  { id: 'maintenance', label: 'Maintenance' },
  { id: 'unavailable', label: 'Unavailable' },
];

const ALL_TIME = { from: '0000-01-01', to: '9999-12-31' };
const RECENT = 5;

export function BikeDetailScreen({ route, navigation }: ScreenProps<'BikeDetail'>) {
  const { state, today, run } = useApp();
  const [sheet, setSheet] = useState<'status' | 'sell'>();
  const [nextState, setNextState] = useState<Settable>('active');
  const saveBikePhotos = useSaveBikePhotos();
  const bike = state.bikes[route.params.id];
  if (!bike) return <NotFound />;

  const status = bikeStatus(state, bike, today);
  const ledger = balances(state);
  const cost = ledger.of('vehicles', bike.id);
  const accumulated = 0 - ledger.of('accumulated', bike.id);
  const result = bikePerformance(state, ALL_TIME, today).find((r) => r.bike.id === bike.id);
  const loans = Object.values(state.loans).filter((l) => l.bikeIds.includes(bike.id));
  const spending = Object.values(state.entries)
    .filter((e) => e.kind === 'expense' && e.bikeId === bike.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT);
  const sold = bike.state === 'sold';
  const date = (value: string) => (value ? formatDate(value) : 'Not set');

  return (
    <Screen>
      <Card>
        <TileHeader
          title={bike.registration}
          subtitle={`${bike.no}, ${bikeName(bike)}`}
          trailing={<Badge {...BIKE_STATUS[status]} />}
        />
        <Divider />
        <Row label="Daily" value={formatLKR(bike.rates.daily)} />
        <Row label="Weekly" value={formatLKR(bike.rates.weekly)} />
        <Row label="Monthly" value={formatLKR(bike.rates.monthly)} />
      </Card>

      {bike.state === 'active' && (
        <Button
          label="Book this bike"
          icon="calendar-plus"
          onPress={() => navigation.navigate('BookingForm', { bikeId: bike.id })}
        />
      )}
      {!sold && (
        <Button
          label="Edit details and rates"
          variant="secondary"
          icon="pencil-outline"
          onPress={() => navigation.navigate('BikeForm', { id: bike.id })}
        />
      )}
      {!sold && status !== 'rented' && (
        <Button
          label="Change status"
          variant="secondary"
          icon="swap-horizontal"
          onPress={() => {
            setNextState(bike.state as Settable);
            setSheet('status');
          }}
        />
      )}

      <Section title="Dates and mileage">
        <Card>
          <Row label="Mileage" value={`${bike.mileage.toLocaleString('en-US')} km`} />
          <Row label="Insurance expires" value={date(bike.insuranceExpiry)} />
          <Row label="Revenue licence expires" value={date(bike.licenceExpiry)} />
          <Row label="Next service" value={date(bike.serviceDueDate)} />
          <Divider />
          <Row label="Engine number" value={bike.engineNo || 'Not set'} />
          <Row label="Chassis number" value={bike.chassisNo || 'Not set'} />
          {bike.notes !== '' && <Text color="textMuted">{bike.notes}</Text>}
        </Card>
      </Section>

      <BikePhotos
        bikeId={bike.id}
        changes={{}}
        onChange={(slot, photo) => saveBikePhotos(bike.id, { [slot]: photo })}
      />

      {result && (
        <Section title="Earnings so far">
          <Card>
            <Row label="Income" value={formatLKR(result.income)} />
            <Row label="Direct costs" value={formatLKR(result.expenses)} />
            <Row label="Depreciation" value={formatLKR(result.depreciation)} />
            <Divider />
            <Row strong label="Profit" value={formatLKR(result.profit)} color={result.profit < 0 ? 'danger' : 'text'} />
            <Text variant="caption" color="textFaint">
              Out for {plural(result.days, 'day')} over {plural(result.rentals, 'rental')}. Loan interest is not
              included.
            </Text>
          </Card>
        </Section>
      )}

      <Section title="Value">
        <Card>
          {cost > 0 ? (
            <>
              <Row label="Bought" value={date(bike.purchaseDate)} />
              <Row label="Purchase price" value={formatLKR(cost)} />
              <Row label="Depreciation so far" value={formatLKR(accumulated)} />
              <Divider />
              <Row strong label="Book value" value={formatLKR(cost - accumulated)} />
            </>
          ) : (
            <Text color="textMuted">
              {sold
                ? `Sold on ${date(bike.soldDate)}.`
                : 'Add the purchase price so this bike appears in your balance sheet and depreciation.'}
            </Text>
          )}
          {loans.map((loan) => (
            <Row key={loan.id} label={`Financed, ${loan.no}`} value={loan.provider} />
          ))}
        </Card>
        {!sold && (
          <Button
            label={cost > 0 ? 'Change depreciation' : 'Add purchase price'}
            variant="secondary"
            icon="cash-register"
            onPress={() => navigation.navigate('BikeValue', { id: bike.id })}
          />
        )}
      </Section>

      <Section title="Maintenance and costs">
        {spending.length === 0 && (
          <Card>
            <Text color="textMuted">No costs recorded for this bike yet.</Text>
          </Card>
        )}
        {spending.map((entry) => (
          <EntryRow key={entry.id} entry={entry} onPress={() => navigation.navigate('EntryDetail', { id: entry.id })} />
        ))}
        {!sold && (
          <Button
            label="Record a cost"
            variant="secondary"
            icon="wrench-outline"
            onPress={() => navigation.navigate('ExpenseForm', { bikeId: bike.id })}
          />
        )}
      </Section>

      <Section title="Rental history">
        <BookingHistory
          bookings={Object.values(state.bookings).filter((b) => b.bikeId === bike.id)}
          emptyMessage="This bike has not been booked yet."
          onOpen={(id) => navigation.navigate('BookingDetail', { id })}
        />
      </Section>

      <Attachments
        ownerType="bikes"
        ownerId={bike.id}
        kinds={['insurance', 'revenue_licence', 'purchase', 'finance', 'service', 'other']}
        title="Other documents"
      />

      {!sold && <Button label="Sell this bike" variant="danger" onPress={() => setSheet('sell')} />}

      <Sheet
        visible={sheet === 'status'}
        title="Change status"
        confirmLabel="Save status"
        onConfirm={async () => {
          await run((tx) => setBikeState(tx, bike.id, nextState));
          setSheet(undefined);
        }}
        onClose={() => setSheet(undefined)}>
        <Choice options={STATES} value={nextState} onChange={setNextState} />
        <Text variant="caption" color="textMuted">
          Booked and Rented are set automatically from bookings.
        </Text>
      </Sheet>
      {sheet === 'sell' && (
        <MoneySheet
          title={`Sell ${bike.registration}`}
          message="The bike leaves your fleet and the gain or loss is recorded. Its history is kept."
          confirmLabel="Record sale"
          accountLabel="Paid into"
          amount={0}
          onSave={(price, { accountId, date: soldOn, reference }) =>
            run((tx) => sellBike(tx, { bikeId: bike.id, date: soldOn, price, accountId, notes: reference }))
          }
          onClose={() => setSheet(undefined)}
        />
      )}
    </Screen>
  );
}

export function BikeFormScreen({ route, navigation }: ScreenProps<'BikeForm'>) {
  const { state, run } = useApp();
  const id = route.params?.id;
  const bike = id ? state.bikes[id] : undefined;
  const [f, set] = usePatch(() => {
    const rates = bike?.rates ?? state.settings.main.rates;
    return {
      registration: bike?.registration ?? '',
      brand: bike?.brand ?? '',
      model: bike?.model ?? '',
      engineNo: bike?.engineNo ?? '',
      chassisNo: bike?.chassisNo ?? '',
      mileage: bike ? String(bike.mileage) : '',
      insuranceExpiry: bike?.insuranceExpiry ?? '',
      licenceExpiry: bike?.licenceExpiry ?? '',
      serviceDueDate: bike?.serviceDueDate ?? '',
      daily: toInput(rates.daily),
      weekly: toInput(rates.weekly),
      monthly: toInput(rates.monthly),
      notes: bike?.notes ?? '',
    };
  });
  const [photoChanges, setPhotoChanges] = useState<BikePhotoChanges>({});
  const saveBikePhotos = useSaveBikePhotos();

  useLayoutEffect(() => {
    if (id) navigation.setOptions({ title: 'Edit motorcycle' });
  }, [id, navigation]);

  const save = async () => {
    const { daily, weekly, monthly, mileage, ...text } = f;
    const rates = { daily: toCents(daily), weekly: toCents(weekly), monthly: toCents(monthly) };
    const saved = await run((tx) => saveBike(tx, { ...text, mileage: toNumber(mileage || '0'), rates }, id));
    await saveBikePhotos(saved.id, photoChanges);
    if (id) navigation.goBack();
    else navigation.replace('BikeDetail', { id: saved.id });
  };

  return (
    <Form submitLabel={id ? 'Save changes' : 'Add motorcycle'} onSubmit={save}>
      <Field
        label="Registration number"
        value={f.registration}
        onChangeText={(registration) => set({ registration })}
        placeholder="WP BCD-1234"
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <Field label="Brand" value={f.brand} onChangeText={(brand) => set({ brand })} placeholder="Honda" />
      <Field label="Model" value={f.model} onChangeText={(model) => set({ model })} placeholder="Dio" />
      <Field
        label="Current mileage (km)"
        value={f.mileage}
        onChangeText={(mileage) => set({ mileage: mileage.replace(/\D/g, '') })}
        placeholder="0"
        keyboardType="number-pad"
      />
      <Section title="Rental rates">
        <AmountField label="Daily" value={f.daily} onChangeText={(daily) => set({ daily })} />
        <AmountField label="Weekly" value={f.weekly} onChangeText={(weekly) => set({ weekly })} />
        <AmountField label="Monthly" value={f.monthly} onChangeText={(monthly) => set({ monthly })} />
      </Section>
      <Section title="Due dates">
        <DateField
          optional
          label="Insurance expires"
          value={f.insuranceExpiry}
          onChange={(insuranceExpiry) => set({ insuranceExpiry })}
        />
        <DateField
          optional
          label="Revenue licence expires"
          value={f.licenceExpiry}
          onChange={(licenceExpiry) => set({ licenceExpiry })}
        />
        <DateField
          optional
          label="Next service"
          value={f.serviceDueDate}
          onChange={(serviceDueDate) => set({ serviceDueDate })}
        />
      </Section>
      <Section title="Other details (optional)">
        <Field
          label="Engine number"
          value={f.engineNo}
          onChangeText={(engineNo) => set({ engineNo })}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Field
          label="Chassis number"
          value={f.chassisNo}
          onChangeText={(chassisNo) => set({ chassisNo })}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        <Field label="Notes" value={f.notes} onChangeText={(notes) => set({ notes })} multiline />
      </Section>
      <BikePhotos
        bikeId={id}
        changes={photoChanges}
        onChange={(slot, photo) => setPhotoChanges((all) => ({ ...all, [slot]: photo }))}
      />
    </Form>
  );
}

export const METHODS: { id: DepreciationMethod; label: string }[] = [
  { id: 'straight_line', label: 'Equal amount each month' },
  { id: 'reducing_balance', label: 'Yearly % of book value' },
  { id: 'none', label: 'No depreciation' },
];

export function BikeValueScreen({ route, navigation }: ScreenProps<'BikeValue'>) {
  const { state, today, run } = useApp();
  const bike = state.bikes[route.params.id];
  const { booksStart } = state.settings.main;
  const recorded = bike && balances(state).of('vehicles', bike.id) > 0;
  const [payment, setPayment] = usePayment();
  const [f, set] = usePatch(() => ({
    source: 'existing' as AssetInput['source'],
    purchaseDate: today,
    cost: '',
    accumulated: '',
    paidNow: '',
    residual: toInput(bike?.residual ?? 0),
    lifeMonths: String(bike?.lifeMonths ?? ''),
    method: bike?.method ?? 'straight_line',
    reducingRatePct: String(bike?.reducingRatePct ?? ''),
  }));
  if (!bike) return <NotFound />;

  const save = async () => {
    const terms = {
      residual: toCents(f.residual),
      lifeMonths: toNumber(f.lifeMonths),
      method: f.method,
      reducingRatePct: toNumber(f.reducingRatePct),
    };
    await run((tx) =>
      recorded
        ? changeDepreciation(tx, bike.id, terms)
        : recordAsset(tx, {
            ...terms,
            bikeId: bike.id,
            source: f.source,
            purchaseDate: f.purchaseDate,
            cost: toCents(f.cost),
            accumulated: toCents(f.accumulated),
            paidNow: toCents(f.paidNow),
            accountId: payment.accountId,
          }),
    );
    navigation.goBack();
  };

  return (
    <Form submitLabel={recorded ? 'Save changes' : 'Record value'} onSubmit={save}>
      {!recorded && (
        <>
          <Choice
            label={`When did you buy ${bike.registration}?`}
            options={[
              { id: 'existing', label: 'Before the books start', detail: formatDate(booksStart) },
              { id: 'new', label: 'After the books start' },
            ]}
            value={f.source}
            onChange={(source) => set({ source })}
          />
          <DateField label="Purchase date" value={f.purchaseDate} onChange={(purchaseDate) => set({ purchaseDate })} />
          <AmountField label="Purchase price" value={f.cost} onChangeText={(cost) => set({ cost })} />
          {f.source === 'existing' ? (
            <AmountField
              label="Depreciation before the books start"
              value={f.accumulated}
              onChangeText={(accumulated) => set({ accumulated })}
              hint="Ask your accountant. Leave empty to use the full price as the opening value."
            />
          ) : (
            <AmountField
              label="Paid to the seller now"
              value={f.paidNow}
              onChangeText={(paidNow) => set({ paidNow })}
              hint="Anything not paid becomes an unpaid bill, which a loan or finance company can settle."
            />
          )}
          {f.source === 'new' && toCents(f.paidNow) > 0 && (
            <PaymentFields value={payment} onChange={setPayment} accountLabel="Paid from" hideDate />
          )}
        </>
      )}
      <Section title="Depreciation">
        <Choice options={METHODS} value={f.method} onChange={(method) => set({ method })} />
        {f.method !== 'none' && (
          <AmountField
            label="Expected value at the end"
            value={f.residual}
            onChangeText={(residual) => set({ residual })}
          />
        )}
        {f.method === 'straight_line' && (
          <Field
            label="Useful life (months)"
            value={f.lifeMonths}
            onChangeText={(lifeMonths) => set({ lifeMonths })}
            keyboardType="number-pad"
          />
        )}
        {f.method === 'reducing_balance' && (
          <Field
            label="Yearly rate (%)"
            value={f.reducingRatePct}
            onChangeText={(reducingRatePct) => set({ reducingRatePct })}
            keyboardType="decimal-pad"
          />
        )}
        <Text variant="caption" color="textMuted">
          Depreciation is recorded automatically after each month ends.
          {recorded ? ' Months already recorded do not change.' : ''}
        </Text>
      </Section>
    </Form>
  );
}
