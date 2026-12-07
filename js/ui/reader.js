// Read-aloud player. Three kinds of voice:
//  - the built-in voice, Michael (Kokoro), generated in the app — the default, same on every device;
//  - the author's own trained voice ("My voice"), generated in the app by the Piper engine;
//  - the voices installed on this device (Web Speech API).
// The bar lives outside <main>, so it survives re-renders of the page.

import { html, $, $$, toast } from './dom.js';
import { paragraphsForReading, chunkForSpeech, rankVoices, chunkWordOffsets, wordIndexAtChar, wordWeights, speechBounds, wordAtTime } from '../core/speech.js';
import { highlightWord, clearWords } from './follow.js';
import { keepAwake, allowSleep } from './awake.js';
import { displayVersion } from '../core/ids.js';
import { encodeWav } from '../core/audio.js';
import { engine, hasVoiceSync, getVoiceInfo, builtinEngine, builtinSupported, BUILTIN_VOICE, lightEngine, LIGHT_VOICE } from '../voice/engine.js';

export const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
const synth = ttsSupported ? window.speechSynthesis : null;
const MINE = 'mine';
const BUILTIN = BUILTIN_VOICE.id;
const LIGHT = LIGHT_VOICE.id;

/** Devices with little memory or few cores start with the lighter voice. */
const lowEndDevice = typeof navigator !== 'undefined'
  && ((navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2));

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
  word: -1, preparing: false, prepStart: 0, player: null, clipUrl: '', cache: new Map(),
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
  if (R.voiceURI === LIGHT && builtinSupported) return 'light';
  if (R.voiceURI && ![MINE, BUILTIN, LIGHT].includes(R.voiceURI) && ttsSupported && voices().some((x) => x.voice.voiceURI === R.voiceURI)) return 'device';
  if (myVoice) return 'mine';
  if (builtinSupported) return lowEndDevice ? 'light' : 'builtin';
  return 'device';
}
const usesEngine = () => voiceKind() !== 'device';
const engineFor = (kind) => (kind === 'mine' ? engine : kind === 'light' ? lightEngine : builtinEngine);
const activeEngine = () => engineFor(voiceKind());
const voiceName = (kind) => (kind === 'mine' ? 'Your voice' : kind === 'light' ? `${LIGHT_VOICE.name}’s voice` : `${BUILTIN_VOICE.name}’s voice`);

[builtinEngine, lightEngine, engine].forEach((e) => e.onProgress(() => { if (R.open && R.preparing) drawBar(); }));

/** Switch the reading voice (and remember it), e.g. when Michael is too heavy for this device. */
function switchVoice(id, message) {
  R.voiceURI = id;
  pref.set('voice2', id);
  R.cache.clear();
  if (id !== BUILTIN) builtinEngine.reset?.(); // stop any half-made Michael sentences
  toast(message, 'info');
}

/** A paragraph's pieces for speaking. Generated voices use shorter pieces so speech starts sooner on slower devices. */
function chunksOf(i) { return chunkForSpeech(R.paras[i] || '', usesEngine() ? 120 : 200); }

/** Word index (within the current paragraph) where the current chunk starts. */
function chunkStartWord() { return chunkWordOffsets(R.chunks)[R.chunkIdx] || 0; }

function setWord(w) {
  if (w === R.word && R.idx === R.wordPara) return;
  R.word = w;
  R.wordPara = R.idx;
  highlightWord(R.versionId, R.idx, w, { follow: R.playing });
}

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
  R.word = -1;
  clearWords();
  R.chunks = chunksOf(R.idx);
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
  if (R.player) { R.player.onended = null; R.player.onerror = null; R.player.pause(); }
}

// A tiny silent WAV, played inside a tap so the browser (iPhone especially) lets this player make sound later.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAIlYAAESsAAACABAAZGF0YQAAAAA=';

/**
 * Audio output for generated voices: one <audio> element, unlocked during a tap.
 * (An <audio> element keeps playing with the iPhone's silent switch on and isn't suspended like Web Audio.)
 */
function unlockAudio() {
  if (!usesEngine()) return;
  if (!R.player) {
    R.player = new Audio();
    R.player.preload = 'auto';
    R.player.setAttribute('playsinline', '');
  }
  if (R.player.paused) {
    R.player.src = SILENT_WAV;
    R.player.play().catch(() => { /* unlocking is best effort */ });
  }
}

/** Seconds counter and "use device voice" button while a generated voice is getting ready. */
let waitTimer = 0;
function startWaitTicker() {
  clearInterval(waitTimer);
  waitTimer = setInterval(() => {
    if (!R.open || !R.preparing) { clearInterval(waitTimer); return; }
    const secs = Math.round((Date.now() - R.prepStart) / 1000);
    const el = $('#rbWait');
    if (el) el.textContent = `${secs} s`;
    if (secs >= 8 && ttsSupported && ['builtin', 'light'].includes(voiceKind()) && !$('#readerBar [data-rb=device]')) drawBar();
  }, 1000);
}

