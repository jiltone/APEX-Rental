import { earnDailyIncome } from './commands/bookings';
import { postDepreciation } from './commands/fleet';
import { initialise } from './commands/setup';
import { Tx, type Clock } from './ledger';
import { COLLECTIONS, type CollectionName, type Collections, type State } from './types';

export type Command<T = void> = (tx: Tx) => T;
export type Changes = { [K in CollectionName]?: Record<string, Collections[K]> };

export interface Commit<T> {
  state: State;
  /** Records to save, already stamped with the new rev. Empty when nothing changed. */
  changes: Changes;
  result: T;
}

/** Brings automatic entries up to date: daily rental income and monthly depreciation. */
function catchUp(tx: Tx) {
  earnDailyIncome(tx);
  postDepreciation(tx);
}

/**
 * Applies a command to the state. Automatic entries run before it, so it sees current balances,
 * and again after it, so its effects are recorded at once. Throws without changing anything.
 */
export function execute<T>(state: State, clock: Clock, command: Command<T>): Commit<T> {
  const tx = new Tx(state, clock);
  if (!state.settings.main) initialise(tx);
  catchUp(tx);
  const result = command(tx);
  catchUp(tx);
  if (!tx.changed) return { state, changes: {}, result };

  const rev = state.meta.rev + 1;
  const touched = { ...state.meta.touched };
  const changes: Changes = {};
  const next = { ...state };
  for (const name of COLLECTIONS) {
    const docs = tx.changes[name];
    if (!docs) continue;
    const stamped = Object.fromEntries(Object.entries(docs).map(([id, doc]) => [id, { ...doc, rev }]));
    changes[name] = stamped as never;
    next[name] = { ...state[name], ...stamped } as never;
    touched[name] = rev;
  }
  next.meta = { rev, touched, counters: tx.counters, lastCommit: clock.newId() };
  return { state: next, changes, result };
}
