// Main-thread side of the personal voice: storage (IndexedDB) and the Piper engine worker.

const DB_NAME = 'pcp-voice';
let dbPromise = null;

export function voiceDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('voice')) db.createObjectStore('voice');
        if (!db.objectStoreNames.contains('clips')) db.createObjectStore('clips', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function tx(store, mode, fn) {
  return voiceDb().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode);
    const s = t.objectStore(store);
    let result;
    Promise.resolve(fn(s)).then((r) => { result = r; });
    t.oncomplete = () => resolve(result && 'result' in result ? result.result : result);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

// ---- installed voice ----
let voiceInfoCache; // undefined = unknown, null = none

export async function getVoiceInfo() {
  if (voiceInfoCache !== undefined) return voiceInfoCache;
  try {
    const rec = await tx('voice', 'readonly', (s) => s.get('mine'));
    voiceInfoCache = rec ? { name: rec.name, installedAt: rec.installedAt, size: rec.model.byteLength, sampleRate: rec.config.audio.sample_rate, language: rec.config.espeak.voice } : null;
  } catch {
    voiceInfoCache = null;
  }
  return voiceInfoCache;
}

export function hasVoiceSync() { return !!voiceInfoCache; }

export async function installVoice({ name, model, config }) {
  await tx('voice', 'readwrite', (s) => s.put({ name, model, config, installedAt: new Date().toISOString() }, 'mine'));
  voiceInfoCache = undefined;
  engine.reset();
  return getVoiceInfo();
}

export async function removeVoice() {
  await tx('voice', 'readwrite', (s) => s.delete('mine'));
  voiceInfoCache = null;
  engine.reset();
}

// ---- recorded clips ----
export const clips = {
  all: () => tx('clips', 'readonly', (s) => s.getAll()),
  put: (clip) => tx('clips', 'readwrite', (s) => s.put(clip)),
  remove: (key) => tx('clips', 'readwrite', (s) => s.delete(key)),
  clear: () => tx('clips', 'readwrite', (s) => s.clear()),
};

// ---- engine ----
function appBase() {
  const u = new URL('../../', import.meta.url);
  return u.href;
}

class PiperEngine {
  constructor() { this.worker = null; this.ready = null; this.seq = 0; this.pending = new Map(); }

  reset() {
    if (this.worker) this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new Error('Voice engine restarted'));
    this.pending.clear();
    this.worker = null;
    this.ready = null;
  }

  call(msg, transfer) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...msg, id }, transfer || []);
    });
  }

  /** Start the worker and load the installed voice. Safe to call repeatedly. */
  load() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      const rec = await tx('voice', 'readonly', (s) => s.get('mine'));
      if (!rec) throw new Error('No personal voice is installed.');
      this.worker = new Worker(new URL('./piper-worker.js', import.meta.url));
      this.worker.onmessage = (e) => {
        const m = e.data;
        const p = this.pending.get(m.id);
        if (!p) return;
        this.pending.delete(m.id);
        if (m.type === 'error') p.reject(new Error(m.message));
        else p.resolve(m);
      };
      this.worker.onerror = (e) => {
        for (const p of this.pending.values()) p.reject(new Error(e.message || 'Voice engine failed'));
        this.pending.clear();
      };
      const model = rec.model.slice(0);
      await this.call({ type: 'load', model, config: rec.config, base: appBase() }, [model]);
    })();
    this.ready.catch(() => this.reset());
    return this.ready;
  }

  /** Generate speech for one piece of text. Resolves { samples: Float32Array, sampleRate }. */
  async synth(text, rate = 1) {
    await this.load();
    const m = await this.call({ type: 'speak', text, rate });
    return { samples: m.samples, sampleRate: m.sampleRate };
  }
}

export const engine = new PiperEngine();
