# Accounting rules

For the accountant. Please confirm the items under "Decisions to confirm" before real use.

## How entries work

- Every transaction is a balanced journal entry with its own number (TXN-0001).
- Entries are never edited or deleted. A correction is a reversing entry, followed by the right one.
- Balances, reports, customer balances, deposits and loan balances are all calculated from entries.
- Closing a period locks every entry up to the end of that month.

## Automatic entries

| Event | Debit | Credit |
| --- | --- | --- |
| Payment before handover | Cash or bank | Customer advances |
| Payment after handover | Cash or bank | Unearned revenue, netted against receivable |
| Each rental day | Receivable | Motorcycle rental income |
| Deposit received | Cash or bank | Customer security deposits |
| Deposit refunded | Customer security deposits | Cash or bank |
| Deposit used for charges | Customer security deposits | Receivable |
| Late or damage charge | Receivable | Late penalty or damage recovery income |
| Expense paid | Expense account | Cash or bank |
| Expense not yet paid | Expense account | Accounts payable |
| Loan instalment | Loan (principal), interest, charges | Cash or bank |
| Depreciation, after each month ends | Depreciation expenses | Accumulated depreciation |
| Bike sold | Cash or bank, accumulated depreciation | Fixed assets, gain or loss |
| Balance written off | Business overheads | Receivable |

Loan principal and owner's drawings are never expenses. Deposits and loan money are never income.

## Decisions to confirm

| Item | Current choice | Change in |
| --- | --- | --- |
| Rental income | Counted each day of the rental. Alternative: on return | Accounting and tax |
| Discounts | Shown separately, reducing rental income | Chart of accounts |
| Depreciation | Straight line over 48 months, a full month in the month of purchase | Accounting and tax, or each bike |
| Financial year | Starts in April | Accounting and tax |
| Income tax | No rates entered. The app only estimates tax | Accounting and tax |
| Opening balances | The other side goes to Owner's Capital | Not editable |
| Bad debts | Recorded under Business Overheads | Not editable |
| Finance agreements | Asset at full price, with the debt as a liability | Not editable |

## Opening the books

1. Choose the start date in **Accounting and tax**. It is fixed after the first transaction.
2. Enter cash, bank and other balances under **Opening balance**.
3. Enter each bike's price and past depreciation on its page.
4. Enter each loan with the **principal still owed** on the start date, from the lender's statement.

The requirement document lists Rs. 90,000 for three financed bikes and Rs. 75,000 for four loans. These add up to the stated monthly leasing of Rs. 165,000, so they look like monthly instalments. They have not been entered as balances.
