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

/** Reject if `promise` takes longer than `ms`; `onTimeout` runs first (to stop a stuck worker). */
function withTimeout(promise, ms, message, onTimeout) {
  let timer;
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    new Promise((_, reject) => { timer = setTimeout(() => { onTimeout?.(); reject(new Error(message)); }, ms); }),
  ]);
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
    await withTimeout(this.load(), 120000, 'it took too long to load', () => this.reset());
    const m = await withTimeout(this.call({ type: 'speak', text, rate }), 90000, 'it stopped responding', () => this.reset());
    return { samples: m.samples, sampleRate: m.sampleRate };
  }
}

export const engine = new PiperEngine();

// ---- built-in voice (Kokoro "Michael") ----
export const BUILTIN_VOICE = { id: 'builtin', name: 'Michael', description: 'Built-in American male voice (Kokoro)' };

/** How many engine copies to run side by side: two where memory allows, one on phones and tablets. */
function poolSize() {
  const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const lowMem = navigator.deviceMemory && navigator.deviceMemory < 4;
  const cores = navigator.hardwareConcurrency || 2;
  return ios || lowMem || cores < 4 ? 1 : 2;
}

class KokoroWorker {
  constructor(onProgress) {
    this.seq = 0;
    this.pending = new Map();
    this.worker = new Worker(new URL('./kokoro-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const m = e.data;
      if (m.type === 'progress') { onProgress(m); return; }
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.type === 'error') p.reject(new Error(m.message));
      else p.resolve(m);
    };
    this.worker.onerror = (e) => {
      e.preventDefault?.();
      this.failed = new Error(e.message || 'The built-in voice could not start in this browser.');
      for (const p of this.pending.values()) p.reject(this.failed);
      this.pending.clear();
    };
  }

  call(msg) {
    if (this.failed) return Promise.reject(this.failed);
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...msg, id });
    });
  }

  terminate() { this.worker.terminate(); }
}

class KokoroEngine {
  constructor() { this.workers = []; this.ready = null; this.progress = null; this.listeners = new Set(); }

  /** fn({ loaded, total }) while the voice loads the first time; fn('ready') once it can speak. */
  onProgress(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  get isReady() { return this.progress === 'ready'; }

  emit(m) { this.progress = m; this.listeners.forEach((f) => f(m)); }

  reset() {
    this.workers.forEach((w) => w.terminate());
    this.workers = [];
    this.ready = null;
    this.progress = null;
  }

  load() {
    if (!this.ready) {
      // Give up if loading shows no progress for 45 seconds (a stopped worker never reports an error).
      let stall;
      const watch = new Promise((_, reject) => {
        const arm = () => { clearTimeout(stall); stall = setTimeout(() => reject(new Error('it stopped responding while loading')), 45000); };
        arm();
        this._arm = arm;
      });
      const first = new KokoroWorker((m) => { this._arm?.(); this.emit(m); });
      this.workers = [first];
      this.ready = Promise.race([first.call({ type: 'load' }), watch]).finally(() => { clearTimeout(stall); this._arm = null; }).then(() => {
        this.emit('ready');
        // Extra copies load from the files just cached, in the background.
        for (let i = 1; i < poolSize(); i++) {
          const w = new KokoroWorker(() => {});
          w.call({ type: 'load' }).then(() => this.workers.push(w), () => w.terminate());
        }
      });
      this.ready.catch(() => this.reset());
    }
    return this.ready;
  }

  async synth(text, rate = 1) {
    await this.load();
    const w = this.workers.reduce((a, b) => (b.pending.size < a.pending.size ? b : a));
    // A sentence takes a few seconds; queued ones wait their turn, so allow generously, then restart.
    const m = await withTimeout(w.call({ type: 'speak', text, rate }), 90000, 'it stopped responding', () => this.reset());
    return { samples: m.samples, sampleRate: m.sampleRate };
  }
}

export const builtinEngine = new KokoroEngine();

/** Whether this browser can run the built-in voice (module workers and WebAssembly). */
export const builtinSupported = typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined';
