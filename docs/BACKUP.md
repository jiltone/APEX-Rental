# Backup and recovery

## What protects the data

| Layer | Covers | Set up by |
| --- | --- | --- |
| Live cloud copy | Lost or broken phone | Automatic once Firebase is connected |
| Scheduled Firestore backups | Damage to cloud records | Commands below |
| Backup file | Everything except photos and PDFs | Owner, from the app |

If Firebase is not connected, the data is only on the phone. The backup file is then the only protection.

## Schedule cloud backups

With the Google Cloud CLI installed:

```
gcloud firestore backups schedules create --project=YOUR_PROJECT_ID --database="(default)" --recurrence=daily --retention=14d
```

Photos and PDFs are in Storage, which this does not cover. Turn on object versioning or soft delete for the bucket in the Google Cloud console.

## Save a backup file

**More > Settings > Backup and account > Save a backup file.** Do it monthly, and before major changes. The file contains customer details and is not encrypted, so keep it in private storage.

## Recover

| Problem | Steps |
| --- | --- |
| New or lost phone, cloud connected | Install the app and sign in. Everything downloads. Change the password if the phone was stolen |
| Forgotten password | Tap **Forgot password** on the sign-in screen |
| Lost access to the email address | In the Firebase console, change the email on the **same** user. Do not create a new user |
| New phone, no cloud | Backup and account > Restore a backup file |
| Cloud records damaged | Restore a scheduled backup into a new Firestore database, then check it before switching |
| Restore a backup file to the cloud | Add a new user in Firebase, sign in with it, and choose **Restore a backup file**. Existing cloud books cannot be overwritten |

If a cloud restore stops part-way, choose the same file again. It continues safely.

After any recovery, open **Accounting > Check the books**, then compare the bank and cash balances with your last statement.

Practise a restore every few months, using a test user.
