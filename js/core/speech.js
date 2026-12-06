// Text preparation for read-aloud. Pure functions: reading never changes a manuscript.

/**
 * Split text into display segments whose concatenation is exactly the original text.
 * Paragraph segments carry an index; separators (blank lines) are kept as-is.
 */
export function segmentText(text) {
  const parts = String(text || '').split(/(\r?\n[ \t]*(?:\r?\n\s*)+)/);
  const segs = [];
  let i = 0;
  parts.forEach((part, k) => {
    if (!part) return;
    if (k % 2 === 0 && /\S/.test(part)) segs.push({ text: part, para: i++ });
    else segs.push({ text: part, para: null });
  });
  return segs;
}

export function paragraphsForReading(text) {
  return segmentText(text).filter((s) => s.para !== null).map((s) => s.text.replace(/\s+/g, ' ').trim());
}

/** Break a paragraph into short chunks (browsers cut off long utterances). */
export function chunkForSpeech(paragraph, max = 200) {
  const sentences = paragraph.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)\s*/g) || [paragraph];
  const out = [];
  let cur = '';
  const push = () => { if (cur.trim()) out.push(cur.trim()); cur = ''; };
  for (const s of sentences) {
    if (s.length > max) {
      push();
      let rest = s;
      while (rest.length > max) {
        let cut = rest.lastIndexOf(', ', max);
        if (cut < max / 3) cut = rest.lastIndexOf(' ', max);
        if (cut < max / 3) cut = max;
        out.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(cut + 1);
      }
      cur = rest;
    } else if ((cur + s).length > max) {
      push();
      cur = s;
    } else {
      cur += s;
    }
  }
  push();
  return out;
}

const NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|pipe organ|fred|junior|ralph|kathy|princess)\b/i;

/** Rank voices so the most natural-sounding ones for the reader's language come first. */
export function scoreVoice(voice, lang = 'en-US') {
  const name = voice.name || '';
  let s = 0;
  if (NOVELTY.test(name)) s -= 20;
  if (/natural|neural|premium|enhanced|wavenet|studio|journey/i.test(name)) s += 6;
  if (/siri/i.test(name)) s += 5;
  if (/google/i.test(name)) s += 2;
  if (voice.localService === false) s += 1;
  const vl = (voice.lang || '').toLowerCase().replace('_', '-');
  const l = lang.toLowerCase();
  if (vl === l) s += 4;
  else if (vl.split('-')[0] === l.split('-')[0]) s += 3;
  else s -= 6;
  return s;
}

export function rankVoices(voices, lang) {
  return voices
    .map((v) => ({ v, s: scoreVoice(v, lang) }))
    .sort((a, b) => b.s - a.s || a.v.name.localeCompare(b.v.name))
    .map((x) => ({ voice: x.v, score: x.s, natural: x.s >= 8 }));
}

// ───────────── Following along word by word ─────────────

/** The words of a text (runs of non-space), with their character positions. */
export function wordSpans(text) {
  return [...String(text).matchAll(/\S+/g)].map((m) => ({ word: m[0], start: m.index, end: m.index + m[0].length }));
}

/** For each chunk of a paragraph, the index of its first word within the paragraph. */
export function chunkWordOffsets(chunks) {
  const out = [];
  let n = 0;
  for (const c of chunks) { out.push(n); n += wordSpans(c).length; }
  return out;
}

/** Word index (within `text`) of the word at or just before character `charIndex` — for speech boundary events. */
export function wordIndexAtChar(text, charIndex) {
  const words = wordSpans(text);
  let i = 0;
  while (i + 1 < words.length && words[i + 1].start <= charIndex) i++;
  return i;
}

/**
 * Relative speaking time of each word: roughly its letters, plus a pause after punctuation.
 * Used to estimate where a generated voice is, since it reports no word timings.
 */
export function wordWeights(text) {
  return wordSpans(text).map(({ word }) => {
    const letters = (word.match(/[\p{L}\p{N}]/gu) || []).length;
    let w = Math.max(2, letters) + 1.5;
    if (/[.!?…]["'”’)\]]*$/.test(word)) w += 6;
    else if (/[,;:—–]["'”’)\]]*$/.test(word)) w += 3.5;
    if (/\d/.test(word)) w += letters * 1.5; // numbers are spoken as longer words
    return w;
  });
}

/** Where speech starts and ends in a clip (seconds), ignoring quiet lead-in and tail. */
export function speechBounds(samples, sampleRate) {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const th = peak * 0.05;
  let a = 0;
  let b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < th) a++;
  while (b > a && Math.abs(samples[b]) < th) b--;
  return { start: a / sampleRate, end: (b + 1) / sampleRate };
}

/** Index of the word being spoken at time t, given word weights and the speech bounds. */
export function wordAtTime(weights, t, { start, end }) {
  if (!weights.length) return -1;
  if (t <= start) return 0;
  const total = weights.reduce((s, w) => s + w, 0);
  const pos = ((t - start) / Math.max(0.001, end - start)) * total;
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i];
    if (pos < acc) return i;
  }
  return weights.length - 1;
}
