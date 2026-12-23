# APEX Rental

Business management and accounting app for Apex Bike Rental. It runs on Android and iPhone and covers bikes, customers, bookings, handover and return, payments, deposits, expenses, loans, depreciation, double-entry accounts and 18 reports.

## Run it

Use Node 22.13 or newer.

```
npm install
npm start
```

Scan the QR code with Expo Go. Without a `.env` file the app keeps all data on that phone. [docs/SETUP.md](docs/SETUP.md) explains how to turn on cloud backup and build installable apps.

## Commands

| Command | Does |
| --- | --- |
| `npm test` | Runs the accounting, rental and sync tests |
| `npm run typecheck` | Checks types |
| `npm start` | Starts the development server |

## Documents

| Document | For |
| --- | --- |
| [User guide](docs/USER_GUIDE.md) | The owner, day to day |
| [Setup and deployment](docs/SETUP.md) | Whoever installs the app and cloud |
| [Backup and recovery](docs/BACKUP.md) | The owner and whoever supports the app |
| [Accounting rules](docs/ACCOUNTING.md) | The accountant |
| [Database design](docs/DATABASE.md) | Developers |
| [Testing](docs/TESTING.md) | Whoever accepts or changes the app |

## Code layout

| Folder | Holds |
| --- | --- |
| `src/domain` | All business and accounting rules. No screen or storage code, so it can be tested alone |
| `src/data` | Saving on the phone, Firebase sync, files, notifications |
| `src/output` | PDF, Excel and backup files |
| `src/screens`, `src/components`, `src/navigation`, `src/theme` | The interface |

Every change goes through a command in `src/domain/commands`. To add a feature such as staff accounts or online payments, add a command and the screens that call it.
