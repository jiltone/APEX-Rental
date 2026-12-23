/// <reference types="node" />
/** Follows section 33 (Testing and Acceptance) of the requirement document, plus the accounting rules in section 30. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changeBooking, cancelBooking, createBooking, handOver, recordPayment, refundDeposit, refundPayment, returnBike, writeOff } from './commands/bookings';
import { eraseCustomer, REQUIRED_ID_PHOTOS, saveCustomer } from './commands/customers';
import { recordAsset, saveBike, sellBike, setBikeState } from './commands/fleet';
import { addAttachment, addLoan, loanOutstanding, manualEntry, nextDueDate, openBills, payLoan, paySupplier, recordExpense, removeAttachment, reverseEntry, transfer } from './commands/money';
import { closePeriod, emptyState, openingBalance, saveSettings } from './commands/setup';
import { allReminders, bikeStatus, search } from './insights';
import { balances, bookingMoney } from './ledger';
import { lateDays, quote } from './pricing';
import { buildReport, REPORTS } from './reports';
import { execute, type Command } from './run';
import { balanceSheet, cashFlow, checkBooks, profitAndLoss, taxOn, trialBalance } from './statements';
import type { State } from './types';

const R = (rupees: number) => Math.round(rupees * 100);
const FULL = { from: '2000-01-01', to: '2099-12-31' };
const signature = { name: 'x', path: 'M0 0L1 1' };

/** A business on a controllable clock. Every step re-checks that the books balance. */
class Business {
  state: State = emptyState();
  private ids = 0;
  constructor(public today: string) {
    this.run(() => {});
  }
  run<T>(command: Command<T>): T {
    const now = new Date(`${this.today}T10:00:00`);
    const { state, result } = execute(this.state, { now, newId: () => `id${++this.ids}` }, command);
    this.state = state;
    assert.deepEqual(checkBooks(state), []);
    return result;
  }
  on(date: string) {
    this.today = date;
    this.run(() => {});
    return this;
  }
  fails(command: Command<unknown>, message: RegExp) {
    const before = this.state;
    assert.throws(() => this.run(command), message);
    assert.equal(this.state, before);
  }
  of(account: string, id?: string) {
    return balances(this.state).of(account, id);
  }
  pay(accountId = 'cash') {
    return { accountId, method: 'Cash', reference: '', notes: '', date: this.today };
  }
  bike(registration = 'WP BAA-1001', insured = true) {
    const saved = this.run((tx) =>
      saveBike(tx, {
        registration, brand: 'Honda', model: 'Dio', engineNo: '', chassisNo: '', mileage: 1000, insuranceExpiry: '2099-12-31',
        licenceExpiry: '', serviceDueDate: '', rates: tx.settings.rates, notes: '',
      }),
    );
    if (insured) this.run((tx) => addAttachment(tx, { ownerType: 'bikes', ownerId: saved.id, kind: 'insurance', side: 'front', fileName: 'Insurance.jpg', mime: 'image/jpeg' }));
    return saved;
  }
  customer(name = 'Nimal Perera', nic = '', withPhotos = true) {
    const saved = this.run((tx) =>
      saveCustomer(tx, {
        name, nic, licenceNo: '', phone: '0771234567', address: '', email: '', emergencyName: '', emergencyPhone: '', notes: '',
      }),
    );
    if (withPhotos) for (const { kind, side } of REQUIRED_ID_PHOTOS) this.photo(saved.id, kind, side);
    return saved;
  }
  photo(ownerId: string, kind: 'nic' | 'driving_licence', side: 'front' | 'back') {
    return this.run((tx) =>
      addAttachment(tx, { ownerType: 'customers', ownerId, kind, side, fileName: `${kind} ${side}.jpg`, mime: 'image/jpeg' }),
    );
  }
  book(bikeId: string, customerId: string, startDate: string, endDate: string, extra: object = {}) {
    return this.run((tx) =>
      createBooking(tx, {
        bikeId, customerId, startDate, endDate, time: '10:00',
        gross: quote(tx.settings.rates, startDate, endDate).total,
        discount: 0, depositAgreed: 0, notes: '', advance: 0, depositNow: 0, payment: this.pay(), ...extra,
      }),
    );
  }
  hand(id: string) {
    this.run((tx) =>
      handOver(tx, id, {
        date: this.today, time: '10:00', mileage: 1000, fuel: 4, damage: '', accessories: 'Helmet',
        customerSignature: signature, ownerSignature: signature,
      }),
    );
  }
  back(id: string, extra: object = {}) {
    this.run((tx) =>
      returnBike(tx, id, {
        date: this.today, time: '10:00', mileage: 1200, fuel: 4, condition: '', newDamage: '', lateCharge: 0, damageCharge: 0,
        otherCharge: 0, extraDiscount: 0, depositUsed: 0, needsMaintenance: false, refundDeposit: 0, refundOverpaid: 0,
        payment: this.pay(), ...extra,
      }),
    );
  }
  money(id: string) {
    return bookingMoney(this.state.bookings[id], balances(this.state));
  }
}

