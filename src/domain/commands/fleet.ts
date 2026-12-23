import { addMonths, formatDate, formatFullDate, isDate, monthEnd, monthOf, plural } from '../../lib/dates';
import { formatLKR, type Cents } from '../../lib/money';
import { cr, dr, RuleError, type Tx } from '../ledger';
import type { Attachment, Bike, BikeState } from '../types';

/** A bike needs a photo or PDF of its insurance before it is booked or handed over. */
export const hasInsuranceProof = (attachments: Attachment[], bikeId: string): boolean =>
  attachments.some((a) => a.ownerId === bikeId && a.kind === 'insurance' && !a.deleted);

export interface InsuranceProblem {
  /** A few words for a list, such as "Insurance expired". */
  short: string;
  message: string;
}

/**
 * Why a bike cannot be rented from `start` to `end` for insurance reasons, or undefined if it can.
 * It needs a copy of the insurance on file, and cover on every day up to and including the return date.
 */
export function insuranceProblem(
  attachments: Attachment[],
  bike: Bike,
  start: string,
  end: string,
): InsuranceProblem | undefined {
  const { registration, insuranceExpiry: expiry } = bike;
  if (!hasInsuranceProof(attachments, bike.id)) {
    return { short: 'Insurance photo needed', message: `${registration} needs a photo of its insurance certificate.` };
  }
  if (!expiry) {
    return { short: 'Insurance date needed', message: `Enter the date ${registration}’s insurance expires.` };
  }
  if (expiry < start) {
    return {
      short: 'Insurance expired',
      message: `${registration}’s insurance expired on ${formatFullDate(expiry)}. Renew it first.`,
    };
  }
  if (expiry < end) {
    return {
      short: `Insurance ends ${formatDate(expiry)}`,
      message: `${registration}’s insurance ends on ${formatFullDate(expiry)}, before the return date of ${formatFullDate(end)}. Renew it or shorten the rental.`,
    };
  }
  return undefined;
}

export type BikeProfile = Pick<
  Bike,
  | 'registration'
  | 'brand'
  | 'model'
  | 'engineNo'
  | 'chassisNo'
  | 'mileage'
  | 'insuranceExpiry'
  | 'licenceExpiry'
  | 'serviceDueDate'
  | 'rates'
  | 'notes'
>;

const plate = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function saveBike(tx: Tx, input: BikeProfile, id?: string): Bike {
  if (!plate(input.registration)) throw new RuleError('Enter the registration number.');
  if (!input.model.trim()) throw new RuleError('Enter the model.');
  if (Object.values(input.rates).some((rate) => rate <= 0))
    throw new RuleError('Enter daily, weekly and monthly rates.');
  if (!Number.isFinite(input.mileage) || input.mileage < 0) throw new RuleError('Enter a valid mileage.');
  for (const date of [input.insuranceExpiry, input.licenceExpiry, input.serviceDueDate]) {
    if (date && !isDate(date)) throw new RuleError('Enter valid dates.');
  }
  const clash = tx.all('bikes').find((b) => b.id !== id && plate(b.registration) === plate(input.registration));
  if (clash) throw new RuleError(`${clash.no} already uses this registration number.`);

  const values = { ...input, registration: input.registration.trim().toUpperCase() };
  const { method, lifeMonths, reducingRatePct } = tx.settings.depreciation;
  const saved = id
    ? tx.put('bikes', { ...tx.get('bikes', id), ...values })
    : tx.create('bikes', 'BIKE', {
        ...values,
        state: 'active',
        purchaseDate: '',
        residual: 0,
        lifeMonths,
        method,
        reducingRatePct,
        depreciatedThrough: '',
        soldDate: '',
      });
  tx.audit(id ? 'Edited bike' : 'Added bike', `${saved.no} ${saved.registration}`);
  return saved;
}

