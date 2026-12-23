import { RuleError } from '../domain/ledger';
import { execute, type Changes, type Command } from '../domain/run';
import { checkBooks } from '../domain/statements';
import { COLLECTIONS, type CollectionName, type Meta, type State } from '../domain/types';
import type { Cache } from './cache';

export interface Remote {
  /** Everything newer than `since`, or undefined when there is nothing new. */
  pull(since: Meta): Promise<{ meta: Meta; changes: Changes } | undefined>;
  /** All-or-nothing save. Throws unless the cloud is still at `expectedRev`. */
  commit(expectedRev: number, meta: Meta, changes: Changes): Promise<void>;
  watch(onRev: (rev: number) => void): () => void;
}

export interface Snapshot {
  state: State;
  /** `empty` is a signed-in account with no data yet. */
  status: 'loading' | 'ready' | 'empty' | 'failed';
  /** False when the last attempt to reach the cloud failed. */
  online: boolean;
}

const OFFLINE = 'No connection. Check your internet and try again.';
const UNSURE = 'The connection dropped while saving. Reconnect and check whether it was saved before entering it again.';
const IMPORT_CHUNK = 400;

function merge(state: State, meta: Meta, changes: Changes): State {
  const next = { ...state, meta };
  for (const name of COLLECTIONS) {
    if (changes[name]) next[name] = { ...state[name], ...changes[name] } as never;
  }
  return next;
}

/** Holds the current data and runs commands one at a time against the cloud and the local copy. */
export class Store {
  private snapshot: Snapshot;
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private unwatch?: () => void;
  /** A save whose outcome is unknown because the connection dropped. */
  private unsure?: string;

