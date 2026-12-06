// Persistence: IndexedDB on the device, with rolling daily safety backups.
// Every change runs against a draft copy and is saved only if every protocol rule passes.

import { seedState } from './core/seed.js';
import { SCHEMA_VERSION } from './core/model.js';

const DB_NAME = 'pcp-registry';
const DB_VERSION = 1;
const KEEP_DAILY_BACKUPS = 14;

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(db, store, mode, fn) {
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('Transaction aborted'));
  });
}

const req2p = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export class Store {
  constructor() {
    this.state = null;
    this.listeners = new Set();
    this.db = null;
    this.memoryOnly = false;
  }

  async init() {
    try {
      this.db = await openDb();
      const saved = await tx(this.db, 'kv', 'readonly', (s) => req2p(s.get('state')));
      this.state = saved || seedState();
      if (!saved) await this.save();
    } catch (err) {
      console.error('IndexedDB unavailable; running in memory only.', err);
      this.memoryOnly = true;
      this.state = seedState();
    }
    if (navigator.storage && navigator.storage.persist) {
      try { this.persisted = await navigator.storage.persist(); } catch { this.persisted = false; }
    }
    return this.state;
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  async save() {
    if (this.memoryOnly || !this.db) return;
    const day = new Date().toISOString().slice(0, 10);
    await tx(this.db, 'kv', 'readwrite', (s) => { s.put(this.state, 'state'); });
    // One safety backup per day; the oldest are pruned.
    await tx(this.db, 'backups', 'readwrite', async (s) => {
      s.put({ savedAt: new Date().toISOString(), state: this.state }, day);
      const keys = await req2p(s.getAllKeys());
      keys.sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAILY_BACKUPS))) s.delete(k);
    });
  }

  /** Run an operation on a draft. On success the draft becomes the state and is saved. */
  async commit(fn, ctx) {
    const draft = structuredClone(this.state);
    const result = fn(draft, ctx);
    this.state = draft;
    await this.save();
    this.emit();
    return result;
  }

  emit() { for (const fn of this.listeners) fn(this.state); }

  async listBackups() {
    if (!this.db) return [];
    return tx(this.db, 'backups', 'readonly', async (s) => {
      const keys = await req2p(s.getAllKeys());
      return keys.sort().reverse();
    });
  }

  async getBackup(key) {
    return tx(this.db, 'backups', 'readonly', (s) => req2p(s.get(key)));
  }

  /** Replace the whole registry (import / restore). The current state is kept as a backup first. */
  async replaceState(next) {
    validateImported(next);
    if (this.db) {
      const key = `before-replace-${new Date().toISOString()}`;
      await tx(this.db, 'backups', 'readwrite', (s) => { s.put({ savedAt: new Date().toISOString(), state: this.state }, key); });
    }
    this.state = next;
    await this.save();
    this.emit();
  }
}

export function validateImported(s) {
  const need = ['meta', 'projects', 'pieces', 'versions', 'comparisons', 'records', 'issues', 'protocols', 'modalities', 'forms', 'snapshots', 'audit'];
  if (!s || typeof s !== 'object') throw new Error('The file is not a PCP registry backup.');
  for (const k of need) if (!(k in s)) throw new Error(`The backup is missing “${k}”. It may not be a PCP registry file.`);
  if (s.schema > SCHEMA_VERSION) throw new Error('This backup was made by a newer version of the app.');
  if (!Array.isArray(s.sessions)) s.sessions = [];
}
