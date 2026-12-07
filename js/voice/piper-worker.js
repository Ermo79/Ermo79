/* Piper voice engine — runs in a classic Web Worker so speech is generated off the main thread.
 *
 * Messages in:
 *   { type: 'load', id, model: ArrayBuffer, config: object, base: string }
 *   { type: 'speak', id, text: string }
 * Messages out:
 *   { type: 'loaded', id }
 *   { type: 'audio', id, samples: Float32Array, sampleRate }
 *   { type: 'error', id, message }
 *
 * Uses onnxruntime-web (MIT) and piper-phonemize (MIT, with espeak-ng data, GPL-3.0). See vendor/NOTICE.md.
 */
'use strict';

let base = '';
let session = null;
let config = null;
let phonemizerFiles = null; // { wasm: ArrayBuffer, data: ArrayBuffer }
let phonemizer = null; // reusable Emscripten module, when reuse works
let printTarget = null;

function post(msg, transfer) { self.postMessage(msg, transfer || []); }

async function fetchBuf(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
  return r.arrayBuffer();
}

/** The pronunciation data ships in parts (≤10 MB each); join them back into one file. */
async function fetchParts(dir) {
  const m = await (await fetch(dir + 'data.json')).json();
  const out = new Uint8Array(m.size);
  let o = 0;
  for (const p of m.parts) {
    const b = new Uint8Array(await fetchBuf(dir + p));
    out.set(b, o);
    o += b.length;
  }
  if (o !== m.size) throw new Error('Pronunciation data is incomplete');
  return out.buffer;
}

async function ensureLibraries() {
  if (self.ort && self.createPiperPhonemize && phonemizerFiles) return;
  importScripts(base + 'vendor/ort/ort.wasm.min.js', base + 'vendor/piper/piper_phonemize.js');
  self.ort.env.wasm.numThreads = 1; // no SharedArrayBuffer needed
  self.ort.env.wasm.wasmPaths = base + 'vendor/ort/';
  const [wasm, data] = await Promise.all([
    fetchBuf(base + 'vendor/piper/piper_phonemize.wasm'),
    fetchParts(base + 'vendor/piper/'),
  ]);
  phonemizerFiles = { wasm, data };
}

async function makePhonemizer() {
  const mod = await self.createPiperPhonemize({
    wasmBinary: phonemizerFiles.wasm.slice(0),
    getPreloadedPackage: () => phonemizerFiles.data.slice(0),
    locateFile: (url) => base + 'vendor/piper/' + url,
    noInitialRun: true,
    print: (line) => { if (printTarget) printTarget(line); },
    printErr: () => {},
  });
  return mod;
}

function runPhonemize(mod, text) {
  let out = null;
  printTarget = (line) => { out = line; };
  try {
    mod.callMain(['-l', config.espeak.voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data']);
  } catch (e) {
    // Emscripten signals a normal exit by throwing; only a missing result counts as failure.
    if (!out) throw e;
  } finally {
    printTarget = null;
  }
  if (!out) throw new Error('No phonemes produced');
  return JSON.parse(out).phoneme_ids;
}

async function phonemeIds(text) {
  if (!phonemizer) phonemizer = await makePhonemizer();
  try {
    return runPhonemize(phonemizer, text);
  } catch {
    // Some builds cannot run main twice: start a fresh copy (files are already in memory) and retry once.
    phonemizer = await makePhonemizer();
    return runPhonemize(phonemizer, text);
  }
}

async function load(msg) {
  base = msg.base || '';
  await ensureLibraries();
  config = msg.config;
  session = await self.ort.InferenceSession.create(new Uint8Array(msg.model), { executionProviders: ['wasm'] });
  phonemizer = null;
  await phonemeIds('Ready.'); // warm up so the first sentence starts quickly
}

async function speak(text, rate) {
  const ids = await phonemeIds(text);
  if (!ids.length) return new Float32Array(0);
  const inf = config.inference || {};
  const feeds = {
    input: new self.ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new self.ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new self.ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) / (rate > 0 ? rate : 1), inf.noise_w ?? 0.8]), [3]),
  };
  if (config.speaker_id_map && Object.keys(config.speaker_id_map).length) {
    feeds.sid = new self.ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  }
  const result = await session.run(feeds);
  const out = result.output || result[session.outputNames[0]];
  return Float32Array.from(out.data);
}

let queue = Promise.resolve();
self.onmessage = (e) => {
  const msg = e.data;
  queue = queue.then(async () => {
    try {
      if (msg.type === 'load') {
        await load(msg);
        post({ type: 'loaded', id: msg.id });
      } else if (msg.type === 'speak') {
        if (!session) throw new Error('No voice loaded');
        const samples = await speak(msg.text, msg.rate);
        post({ type: 'audio', id: msg.id, samples, sampleRate: config.audio.sample_rate }, [samples.buffer]);
      }
    } catch (err) {
      post({ type: 'error', id: msg.id, message: String((err && err.message) || err) });
    }
  });
};
