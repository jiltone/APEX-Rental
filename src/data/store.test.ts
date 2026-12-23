/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emptyState, openingBalance } from '../domain/commands/setup';
import { balances } from '../domain/ledger';
import type { Changes, Command } from '../domain/run';
import { COLLECTIONS, type Meta, type State } from '../domain/types';
import type { Cache } from './cache';
import { Store, type Remote } from './store';

let ids = 0;
const newId = () => `id${++ids}`;
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

/** Cloud stand-in with the same rules as the real one: check the rev, then save everything or nothing. */
class FakeCloud implements Remote {
  data = emptyState();
  failure?: 'before' | 'after';
  offline = false;
  async pull(since: Meta) {
    if (this.offline) throw new Error('offline');
    if (this.data.meta.rev <= since.rev) return undefined;
    const changes = Object.fromEntries(
      COLLECTIONS.map((n) => [n, Object.fromEntries(Object.entries(this.data[n]).filter(([, d]) => d.rev! > since.rev))]),
    ) as Changes;
    return clone({ meta: this.data.meta, changes });
  }
  async commit(expectedRev: number, meta: Meta, changes: Changes) {
    if (this.offline || this.failure === 'before') throw new Error('offline');
    if (this.data.meta.rev !== expectedRev) throw new Error('permission denied');
    this.data = { ...this.data, meta: clone(meta) };
    for (const n of COLLECTIONS) this.data[n] = { ...this.data[n], ...clone(changes[n] ?? {}) } as never;
    if (this.failure === 'after') {
      this.offline = true;
      throw new Error('response lost');
    }
  }
  watch() {
    return () => {};
  }
}

class MemoryCache {
  saved = emptyState();
  async load() {
    return clone(this.saved);
  }
  async save(meta: Meta, changes: Changes) {
    this.saved = { ...this.saved, meta: clone(meta) };
    for (const n of COLLECTIONS) this.saved[n] = { ...this.saved[n], ...clone(changes[n] ?? {}) } as never;
  }
  async clear() {
    this.saved = emptyState();
  }
}

const device = (cloud?: Remote, cache = new MemoryCache()) => new Store(cache as unknown as Cache, newId, emptyState(), cloud);
const addCash = (amount: number): Command => (tx) => openingBalance(tx, { accountId: 'cash', amount, notes: '' });
const cash = (state: State) => balances(state).of('cash');

async function twoDevices() {
  const cloud = new FakeCloud();
  const [a, b] = [device(cloud), device(cloud)];
  await a.start();
  assert.equal(a.getSnapshot().status, 'empty');
  await a.begin();
  await b.start();
  assert.equal(b.getSnapshot().status, 'ready');
  return { cloud, a, b };
}

test('phone-only data survives a restart', async () => {
  const cache = new MemoryCache();
  const first = device(undefined, cache);
  await first.start();
  await first.run(addCash(500));
  const second = device(undefined, cache);
  await second.start();
  assert.equal(cash(second.getSnapshot().state), 500);
});

test('two devices saving at once both keep their work, with unique reference numbers', async () => {
  const { cloud, a, b } = await twoDevices();
  await Promise.all([a.run(addCash(100)), b.run(addCash(20)), a.run(addCash(3))]);
  await Promise.all([a.refresh(), b.refresh()]);
  for (const state of [cloud.data, a.getSnapshot().state, b.getSnapshot().state]) assert.equal(cash(state), 123);
  assert.equal(new Set(Object.values(cloud.data.entries).map((e) => e.no)).size, 3);
});

test('a save that never reached the cloud changes nothing', async () => {
  const { cloud, a } = await twoDevices();
  cloud.failure = 'before';
  await assert.rejects(a.run(addCash(100)), /did not accept/);
  assert.equal(cash(a.getSnapshot().state), 0);
  cloud.failure = undefined;
  await a.run(addCash(100));
  assert.equal(cash(cloud.data), 100);
});

test('a save whose reply was lost is not entered twice', async () => {
  const { cloud, a } = await twoDevices();
  cloud.failure = 'after';
  await assert.rejects(a.run(addCash(100)), /check whether it was saved/);
  cloud.failure = undefined;
  await assert.rejects(a.run(addCash(100)), /No connection/);
  cloud.offline = false;
  await assert.rejects(a.run(addCash(100)), /did save after all|did save/);
  assert.equal(cash(a.getSnapshot().state), 100);
  await a.run(addCash(5));
  assert.equal(cash(cloud.data), 105);
});

test('a new phone gets everything, and a backup restores only into an empty account', async () => {
  const { cloud, a } = await twoDevices();
  await a.run(addCash(700));
  const replacement = device(cloud);
  await replacement.start();
  assert.equal(cash(replacement.getSnapshot().state), 700);

  const backup = clone(replacement.getSnapshot().state);
  await assert.rejects(a.restore(backup), /already has data/);
  const otherCloud = new FakeCloud();
  const fresh = device(otherCloud);
  await fresh.start();
  await fresh.restore(backup);
  assert.equal(cash(otherCloud.data), 700);
  await fresh.run(addCash(1));
  assert.equal(cash(otherCloud.data), 701);
  Object.values(backup.entries)[0].lines[0].debit += 1;
  await assert.rejects(device(new FakeCloud()).restore(backup), /damaged/);
});
