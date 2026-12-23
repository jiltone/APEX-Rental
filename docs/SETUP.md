# Setup and deployment

## Technology

| Part | Choice |
| --- | --- |
| App | Expo SDK 58, React Native, TypeScript |
| Sign-in | Firebase Authentication, email and password |
| Database | Cloud Firestore, with a copy on the phone in SQLite |
| Documents and photos | Firebase Storage |
| Builds | EAS Build |

## 1. Create the Firebase project

1. At console.firebase.google.com, create a project.
2. Upgrade it to the Blaze plan. Storage and scheduled backups need it. Blaze charges for use, so set a budget alert.
3. **Authentication > Sign-in method:** enable Email/Password.
4. **Authentication > Settings > User actions:** turn off account creation, so strangers cannot register.
5. **Authentication > Users:** add one user with the owner's email and a strong password. Books belong to this account, so do not delete it.
6. **Firestore Database:** create a database in production mode. Choose a location near Sri Lanka, such as Mumbai or Singapore. It cannot be changed later.
7. **Storage:** create the default bucket.
8. **Project settings > Your apps:** add a Web app and copy its config values.

## 2. Connect the app

1. Copy `.env.example` to `.env` and fill in the values.
2. Publish the security rules:

   ```
   npx firebase-tools login
   npx firebase-tools deploy --only firestore:rules,storage --project YOUR_PROJECT_ID
   ```

3. Run `npx expo start --clear`, open the app and sign in.

Do not use real customer data until the rules are published. They are what keeps other people out. The values in `.env` only identify the project and are not secret.

## 3. Build installable apps

`.env` is not uploaded to EAS, so add the same values there once:

```
npx eas-cli login
npx eas-cli init
npx eas-cli env:push --environment preview --path .env
npx eas-cli env:push --environment production --path .env
```

| Goal | Command |
| --- | --- |
| Android APK to install directly | `npx eas-cli build -p android --profile preview` |
| Google Play | `npx eas-cli build -p android --profile production` |
| iPhone | `npx eas-cli build -p ios --profile production` |

iPhone builds need a paid Apple Developer account, and Google Play needs a developer account. Check current fees before you register.

Raise `version` in `app.json`, `ios.buildNumber` and `android.versionCode` before each store release.

## 4. Turn on cloud backups

See [BACKUP.md](BACKUP.md). Do this before real use.

## Before going live

- [ ] Rules published, and account creation turned off
- [ ] Scheduled backups on
- [ ] Phone has a PIN, fingerprint or face lock
- [ ] Accountant has approved the choices listed in [ACCOUNTING.md](ACCOUNTING.md)
- [ ] The phone checks in [TESTING.md](TESTING.md) are done on a real phone
