// "My voice" page: record a training set of the author's own voice, export it,
// and install the trained voice so Listen can use it.
// The page draws itself into #voiceStudio and keeps its state here, so app re-renders don't interrupt a recording.

import { html, $, toast, isEmbedded, downloadBlob, fmtDay } from './dom.js';
import { confirmDialog } from './forms.js';
import { pageHead } from './views.js';
import { versionsOf, designations } from '../core/model.js';
import { buildScript, clipFilename, metadataCsv, checkVoiceConfig, totalMinutes } from '../core/voice.js';
import { encodeWav, decodeWav, levels, trimSilence, resample, clipQuality, TRAINING_SAMPLE_RATE } from '../core/audio.js';
import { zipParts } from '../core/zip.js';
import { clips as clipStore, getVoiceInfo, installVoice, removeVoice, engine, builtinEngine, BUILTIN_VOICE, lightEngine, LIGHT_VOICE } from '../voice/engine.js';
import { encodeWav as wavOf } from '../core/audio.js';
import { refreshVoice } from './reader.js';

const GOAL_MIN = 30;
const GREAT_MIN = 60;
const pref = {
  get(k) { try { return localStorage.getItem(`pcp.voice.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`pcp.voice.${k}`, v); } catch { /* convenience only */ } },
};

const V = {
  el: null, loaded: false, script: [], recorded: new Map(), idx: 0,
  consent: pref.get('consent') === 'yes',
  stream: null, ctx: null, node: null, analyser: null, chunks: [], recording: false, startedAt: 0,
  lastNotes: [], meterRaf: 0, info: undefined, playing: null, busy: '',
  check: null, // built-in voice check: { running, steps: [{ label, ok, detail }] }
};

export function voiceView() {
  return html`${pageHead('My voice', { sub: 'Record your voice, train it, and let Listen read your manuscripts in it.' })}
  <div id="voiceStudio"><p class="muted">Loading…</p></div>`;
}

/** Called after each render while the page is showing. */
export async function mount(el, state) {
  V.el = el;
  el.onclick = onClick;
  el.onchange = onChange;
  if (!V.loaded) {
    V.loaded = true;
    const texts = [];
    for (const pid of Object.keys(state.pieces)) {
      const d = designations(state, pid);
      const vid = d.canonical || d.latestSubmitted;
      const v = vid && state.versions[vid];
      if (v && v.manuscript.text) texts.push(v.manuscript.text);
      else versionsOf(state, pid).forEach((x) => x.manuscript.text && texts.push(x.manuscript.text));
    }
    V.script = buildScript(texts);
    try {
      for (const c of await clipStore.all()) V.recorded.set(c.key, c);
    } catch { /* storage unavailable */ }
    V.idx = firstUnrecorded(0);
    V.info = await getVoiceInfo();
  }
  draw();
}

/** Called when leaving the page: release the microphone. */
export function unmount() {
  if (V.recording) stopRecording(true);
  releaseMic();
  V.el = null;
}

function firstUnrecorded(from) {
  for (let i = from; i < V.script.length; i++) if (!V.recorded.has(V.script[i].key)) return i;
  for (let i = 0; i < from; i++) if (!V.recorded.has(V.script[i].key)) return i;
  return Math.min(from, V.script.length - 1);
}

function scriptClips() {
  return V.script.filter((l) => V.recorded.has(l.key)).map((l) => V.recorded.get(l.key));
}

// ───────────── drawing ─────────────

function draw() {
  if (!V.el) return;
  V.el.innerHTML = String(html`${checkCard()}${voiceCard()}${V.consent ? studioCard() : consentCard()}${trainCard()}`);
}

// ───────────── built-in voice check ─────────────

function checkCard() {
  const c = V.check;
  return html`<section class="card" id="vsCheck"><div class="card-head"><h2>Built-in voices: ${BUILTIN_VOICE.name} and ${LIGHT_VOICE.name}</h2></div>
    <p>${BUILTIN_VOICE.name} sounds the most natural; ${LIGHT_VOICE.name} is lighter and suits slower devices. If Listen doesn't read on this device, run this check. It tries each step for both voices and shows where it stops.</p>
    <div class="actions wrap"><button type="button" class="btn ${c ? '' : 'primary'}" data-vs="check" ${c && c.running ? 'disabled' : ''}>${c && c.running ? 'Checking…' : '▶ Check the voice on this device'}</button>
      ${c && !c.running ? html`<button type="button" class="btn ghost" data-vs="copyCheck">Copy results</button>` : ''}</div>
    ${c ? html`<ol class="check-steps">${c.steps.map((st) => html`<li class="${st.ok === true ? 'ok' : st.ok === false ? 'bad' : 'wait'}"><span aria-hidden="true">${st.ok === true ? '✓' : st.ok === false ? '✗' : '…'}</span> <strong>${st.label}</strong>${st.detail ? html` — ${st.detail}` : ''}</li>`)}</ol>` : ''}
  </section>`;
}

const SIMD_TEST = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);

async function runCheck() {
  const steps = [];
  V.check = { running: true, steps };
  const step = (label) => { const st = { label, ok: null, detail: '' }; steps.push(st); draw(); return st; };
  const done = (st, ok, detail) => { st.ok = ok; st.detail = detail; draw(); return ok; };
  try {
    const env = step('This browser');
    const simd = typeof WebAssembly !== 'undefined' && WebAssembly.validate(SIMD_TEST);
    const info = [
      navigator.userAgent.match(/(CrOS|iPhone|iPad|Android|Windows|Mac OS X|Linux)[^;)]*/)?.[0] || 'unknown system',
      `${navigator.hardwareConcurrency || '?'} cores`,
      navigator.deviceMemory ? `${navigator.deviceMemory} GB memory` : '',
      isEmbedded ? 'inside a preview' : 'own address',
      typeof WebAssembly === 'undefined' ? 'no WebAssembly' : simd ? 'WebAssembly SIMD ✓' : 'no WebAssembly SIMD',
      'caches' in self ? 'storage ✓' : 'no Cache Storage',
    ].filter(Boolean).join(' · ');
    if (!done(env, typeof WebAssembly !== 'undefined' && simd && typeof Worker !== 'undefined', info)) throw new Error('This browser is missing a feature the voice needs (WebAssembly SIMD). Update the browser and try again.');

    await checkVoice(builtinEngine, BUILTIN_VOICE.name, step, done);
  } catch (err) {
    failOpen(steps, err);
  }
  builtinEngine.reset(); // free its memory before trying the second voice
  try {
    await checkVoice(lightEngine, LIGHT_VOICE.name, step, done);
  } catch (err) {
    failOpen(steps, err);
  } finally {
    V.check.running = false;
    draw();
  }
}

function failOpen(steps, err) {
  const open = steps.find((st) => st.ok === null);
  if (open) { open.ok = false; open.detail = err.message || String(err); }
  else steps.push({ label: 'Stopped', ok: false, detail: err.message || String(err) });
  draw();
}

/** Load one voice, make a sentence, play it — each as a visible step. */
async function checkVoice(eng, name, step, done) {
  const load = step(`${name}: loading`);
  const t0 = performance.now();
  const off = eng.onProgress((m) => { if (m && m !== 'ready' && m.total) { load.detail = `${Math.floor((100 * m.loaded) / m.total)}%`; draw(); } });
  try {
    await eng.load();
  } finally { off(); }
  done(load, true, `ready in ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  const gen = step(`${name}: making a test sentence`);
  const t1 = performance.now();
  const clip = await eng.synth(`Hello. This is ${name}, checking that I can read your manuscripts aloud.`);
  const took = (performance.now() - t1) / 1000;
  const secs = clip.samples.length / clip.sampleRate;
  let peak = 0;
  for (const x of clip.samples) peak = Math.max(peak, Math.abs(x));
  if (!done(gen, secs > 1 && peak > 0.01, `${secs.toFixed(1)} s of speech made in ${took.toFixed(1)} s${took > secs * 1.5 ? ' (this device is slow for this voice: expect pauses between sentences)' : ''}`)) throw new Error('The sentence came out silent.');

  const play = step(`${name}: playing it`);
  const audio = new Audio(URL.createObjectURL(new Blob([wavOf(clip.samples, clip.sampleRate)], { type: 'audio/wav' })));
  await audio.play();
  await new Promise((resolve, reject) => {
    audio.onended = resolve;
    audio.onerror = () => reject(new Error('the device could not play the sound'));
    setTimeout(() => (audio.currentTime > 0 ? resolve() : reject(new Error('the sound never started'))), secs * 1000 + 5000);
  });
  done(play, true, `finished — did you hear ${name}?`);
}

function checkText() {
  return [`Built-in voice check, ${new Date().toISOString()}`, ...V.check.steps.map((st) => `${st.ok === true ? 'OK ' : st.ok === false ? 'FAIL' : '...'} ${st.label}: ${st.detail}`), `Browser: ${navigator.userAgent}`].join('\n');
}

function voiceCard() {
  const v = V.info;
  return html`<section class="card" id="vsVoice"><div class="card-head"><h2>Your installed voice</h2></div>
    ${v ? html`<p>🎙 <strong>${v.name}</strong> is installed on this device (${(v.size / 1048576).toFixed(1)} MB, ${v.language}, added ${fmtDay(v.installedAt)}). Listen uses it unless you pick another voice in the player.</p>
        <div class="actions wrap">
          <button type="button" class="btn primary" data-vs="test" ${V.busy ? 'disabled' : ''}>${V.busy === 'test' ? 'Preparing…' : '▶ Hear a sample'}</button>
          <button type="button" class="btn" data-vs="pickVoice">Replace voice files</button>
          <button type="button" class="btn ghost danger-text" data-vs="removeVoice">Remove</button>
        </div>`
      : html`<p>No personal voice is installed yet. Once you've trained your voice (steps below), add its two files here: the <code>.onnx</code> model and its <code>.onnx.json</code> settings file.</p>
        <div class="actions"><button type="button" class="btn ${V.recorded.size ? '' : 'primary'}" data-vs="pickVoice" ${V.busy ? 'disabled' : ''}>${V.busy === 'install' ? 'Installing…' : 'Add voice files'}</button></div>`}
    <input type="file" id="vsVoiceFiles" accept=".onnx,.json,application/json,application/octet-stream" multiple hidden>
    <p class="muted small">The voice works offline on this device. Add the same files on each device where you want it — they are not part of registry backups.</p>
  </section>`;
}

function consentCard() {
  return html`<section class="card"><div class="card-head"><h2>Record your voice</h2></div>
    <p>You'll read short sentences aloud — some from your own manuscripts, some written to cover every sound in English. About <strong>${GOAL_MIN}–${GREAT_MIN} minutes</strong> of recordings (roughly 400–800 sentences) makes a good voice. You can stop and come back any time; every clip is saved on this device as you go.</p>
    <label class="check"><input type="checkbox" id="vsConsent"> This is my own voice, and I'm recording it to create a voice for my own use.</label>
    <div class="actions"><button type="button" class="btn primary" data-vs="begin">Start recording</button></div>
  </section>`;
}

function studioCard() {
  const done = scriptClips();
  const minutes = totalMinutes(done.map((c) => c.duration));
  const pct = Math.min(100, (minutes / GOAL_MIN) * 100);
  const line = V.script[V.idx];
  const clip = line && V.recorded.get(line.key);
  const blocked = isEmbedded || !navigator.mediaDevices?.getUserMedia;
  return html`<section class="card studio"><div class="card-head"><h2>Recording studio</h2>
      <span class="muted small">${done.length} of ${V.script.length} sentences</span></div>
    <div class="vs-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${GOAL_MIN}" aria-valuenow="${minutes.toFixed(1)}" aria-label="Minutes recorded">
      <span style="width:${pct}%"></span></div>
    <p class="small">${minutes.toFixed(1)} minutes recorded · ${minutes >= GREAT_MIN ? 'Excellent — plenty for a great voice.' : minutes >= GOAL_MIN ? `Enough to train. More (up to ${GREAT_MIN} min) makes it sound even more like you.` : `Aim for at least ${GOAL_MIN} minutes.`}</p>
    ${blocked ? html`<div class="banner warn">${isEmbedded ? 'The microphone is blocked inside this preview. Open the app at its own web address to record.' : 'This browser cannot record audio. Try Safari, Chrome or Edge.'}</div>` : ''}
    ${line ? html`
      <div class="vs-line ${V.recording ? 'rec' : ''}">
        <div class="vs-count muted small">Sentence ${V.idx + 1}${clip ? ' · recorded ✓' : ''}</div>
        <p class="vs-text">${line.text}</p>
        <div class="vs-meter" aria-hidden="true"><span id="vsMeter"></span></div>
      </div>
      <div class="vs-controls">
        <button type="button" class="btn icon-only" data-vs="prev" aria-label="Previous sentence" ${V.recording || V.idx === 0 ? 'disabled' : ''}>⏮</button>
        ${V.recording
          ? html`<button type="button" class="vs-rec stop" data-vs="stop" aria-label="Stop recording">■</button>`
          : html`<button type="button" class="vs-rec" data-vs="record" aria-label="${clip ? 'Record again' : 'Record'}" ${blocked ? 'disabled' : ''}>●</button>`}
        <button type="button" class="btn icon-only" data-vs="next" aria-label="Next sentence" ${V.recording || V.idx >= V.script.length - 1 ? 'disabled' : ''}>⏭</button>
      </div>
      <div class="actions center wrap">
        ${clip && !V.recording ? html`<button type="button" class="btn small" data-vs="play">${V.playing ? '■ Stop' : '▶ Play back'}</button>
          <button type="button" class="btn small ghost" data-vs="deleteClip">Delete this take</button>` : ''}
        ${!V.recording ? html`<button type="button" class="btn small ghost" data-vs="skip">Skip sentence</button>` : ''}
      </div>
      ${V.lastNotes.length ? html`<ul class="vs-notes">${V.lastNotes.map((n) => html`<li>${n}</li>`)}</ul>` : ''}
      <p class="muted small center">${V.recording ? 'Read the sentence, then tap ■. The next sentence appears automatically.' : 'Tap ● and read the sentence in your natural reading voice. Keyboard: Space to record/stop, ← → to move.'}</p>`
      : html`<p class="muted">No sentences to record.</p>`}
    <details class="vs-tips"><summary>Tips for a good recording</summary>
      <ul>
        <li>Use a quiet room with soft furnishings; avoid echoey kitchens and bathrooms.</li>
        <li>Keep the same distance from the microphone every session (a headset or a phone held at a steady distance works well).</li>
        <li>Read the way you want your manuscripts read: natural pace, natural expression.</li>
        <li>If you stumble, just tap ● again to redo the sentence.</li>
        <li>Several shorter sessions beat one long one — your voice stays fresh.</li>
      </ul>
    </details>
    <div class="actions wrap">
      <button type="button" class="btn ${minutes >= GOAL_MIN ? 'primary' : ''}" data-vs="export" ${done.length && !V.busy ? '' : 'disabled'}>${V.busy === 'export' ? 'Packaging…' : `⤓ Download training set (${done.length} clips)`}</button>
      ${done.length ? html`<button type="button" class="btn ghost danger-text" data-vs="clearAll">Delete all recordings</button>` : ''}
    </div>
  </section>`;
}

function trainCard() {
  return html`<section class="card"><div class="card-head"><h2>Train your voice</h2></div>
    <ol class="steps">
      <li>Record at least ${GOAL_MIN} minutes above, then tap <strong>Download training set</strong>. You get <code>my-voice-dataset.zip</code>.</li>
      <li>Open the training notebook <code>training/train_my_voice.ipynb</code> from this app's code in <strong>Google Colab</strong> (free). Choose <em>Runtime → Change runtime type → GPU</em>.</li>
      <li>Run the cells in order. When asked, upload <code>my-voice-dataset.zip</code>. Training takes a few hours; the notebook saves progress to your Google Drive so it can resume.</li>
      <li>The last cell downloads two files: <code>my-voice.onnx</code> and <code>my-voice.onnx.json</code>.</li>
      <li>Come back here and tap <strong>Add voice files</strong>, choosing both files. Done — Listen now reads in your voice.</li>
    </ol>
    <p class="muted small">Your recordings and voice stay yours: nothing is uploaded except when you upload the training set to your own Colab session. The full guide is in <code>training/README.md</code>.</p>
  </section>`;
}

// ───────────── events ─────────────

function onChange(e) {
  if (e.target.id === 'vsVoiceFiles') installFromFiles(e.target.files);
}

async function onClick(e) {
  const b = e.target.closest('[data-vs]');
  if (!b || b.disabled) return;
  const a = b.dataset.vs;
  if (a === 'begin') {
    if (!$('#vsConsent', V.el)?.checked) { toast('Please confirm this is your own voice first.', 'info'); return; }
    V.consent = true;
    pref.set('consent', 'yes');
    draw();
  } else if (a === 'record') startRecording();
  else if (a === 'stop') stopRecording();
  else if (a === 'prev') move(V.idx - 1);
  else if (a === 'next') move(V.idx + 1);
  else if (a === 'skip') move(V.idx + 1);
  else if (a === 'play') togglePlay();
  else if (a === 'deleteClip') {
    const line = V.script[V.idx];
    await clipStore.remove(line.key);
    V.recorded.delete(line.key);
    V.lastNotes = [];
    draw();
  } else if (a === 'clearAll') {
    const ok = await confirmDialog({ title: 'Delete all recordings?', message: `This deletes all ${V.recorded.size} recorded clips from this device. Download the training set first if you want to keep them.`, confirmLabel: 'Delete all', danger: true });
    if (!ok) return;
    await clipStore.clear();
    V.recorded.clear();
    V.idx = 0;
    V.lastNotes = [];
    draw();
  } else if (a === 'export') exportDataset();
  else if (a === 'pickVoice') $('#vsVoiceFiles', V.el)?.click();
  else if (a === 'removeVoice') {
    const ok = await confirmDialog({ title: 'Remove your voice?', message: 'The voice files are removed from this device. Your recordings are kept.', confirmLabel: 'Remove', danger: true });
    if (!ok) return;
    await removeVoice();
    V.info = null;
    await refreshVoice();
    draw();
    toast('Voice removed');
  } else if (a === 'test') testVoice();
  else if (a === 'check') runCheck();
  else if (a === 'copyCheck') {
    try { await navigator.clipboard.writeText(checkText()); toast('Results copied — paste them into a message.'); }
    catch { toast('Copy isn’t available here. Take a screenshot of the results instead.', 'info'); }
  }
}

/** Space toggles recording; arrow keys move — only while the studio is showing and no field has focus. */
document.addEventListener('keydown', (e) => {
  if (!V.el || !document.body.contains(V.el) || !V.consent) return;
  if (e.target.closest('input, textarea, select, button, dialog') || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ') { e.preventDefault(); if (V.recording) stopRecording(); else startRecording(); }
  else if (e.key === 'ArrowRight' && !V.recording) move(V.idx + 1);
  else if (e.key === 'ArrowLeft' && !V.recording) move(V.idx - 1);
});

function move(i) {
  stopPlayback();
  V.idx = Math.max(0, Math.min(V.script.length - 1, i));
  V.lastNotes = [];
  draw();
}

// ───────────── recording ─────────────

async function ensureMic() {
  if (V.stream && V.stream.active) return;
  V.stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const AC = window.AudioContext || window.webkitAudioContext;
  V.ctx = new AC();
  const src = V.ctx.createMediaStreamSource(V.stream);
  V.analyser = V.ctx.createAnalyser();
  V.analyser.fftSize = 1024;
  V.node = V.ctx.createScriptProcessor(4096, 1, 1);
  V.node.onaudioprocess = (ev) => {
    if (V.recording) V.chunks.push(new Float32Array(ev.inputBuffer.getChannelData(0)));
  };
  const mute = V.ctx.createGain();
  mute.gain.value = 0; // keep the processor running without playing the mic back
  src.connect(V.analyser);
  src.connect(V.node);
  V.node.connect(mute);
  mute.connect(V.ctx.destination);
}

function releaseMic() {
  cancelAnimationFrame(V.meterRaf);
  if (V.stream) V.stream.getTracks().forEach((t) => t.stop());
  if (V.ctx) V.ctx.close().catch(() => {});
  V.stream = V.ctx = V.node = V.analyser = null;
}

async function startRecording() {
  if (V.recording || isEmbedded) return;
  stopPlayback();
  try {
    await ensureMic();
    if (V.ctx.state === 'suspended') await V.ctx.resume();
  } catch (err) {
    releaseMic();
    toast(err && err.name === 'NotAllowedError' ? 'Microphone access was refused. Allow it in your browser settings, then try again.' : `The microphone could not start: ${err.message || err}`, 'error');
    return;
  }
  V.chunks = [];
  V.recording = true;
  V.startedAt = performance.now();
  V.lastNotes = [];
  draw();
  meter();
}

function meter() {
  cancelAnimationFrame(V.meterRaf);
  const data = new Float32Array(V.analyser ? V.analyser.fftSize : 0);
  const tick = () => {
    if (!V.recording || !V.analyser) return;
    V.analyser.getFloatTimeDomainData(data);
    let peak = 0;
    for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
    const bar = $('#vsMeter');
    if (bar) {
      bar.style.width = `${Math.min(100, Math.sqrt(peak) * 100)}%`;
      bar.classList.toggle('hot', peak > 0.95);
    }
    V.meterRaf = requestAnimationFrame(tick);
  };
  tick();
}

async function toTrainingRate(samples, rate) {
  if (rate === TRAINING_SAMPLE_RATE) return samples;
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (OAC) {
    try {
      const len = Math.ceil((samples.length * TRAINING_SAMPLE_RATE) / rate);
      const off = new OAC(1, len, TRAINING_SAMPLE_RATE);
      const buf = off.createBuffer(1, samples.length, rate);
      buf.getChannelData(0).set(samples);
      const src = off.createBufferSource();
      src.buffer = buf;
      src.connect(off.destination);
      src.start();
      const out = await off.startRendering();
      return out.getChannelData(0).slice();
    } catch { /* fall through */ }
  }
  return resample(samples, rate, TRAINING_SAMPLE_RATE);
}

async function stopRecording(discard = false) {
  if (!V.recording) return;
  // Capture a little more so the final word isn't cut off.
  await new Promise((r) => setTimeout(r, discard ? 0 : 250));
  V.recording = false;
  cancelAnimationFrame(V.meterRaf);
  const rate = V.ctx ? V.ctx.sampleRate : 48000;
  const parts = V.chunks;
  V.chunks = [];
  if (discard) return;
  const total = parts.reduce((s, p) => s + p.length, 0);
  const raw = new Float32Array(total);
  let o = 0;
  for (const p of parts) { raw.set(p, o); o += p.length; }
  const pcm = trimSilence(await toTrainingRate(raw, rate), TRAINING_SAMPLE_RATE);
  const duration = pcm.length / TRAINING_SAMPLE_RATE;
  const lv = levels(pcm);
  const notes = clipQuality({ duration, ...lv });
  const line = V.script[V.idx];
  if (!pcm.length) {
    V.lastNotes = ['Nothing was heard. Check that the right microphone is selected and try again.'];
    draw();
    return;
  }
  const clip = { key: line.key, text: line.text, wav: encodeWav(pcm), duration, peak: lv.peak, rms: lv.rms, at: new Date().toISOString() };
  try {
    await clipStore.put(clip);
  } catch (err) {
    V.lastNotes = [`This take could not be saved on the device: ${err.message || err}`];
    draw();
    return;
  }
  V.recorded.set(line.key, clip);
  if (notes.length) {
    V.lastNotes = [...notes, 'Tap ● to record this sentence again, or ⏭ to keep it and continue.'];
  } else {
    V.lastNotes = [];
    V.idx = firstUnrecorded(V.idx + 1);
  }
  draw();
}

// ───────────── playback ─────────────

let playCtx = null;
function audioOut() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!playCtx) playCtx = new AC();
  if (playCtx.state === 'suspended') playCtx.resume();
  return playCtx;
}

function playSamples(samples, sampleRate, onEnd) {
  const ctx = audioOut();
  const buf = ctx.createBuffer(1, samples.length, sampleRate);
  buf.getChannelData(0).set(samples);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.onended = onEnd;
  src.start();
  return src;
}

function stopPlayback() {
  if (V.playing) { try { V.playing.onended = null; V.playing.stop(); } catch { /* done */ } V.playing = null; }
}

function togglePlay() {
  if (V.playing) { stopPlayback(); draw(); return; }
  const clip = V.recorded.get(V.script[V.idx].key);
  if (!clip) return;
  const { samples, sampleRate } = decodeWav(clip.wav);
  V.playing = playSamples(samples, sampleRate, () => { V.playing = null; draw(); });
  draw();
}

async function testVoice() {
  audioOut();
  V.busy = 'test';
  draw();
  try {
    const { samples, sampleRate } = await engine.synth('Hello. This is my voice, reading my own words. How does it sound?');
    playSamples(samples, sampleRate, () => {});
  } catch (err) {
    toast(`The voice could not play: ${err.message}`, 'error');
  } finally {
    V.busy = '';
    draw();
  }
}

// ───────────── export & install ─────────────

async function exportDataset() {
  const done = scriptClips();
  if (!done.length) return;
  if (isEmbedded) { toast('Downloads are blocked in this preview. Open the app at its own web address.', 'info'); return; }
  V.busy = 'export';
  draw();
  try {
    await new Promise((r) => setTimeout(r, 30));
    const entries = done.map((c, i) => ({ file: clipFilename(i + 1), text: c.text, wav: c.wav }));
    const files = [
      { name: 'my-voice-dataset/metadata.csv', data: metadataCsv(entries) },
      { name: 'my-voice-dataset/README.txt', data: `Voice training set recorded in the PCP app on ${new Date().toISOString().slice(0, 10)}.\n${entries.length} clips, ${totalMinutes(done.map((c) => c.duration)).toFixed(1)} minutes, 22050 Hz mono 16-bit WAV.\nmetadata.csv: one line per clip, "file.wav|text".\nTrain it with training/train_my_voice.ipynb.\n` },
      ...entries.map((e) => ({ name: `my-voice-dataset/wavs/${e.file}`, data: e.wav })),
    ];
    const blob = new Blob(zipParts(files), { type: 'application/zip' });
    downloadBlob('my-voice-dataset.zip', blob);
    toast(`Training set downloaded (${(blob.size / 1048576).toFixed(0)} MB)`);
  } catch (err) {
    toast(`Could not build the training set: ${err.message || err}`, 'error');
  } finally {
    V.busy = '';
    draw();
  }
}

async function installFromFiles(fileList) {
  const files = [...(fileList || [])];
  const modelFile = files.find((f) => /\.onnx$/i.test(f.name));
  const configFile = files.find((f) => /\.json$/i.test(f.name));
  if (!modelFile || !configFile) {
    toast('Choose both files together: the .onnx model and the .onnx.json settings file.', 'error');
    return;
  }
  let config;
  try { config = JSON.parse(await configFile.text()); } catch { toast('The .onnx.json file could not be read as JSON.', 'error'); return; }
  const problems = checkVoiceConfig(config);
  if (problems.length) { toast(problems.join(' '), 'error'); return; }
  V.busy = 'install';
  draw();
  try {
    const model = await modelFile.arrayBuffer();
    const name = (config.dataset && config.dataset !== 'placeholder-test-voice' ? config.dataset : modelFile.name.replace(/\.onnx$/i, '')).slice(0, 60);
    V.info = await installVoice({ name, model, config });
    await engine.load(); // proves the model actually runs before we celebrate
    await refreshVoice();
    toast('Your voice is installed. Tap Listen on any manuscript.');
  } catch (err) {
    await removeVoice().catch(() => {});
    V.info = null;
    await refreshVoice();
    toast(`That voice could not be loaded: ${err.message || err}`, 'error');
  } finally {
    V.busy = '';
    draw();
  }
}
