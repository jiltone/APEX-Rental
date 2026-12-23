import { RuleError } from '../domain/ledger';
import { COLLECTIONS, type State } from '../domain/types';

const APP = 'apex-manager';
const VERSION = 1;

export const backupJson = (state: State, now: Date) =>
  JSON.stringify({ app: APP, version: VERSION, savedAt: now.toISOString(), state });

export function readBackup(json: string): State {
  let file: { app?: string; version?: number; state?: State };
  try {
    file = JSON.parse(json);
  } catch {
    throw new RuleError('This is not a backup file.');
  }
  const { state } = file;
  if (file.app !== APP || !state) throw new RuleError('This is not an APEX Rental backup file.');
  if (file.version !== VERSION) throw new RuleError('This backup is from a newer version. Update the app first.');
  const complete = COLLECTIONS.every((name) => state[name] && typeof state[name] === 'object');
  if (!complete || !state.settings.main || !Number.isInteger(state.meta?.rev)) throw new RuleError('This backup file is incomplete.');
  return state;
}
