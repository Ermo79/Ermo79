// Read-aloud player. Three kinds of voice:
//  - the built-in voice, Michael (Kokoro), generated in the app — the default, same on every device;
//  - the author's own trained voice ("My voice"), generated in the app by the Piper engine;
//  - the voices installed on this device (Web Speech API).
// The bar lives outside <main>, so it survives re-renders of the page.

import { html, $, $$, toast } from './dom.js';
import { paragraphsForReading, chunkForSpeech, rankVoices } from '../core/speech.js';
import { displayVersion } from '../core/ids.js';
import { engine, hasVoiceSync, getVoiceInfo, builtinEngine, builtinSupported, BUILTIN_VOICE } from '../voice/engine.js';

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const synth = ttsSupported ? window.speechSynthesis : null;
const MINE = 'mine';
const BUILTIN = BUILTIN_VOICE.id;

/** True when something can read aloud: the built-in voice, the personal voice or a device voice. */
export function canRead() { return builtinSupported || ttsSupported || hasVoiceSync(); }

const pref = {
  get(k) { try { return localStorage.getItem(`pcp.reader.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`pcp.reader.${k}`, v); } catch { /* conveniences only */ } },
};

const R = {
  versionId: null, title: '', paras: [], idx: 0, chunks: [], chunkIdx: 0,
  playing: false, token: 0, open: false,
  rate: Number(pref.get('rate')) || 1, voiceURI: pref.get('voice2') || '',
  preparing: false, audio: null, source: null, cache: new Map(),
};

let myVoice = null;
getVoiceInfo().then((v) => { myVoice = v; if (R.open) drawBar(); });
/** Called after a voice is installed or removed. */
export function refreshVoice() { return getVoiceInfo().then((v) => { myVoice = v; R.cache.clear(); if (R.open) drawBar(); }); }

/**
 * Which kind of voice reads: 'mine', 'builtin' or 'device'.
 * An explicit choice wins when still available; otherwise My voice if installed, then Michael, then the device.
 */
function voiceKind() {
  if (R.voiceURI === MINE && myVoice) return 'mine';
  if (R.voiceURI === BUILTIN && builtinSupported) return 'builtin';
  if (R.voiceURI && R.voiceURI !== MINE && R.voiceURI !== BUILTIN && ttsSupported && voices().some((x) => x.voice.voiceURI === R.voiceURI)) return 'device';
  if (myVoice) return 'mine';
  if (builtinSupported) return 'builtin';
  return 'device';
}
const usesEngine = () => voiceKind() !== 'device';
const activeEngine = () => (voiceKind() === 'mine' ? engine : builtinEngine);

builtinEngine.onProgress(() => { if (R.open && R.preparing) drawBar(); });

const lang = () => (typeof navigator !== 'undefined' && navigator.language) || 'en-US';
function voices() { return synth ? rankVoices(synth.getVoices(), lang()) : []; }
function currentVoice() {
  const list = voices();
  return (list.find((x) => x.voice.voiceURI === R.voiceURI) || list[0] || {}).voice || null;
}

if (synth) synth.addEventListener?.('voiceschanged', () => { if (R.open) drawBar(); });

export function readerVersionId() { return R.open ? R.versionId : null; }

export function start(version, title, fromPara = 0) {
  if (!canRead()) { toast('Read-aloud is not supported in this browser.', 'error'); return; }
  unlockAudio();
  if (!version.manuscript.text) { toast('This version has no stored text to read.', 'info'); return; }
  stopSpeaking();
  R.versionId = version.id;
  R.title = `${title} — ${displayVersion(version.major, version.minor)}`;
  R.paras = paragraphsForReading(version.manuscript.text);
  R.idx = Math.max(0, Math.min(fromPara, R.paras.length - 1));
  R.chunks = chunkForSpeech(R.paras[R.idx] || '');
  R.chunkIdx = 0;
  R.cache.clear();
  R.open = true;
  document.body.classList.add('reading');
  play();
}

function stopSpeaking() {
  R.token++;
  R.playing = false;
  R.preparing = false;
  if (synth) synth.cancel();
  if (R.source) { try { R.source.onended = null; R.source.stop(); } catch { /* already stopped */ } R.source = null; }
}

/** Audio output for the personal voice. Must be created or resumed inside a tap. */
function unlockAudio() {
  if (!usesEngine()) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  if (!R.audio) R.audio = new AC();
  if (R.audio.state === 'suspended') R.audio.resume();
}

function play() {
  if (!R.paras.length) return;
  R.playing = true;
  speakCurrent();
  drawBar();
}

export function pause() { stopSpeaking(); drawBar(); }

export function close() {
  stopSpeaking();
  R.open = false;
  R.versionId = null;
  document.body.classList.remove('reading');
  $('#readerBar')?.remove();
  sync();
}

function goTo(i) {
  R.idx = Math.max(0, Math.min(i, R.paras.length - 1));
  R.chunks = chunkForSpeech(R.paras[R.idx]);
  R.chunkIdx = 0;
  if (R.playing) { stopSpeaking(); R.playing = true; speakCurrent(); }
  drawBar();
}

function speakCurrent() {
  if (usesEngine()) { speakEngine(); return; }
  const token = ++R.token;
  synth.cancel();
  const text = R.chunks[R.chunkIdx];
  if (text === undefined) return advance(token);
  const u = new SpeechSynthesisUtterance(text);
  const v = currentVoice();
  if (v) { u.voice = v; u.lang = v.lang; }
  u.rate = R.rate;
  u.onend = () => { if (token === R.token) advance(token); };
  u.onerror = (e) => {
    if (token !== R.token || e.error === 'interrupted' || e.error === 'canceled') return;
    R.playing = false;
    drawBar();
    toast(e.error === 'not-allowed' ? 'Tap play to start reading.' : 'This voice could not read the text. Try another voice.', 'error');
  };
  sync();
  synth.speak(u);
}

// ---- personal voice ----
function clipFor(idx, chunkIdx) {
  const text = chunkForSpeech(R.paras[idx] || '')[chunkIdx];
  if (text === undefined) return null;
  const kind = voiceKind();
  const key = `${kind}:${idx}:${chunkIdx}:${R.rate}`;
  if (!R.cache.has(key)) {
    const p = activeEngine().synth(text, R.rate);
    p.catch(() => R.cache.delete(key));
    R.cache.set(key, p);
    if (R.cache.size > 12) R.cache.delete(R.cache.keys().next().value);
  }
  return R.cache.get(key);
}

function nextPosition(idx, chunkIdx) {
  if (chunkIdx + 1 < chunkForSpeech(R.paras[idx] || '').length) return [idx, chunkIdx + 1];
  if (idx + 1 < R.paras.length) return [idx + 1, 0];
  return null;
}

async function speakEngine() {
  const token = ++R.token;
  if (synth) synth.cancel();
  if (R.source) { try { R.source.onended = null; R.source.stop(); } catch { /* ignore */ } R.source = null; }
  const text = R.chunks[R.chunkIdx];
  if (text === undefined) { advance(token); return; }
  sync();
  const pending = clipFor(R.idx, R.chunkIdx);
  const after = nextPosition(R.idx, R.chunkIdx);
  let clip;
  try {
    R.preparing = true;
    const slow = setTimeout(() => { if (token === R.token) drawBar(); }, 250);
    clip = await pending;
    clearTimeout(slow);
  } catch (err) {
    if (token !== R.token) return;
    R.preparing = false;
    R.playing = false;
    drawBar();
    toast(`${voiceKind() === 'mine' ? 'Your voice' : 'The built-in voice'} could not play: ${err.message}`, 'error');
    return;
  }
  if (token !== R.token) return;
  const wasPreparing = R.preparing;
  R.preparing = false;
  if (wasPreparing) drawBar();
  // Prepare the next two pieces while this one plays.
  if (after) {
    clipFor(after[0], after[1]);
    const after2 = nextPosition(after[0], after[1]);
    if (after2) clipFor(after2[0], after2[1]);
  }
  unlockAudio();
  const ctx = R.audio;
  if (!clip.samples.length || !ctx) { advance(token); return; }
  const buf = ctx.createBuffer(1, clip.samples.length, clip.sampleRate);
  buf.getChannelData(0).set(clip.samples);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.onended = () => { if (token === R.token) { R.source = null; advance(token); } };
  R.source = src;
  src.start();
}

function advance(token) {
  if (token !== R.token) return;
  R.chunkIdx++;
  if (R.chunkIdx < R.chunks.length) { speakCurrent(); return; }
  if (R.idx + 1 < R.paras.length) {
    R.idx++;
    R.chunks = chunkForSpeech(R.paras[R.idx]);
    R.chunkIdx = 0;
    speakCurrent();
    drawBar();
    return;
  }
  R.playing = false;
  R.idx = 0;
  R.chunks = chunkForSpeech(R.paras[0]);
  R.chunkIdx = 0;
  drawBar();
  toast('Finished reading');
}

/** Highlight the paragraph being read in the manuscript on screen. */
export function sync() {
  const pre = $('.manuscript[data-version]');
  $$('.manuscript .para.current').forEach((el) => el.classList.remove('current'));
  if (!R.open || !pre || pre.dataset.version !== R.versionId) return;
  pre.classList.add('listening');
  const el = $(`.para[data-p="${R.idx}"]`, pre);
  if (el) {
    el.classList.add('current');
    const r = el.getBoundingClientRect();
    const bar = $('#readerBar')?.getBoundingClientRect();
    const bottom = bar ? bar.top : window.innerHeight;
    if (R.playing && (r.top < 0 || r.top > bottom - 40)) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }
}

function drawBar() {
  if (!R.open) return;
  let bar = $('#readerBar');
  if (!bar) {
    bar = document.createElement('section');
    bar.id = 'readerBar';
    bar.className = 'reader-bar';
    bar.setAttribute('aria-label', 'Read aloud');
    document.body.appendChild(bar);
    bar.addEventListener('click', onBarClick);
    bar.addEventListener('change', onBarChange);
  }
  const list = voices();
  const kind = voiceKind();
  const mine = kind === 'mine';
  const cur = kind === 'device' ? currentVoice() : null;
  const prog = builtinEngine.progress;
  const loadingPct = kind === 'builtin' && prog && prog !== 'ready' && prog.total ? Math.floor((100 * prog.loaded) / prog.total) : null;
  const rates = [0.75, 0.9, 1, 1.1, 1.25, 1.5];
  bar.innerHTML = String(html`
    <div class="rb-top">
      <div class="rb-title"><strong>${R.title}</strong><span class="muted small">Paragraph ${R.idx + 1} of ${R.paras.length}</span></div>
      <button type="button" class="icon-btn" data-rb="close" aria-label="Close player">✕</button>
    </div>
    <div class="rb-progress" aria-hidden="true"><span style="width:${R.paras.length ? ((R.idx + 1) / R.paras.length) * 100 : 0}%"></span></div>
    <div class="rb-controls">
      <button type="button" class="icon-btn" data-rb="prev" aria-label="Previous paragraph">⏮</button>
      <button type="button" class="rb-play" data-rb="toggle" aria-label="${R.playing ? 'Pause' : 'Play'}">${R.playing ? '❚❚' : '▶'}</button>
      <button type="button" class="icon-btn" data-rb="next" aria-label="Next paragraph">⏭</button>
      <label class="sr-only" for="rbRate">Speed</label>
      <select id="rbRate" data-rb="rate">${rates.map((r) => html`<option value="${r}" ${r === R.rate ? 'selected' : ''}>${r}×</option>`)}</select>
      <label class="sr-only" for="rbVoice">Voice</label>
      <select id="rbVoice" data-rb="voice">
        ${myVoice ? html`<option value="${MINE}" ${mine ? 'selected' : ''}>🎙 My voice (${myVoice.name})</option>` : ''}
        ${builtinSupported ? html`<option value="${BUILTIN}" ${kind === 'builtin' ? 'selected' : ''}>★ ${BUILTIN_VOICE.name} (built-in, American)</option>` : ''}
        ${list.length ? list.map(({ voice, natural }) => html`<option value="${voice.voiceURI}" ${cur && voice.voiceURI === cur.voiceURI ? 'selected' : ''}>${natural ? '★ ' : ''}${voice.name} (${voice.lang})</option>`) : (myVoice || builtinSupported ? '' : html`<option>Default voice</option>`)}
      </select>
    </div>
    ${R.preparing && R.playing ? html`<p class="rb-hint rb-preparing" role="status">${loadingPct !== null ? `Loading ${BUILTIN_VOICE.name}’s voice… ${loadingPct}% (first time only, about 92 MB)` : mine ? 'Preparing your voice…' : `Preparing ${BUILTIN_VOICE.name}’s voice…`}</p>` : ''}
    ${kind === 'device' && !myVoice && !builtinSupported && list.length && !list[0].natural ? html`<p class="rb-hint">For more realistic voices: on iPhone or Mac, download a Premium or Enhanced voice in Settings → Accessibility → Spoken Content → Voices. On Windows, open the app in Microsoft Edge to use its Natural voices.</p>` : ''}
    <p class="rb-hint">Tap any paragraph to read from there.</p>`);
  sync();
}

function onBarClick(e) {
  const b = e.target.closest('[data-rb]');
  if (!b) return;
  const a = b.dataset.rb;
  if (a === 'close') close();
  else if (a === 'toggle') { if (R.playing) pause(); else { unlockAudio(); play(); } }
  else if (a === 'prev') goTo(R.chunkIdx > 0 ? R.idx : R.idx - 1);
  else if (a === 'next') goTo(R.idx + 1);
}

function onBarChange(e) {
  const a = e.target.dataset.rb;
  if (a === 'rate') { R.rate = Number(e.target.value); pref.set('rate', R.rate); }
  if (a === 'voice') { R.voiceURI = e.target.value; pref.set('voice2', R.voiceURI); unlockAudio(); }
  if (R.playing) { stopSpeaking(); R.playing = true; speakCurrent(); }
  else drawBar();
}

/** A tap on a paragraph of the manuscript being read jumps there. */
export function onManuscriptClick(e, version, title) {
  const p = e.target.closest('.para[data-p]');
  if (!p || window.getSelection()?.toString()) return false;
  const i = Number(p.dataset.p);
  if (R.open && R.versionId === version.id) { unlockAudio(); R.playing = true; goTo(i); return true; }
  return false;
}

export { start as startReading };
