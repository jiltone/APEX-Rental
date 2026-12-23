import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type MoneyKind = 'other_income' | 'capital' | 'drawings' | 'transfer' | 'tax' | 'tax_payment';

/** Every tab's stack shares these screens, so links open within the current tab. */
export type StackParams = {
  Root: undefined;

  BikeDetail: { id: string };
  BikeForm: { id?: string } | undefined;
  BikeValue: { id: string };

  CustomerDetail: { id: string };
  /** forBooking returns to the booking form with the new customer selected. */
  CustomerForm: { id?: string; forBooking?: boolean } | undefined;

  BookingDetail: { id: string };
  BookingForm: { id?: string; customerId?: string; bikeId?: string } | undefined;
  Handover: { id: string };
  Return: { id: string };

  Transactions: { customerMoney?: boolean } | undefined;
  EntryDetail: { id: string };
  IncomeExpenses: undefined;
  ExpenseForm: { bikeId?: string } | undefined;
  MoneyForm: { kind: MoneyKind };
  Bills: undefined;

  Loans: undefined;
  LoanDetail: { id: string };
  LoanForm: { id?: string } | undefined;
  LoanPayment: { id: string };

  Accounting: undefined;
  AccountDetail: { id: string };
  AccountForm: { id?: string } | undefined;
  JournalForm: undefined;
  OpeningBalance: undefined;
  Reconcile: undefined;
  AuditLog: undefined;

  Reports: undefined;
  ReportView: { id: string };

  Reminders: undefined;
  Search: undefined;

  Settings: undefined;
  BusinessSettings: undefined;
  RentalSettings: undefined;
  AccountingSettings: undefined;
  ListSettings: undefined;
  ReminderSettings: undefined;
  SecuritySettings: undefined;
  Backup: undefined;
};

export type TabParams = {
  Dashboard: NavigatorScreenParams<StackParams>;
  Bookings: NavigatorScreenParams<StackParams>;
  Bikes: NavigatorScreenParams<StackParams>;
  Customers: NavigatorScreenParams<StackParams>;
  More: NavigatorScreenParams<StackParams>;
};

export type ScreenProps<Name extends keyof StackParams> = NativeStackScreenProps<StackParams, Name>;
