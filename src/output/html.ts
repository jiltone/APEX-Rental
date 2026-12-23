import { balances, bookingMoney } from '../domain/ledger';
import { bikeName, KIND_LABEL } from '../domain/insights';
import type { Cell, Column, Report } from '../domain/reports';
import type { Entry, Fuel, Signature, State } from '../domain/types';
import { formatFullDate, formatDateTime } from '../lib/dates';
import { formatLKR, formatPlain } from '../lib/money';

const esc = (value: string | number) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const CSS = `
  @page { margin: 14mm; }
  body { font-family: -apple-system, Roboto, 'Segoe UI', sans-serif; color: #1a2233; font-size: 12px; line-height: 1.45; }
  header { border-bottom: 2px solid #3767f0; padding-bottom: 10px; margin-bottom: 16px; }
  h1 { font-size: 22px; margin: 0; } h2 { font-size: 14px; margin: 20px 0 6px; }
  .muted { color: #5b667c; } p { margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; } tr { page-break-inside: avoid; }
  th { text-align: left; color: #5b667c; font-weight: 600; border-bottom: 1px solid #b9c2d3; padding: 5px 6px; }
  td { border-bottom: 1px solid #e6eaf1; padding: 5px 6px; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; } .strong td { font-weight: 700; border-top: 1px solid #1a2233; }
  .total { font-size: 24px; font-weight: 700; margin: 12px 0; }
  .sign { display: flex; gap: 24px; margin-top: 24px; } .sign > div { flex: 1; }
  .sign svg { width: 100%; height: 90px; border-bottom: 1px solid #1a2233; } .terms { white-space: pre-line; }`;

function page(state: State, title: string, subtitle: string, body: string): string {
  const { businessName, address, phone, email } = state.settings.main;
  const contact = [address, phone, email].filter(Boolean).map(esc).join(' · ');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>
<header><p><b>${esc(businessName)}</b></p>${contact ? `<p class="muted">${contact}</p>` : ''}<h1>${esc(title)}</h1><p class="muted">${esc(subtitle)}</p></header>${body}</body></html>`;
}

const show = (value: Cell, type: Column['type']) =>
  typeof value === 'number' && type === 'money' ? formatPlain(value) : esc(value);

export function reportHtml(state: State, report: Report): string {
  const sections = report.sections.map((s) => {
    const head = s.columns.map((c) => `<th class="${c.type === 'text' ? '' : 'num'}">${esc(c.label)}</th>`).join('');
    const rows = s.rows
      .map(
        (r) =>
          `<tr class="${r.strong ? 'strong' : ''}">${r.cells
            .map((v, i) => `<td class="${s.columns[i].type === 'text' ? '' : 'num'}">${show(v, s.columns[i].type)}</td>`)
            .join('')}</tr>`,
      )
      .join('');
    const table = s.rows.length ? `<table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted">${esc(s.empty ?? 'Nothing to show.')}</p>`;
    return `${s.title ? `<h2>${esc(s.title)}</h2>` : ''}${table}`;
  });
  const notes = report.notes.map((n) => `<p class="muted">${esc(n)}</p>`).join('');
  return page(state, report.title, `${report.period}. Amounts in LKR.`, sections.join('') + notes);
}

const facts = (rows: [string, string | undefined][]) =>
  `<table>${rows
    .filter(([, value]) => value)
    .map(([label, value]) => `<tr><td class="muted" style="width:38%">${esc(label)}</td><td>${esc(value!)}</td></tr>`)
    .join('')}</table>`;

export function receiptHtml(state: State, entry: Entry): string {
  const booking = state.bookings[entry.bookingId ?? ''];
  const customer = state.customers[entry.customerId ?? ''];
  const bike = state.bikes[entry.bikeId ?? ''];
  const moneyOut = ['refund', 'deposit_refund', 'expense', 'supplier_payment', 'loan_payment'].includes(entry.kind);
  const due = booking && booking.status !== 'cancelled' ? bookingMoney(booking, balances(state)).due : 0;
  return page(
    state,
    moneyOut ? 'Payment Voucher' : 'Receipt',
    `${entry.no}, ${formatFullDate(entry.date)}`,
    `<p class="muted">${esc(KIND_LABEL[entry.kind])}</p><p class="total">${formatLKR(entry.amount)}</p>` +
      facts([
        [moneyOut ? 'Paid to' : 'Received from', customer?.name ?? entry.supplier],
        ['Booking', booking && `${booking.no}, ${formatFullDate(booking.startDate)} to ${formatFullDate(booking.endDate)}`],
        ['Motorcycle', bike && `${bike.registration} ${bikeName(bike)}`],
        ['For', entry.memo],
        ['Payment method', entry.method],
        ['Reference', entry.reference],
        ['Notes', entry.notes],
        ['Rental balance due now', entry.kind === 'payment' && due > 0 ? formatLKR(due) : undefined],
      ]) +
      (entry.kind === 'deposit_in' ? '<p class="muted">This deposit is refundable under the rental agreement.</p>' : ''),
  );
}

export const FUEL = ['Empty', '1/4', '1/2', '3/4', 'Full'];
export const fuelLabel = (fuel: Fuel) => FUEL[fuel];

const signature = (label: string, { name, path }: Signature) =>
  `<div><svg viewBox="0 0 300 120"><path d="${esc(path)}" fill="none" stroke="#1a2233" stroke-width="2"/></svg><p><b>${esc(name)}</b></p><p class="muted">${label}</p></div>`;

export function agreementHtml(state: State, bookingId: string): string {
  const booking = state.bookings[bookingId];
  const customer = state.customers[booking.customerId];
  const bike = state.bikes[booking.bikeId];
  const { handover } = booking;
  const held = bookingMoney(booking, balances(state));
  return page(
    state,
    'Motorcycle Rental Agreement',
    `${booking.no}, ${formatFullDate(handover?.date ?? booking.bookingDate)}`,
    `<h2>Customer</h2>${facts([
      ['Name', customer.name], ['NIC or passport', customer.nic], ['Driving licence', customer.licenceNo],
      ['Phone', customer.phone], ['Address', customer.address],
      ['Emergency contact', [customer.emergencyName, customer.emergencyPhone].filter(Boolean).join(', ')],
    ])}<h2>Motorcycle</h2>${facts([
      ['Registration', bike.registration], ['Model', bikeName(bike)], ['Engine number', bike.engineNo],
      ['Chassis number', bike.chassisNo],
    ])}<h2>Rental</h2>${facts([
      ['From', formatDateTime(booking.startDate, booking.time)], ['Return by', formatDateTime(booking.endDate, booking.time)],
      ['Rental price', formatLKR(booking.gross)], ['Discount', booking.discount ? formatLKR(booking.discount) : ''],
      ['Amount to pay', formatLKR(booking.gross - booking.discount)],
      ['Security deposit', formatLKR(Math.max(held.depositHeld, booking.depositAgreed))],
    ])}${
      handover
        ? `<h2>Condition at handover</h2>${facts([
            ['Handed over', formatDateTime(handover.date, handover.time)], ['Mileage', `${handover.mileage.toLocaleString('en-US')} km`],
            ['Fuel', fuelLabel(handover.fuel)], ['Existing damage', handover.damage || 'None noted'],
            ['Helmet and accessories', handover.accessories],
          ])}`
        : ''
    }<h2>Terms</h2><p class="terms">${esc(state.settings.main.agreementTerms)}</p>${
      handover
        ? `<div class="sign">${signature('Customer', handover.customerSignature)}${signature('Owner', handover.ownerSignature)}</div>`
        : ''
    }`,
  );
}