export function setBikeState(tx: Tx, id: string, state: Exclude<BikeState, 'sold'>) {
  const bike = tx.get('bikes', id);
  if (bike.state === 'sold') throw new RuleError('This bike was sold.');
  if (tx.all('bookings').some((b) => b.bikeId === id && b.status === 'active')) {
    throw new RuleError('Return this bike before changing its status.');
  }
  tx.put('bikes', { ...bike, state });
  tx.audit('Changed bike status', `${bike.no} ${state}`);
}

export type DepreciationTerms = Pick<Bike, 'residual' | 'lifeMonths' | 'method' | 'reducingRatePct'>;

function checkTerms(terms: DepreciationTerms, cost: Cents) {
  if (terms.residual < 0 || terms.residual > cost)
    throw new RuleError('The residual value cannot be more than the price.');
  if (!(terms.lifeMonths >= 1)) throw new RuleError('Enter a useful life of at least one month.');
  if (terms.method === 'reducing_balance' && !(terms.reducingRatePct > 0 && terms.reducingRatePct <= 100)) {
    throw new RuleError('Enter a yearly rate between 0 and 100%.');
  }
}

export interface AssetInput extends DepreciationTerms {
  bikeId: string;
  purchaseDate: string;
  cost: Cents;
  /** Existing: owned before the books start. New: bought since then. */
  source: 'existing' | 'new';
  /** Existing bikes only: depreciation up to the start of the books. */
  accumulated: Cents;
  /** New bikes only. Anything not paid now is owed to the seller. */
  paidNow: Cents;
  accountId: string;
}

/** Puts a bike's purchase price in the books as a fixed asset. */
export function recordAsset(tx: Tx, input: AssetInput) {
  const bike = tx.get('bikes', input.bikeId);
  const { booksStart } = tx.settings;
  const existing = input.source === 'existing';
  if (tx.ledger.of('vehicles', bike.id) !== 0) throw new RuleError('This bike’s purchase price is already recorded.');
  if (bike.state === 'sold') throw new RuleError('This bike was sold.');
  if (input.cost <= 0) throw new RuleError('Enter the purchase price.');
  if (!isDate(input.purchaseDate) || input.purchaseDate > tx.today) throw new RuleError('Enter a valid purchase date.');
  checkTerms(input, input.cost);
  if (existing && input.purchaseDate > booksStart) {
    throw new RuleError('A bike bought after the books start must be entered as a new purchase.');
  }
  if (existing && (input.accumulated < 0 || input.accumulated > input.cost - input.residual)) {
    throw new RuleError('Depreciation so far cannot be more than the price less residual value.');
  }
  if (!existing && (input.paidNow < 0 || input.paidNow > input.cost)) {
    throw new RuleError('The amount paid is more than the price.');
  }

  const tags = { bikeId: bike.id };
  const paidLines = input.paidNow > 0 ? [cr(tx.money(input.accountId), input.paidNow, tags)] : [];
  const entry = tx.post({
    ...tags,
    date: existing ? tx.openDate(booksStart) : input.purchaseDate,
    kind: existing ? 'opening' : 'bike_purchase',
    memo: `${existing ? 'Opening value of' : 'Bought'} ${bike.registration}`,
    amount: input.cost,
    lines: existing
      ? [
          dr('vehicles', input.cost, tags),
          cr('accumulated', input.accumulated, tags),
          cr('capital', input.cost - input.accumulated, tags),
        ]
      : [dr('vehicles', input.cost, tags), ...paidLines, cr('payable', input.cost - input.paidNow, tags)],
  });
  const { residual, lifeMonths, method, reducingRatePct } = input;
  tx.put('bikes', {
    ...bike,
    purchaseDate: input.purchaseDate,
    residual,
    lifeMonths,
    method,
    reducingRatePct,
    depreciatedThrough: addMonths(monthOf(existing ? booksStart : input.purchaseDate), -1),
  });
  tx.audit('Recorded bike value', `${entry?.no} ${bike.no} ${formatLKR(input.cost)}`);
}

