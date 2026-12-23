import { emptyState } from '../domain/commands/setup';
import type { Changes } from '../domain/run';
import { COLLECTIONS, type CollectionName, type Meta, type State } from '../domain/types';
import { kv } from './kv';

const ROOT = 'apex-manager';
const READ_CHUNK = 500;

/**
 * Copy of the business data on this device. Each record has its own key, so a save only writes
 * what changed. `scope` keeps phone-only data apart from each signed-in account's data.
 */
export class Cache {
  constructor(readonly scope: string) {}

  private key(path: string) {
    return `${ROOT}/${this.scope}/${path}`;
  }

  private async keys(): Promise<string[]> {
    const prefix = this.key('');
    return (await kv.getAllKeys()).filter((key) => key.startsWith(prefix));
  }

  async load(): Promise<State> {
    const state = emptyState();
    const prefix = this.key('');
    const keys = await this.keys();
    for (let i = 0; i < keys.length; i += READ_CHUNK) {
      for (const [key, json] of await kv.multiGet(keys.slice(i, i + READ_CHUNK))) {
        if (!json) continue;
        // Damaged data throws here instead of being treated as empty and written over.
        const value = JSON.parse(json);
        const [name, id] = key.slice(prefix.length).split('/');
        if (name === 'meta') state.meta = value;
        else if (COLLECTIONS.includes(name as CollectionName)) state[name as CollectionName][id] = value;
      }
    }
    return state;
  }

  async save(meta: Meta, changes: Changes): Promise<void> {
    const pairs: [string, string][] = [[this.key('meta'), JSON.stringify(meta)]];
    for (const name of COLLECTIONS) {
      for (const [id, doc] of Object.entries(changes[name] ?? {})) {
        pairs.push([this.key(`${name}/${id}`), JSON.stringify(doc)]);
      }
    }
    await kv.multiSet(pairs);
  }

  async clear(): Promise<void> {
    const keys = await this.keys();
    if (keys.length > 0) await kv.multiRemove(keys);
  }
}