/** Switch to the device's own best voice for the rest of this reading (not saved as the choice). */
function fallBackToDevice(reason) {
  const best = voices()[0];
  if (!best) return false;
  R.voiceURI = best.voice.voiceURI;
  R.chunks = chunksOf(R.idx);
  R.chunkIdx = 0;
  toast(`${reason} Reading with ${best.voice.name} instead.`, 'info');
  return true;
}

function play() {
  if (!R.paras.length) return;
  R.clipsPlayed = 0;
  R.gaps = 0;
  R.playing = true;
  speakCurrent();
  drawBar();
}

export function pause() { stopSpeaking(); drawBar(); }

export function close() {
  stopSpeaking();
  allowSleep();
  clearWords();
  R.word = -1;
  R.open = false;
  R.versionId = null;
  document.body.classList.remove('reading');
  $('#readerBar')?.remove();
  sync();
}

function goTo(i) {
  R.idx = Math.max(0, Math.min(i, R.paras.length - 1));
  R.word = -1;
  R.chunks = chunksOf(R.idx);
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
  const base = chunkStartWord();
  setWord(base);
  u.onboundary = (e) => {
    if (token !== R.token || (e.name && e.name !== 'word')) return;
    setWord(base + wordIndexAtChar(text, e.charIndex));
  };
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
  const text = chunksOf(idx)[chunkIdx];
  if (text === undefined) return null;
  const kind = voiceKind();
  const key = `${kind}:${idx}:${chunkIdx}:${R.rate}`;
  if (!R.cache.has(key)) {
    const t0 = performance.now();
    const p = activeEngine().synth(text, R.rate).then((c) => ({ ...c, genMs: performance.now() - t0 }));
    p.catch(() => R.cache.delete(key));
    R.cache.set(key, p);
    if (R.cache.size > 12) R.cache.delete(R.cache.keys().next().value);
  }
  return R.cache.get(key);
}

function nextPosition(idx, chunkIdx) {
  if (chunkIdx + 1 < chunksOf(idx).length) return [idx, chunkIdx + 1];
  if (idx + 1 < R.paras.length) return [idx + 1, 0];
  return null;
}

async function speakEngine() {
  const token = ++R.token;
  if (synth) synth.cancel();
  if (R.player) { R.player.onended = null; R.player.onerror = null; }
  const text = R.chunks[R.chunkIdx];
  if (text === undefined) { advance(token); return; }
  sync();
  const pending = clipFor(R.idx, R.chunkIdx);
  const after = nextPosition(R.idx, R.chunkIdx);
  let clip;
  let waited = 0;
  try {
    R.preparing = true;
    R.prepStart = Date.now();
    startWaitTicker();
    const slow = setTimeout(() => { if (token === R.token) drawBar(); }, 250);
    const waitStart = performance.now();
    clip = await pending;
    waited = performance.now() - waitStart;
    clearTimeout(slow);
  } catch (err) {
    if (token !== R.token) return;
    R.preparing = false;
    const failedKind = voiceKind();
    const who = voiceName(failedKind);
    if (failedKind === 'builtin') {
      switchVoice(LIGHT, `${who} couldn’t start on this device (${err.message}). Switching to ${LIGHT_VOICE.name}, a lighter voice.`);
      speakCurrent();
      drawBar();
      return;
    }
    if (fallBackToDevice(`${who} couldn’t start on this device (${err.message}).`)) {
      R.cache.clear();
      speakCurrent();
      drawBar();
      return;
    }
    R.playing = false;
    drawBar();
    toast(`${who} could not play: ${err.message}. To see why, open More → My voice → Check the voice.`, 'error');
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
  if (!clip.samples.length) { advance(token); return; }
  // Michael too slow here? Move to Ryan after this sentence if the listener keeps waiting between sentences,
  // or if even the first sentence takes far longer to make than to say.
  const clipSecs = clip.samples.length / clip.sampleRate;
  if (voiceKind() === 'builtin') {
    if (R.clipsPlayed > 0 && waited > 2500) R.gaps = (R.gaps || 0) + 1;
    if (R.gaps >= 2 || (R.clipsPlayed === 0 && clipSecs > 1.5 && clip.genMs / 1000 > clipSecs * 3)) R.switchToLight = true;
  }
  R.clipsPlayed = (R.clipsPlayed || 0) + 1;
  if (!R.player) unlockAudio();
  const pl = R.player;
  if (R.clipUrl) URL.revokeObjectURL(R.clipUrl);
  R.clipUrl = URL.createObjectURL(new Blob([encodeWav(clip.samples, clip.sampleRate)], { type: 'audio/wav' }));
  const seconds = clip.samples.length / clip.sampleRate;
  pl.onended = () => { if (token === R.token) advance(token); };
  pl.onerror = () => { if (token === R.token) advance(token); };
  pl.src = R.clipUrl;
  const base = chunkStartWord();
  const weights = wordWeights(text);
  const bounds = speechBounds(clip.samples, clip.sampleRate);
  setWord(base);
  const follow = () => {
    if (token !== R.token) return;
    setWord(base + Math.max(0, wordAtTime(weights, pl.currentTime, bounds)));
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);
  pl.play().catch((err) => {
    if (token !== R.token || err.name === 'AbortError') return;
    R.playing = false;
    drawBar();
    toast('Your device didn’t allow the sound to start. Tap ▶ to play.', 'info');
  });
  // If the device never reports the end of the sentence, don't wait forever.
  setTimeout(() => {
    if (token !== R.token || !R.playing) return;
    if (pl.currentTime > 0) { advance(token); return; }
    stopSpeaking();
    drawBar();
    toast('Your device didn’t play the sound. Check that the volume is up, then tap ▶.', 'info');
  }, seconds * 1000 + 6000);
}

function advance(token) {
  if (token !== R.token) return;
  if (R.switchToLight) {
    R.switchToLight = false;
    switchVoice(LIGHT, `${BUILTIN_VOICE.name}’s voice is too slow on this device, so ${LIGHT_VOICE.name} (a lighter voice) will read instead. You can switch back in the voice menu.`);
  }
  R.chunkIdx++;
  if (R.chunkIdx < R.chunks.length) { speakCurrent(); return; }
  if (R.idx + 1 < R.paras.length) {
    R.idx++;
    R.word = -1;
    R.chunks = chunksOf(R.idx);
    R.chunkIdx = 0;
    speakCurrent();
    drawBar();
    return;
  }
  R.playing = false;
  R.idx = 0;
  R.word = -1;
  clearWords();
  R.chunks = chunksOf(0);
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
    if (R.word >= 0) highlightWord(R.versionId, R.idx, R.word, { follow: false });
    else if (R.playing && (r.top < 0 || r.top > bottom - 40)) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    }
  }
}

