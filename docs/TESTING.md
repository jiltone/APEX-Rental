# Testing

## Automatic tests

`npm test` runs 22 tests. After every step, the rental and accounting tests re-check that debits equal credits and assets equal liabilities plus equity.

- [src/domain/acceptance.test.ts](../src/domain/acceptance.test.ts): rentals, deposits, loans, depreciation, reversals, locked periods and all reports
- [src/data/store.test.ts](../src/data/store.test.ts): two devices, lost connections and interrupted restores

## Checks made on this version

| Area | Method |
| --- | --- |
| Full rental, expense, loan, reversal, all 18 reports, backup and restore | Automated browser run at 360 px wide |
| Layout with 8 bikes and six months of records | Browser at 320 and 430 px wide |
| Sign-in, two phones in sync, sign-out | Browser against the Firebase emulator |
| Security rules, uploads and interrupted restore | Test scripts against the Firebase emulator |
| Excel files | Opened and read back with openpyxl |
| Android and iPhone code | Both bundles build. Expo Doctor passes |

The browser and emulator scripts are not part of this repository.

## Still to check on a real phone

The app has not yet run on a physical phone. Check each of these on Android and iPhone:

- [ ] Fingerprint, face or PIN unlock on opening and after the chosen time
- [ ] Taking a photo, choosing a photo and adding a PDF
- [ ] Signing with a finger, without the page scrolling
- [ ] Sharing a receipt, agreement, report PDF and Excel file
- [ ] Reminder notifications arrive at the chosen time
- [ ] Saving and restoring a backup file
- [ ] Turning off the internet: records still show, and saving gives a clear message
- [ ] Calendar, forms and buttons with large text turned on
- [ ] Signing in to the real Firebase project, and a photo appearing on a second phone

## Owner acceptance

Use a test account. Enter real examples and compare every figure with your own calculation.

- [ ] Add 8 bikes and a customer
- [ ] Book, take an advance and a deposit, and hand over
- [ ] Try to book the same bike for the same dates. The app must refuse
- [ ] Return late with damage, using part of the deposit
- [ ] Record an expense, a loan instalment and a transfer
- [ ] Check profit and loss, balance sheet, cash flow and trial balance with your accountant
- [ ] Export a report as PDF and Excel
- [ ] Restore a backup