test('prices daily, weekly and monthly rentals and never charges more than the next period', () => {
  const rates = { daily: R(2000), weekly: R(12000), monthly: R(36000) };
  const price = (days: number) => quote(rates, '2026-01-01', new Date(Date.UTC(2026, 0, 1 + days)).toISOString().slice(0, 10)).total / 100;
  assert.deepEqual([0, 1, 5, 6, 7, 10, 14, 21, 22, 27, 30, 31, 37, 60].map(price), [
    2000, 2000, 10000, 12000, 12000, 18000, 24000, 36000, 36000, 36000, 36000, 38000, 48000, 72000,
  ]);
});

test('adds all 8 motorcycles and rejects a duplicate registration', () => {
  const b = new Business('2026-01-01');
  for (let i = 1; i <= 8; i += 1) b.bike(`WP BAA-100${i}`);
  assert.equal(Object.keys(b.state.bikes).length, 8);
  assert.throws(() => b.bike('wp baa 1001'), /already uses/);
});

test('prevents overlapping bookings but allows back-to-back ones', () => {
  const b = new Business('2026-01-01');
  const [bike, customer] = [b.bike(), b.customer()];
  b.book(bike.id, customer.id, '2026-01-10', '2026-01-15');
  for (const [from, to] of [['2026-01-09', '2026-01-11'], ['2026-01-12', '2026-01-13'], ['2026-01-14', '2026-01-20'], ['2026-01-01', '2026-01-30'], ['2026-01-12', '2026-01-12']]) {
    assert.throws(() => b.book(bike.id, customer.id, from, to), /already booked/);
  }
  b.book(bike.id, customer.id, '2026-01-15', '2026-01-17');
  b.book(bike.id, customer.id, '2026-01-08', '2026-01-10');
});

test('full rental: advance, deposit, part payment, daily income, late, damage, deposit deduction and refund', () => {
  const b = new Business('2026-01-05');
  const [bike, customer] = [b.bike(), b.customer()];
  const { id } = b.book(bike.id, customer.id, '2026-01-05', '2026-01-10', { advance: R(4000), depositNow: R(10000) });
  assert.equal(b.of('advances'), -R(4000));
  assert.equal(b.of('deposits'), -R(10000));
  assert.equal(profitAndLoss(b.state, FULL).revenue, 0, 'advances and deposits are not income');
  assert.equal(bikeStatus(b.state, b.state.bikes[bike.id], b.today), 'booked');

  b.hand(id);
  assert.equal(bikeStatus(b.state, b.state.bikes[bike.id], b.today), 'rented');
  assert.equal(b.of('advances'), 0, 'the advance becomes unearned revenue');
  assert.equal(b.of('unearned'), -R(2000), 'one day is earned on day one');
  b.on('2026-01-08');
  assert.equal(profitAndLoss(b.state, FULL).revenue, R(8000));
  assert.equal(profitAndLoss(b.state, { from: '2026-01-07', to: '2026-01-07' }).revenue, R(2000));
  assert.equal(b.of('receivable'), R(4000));
  b.run((tx) => recordPayment(tx, id, R(3000), b.pay('bank')));
  assert.equal(b.money(id).due, R(3000));
  b.fails((tx) => recordPayment(tx, id, R(3001), b.pay()), /more than/);

  b.on('2026-01-12');
  assert.equal(profitAndLoss(b.state, FULL).revenue, R(10000), 'nothing more is earned after the agreed period');
  // Two days late at 2,000, damage 5,000: owes 3,000 + 4,000 + 5,000 = 12,000 against a 10,000 deposit.
  assert.throws(() => b.back(id, { damageCharge: R(5000) }), /Describe the damage/);
  assert.throws(() => b.back(id, { lateCharge: R(4000), depositUsed: R(8000) }), /Up to/);
  b.back(id, { lateCharge: R(4000), damageCharge: R(5000), newDamage: 'Broken mirror', depositUsed: R(10000) });
  assert.deepEqual(b.money(id), { total: R(19000), paid: R(17000), due: R(2000), depositHeld: 0, writtenOff: 0 });
  assert.equal(b.state.bookings[id].returned!.lateDays, 2);
  assert.equal(-b.of('rental'), R(10000));
  assert.equal(-b.of('late'), R(4000));
  assert.equal(-b.of('damage'), R(5000));
  assert.equal(b.of('cash') + b.of('bank'), R(17000));
  assert.equal(bikeStatus(b.state, b.state.bikes[bike.id], b.today), 'available');
  b.run((tx) => recordPayment(tx, id, R(2000), b.pay()));
  assert.equal(b.of('receivable'), 0);
});