  constructor(
    private readonly cache: Cache,
    private readonly newId: () => string,
    private readonly empty: State,
    readonly remote?: Remote,
    private readonly clock: () => Date = () => new Date(),
  ) {
    this.snapshot = { state: empty, status: 'loading', online: true };
  }

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((listener) => listener());
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => {});
    return run;
  }

  start(): Promise<void> {
    return this.enqueue(async () => {
      try {
        const state = await this.cache.load();
        this.update({ state });
        if (!this.remote) {
          await this.apply(() => {});
          this.update({ status: 'ready' });
          return;
        }
        const reached = await this.pull();
        const { meta } = this.snapshot.state;
        if (!reached && meta.rev === 0) return this.update({ status: 'failed' });
        if (meta.rev === 0 || meta.importing) this.update({ status: 'empty' });
        else {
          if (reached) await this.apply(() => {}).catch(() => {});
          this.update({ status: 'ready' });
        }
        this.unwatch ??= this.remote.watch((rev) => {
          if (rev > this.snapshot.state.meta.rev) this.refresh();
        });
      } catch {
        this.update({ status: 'failed' });
      }
    });
  }

  stop() {
    this.unwatch?.();
    this.unwatch = undefined;
  }

  /** Reads changes from other devices and brings automatic entries up to today. */
  refresh(): Promise<void> {
    return this.enqueue(async () => {
      if (this.snapshot.status !== 'ready') return;
      if (!this.remote || (await this.pull())) await this.apply(() => {}).catch(() => {});
    });
  }

  /** Runs a command and saves its result. Rejects without changing anything if it cannot be saved. */
  run<T>(command: Command<T>): Promise<T> {
    return this.enqueue(async () => {
      if (this.snapshot.status !== 'ready') throw new RuleError('Your data is not loaded yet.');
      if (this.unsure) await this.resolveUnsure();
      return this.apply(command);
    });
  }

  /** Starts a new, empty set of books in the signed-in account. */
  begin(): Promise<void> {
    return this.enqueue(async () => {
      await this.apply(() => {});
      this.update({ status: 'ready' });
    });
  }

  private async apply<T>(command: Command<T>, retries = 3): Promise<T> {
    const before = this.snapshot.state;
    const { state, changes, result } = execute(before, { now: this.clock(), newId: this.newId }, command);
    if (state === before) return result;
    if (this.remote) {
      try {
        await this.remote.commit(before.meta.rev, state.meta, changes);
        this.update({ online: true });
      } catch {
        const reached = await this.pull();
        if (reached && this.snapshot.state.meta.lastCommit === state.meta.lastCommit) return result;
        // Another device saved first. Run the command again on the newer data.
        const moved = this.snapshot.state.meta.rev !== before.meta.rev;
        if (reached && moved && retries > 0) return this.apply(command, retries - 1);
        if (reached) throw new RuleError('The cloud did not accept this change. Nothing was saved.');
        this.unsure = state.meta.lastCommit;
        throw new RuleError(UNSURE);
      }
      // The cloud has it. A failed local copy is repaired by the next sync.
      await this.cache.save(state.meta, changes).catch(() => {});
    } else {
      await this.cache.save(state.meta, changes);
    }
    this.update({ state });
    return result;
  }

  private async resolveUnsure() {
    if (!(await this.pull())) throw new RuleError(OFFLINE);
    const saved = this.snapshot.state.meta.lastCommit === this.unsure;
    this.unsure = undefined;
    if (saved) throw new RuleError('Your previous change did save. Check it before entering anything again.');
  }

  /** Brings the local copy up to the cloud. Returns whether the cloud was reached. */
  private async pull(): Promise<boolean> {
    try {
      const news = await this.remote!.pull(this.snapshot.state.meta);
      if (news) {
        this.update({ state: merge(this.snapshot.state, news.meta, news.changes) });
        await this.cache.save(news.meta, news.changes).catch(() => {});
      }
      this.update({ online: true });
      return true;
    } catch {
      this.update({ online: false });
      return false;
    }
  }

  /**
   * Replaces all data with a backup. A cloud account must be empty, because its records are
   * permanent. An interrupted cloud restore can be run again with the same file.
   */
  restore(source: State): Promise<void> {
    return this.enqueue(async () => {
      if (checkBooks(source).length > 0) throw new RuleError('This backup is damaged: its books do not balance.');
      if (!this.remote) {
        const changes = Object.fromEntries(COLLECTIONS.map((name) => [name, source[name]])) as Changes;
        await this.cache.clear();
        await this.cache.save(source.meta, changes);
        this.update({ state: source, status: 'ready' });
        return;
      }
      if (!(await this.pull())) throw new RuleError(OFFLINE);
      const start = this.snapshot.state.meta;
      if (start.rev > 0 && !start.importing) throw new RuleError('This account already has data, so a backup cannot replace it.');

      const docs = COLLECTIONS.flatMap((name) => Object.values(source[name]).map((doc) => ({ name, doc })));
      let { rev } = start;
      const touched: Meta['touched'] = {};
      for (let i = 0; i < docs.length; i += IMPORT_CHUNK) {
        rev += 1;
        const changes: Record<string, Record<string, unknown>> = {};
        for (const { name, doc } of docs.slice(i, i + IMPORT_CHUNK)) {
          (changes[name] ??= {})[doc.id] = { ...doc, rev };
          touched[name as CollectionName] = rev;
        }
        const last = i + IMPORT_CHUNK >= docs.length;
        const meta: Meta = { rev, touched: { ...touched }, counters: source.meta.counters, lastCommit: this.newId() };
        try {
          await this.remote.commit(rev - 1, last ? meta : { ...meta, importing: true }, changes as Changes);
        } catch {
          throw new RuleError('The upload stopped part-way. Run it again with the same data to finish.');
        }
      }
      // Read everything back, so what is shown is what the cloud really holds.
      await this.cache.clear();
      this.update({ state: this.empty });
      if (!(await this.pull())) return this.update({ status: 'failed' });
      this.update({ status: 'ready' });
      if (checkBooks(this.snapshot.state).length > 0) throw new RuleError('The upload finished but the books do not balance.');
    });
  }

  /** Removes this device's copy. Cloud data is not touched. */
  async forget(): Promise<void> {
    this.stop();
    await this.enqueue(() => this.cache.clear());
  }
}
