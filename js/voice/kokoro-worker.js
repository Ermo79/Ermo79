// Built-in voice engine (Kokoro-82M, voice "Michael"), in a module Web Worker.
//
// Messages in:  { type: 'load', id }  |  { type: 'speak', id, text, rate }
// Messages out: { type: 'progress', loaded, total } | { type: 'loaded', id }
//               | { type: 'audio', id, samples, sampleRate } | { type: 'error', id, message }
//
// The model ships with the app in parts of ≤14 MB (vendor/kokoro/model.part*.bin); they are joined here,
// checked against the expected size, and kept in Cache Storage so later loads work offline.

import * as ort from '../../vendor/ort/ort.wasm.min.mjs';
import { phonemize } from '../../vendor/kokoro/phonemizer.js';
import { textToPhonemes, tokenize, styleOffset, KOKORO_SAMPLE_RATE } from '../core/kokoro.js';

const KOKORO_DIR = new URL('../../vendor/kokoro/', import.meta.url);
const CACHE = 'pcp-kokoro-v1';
ort.env.wasm.numThreads = 1; // works without cross-origin isolation, on every host
ort.env.wasm.wasmPaths = new URL('../../vendor/ort/', import.meta.url).href;

let session = null;
let voice = null;

async function openCache() {
  try {
    // Some browsers never answer inside embedded pages; don't let that hold up the voice.
    return await Promise.race([caches.open(CACHE), new Promise((r) => setTimeout(() => r(null), 3000))]);
  } catch { return null; }
}

/** Fetch a file (from Cache Storage when saved), reporting bytes as they arrive via onBytes(n). */
async function cachedFetch(url, onBytes = () => {}) {
  const cache = await openCache();
  if (cache) {
    const hit = await cache.match(url).catch(() => null);
    if (hit) { const buf = await hit.arrayBuffer(); onBytes(buf.byteLength); return buf; }
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`could not download the voice (${res.status})`);
  if (cache) cache.put(url, res.clone()).catch(() => {});
  if (!res.body) { const buf = await res.arrayBuffer(); onBytes(buf.byteLength); return buf; }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out.buffer;
}

let manifestPromise = null;
const getManifest = () => (manifestPromise ||= fetch(new URL('model.json', KOKORO_DIR)).then((r) => r.json()));

async function loadModel() {
  const manifest = await getManifest();
  const model = new Uint8Array(manifest.size);
  let offset = 0;
  let received = 0;
  let lastPost = 0;
  const report = (n) => {
    received += n;
    const now = Date.now();
    if (now - lastPost > 250) { lastPost = now; self.postMessage({ type: 'progress', loaded: Math.min(received, manifest.size), total: manifest.size }); }
  };
  self.postMessage({ type: 'progress', loaded: 0, total: manifest.size });
  for (const part of manifest.parts) {
    const buf = new Uint8Array(await cachedFetch(new URL(part, KOKORO_DIR).href, report));
    if (offset + buf.length > manifest.size) throw new Error('The voice files are damaged (too large). Reload the app.');
    model.set(buf, offset);
    offset += buf.length;
    self.postMessage({ type: 'progress', loaded: offset, total: manifest.size });
  }
  if (offset !== manifest.size) {
    await caches.delete(CACHE).catch(() => {});
    throw new Error('The voice files are incomplete. Check your connection and try again.');
  }
  return model;
}

async function load() {
  if (session) return;
  const voiceFile = (await getManifest()).voice || 'am_michael.bin';
  const [model, voiceBuf] = await Promise.all([loadModel(), cachedFetch(new URL(voiceFile, KOKORO_DIR).href)]);
  voice = new Float32Array(voiceBuf);
  session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
}

async function speak(text, rate) {
  const phonemes = await textToPhonemes(text, phonemize);
  const ids = tokenize(phonemes);
  if (ids.length <= 2) return new Float32Array(0);
  const off = styleOffset(ids.length);
  const [idName, styleName, speedName] = [
    session.inputNames.find((n) => /token|input_ids/.test(n)) || session.inputNames[0],
    session.inputNames.find((n) => /style/.test(n)) || 'style',
    session.inputNames.find((n) => /speed/.test(n)) || 'speed',
  ];
  const feeds = {
    [idName]: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    [styleName]: new ort.Tensor('float32', voice.slice(off, off + 256), [1, 256]),
    [speedName]: new ort.Tensor('float32', Float32Array.from([rate > 0 ? rate : 1]), [1]),
  };
  const out = await session.run(feeds);
  return Float32Array.from(out[session.outputNames[0]].data);
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const msg = e.data;
  queue = queue.then(async () => {
    try {
      if (msg.type === 'load') {
        await load();
        self.postMessage({ type: 'loaded', id: msg.id });
      } else if (msg.type === 'speak') {
        await load();
        const samples = await speak(msg.text, msg.rate);
        self.postMessage({ type: 'audio', id: msg.id, samples, sampleRate: KOKORO_SAMPLE_RATE }, [samples.buffer]);
      }
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id, message: String((err && err.message) || err) });
    }
  });
};