test('refunds the rest of a deposit, linked to the original, with no effect on profit', () => {
  const b = new Business('2026-01-05');
  const { id } = b.book(b.bike().id, b.customer().id, '2026-01-05', '2026-01-06', { advance: R(2000), depositNow: R(5000) });
  b.hand(id);
  b.on('2026-01-06').back(id, { damageCharge: R(1500), newDamage: 'Scratch', depositUsed: R(1500), refundDeposit: R(3500) });
  assert.equal(b.of('deposits'), 0);
  assert.equal(profitAndLoss(b.state, FULL).net, R(3500));
  const refund = Object.values(b.state.entries).find((e) => e.kind === 'deposit_refund')!;
  assert.equal(b.state.entries[refund.relatedTo!].kind, 'deposit_in');
  b.fails((tx) => refundDeposit(tx, id, R(1), b.pay()), /Only/);
});

test('extending, shortening and discounting an active rental corrects income already recorded', () => {
  const b = new Business('2026-01-01');
  const { id } = b.book(b.bike().id, b.customer().id, '2026-01-01', '2026-01-04', { advance: R(6000) });
  b.hand(id);
  b.on('2026-01-04');
  assert.equal(-b.of('rental'), R(6000));
  b.run((tx) => changeBooking(tx, id, { startDate: '2026-01-01', endDate: '2026-01-08', time: '10:00', gross: R(12000), discount: R(700), notes: '' }));
  const share = Math.round((R(12000) * 4) / 7);
  assert.equal(-b.of('rental'), share);
  b.on('2026-01-08').back(id, { extraDiscount: R(300) });
  assert.equal(-b.of('rental'), R(12000));
  assert.equal(b.of('discounts'), R(1000));
  assert.equal(b.money(id).due, R(5000));
  b.run((tx) => writeOff(tx, id, 'Cannot reach customer'));
  assert.equal(b.money(id).due, 0);
  assert.equal(b.money(id).paid, R(6000));
});

test('an early handover does not save new records every time the app opens', () => {
  const b = new Business('2026-01-01');
  const { id } = b.book(b.bike().id, b.customer().id, '2026-01-03', '2026-01-05');
  b.hand(id);
  const { rev } = b.state.meta;
  b.run(() => {});
  assert.equal(b.state.meta.rev, rev);
  b.on('2026-01-03');
  assert.equal(-b.of('rental'), R(2000));
});

test('cancelling can keep part of the advance and refund the rest', () => {
  const b = new Business('2026-01-01');
  const bike = b.bike();
  const { id } = b.book(bike.id, b.customer().id, '2026-01-03', '2026-01-05', { advance: R(3000) });
  b.run((tx) => cancelBooking(tx, id, 'Changed plans', R(1000)));
  assert.equal(b.money(id).due, -R(2000));
  b.run((tx) => refundPayment(tx, id, R(2000), b.pay()));
  assert.equal(b.of('advances'), 0);
  assert.equal(profitAndLoss(b.state, FULL).net, R(1000));
  assert.equal(bikeStatus(b.state, b.state.bikes[bike.id], '2026-01-03'), 'available');
});

