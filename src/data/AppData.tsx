import * as Crypto from 'expo-crypto';
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { addAttachment, markUploaded, removeAttachment, type AttachmentInput } from '../domain/commands/money';
import { emptyState } from '../domain/commands/setup';
import { allReminders } from '../domain/insights';
import { RuleError } from '../domain/ledger';
import type { Command } from '../domain/run';
import type { Attachment, State } from '../domain/types';
import { today as currentDay } from '../lib/dates';
import { Cache } from './cache';
import { dropAllFiles, dropFile, keepFile, localUri } from './files';
import {
  cloudConfigured, deleteFile, fileUrl, firestoreRemote, signOut, uploadFile, watchUser, type CloudUser,
} from './firebase';
import { scheduleReminders } from './notifications';
import { Store, type Snapshot } from './store';

interface AppData extends Snapshot {
  /** Checking the saved sign-in, signed out, or working with data. */
  session: 'checking' | 'signedOut' | 'active';
  user: CloudUser | null;
  /** Local calendar date. Updates when the app is reopened on a new day. */
  today: string;
  run: <T>(command: Command<T>) => Promise<T>;
  retry: () => Promise<void>;
  begin: () => Promise<void>;
  restore: (source: State) => Promise<void>;
  /** Data entered on this phone before signing in, if any. */
  readPhoneData: () => Promise<State | undefined>;
  leave: () => Promise<void>;
  attach: (input: AttachmentInput, uri: string) => Promise<void>;
  openUri: (file: Attachment) => Promise<string>;
  detach: (file: Attachment) => Promise<void>;
  /** Deletes the stored files behind records that were erased. */
  purge: (files: Attachment[]) => Promise<void>;
}

const Context = createContext<AppData | null>(null);
const EMPTY = emptyState();
const PHONE = 'phone';
const RESCHEDULE_AFTER = 3000;

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CloudUser | null | undefined>(cloudConfigured ? undefined : null);
  const [today, setToday] = useState(currentDay);

  useEffect(() => (cloudConfigured ? watchUser(setUser) : undefined), []);

  const uid = user?.uid;
  const store = useMemo(() => {
    const cache = new Cache(uid ? `cloud-${uid}` : PHONE);
    return new Store(cache, Crypto.randomUUID, EMPTY, uid ? firestoreRemote(uid) : undefined);
  }, [uid]);
  const session = !cloudConfigured || user ? 'active' : user === undefined ? 'checking' : 'signedOut';
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { state, status, online } = snapshot;

  useEffect(() => {
    if (session !== 'active') return;
    store.start();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      setToday(currentDay());
      store.refresh();
    });
    return () => {
      subscription.remove();
      store.stop();
    };
  }, [store, session]);

  // Uploads documents that were added without a connection.
  const uploading = useRef(false);
  const canUpload = uid && online && status === 'ready';
  const waiting = canUpload ? Object.values(state.attachments).filter((a) => !a.uploaded && !a.deleted) : [];
  const waitingKey = waiting.map((a) => a.id).join();
  useEffect(() => {
    if (!uid || !waitingKey || uploading.current) return;
    uploading.current = true;
    const uploadAll = async () => {
      for (const file of waiting) {
        const uri = localUri(file);
        if (!uri) continue;
        await uploadFile(uid, file, uri);
        await store.run((tx) => markUploaded(tx, file.id));
      }
    };
    uploadAll()
      .catch(() => {})
      .finally(() => {
        uploading.current = false;
      });
    // waitingKey stands for `waiting`, which is a new array on every render.
  }, [uid, waitingKey, store]);

  // Keeps phone notifications in step with the records.
  useEffect(() => {
    if (status !== 'ready') return;
    const timer = setTimeout(() => {
      scheduleReminders(allReminders(state), state.settings.main.reminderHour).catch(() => {});
    }, RESCHEDULE_AFTER);
    return () => clearTimeout(timer);
  }, [status, state, today]);

  const value = useMemo<AppData>(() => {
    const purge = async (files: Attachment[]) => {
      for (const file of files) {
        dropFile(file);
        if (uid && file.uploaded) await deleteFile(uid, file);
      }
    };
    return {
      ...snapshot,
      session,
      user: user ?? null,
      today,
      purge,
      run: (command) => store.run(command),
      retry: () => store.start(),
      begin: () => store.begin(),
      restore: (source) => store.restore(source),
      readPhoneData: async () => {
        const saved = await new Cache(PHONE).load();
        return Object.keys(saved.entries).length + Object.keys(saved.bikes).length > 0 ? saved : undefined;
      },
      leave: async () => {
        await store.forget();
        dropAllFiles();
        await signOut();
      },
      attach: async (input, uri) => {
        const saved = await store.run((tx) => addAttachment(tx, input));
        await keepFile(saved, uri);
      },
      openUri: async (file) => {
        const uri = localUri(file);
        if (uri) return uri;
        if (uid && file.uploaded) return fileUrl(uid, file);
        throw new RuleError('This file is only on the phone that added it. It has not been uploaded yet.');
      },
      detach: async (file) => {
        await store.run((tx) => removeAttachment(tx, file.id));
        await purge([file]);
      },
    };
  }, [store, snapshot, session, user, uid, today]);

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp(): AppData {
  const value = useContext(Context);
  if (!value) throw new Error('useApp must be used inside AppDataProvider');
  return value;
}