function drawBar() {
  if (!R.open) return;
  if (R.playing) keepAwake(); else allowSleep();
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
  const prog = kind !== 'device' ? engineFor(kind).progress : null;
  const loadingPct = (kind === 'builtin' || kind === 'light') && prog && prog !== 'ready' && prog.total ? Math.floor((100 * prog.loaded) / prog.total) : null;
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
        ${builtinSupported ? html`<option value="${BUILTIN}" ${kind === 'builtin' ? 'selected' : ''}>★ ${BUILTIN_VOICE.name} (built-in, American)</option>
          <option value="${LIGHT}" ${kind === 'light' ? 'selected' : ''}>★ ${LIGHT_VOICE.name} (built-in, lighter — for slower devices)</option>` : ''}
        ${list.length ? list.map(({ voice, natural }) => html`<option value="${voice.voiceURI}" ${cur && voice.voiceURI === cur.voiceURI ? 'selected' : ''}>${natural ? '★ ' : ''}${voice.name} (${voice.lang})</option>`) : (myVoice || builtinSupported ? '' : html`<option>Default voice</option>`)}
      </select>
    </div>
    ${R.preparing && R.playing ? html`<p class="rb-hint rb-preparing" role="status">${loadingPct !== null ? `Loading ${voiceName(kind)}… ${loadingPct}% (first time only, about ${kind === 'light' ? 71 : 92} MB)` : `Preparing ${mine ? 'your voice' : voiceName(kind)}…`} <span id="rbWait" class="muted">${Math.round((Date.now() - R.prepStart) / 1000)} s</span></p>
      ${(kind === 'builtin' || kind === 'light') && ttsSupported && Date.now() - R.prepStart >= 8000 ? html`<p class="rb-hint">Taking a while? <button type="button" class="btn small" data-rb="device">Use this device’s voice instead</button></p>` : ''}` : ''}
    ${kind === 'device' && !myVoice && !builtinSupported && list.length && !list[0].natural ? html`<p class="rb-hint">For more realistic voices: on iPhone or Mac, download a Premium or Enhanced voice in Settings → Accessibility → Spoken Content → Voices. On Windows, open the app in Microsoft Edge to use its Natural voices.</p>` : ''}
    <p class="rb-hint">Tap any paragraph to read from there.</p>`);
  sync();
}

function onBarClick(e) {
  const b = e.target.closest('[data-rb]');
  if (!b) return;
  const a = b.dataset.rb;
  if (a === 'close') close();
  else if (a === 'device') {
    stopSpeaking();
    const best = voices()[0];
    if (best) { R.voiceURI = best.voice.voiceURI; pref.set('voice2', R.voiceURI); R.chunks = chunksOf(R.idx); R.chunkIdx = 0; }
    R.playing = true;
    speakCurrent();
    drawBar();
  } else if (a === 'toggle') { if (R.playing) pause(); else { unlockAudio(); play(); } }
  else if (a === 'prev') goTo(R.chunkIdx > 0 ? R.idx : R.idx - 1);
  else if (a === 'next') goTo(R.idx + 1);
}

function onBarChange(e) {
  const a = e.target.dataset.rb;
  if (a === 'rate') { R.rate = Number(e.target.value); pref.set('rate', R.rate); }
  if (a === 'voice') { R.voiceURI = e.target.value; pref.set('voice2', R.voiceURI); unlockAudio(); R.chunks = chunksOf(R.idx); R.chunkIdx = 0; }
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
