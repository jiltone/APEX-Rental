import type { Cents } from '../lib/money';

/** Fields every stored record has. `rev` is the commit number that last wrote it. */
export interface Doc {
  id: string;
  /** Human-readable reference, such as BK-0007. */
  no: string;
  createdAt: string;
  rev?: number;
}

export interface Rates {
  daily: Cents;
  weekly: Cents;
  monthly: Cents;
}

export type DepreciationMethod = 'straight_line' | 'reducing_balance' | 'none';
export type BikeState = 'active' | 'maintenance' | 'unavailable' | 'sold';

export interface Bike extends Doc {
  registration: string;
  brand: string;
  model: string;
  engineNo: string;
  chassisNo: string;
  mileage: number;
  insuranceExpiry: string;
  licenceExpiry: string;
  serviceDueDate: string;
  rates: Rates;
  state: BikeState;
  notes: string;
  purchaseDate: string;
  residual: Cents;
  lifeMonths: number;
  method: DepreciationMethod;
  reducingRatePct: number;
  /** Last month (YYYY-MM) with depreciation posted. Empty until a purchase price is recorded. */
  depreciatedThrough: string;
  soldDate: string;
}

export interface Customer extends Doc {
  name: string;
  nic: string;
  licenceNo: string;
  phone: string;
  address: string;
  email: string;
  emergencyName: string;
  emergencyPhone: string;
  notes: string;
  erased: boolean;
}

/** Fuel in quarters of a tank, 0 to 4. */
export type Fuel = 0 | 1 | 2 | 3 | 4;

export interface Signature {
  name: string;
  /** SVG path data drawn in a 300 x 120 box. */
  path: string;
}

export interface Handover {
  date: string;
  time: string;
  mileage: number;
  fuel: Fuel;
  damage: string;
  accessories: string;
  customerSignature: Signature;
  ownerSignature: Signature;
}

export interface BikeReturn {
  date: string;
  time: string;
  mileage: number;
  fuel: Fuel;
  condition: string;
  newDamage: string;
  lateDays: number;
  lateCharge: Cents;
  damageCharge: Cents;
  otherCharge: Cents;
  extraDiscount: Cents;
  depositUsed: Cents;
}

export type BookingStatus = 'booked' | 'active' | 'completed' | 'cancelled';

export interface Booking extends Doc {
  customerId: string;
  bikeId: string;
  bookingDate: string;
  startDate: string;
  endDate: string;
  /** Pickup and return time of day, HH:mm. */
  time: string;
  gross: Cents;
  discount: Cents;
  depositAgreed: Cents;
  notes: string;
  status: BookingStatus;
  handover: Handover | null;
  returned: BikeReturn | null;
  cancelReason: string;
  /** Rental days, gross and discount already recorded as income. */
  earnedDays: number;
  earnedGross: Cents;
  earnedDiscount: Cents;
}

export type AccountType = 'asset' | 'liability' | 'equity' | 'income' | 'expense';

export interface Account extends Doc {
  code: string;
  name: string;
  type: AccountType;
  /** Set for accounts that hold money. */
  money: 'cash' | 'bank' | null;
  /** Used by automatic postings, so it can be renamed but not removed. */
  system: boolean;
  active: boolean;
}

export type EntryKind =
  | 'opening' | 'payment' | 'refund' | 'deposit_in' | 'deposit_refund' | 'revenue' | 'handover' | 'return'
  | 'cancellation' | 'write_off' | 'other_income' | 'expense' | 'supplier_payment' | 'bike_purchase' | 'bike_sale'
  | 'depreciation' | 'loan_in' | 'loan_payment' | 'transfer' | 'capital' | 'drawings' | 'tax' | 'tax_payment'
  | 'manual' | 'reversal';

export interface Line {
  accountId: string;
  debit: Cents;
  credit: Cents;
  bookingId?: string;
  customerId?: string;
  bikeId?: string;
  loanId?: string;
}

