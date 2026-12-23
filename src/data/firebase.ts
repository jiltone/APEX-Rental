import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import {
  collection, connectFirestoreEmulator, doc, getDocFromServer, getDocsFromServer, initializeFirestore, onSnapshot, query,
  runTransaction, where, type Firestore,
} from 'firebase/firestore';
import { connectStorageEmulator, deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { Platform } from 'react-native';
import type { Changes } from '../domain/run';
import { COLLECTIONS, type Attachment, type Meta } from '../domain/types';
import type { Remote } from './store';

// Expo replaces these names at build time, so each must be written out in full.
const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};
/** Set only by developers to use the local Firebase emulators. */
const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST;

export const cloudConfigured = !!(config.apiKey && config.projectId && config.appId);

interface Services {
  auth: FirebaseAuth.Auth;
  db: Firestore;
}

let services: Services | undefined;

function connect(): Services {
  if (services) return services;
  const app = getApps().length > 0 ? getApp() : initializeApp(config);
  // This helper exists only in Firebase's React Native build, which the shared types leave out.
  const { getReactNativePersistence } = FirebaseAuth as unknown as {
    getReactNativePersistence: (storage: typeof AsyncStorage) => FirebaseAuth.Persistence;
  };
  const auth =
    Platform.OS === 'web'
      ? FirebaseAuth.getAuth(app)
      : FirebaseAuth.initializeAuth(app, { persistence: getReactNativePersistence(AsyncStorage) });
  const db = initializeFirestore(app, {});
  if (emulatorHost) {
    FirebaseAuth.connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(db, emulatorHost, 8080);
    connectStorageEmulator(getStorage(app), emulatorHost, 9199);
  }
  services = { auth, db };
  return services;
}

export interface CloudUser {
  uid: string;
  email: string;
}

export function watchUser(onUser: (user: CloudUser | null) => void): () => void {
  return FirebaseAuth.onAuthStateChanged(connect().auth, (user) =>
    onUser(user && { uid: user.uid, email: user.email ?? '' }),
  );
}

export const signIn = async (email: string, password: string) => {
  await FirebaseAuth.signInWithEmailAndPassword(connect().auth, email.trim(), password);
};
export const signOut = () => FirebaseAuth.signOut(connect().auth);
export const sendPasswordReset = (email: string) => FirebaseAuth.sendPasswordResetEmail(connect().auth, email.trim());

export function authMessage(error: unknown): string {
  const code = (error as { code?: string }).code ?? '';
  if (code === 'auth/network-request-failed') return 'No connection. Check your internet and try again.';
  if (code === 'auth/too-many-requests') return 'Too many attempts. Wait a few minutes and try again.';
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  return 'The email or password is not correct.';
}

/** All data for one owner lives under businesses/{uid}. See firestore.rules for what is allowed. */
export function firestoreRemote(uid: string): Remote {
  const { db } = connect();
  const metaRef = doc(db, 'businesses', uid, 'meta', 'main');
  const readMeta = async () => (await getDocFromServer(metaRef)).data() as Meta | undefined;

  return {
    async pull(since) {
      let meta = await readMeta();
      while (meta && meta.rev > since.rev) {
        const stale = COLLECTIONS.filter((name) => (meta!.touched[name] ?? 0) > since.rev);
        const results = await Promise.all(
          stale.map((name) =>
            getDocsFromServer(query(collection(db, 'businesses', uid, name), where('rev', '>', since.rev))),
          ),
        );
        const changes = Object.fromEntries(
          stale.map((name, i) => [name, Object.fromEntries(results[i].docs.map((d) => [d.id, d.data()]))]),
        ) as Changes;
        // Another device may have saved while these were loading. If so, read again.
        const after = await readMeta();
        if (after?.rev === meta.rev) return { meta, changes };
        meta = after;
      }
      return undefined;
    },

    async commit(expectedRev, meta, changes) {
      await runTransaction(db, async (tx) => {
        const current = (await tx.get(metaRef)).data() as Meta | undefined;
        if ((current?.rev ?? 0) !== expectedRev) throw new Error('The cloud has newer data.');
        tx.set(metaRef, meta);
        for (const name of COLLECTIONS) {
          for (const [id, record] of Object.entries(changes[name] ?? {})) {
            tx.set(doc(db, 'businesses', uid, name, id), record);
          }
        }
      });
    },

    watch: (onRev) =>
      onSnapshot(
        metaRef,
        (snapshot) => onRev((snapshot.data() as Meta | undefined)?.rev ?? 0),
        () => {},
      ),
  };
}

const fileRef = (uid: string, file: Attachment) => ref(getStorage(), `businesses/${uid}/files/${file.id}`);

export async function uploadFile(uid: string, file: Attachment, uri: string): Promise<void> {
  const blob = await (await fetch(uri)).blob();
  await uploadBytes(fileRef(uid, file), blob, { contentType: file.mime });
}
export const fileUrl = (uid: string, file: Attachment) => getDownloadURL(fileRef(uid, file));
export const deleteFile = (uid: string, file: Attachment) => deleteObject(fileRef(uid, file));
