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
