# Database design

## Layout

```
businesses/{ownerId}/meta/main            commit counter, number sequences
businesses/{ownerId}/{collection}/{id}    one document per record
Storage: businesses/{ownerId}/files/{attachmentId}
```

The full field list is in [src/domain/types.ts](../src/domain/types.ts).

| Collection | Holds | Links to |
| --- | --- | --- |
| settings | One document, `main` | |
| accounts | Chart of accounts | |
| bikes | Profile, rates, due dates, depreciation terms | |
| customers | Contact and identity details | |
| bookings | Dates, price, handover, return | customer, bike |
| entries | Journal entries with their lines | booking, customer, bike, loan, related or reversed entry |
| loans | Terms of loans and finance | bikes |
| attachments | Photo and PDF details. The file is in Storage | any record |
| reconciliations | Bank and cash checks | account |
| audit | What changed and when. Uses record numbers, not personal details | |

Every record has `id`, `no` (such as BK-0007), `createdAt` and `rev`. Money is stored as whole cents. Dates are `YYYY-MM-DD` in the phone's local time.

## Saving and syncing

1. A command runs against the data on the phone and produces a set of changed records.
2. They are saved in one Firestore transaction that also raises `meta.rev` by one.
3. If another device saved first, the transaction fails. The app downloads the newer data and runs the command again, so number sequences never repeat and bookings cannot overlap.
4. Other devices see the new `rev` and download only the records changed since theirs.

Saving needs a connection when the cloud is in use. Viewing works offline.

## Protection

[firestore.rules](../firestore.rules) and [storage.rules](../storage.rules) enforce that:

- only the signed-in owner can read or write their books
- entries and audit records can be added but never changed or deleted
- no record of any kind can be deleted from Firestore
- each entry's stored debit and credit totals are equal
- records change only together with the commit counter
- a restore can only go into an empty account

Firestore rules cannot add up the lines of an entry. The app checks this before saving, and **Check the books** re-adds every entry.

## Personal data

Identity details are in `customers`, in files, and in the customer signature on a booking. **Erase personal details** clears all three and keeps the financial records under the customer number. Copies in older backups remain until those backups expire or are deleted.
