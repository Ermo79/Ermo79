// Kokoro-82M voice engine (Michael and the other English voices), in a module Web Worker.
// Adapted from the PCP app's built-in voice engine.
//
// In:  { type: 'load', voice } | { type: 'speak', id, text, rate, voice }
// Out: { type: 'progress', loaded, total } | { type: 'loaded' }
//      | { type: 'audio', id, samples, sampleRate } | { type: 'error', id, message }

import * as ort from '../vendor/ort/ort.wasm.min.mjs';
import { phonemize } from '../vendor/kokoro/phonemizer.js';
import { textToPhonemes, tokenize, styleOffset, KOKORO_SAMPLE_RATE } from './kokoro.js';

const DIR = new URL('../vendor/kokoro/', import.meta.url);
const CACHE = 'read-aloud-michael-v1';
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
ort.env.wasm.wasmPaths = new URL('../vendor/ort/', import.meta.url).href;

let session = null;
const voices = new Map(); // voice id → Float32Array style table, loaded on first use

async function openCache() {
  try {
    return await Promise.race([caches.open(CACHE), new Promise((r) => setTimeout(() => r(null), 3000))]);
  } catch { return null; }
}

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
const getManifest = () => (manifestPromise ||= fetch(new URL('model.json', DIR)).then((r) => r.json()));

async function loadModel() {
  const manifest = await getManifest();
  const model = new Uint8Array(manifest.size);
  let offset = 0, received = 0, lastPost = 0;
  const report = (n) => {
    received += n;
    const now = Date.now();
    if (now - lastPost > 250) { lastPost = now; self.postMessage({ type: 'progress', loaded: Math.min(received, manifest.size), total: manifest.size }); }
  };
  self.postMessage({ type: 'progress', loaded: 0, total: manifest.size });
  for (const part of manifest.parts) {
    const buf = new Uint8Array(await cachedFetch(new URL(part, DIR).href, report));
    if (offset + buf.length > manifest.size) throw new Error('The voice files are damaged. Reload the page.');
    model.set(buf, offset);
    offset += buf.length;
  }
  if (offset !== manifest.size) {
    await caches.delete(CACHE).catch(() => {});
    throw new Error('The voice download was incomplete. Check your connection and try again.');
  }
  return model;
}

async function getVoice(id) {
  if (!/^[ab][fm]_[a-z]+$/.test(id)) throw new Error('Unknown voice: ' + id);
  if (!voices.has(id)) {
    const dir = new URL((await getManifest()).voices, DIR);
    voices.set(id, new Float32Array(await cachedFetch(new URL(id + '.bin.wasm', dir).href)));
  }
  return voices.get(id);
}

async function load(voiceId) {
  if (!session) {
    const model = await loadModel();
    session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  }
  await getVoice(voiceId);
}

async function speak(text, rate, voiceId) {
  const voice = await getVoice(voiceId);
  const ids = tokenize(await textToPhonemes(text, phonemize, voiceId[0] === 'b'));
  if (ids.length <= 2) return new Float32Array(0);
  const off = styleOffset(ids.length);
  const idName = session.inputNames.find((n) => /token|input_ids/.test(n)) || session.inputNames[0];
  const styleName = session.inputNames.find((n) => /style/.test(n)) || 'style';
  const speedName = session.inputNames.find((n) => /speed/.test(n)) || 'speed';
  const out = await session.run({
    [idName]: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    [styleName]: new ort.Tensor('float32', voice.slice(off, off + 256), [1, 256]),
    [speedName]: new ort.Tensor('float32', Float32Array.from([rate > 0 ? rate : 1]), [1]),
  });
  return Float32Array.from(out[session.outputNames[0]].data);
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const msg = e.data;
  queue = queue.then(async () => {
    try {
      if (msg.type === 'load') {
        await load(msg.voice);
        self.postMessage({ type: 'loaded' });
      } else if (msg.type === 'speak') {
        await load(msg.voice);
        const samples = await speak(msg.text, msg.rate, msg.voice);
        self.postMessage({ type: 'audio', id: msg.id, samples, sampleRate: KOKORO_SAMPLE_RATE }, [samples.buffer]);
      }
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id, message: String((err && err.message) || err) });
    }
  });
};
