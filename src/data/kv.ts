import Storage from 'expo-sqlite/kv-store';

/** On-device key-value store. SQLite has no practical size limit and writes batches atomically. */
export const kv = Storage;
