import { bookingMoney, RuleError, type Tx } from '../ledger';
import type { Attachment, Customer } from '../types';

export type CustomerInput = Omit<Customer, 'id' | 'no' | 'createdAt' | 'rev' | 'erased'>;

/** Photos a customer needs before a booking. A passport has no back, so the NIC back is optional. */
export const REQUIRED_ID_PHOTOS = [
  { kind: 'nic', side: 'front', label: 'NIC or passport front' },
  { kind: 'driving_licence', side: 'front', label: 'driving licence front' },
  { kind: 'driving_licence', side: 'back', label: 'driving licence back' },
] as const;

/** Names of the required ID photos the customer does not have yet. */
export function missingIdPhotos(attachments: Attachment[], customerId: string): string[] {
  const has = (kind: string, side: string) =>
    attachments.some((a) => a.ownerId === customerId && !a.deleted && a.kind === kind && a.side === side);
  return REQUIRED_ID_PHOTOS.filter((p) => !has(p.kind, p.side)).map((p) => p.label);
}

const key = (nic: string) => nic.toUpperCase().replace(/[^A-Z0-9]/g, '');

export function saveCustomer(tx: Tx, input: CustomerInput, id?: string): Customer {
  if (!input.name.trim()) throw new RuleError('Enter the customer’s name.');
  if (input.phone.replace(/\D/g, '').length < 9) throw new RuleError('Enter a full phone number.');
  const clash = key(input.nic) && tx.all('customers').find((c) => c.id !== id && key(c.nic) === key(input.nic));
  if (clash) throw new RuleError(`${clash.no} already has this NIC or passport number.`);
  const values = { ...input, name: input.name.trim(), phone: input.phone.trim(), nic: input.nic.trim().toUpperCase() };
  const saved = id
    ? tx.put('customers', { ...tx.get('customers', id), ...values })
    : tx.create('customers', 'CUS', { ...values, erased: false });
  tx.audit(id ? 'Edited customer' : 'Added customer', saved.no);
  return saved;
}

const BLANK = {
  nic: '', licenceNo: '', phone: '', address: '', email: '', emergencyName: '', emergencyPhone: '', notes: '',
};

/**
 * Removes a customer's personal details on request. Transactions stay, because they are
 * financial records, but they only point to a customer number. Returns the files to delete.
 */
export function eraseCustomer(tx: Tx, id: string): Attachment[] {
  const customer = tx.get('customers', id);
  const bookings = tx.all('bookings').filter((b) => b.customerId === id);
  for (const booking of bookings) {
    const money = bookingMoney(booking, tx.ledger);
    const open = booking.status === 'booked' || booking.status === 'active';
    if (open || money.due !== 0 || money.depositHeld !== 0) {
      throw new RuleError('Finish and settle all of this customer’s bookings first.');
    }
  }
  tx.put('customers', { ...customer, ...BLANK, name: `Erased customer ${customer.no}`, erased: true });
  for (const booking of bookings) {
    const handover = booking.handover && { ...booking.handover, customerSignature: { name: '', path: '' } };
    tx.put('bookings', { ...booking, notes: '', handover });
  }
  const owners = new Set([id, ...bookings.map((b) => b.id)]);
  const files = tx.all('attachments').filter((a) => !a.deleted && owners.has(a.ownerId));
  for (const file of files) tx.put('attachments', { ...file, fileName: 'Erased', deleted: true });
  tx.audit('Erased customer details', customer.no);
  return files;
}