/** Changes how future depreciation is worked out. Months already posted do not change. */
export function changeDepreciation(tx: Tx, bikeId: string, terms: DepreciationTerms) {
  const bike = tx.get('bikes', bikeId);
  checkTerms(terms, tx.ledger.of('vehicles', bikeId));
  tx.put('bikes', { ...bike, ...terms });
  tx.audit('Changed depreciation', `${bike.no} ${terms.method}, ${plural(terms.lifeMonths, 'month')}`);
}

/** One month's charge, never taking the book value below the residual value. */
export function monthlyDepreciation(terms: DepreciationTerms, cost: Cents, accumulated: Cents): Cents {
  const left = cost - terms.residual - accumulated;
  if (left <= 0 || terms.method === 'none') return 0;
  if (terms.method === 'reducing_balance') {
    return Math.min(left, Math.round(((cost - accumulated) * terms.reducingRatePct) / 1200));
  }
  const monthly = Math.round((cost - terms.residual) / terms.lifeMonths);
  // The last month absorbs the cents lost to rounding.
  return left - monthly < terms.lifeMonths ? left : monthly;
}

/** Posts depreciation for every finished month that has not been recorded yet. */
export function postDepreciation(tx: Tx) {
  const lastMonth = addMonths(monthOf(tx.today), -1);
  const byMonth = new Map<string, { bike: Bike; amount: Cents }[]>();
  for (const bike of tx.all('bikes')) {
    if (!bike.depreciatedThrough || bike.state === 'sold' || bike.depreciatedThrough >= lastMonth) continue;
    const cost = tx.ledger.of('vehicles', bike.id);
    let accumulated = -tx.ledger.of('accumulated', bike.id);
    for (let month = addMonths(bike.depreciatedThrough, 1); month <= lastMonth; month = addMonths(month, 1)) {
      const amount = monthlyDepreciation(bike, cost, accumulated);
      if (amount === 0) break;
      byMonth.set(month, [...(byMonth.get(month) ?? []), { bike, amount }]);
      accumulated += amount;
    }
    tx.put('bikes', { ...bike, depreciatedThrough: lastMonth });
  }
  for (const [month, items] of [...byMonth].sort(([a], [b]) => a.localeCompare(b))) {
    tx.post({
      date: tx.openDate(monthEnd(month)),
      kind: 'depreciation',
      memo: `Depreciation for ${month}`,
      amount: items.reduce((sum, i) => sum + i.amount, 0),
      lines: items.flatMap(({ bike, amount }) => [
        dr('depreciation', amount, { bikeId: bike.id }),
        cr('accumulated', amount, { bikeId: bike.id }),
      ]),
    });
  }
}

export interface SaleInput {
  bikeId: string;
  date: string;
  price: Cents;
  accountId: string;
  notes: string;
}

export function sellBike(tx: Tx, input: SaleInput) {
  const bike = tx.get('bikes', input.bikeId);
  if (bike.state === 'sold') throw new RuleError('This bike was already sold.');
  if (tx.all('bookings').some((b) => b.bikeId === bike.id && (b.status === 'booked' || b.status === 'active'))) {
    throw new RuleError('Finish or cancel this bike’s bookings first.');
  }
  if (input.price < 0) throw new RuleError('Enter a valid price.');
  const tags = { bikeId: bike.id };
  const cost = tx.ledger.of('vehicles', bike.id);
  const accumulated = -tx.ledger.of('accumulated', bike.id);
  const entry = tx.post({
    ...tags,
    date: input.date,
    kind: 'bike_sale',
    memo: `Sold ${bike.registration}`,
    notes: input.notes.trim(),
    amount: input.price,
    lines: [
      ...(input.price > 0 ? [dr(tx.money(input.accountId), input.price, tags)] : []),
      dr('accumulated', accumulated, tags),
      cr('vehicles', cost, tags),
      cr('disposal', input.price - (cost - accumulated), tags),
    ],
  });
  tx.put('bikes', { ...bike, state: 'sold', soldDate: input.date });
  tx.audit('Sold bike', `${entry?.no ?? ''} ${bike.no} ${formatLKR(input.price)}`);
}
