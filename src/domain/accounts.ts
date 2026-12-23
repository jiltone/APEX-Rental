import type { AccountType } from './types';

type Seed = [id: string, code: string, name: string, type: AccountType, money?: 'cash' | 'bank'];

/**
 * Starting chart of accounts. Ids are fixed because automatic postings use them.
 * Codes and names can be changed by the accountant in the app.
 */
export const CHART: Seed[] = [
  ['cash', '1010', 'Cash', 'asset', 'cash'],
  ['bank', '1020', 'Bank', 'asset', 'bank'],
  ['receivable', '1100', 'Accounts Receivable', 'asset'],
  ['vehicles', '1200', 'Motorcycle Fixed Assets', 'asset'],
  ['accumulated', '1210', 'Accumulated Depreciation', 'asset'],
  ['other_assets', '1900', 'Other Assets', 'asset'],
  ['deposits', '2010', 'Customer Security Deposits', 'liability'],
  ['advances', '2020', 'Customer Advances', 'liability'],
  ['unearned', '2025', 'Unearned Rental Revenue', 'liability'],
  ['payable', '2050', 'Accounts Payable', 'liability'],
  ['finance', '2100', 'Finance Liabilities', 'liability'],
  ['loans', '2110', 'Loan Liabilities', 'liability'],
  ['tax_payable', '2200', 'Tax Payable', 'liability'],
  ['capital', '3010', 'Owner’s Capital', 'equity'],
  ['additional_capital', '3020', 'Additional Capital', 'equity'],
  ['drawings', '3100', 'Owner’s Drawings', 'equity'],
  ['rental', '4100', 'Motorcycle Rental Income', 'income'],
  ['discounts', '4190', 'Rental Discounts', 'income'],
  ['late', '4200', 'Late Penalty Income', 'income'],
  ['damage', '4300', 'Damage Recovery Income', 'income'],
  ['other_income', '4400', 'Other Business Income', 'income'],
  ['disposal', '4500', 'Gain or Loss on Bike Sales', 'income'],
  ['maintenance', '5100', 'Maintenance Expenses', 'expense'],
  ['overheads', '5200', 'Business Overheads', 'expense'],
  ['finance_interest', '5300', 'Finance Interest', 'expense'],
  ['loan_interest', '5310', 'Loan Interest', 'expense'],
  ['finance_charges', '5320', 'Finance Charges', 'expense'],
  ['depreciation', '5400', 'Depreciation Expenses', 'expense'],
  ['tax_expense', '5900', 'Income Tax Expense', 'expense'],
];

/** Accounts that make up what a customer is charged on a booking. */
export const BOOKING_INCOME = ['rental', 'discounts', 'late', 'damage', 'other_income'];

export const EXPENSE_CATEGORIES: [id: string, name: string, accountId: string][] = [
  ['repairs', 'Motorcycle Repairs', 'maintenance'],
  ['servicing', 'Regular Servicing', 'maintenance'],
  ['parts', 'Spare Parts', 'maintenance'],
  ['insurance', 'Insurance', 'overheads'],
  ['licence', 'Revenue Licence', 'overheads'],
  ['fuel', 'Fuel', 'overheads'],
  ['cleaning', 'Cleaning', 'overheads'],
  ['gps', 'GPS Charges', 'overheads'],
  ['employees', 'Employee Expenses', 'overheads'],
  ['office', 'Office Expenses', 'overheads'],
  ['telecom', 'Telephone and Internet', 'overheads'],
  ['advertising', 'Advertising', 'overheads'],
  ['bank_charges', 'Bank Charges', 'overheads'],
  ['other', 'Other Expenses', 'overheads'],
];