test('late days use the grace period and count part days as whole days', () => {
  const due = { date: '2026-01-10', time: '10:00' };
  assert.equal(lateDays(due, { date: '2026-01-10', time: '12:00' }, 2), 0);
  assert.equal(lateDays(due, { date: '2026-01-10', time: '12:01' }, 2), 1);
  assert.equal(lateDays(due, { date: '2026-01-11', time: '10:01' }, 2), 2);
  assert.equal(lateDays(due, { date: '2026-01-09', time: '08:00' }, 0), 0);
});

test('loan principal reduces the debt, and only interest and charges are expenses', () => {
  const b = new Business('2026-01-01');
  const base = { agreementNo: '', bikeIds: [], originalAmount: R(500000), interestRatePct: 18, instalment: R(30000), startDate: '2025-01-31', endDate: '', firstDueDate: '2026-01-31', notes: '', accountId: 'bank' };
  const loan = b.run((tx) => addLoan(tx, { ...base, kind: 'loan', provider: 'Bank', source: 'existing', outstanding: R(400000) }));
  assert.equal(b.of('loans'), -R(400000));
  assert.equal(profitAndLoss(b.state, FULL).net, 0);
  b.on('2026-02-03');
  const pay = { loanId: loan.id, date: '2026-02-03', dueDate: '2026-01-31', principal: R(24000), interest: R(6000), charges: R(500), accountId: 'bank', method: 'Bank Transfer', reference: '' };
  const entry = b.run((tx) => payLoan(tx, pay));
  assert.equal(loanOutstanding(balances(b.state), loan), R(376000));
  assert.equal(profitAndLoss(b.state, FULL).beforeTax, -R(6500));
  assert.equal(nextDueDate(loan, Object.values(b.state.entries)), '2026-02-28', 'short months use the last day');
  b.run((tx) => reverseEntry(tx, entry.id, 'Wrong split'));
  assert.equal(nextDueDate(loan, Object.values(b.state.entries)), '2026-01-31');
  b.fails((tx) => payLoan(tx, { ...pay, principal: R(400001) }), /Principal/);
});

test('depreciation is monthly, straight line over 48 months, and stops at the residual value', () => {
  const b = new Business('2026-01-15');
  const bike = b.bike();
  const terms = { bikeId: bike.id, purchaseDate: '2026-01-15', cost: R(500000), residual: R(100001), lifeMonths: 48, method: 'straight_line' as const, reducingRatePct: 0, accumulated: 0, accountId: 'bank' };
  b.run((tx) => recordAsset(tx, { ...terms, source: 'new', paidNow: R(500000) }));
  assert.equal(profitAndLoss(b.state, FULL).net, 0, 'a purchase is an asset, not an expense');
  b.on('2026-01-31');
  assert.equal(b.of('depreciation'), 0);
  b.on('2026-02-01');
  assert.equal(b.of('depreciation'), Math.round(R(399999) / 48));
  b.on('2026-04-10');
  assert.equal(Object.values(b.state.entries).filter((e) => e.kind === 'depreciation').length, 3);
  b.on('2032-01-01');
  assert.equal(b.of('vehicles') + b.of('accumulated'), R(100001));
  assert.equal(Object.values(b.state.entries).filter((e) => e.kind === 'depreciation').length, 48);
  b.run((tx) => sellBike(tx, { bikeId: bike.id, date: b.today, price: R(150001), accountId: 'cash', notes: '' }));
  assert.equal(-b.of('disposal'), R(50000));
  assert.equal(b.of('vehicles'), 0);
});