/** One financial transaction and its balanced journal lines. Never edited or deleted after saving. */
export interface Entry extends Doc {
  date: string;
  kind: EntryKind;
  memo: string;
  lines: Line[];
  totalDebit: Cents;
  totalCredit: Cents;
  /** Headline amount shown in lists and on receipts. */
  amount: Cents;
  method?: string;
  reference?: string;
  notes?: string;
  bookingId?: string;
  customerId?: string;
  bikeId?: string;
  loanId?: string;
  category?: string;
  supplier?: string;
  /** Instalment due date for loan payments. */
  dueDate?: string;
  /** The payment a refund returns, or the bill a supplier payment settles. */
  relatedTo?: string;
  /** The entry this one cancels. */
  reverses?: string;
}

export interface Loan extends Doc {
  kind: 'loan' | 'finance';
  provider: string;
  agreementNo: string;
  bikeIds: string[];
  originalAmount: Cents;
  interestRatePct: number;
  instalment: Cents;
  startDate: string;
  endDate: string;
  firstDueDate: string;
  notes: string;
  closed: boolean;
}

export type AttachmentKind =
  | 'customer_photo' | 'nic' | 'driving_licence' | 'agreement' | 'handover_photo' | 'return_photo' | 'receipt'
  | 'insurance' | 'revenue_licence' | 'purchase' | 'finance' | 'bike_photo' | 'registration' | 'odometer'
  | 'engine_number' | 'chassis_number' | 'service' | 'other';

export type IdSide = 'front' | 'back';

export interface Attachment extends Doc {
  kind: AttachmentKind;
  /** Set on photos in a named slot, such as a licence's back or a bike's insurance. Unset on other documents. */
  side?: IdSide;
  /** Record it belongs to, e.g. customers / abc123. */
  ownerType: 'customers' | 'bikes' | 'bookings' | 'entries' | 'loans';
  ownerId: string;
  fileName: string;
  mime: string;
  uploaded: boolean;
  deleted: boolean;
}

export interface Reconciliation extends Doc {
  accountId: string;
  date: string;
  statementBalance: Cents;
  bookBalance: Cents;
  notes: string;
}

export interface AuditRecord extends Doc {
  action: string;
  /** Names records by reference number only, so it holds no personal data. */
  detail: string;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  accountId: string;
  active: boolean;
}

export interface TaxBand {
  /** Income this band covers per year. Null means everything above. */
  width: Cents | null;
  ratePct: number;
}

export type ReminderKind = 'insurance' | 'licence' | 'service' | 'return' | 'payment' | 'loan';

export interface Settings extends Doc {
  businessName: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  currency: string;
  rates: Rates;
  defaultDeposit: Cents;
  lateGraceHours: number;
  /** Zero means the bike's own daily rate. */
  lateFeePerDay: Cents;
  agreementTerms: string;
  revenuePolicy: 'daily' | 'on_return';
  financialYearStart: number;
  /** First day covered by the books. */
  booksStart: string;
  /** Entries on or before this date are locked. */
  closedThrough: string;
  depreciation: { method: DepreciationMethod; lifeMonths: number; reducingRatePct: number };
  /** Empty until the accountant supplies the rates. */
  taxBands: TaxBand[];
  /** Add depreciation back when working out taxable income. */
  taxAddBackDepreciation: boolean;
  expenseCategories: ExpenseCategory[];
  paymentMethods: string[];
  reminders: Record<ReminderKind, { on: boolean; leadDays: number }>;
  reminderHour: number;
  lockMinutes: number;
}

export interface Collections {
  settings: Settings;
  accounts: Account;
  bikes: Bike;
  customers: Customer;
  bookings: Booking;
  entries: Entry;
  loans: Loan;
  attachments: Attachment;
  reconciliations: Reconciliation;
  audit: AuditRecord;
}

export type CollectionName = keyof Collections;

export const COLLECTIONS: CollectionName[] = [
  'settings', 'accounts', 'bikes', 'customers', 'bookings', 'entries', 'loans', 'attachments', 'reconciliations', 'audit',
];

/** One per business. Every commit raises `rev` by one, which is how devices detect changes. */
export interface Meta {
  rev: number;
  lastCommit: string;
  counters: Record<string, number>;
  /** Last rev that touched each collection, so a sync only reads what changed. */
  touched: Partial<Record<CollectionName, number>>;
  /** True while a restore or first upload is part-way through. */
  importing?: boolean;
}

export type State = { meta: Meta } & { [K in CollectionName]: Record<string, Collections[K]> };