test('a bike bought on credit can be paid off by finance or instalments', () => {
  const b = new Business('2026-03-01');
  const bike = b.bike();
  b.run((tx) => recordAsset(tx, { bikeId: bike.id, purchaseDate: '2026-03-01', cost: R(600000), residual: 0, lifeMonths: 48, method: 'straight_line', reducingRatePct: 0, source: 'new', accumulated: 0, paidNow: R(100000), accountId: 'bank' }));
  const [{ bill, due }] = openBills(Object.values(b.state.entries));
  assert.equal(due, R(500000));
  b.run((tx) => addLoan(tx, { kind: 'finance', provider: 'Leasing Co', agreementNo: '', bikeIds: [bike.id], originalAmount: R(450000), outstanding: R(450000), interestRatePct: 20, instalment: R(20000), startDate: '2026-03-01', endDate: '', firstDueDate: '2026-04-01', notes: '', source: 'seller', billId: bill.id, accountId: '' }));
  const pay = { billId: bill.id, amount: R(50000), date: b.today, accountId: 'bank', method: '', reference: '' };
  b.fails((tx) => paySupplier(tx, { ...pay, amount: R(50001) }), /more than/);
  b.run((tx) => paySupplier(tx, pay));
  assert.equal(openBills(Object.values(b.state.entries)).length, 0);
  assert.equal(b.of('payable'), 0);
  const cf = cashFlow(b.state, FULL);
  assert.deepEqual(cf.sections.investing, [{ label: 'Motorcycle purchases', amount: -R(150000) }]);
  assert.deepEqual(cf.sections.financing, []);
});

test('transfers are not income, and corrections keep the original entry', () => {
  const b = new Business('2026-01-01');
  b.run((tx) => openingBalance(tx, { accountId: 'cash', amount: R(50000), notes: '' }));
  b.run((tx) => transfer(tx, { date: b.today, amount: R(20000), accountId: 'cash', toAccountId: 'bank', description: '', method: '', reference: '' }));
  assert.deepEqual([b.of('cash'), b.of('bank')], [R(30000), R(20000)]);
  const expense = b.run((tx) => recordExpense(tx, { date: b.today, categoryId: 'fuel', description: '', amount: R(1000.5), supplier: '', accountId: 'cash', method: 'Cash', reference: '', notes: '' }));
  assert.equal(profitAndLoss(b.state, FULL).net, -R(1000.5));
  b.run((tx) => reverseEntry(tx, expense.id, 'Entered twice'));
  assert.equal(profitAndLoss(b.state, FULL).net, 0);
  assert.ok(b.state.entries[expense.id]);
  b.fails((tx) => reverseEntry(tx, expense.id, 'again'), /cannot be reversed/);
  const cf = cashFlow(b.state, FULL);
  assert.deepEqual([cf.opening, cf.net, cf.closing], [R(50000), 0, R(50000)]);
});

test('reversing a payment makes the customer owe it again, even after income was earned', () => {
  const b = new Business('2026-01-01');
  const { id } = b.book(b.bike().id, b.customer().id, '2026-01-01', '2026-01-05');
  const payment = b.run((tx) => recordPayment(tx, id, R(8000), b.pay()));
  b.hand(id);
  b.on('2026-01-03').run((tx) => reverseEntry(tx, payment.id, 'Cheque bounced'));
  assert.equal(b.money(id).due, R(8000));
  assert.deepEqual([b.of('receivable'), b.of('unearned'), b.of('cash')], [R(6000), 0, 0]);
});

test('rejects unbalanced, future, closed-period and controlled-account entries', () => {
  const b = new Business('2026-01-01').on('2026-03-10');
  const lines = [{ accountId: 'overheads', debit: R(10), credit: 0 }, { accountId: 'cash', debit: 0, credit: R(9) }];
  b.fails((tx) => manualEntry(tx, { date: b.today, memo: 'x', lines }), /differ by/);
  lines[1].credit = R(10);
  b.fails((tx) => manualEntry(tx, { date: '2026-03-11', memo: 'x', lines }), /future/);
  b.fails((tx) => manualEntry(tx, { date: b.today, memo: 'x', lines: [{ ...lines[0], accountId: 'loans' }, lines[1]] }), /kept per/);
  b.fails((tx) => closePeriod(tx, '2026-03'), /finished/);
  b.run((tx) => closePeriod(tx, '2026-02'));
  b.fails((tx) => manualEntry(tx, { date: '2026-02-28', memo: 'x', lines }), /closed/);
  b.run((tx) => manualEntry(tx, { date: '2026-03-01', memo: 'x', lines }));
});

test('statements agree with each other and every report builds', () => {
  const b = new Business('2026-01-01');
  b.run((tx) => openingBalance(tx, { accountId: 'bank', amount: R(100000), notes: '' }));
  b.run((tx) => saveSettings(tx, { taxBands: [{ width: R(5000), ratePct: 0 }, { width: null, ratePct: 10 }] }));
  const bike = b.bike();
  const customer = b.customer();
  const first = b.book(bike.id, customer.id, '2026-01-01', '2026-01-31', { advance: R(20000), depositNow: R(10000) });
  b.hand(first.id);
  b.run((tx) => recordExpense(tx, { date: b.today, categoryId: 'repairs', description: 'Tyre', amount: R(7000), bikeId: bike.id, supplier: 'Garage', accountId: '', method: '', reference: '', notes: '' }));
  b.on('2026-02-02').back(first.id, { lateCharge: R(4000), depositUsed: R(10000) });
  const pl = profitAndLoss(b.state, FULL);
  const bs = balanceSheet(b.state, b.today);
  const tb = trialBalance(b.state, b.today);
  assert.equal(pl.revenue, R(40000));
  assert.equal(bs.accumulatedProfit, pl.net);
  assert.equal(bs.difference, 0);
  assert.equal(tb.debit, tb.credit);
  assert.equal(cashFlow(b.state, FULL).closing, b.of('cash') + b.of('bank'));
  for (const { id } of REPORTS) {
    const report = buildReport(b.state, id, { from: '2026-01-01', to: b.today }, b.today);
    assert.ok(report.sections.length > 0, id);
    for (const s of report.sections) for (const row of s.rows) assert.equal(row.cells.length, s.columns.length, `${id} ${s.title}`);
  }
  assert.equal(taxOn([{ width: R(5000), ratePct: 0 }, { width: null, ratePct: 10 }], R(15000)), R(1000));
  assert.equal(taxOn([{ width: null, ratePct: 10 }], -R(15000)), 0);
});

test('search finds records, reminders cover returns, and erasing keeps the accounts', () => {
  const b = new Business('2026-01-01');
  const bike = b.bike();
  const customer = b.customer('Kamal Silva', '901234567V');
  b.fails((tx) => saveCustomer(tx, { ...customer, name: 'Copy' }), /already has this NIC/);
  const { id } = b.book(bike.id, customer.id, '2026-01-01', '2026-01-03', { advance: R(4000) });
  b.hand(id);
  assert.equal(search(b.state, 'baa1001')[0].screen, 'BikeDetail');
  assert.ok(search(b.state, '901234567').some((h) => h.screen === 'CustomerDetail'));
  assert.equal(allReminders(b.state)[0].kind, 'return');
  b.fails((tx) => setBikeState(tx, bike.id, 'maintenance'), /Return this bike/);
  b.fails((tx) => eraseCustomer(tx, customer.id), /settle/);
  b.on('2026-01-03').back(id);
  b.run((tx) => eraseCustomer(tx, customer.id));
  assert.ok(!JSON.stringify(b.state).includes('Kamal') && !JSON.stringify(b.state).includes('901234567'));
  assert.equal(profitAndLoss(b.state, FULL).revenue, R(4000));
});

test('needs the NIC or passport front and both sides of the licence before booking', () => {
  const b = new Business('2026-03-01');
  const bike = b.bike();
  const customer = b.customer('Kamal Silva', '', false);
  b.fails((tx) => createBooking(tx, {
    bikeId: bike.id, customerId: customer.id, startDate: '2026-03-02', endDate: '2026-03-03', time: '10:00', gross: R(2000),
    discount: 0, depositAgreed: 0, notes: '', advance: 0, depositNow: 0, payment: b.pay(),
  }), /Missing: NIC or passport front, driving licence front, driving licence back\./);
  b.photo(customer.id, 'nic', 'front');
  b.photo(customer.id, 'driving_licence', 'front');
  const back = b.photo(customer.id, 'driving_licence', 'back');
  b.run((tx) => removeAttachment(tx, back.id));
  b.fails((tx) => createBooking(tx, {
    bikeId: bike.id, customerId: customer.id, startDate: '2026-03-02', endDate: '2026-03-03', time: '10:00', gross: R(2000),
    discount: 0, depositAgreed: 0, notes: '', advance: 0, depositNow: 0, payment: b.pay(),
  }), /Missing: driving licence back\./);
  b.photo(customer.id, 'driving_licence', 'back');
  const booking = b.book(bike.id, customer.id, '2026-03-02', '2026-03-03');
  assert.equal(b.state.bookings[booking.id].status, 'booked');
});

test('needs an insurance photo before a bike is booked or handed over', () => {
  const b = new Business('2026-03-01');
  const bike = b.bike('WP BAA-2002', false);
  const customer = b.customer();
  const terms = {
    bikeId: bike.id, customerId: customer.id, startDate: '2026-03-01', endDate: '2026-03-03', time: '10:00', gross: R(4000),
    discount: 0, depositAgreed: 0, notes: '', advance: 0, depositNow: 0, payment: b.pay(),
  };
  b.fails((tx) => createBooking(tx, terms), /needs a photo of its insurance certificate/);
  const proof = b.run((tx) =>
    addAttachment(tx, { ownerType: 'bikes', ownerId: bike.id, kind: 'insurance', fileName: 'Insurance.pdf', mime: 'application/pdf' }),
  );
  const booking = b.book(bike.id, customer.id, '2026-03-01', '2026-03-03');
  b.run((tx) => removeAttachment(tx, proof.id));
  b.fails((tx) => handOver(tx, booking.id, {
    date: '2026-03-01', time: '10:00', mileage: 1000, fuel: 4, damage: '', accessories: '', customerSignature: signature, ownerSignature: signature,
  }), /needs a photo of its insurance certificate/);
  b.run((tx) => addAttachment(tx, { ownerType: 'bikes', ownerId: bike.id, kind: 'insurance', side: 'front', fileName: 'Insurance.jpg', mime: 'image/jpeg' }));
  b.hand(booking.id);
  assert.equal(b.state.bookings[booking.id].status, 'active');
});

test('blocks renting when the insurance has expired or ends before the return date', () => {
  const b = new Business('2026-03-01');
  const bike = b.bike();
  const customer = b.customer();
  const insure = (insuranceExpiry: string) =>
    b.run((tx) => {
      const { id, no, createdAt, rev, state, ...profile } = tx.get('bikes', bike.id);
      void [id, no, createdAt, rev, state];
      return saveBike(tx, { ...profile, insuranceExpiry }, bike.id);
    });
  const terms = (endDate: string) => ({
    bikeId: bike.id, customerId: customer.id, startDate: '2026-03-01', endDate, time: '10:00', gross: R(4000),
    discount: 0, depositAgreed: 0, notes: '', advance: 0, depositNow: 0, payment: b.pay(),
  });
  insure('');
  b.fails((tx) => createBooking(tx, terms('2026-03-03')), /Enter the date WP BAA-1001’s insurance expires/);
  insure('2026-02-28');
  b.fails((tx) => createBooking(tx, terms('2026-03-03')), /insurance expired on 28 Feb 2026/);
  insure('2026-03-02');
  b.fails((tx) => createBooking(tx, terms('2026-03-03')), /ends on 2 Mar 2026, before the return date of 3 Mar 2026/);
  const booking = b.run((tx) => createBooking(tx, terms('2026-03-02')));
  b.fails((tx) => changeBooking(tx, booking.id, { startDate: '2026-03-01', endDate: '2026-03-05', time: '10:00', gross: R(8000), discount: 0, notes: '' }), /before the return date/);
  b.on('2026-03-03');
  b.fails((tx) => handOver(tx, booking.id, {
    date: '2026-03-03', time: '10:00', mileage: 1000, fuel: 4, damage: '', accessories: '', customerSignature: signature, ownerSignature: signature,
  }), /insurance expired|return date has passed/);
  b.on('2026-03-01');
  insure('2027-02-28');
  b.hand(booking.id);
  assert.equal(b.state.bookings[booking.id].status, 'active');
});
