// Text utilities: manuscript comparison (PCP 5.8, 9.1) and title similarity (PCP 5.3).
// Nothing here ever modifies a manuscript; it only measures.

export function wordCount(text) {
  const m = String(text || '').match(/\S+/g);
  return m ? m.length : 0;
}

/**
 * Compare two manuscripts.
 * 'identical'       — byte-for-byte the same text.
 * 'whitespace-only' — differs only in whitespace/line endings (needs a human decision).
 * 'different'       — substantive difference.
 */
export function compareTexts(a, b) {
  if (a === b) return 'identical';
  const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
  if (norm(a) === norm(b)) return 'whitespace-only';
  return 'different';
}

function paragraphs(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

/**
 * Paragraph-level change statistics between an earlier text (a) and a later text (b).
 * Uses an LCS when affordable, otherwise a multiset approximation (flagged).
 */
export function diffStats(a, b) {
  const pa = paragraphs(a);
  const pb = paragraphs(b);
  let common;
  let method = 'lcs';
  if (pa.length * pb.length <= 4_000_000) {
    const n = pa.length;
    const m = pb.length;
    let prev = new Uint32Array(m + 1);
    let cur = new Uint32Array(m + 1);
    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        cur[j] = pa[i - 1] === pb[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1]);
      }
      [prev, cur] = [cur, prev];
      cur.fill(0);
    }
    common = prev[m];
  } else {
    method = 'approximate';
    const counts = new Map();
    for (const p of pa) counts.set(p, (counts.get(p) || 0) + 1);
    common = 0;
    for (const p of pb) {
      const c = counts.get(p);
      if (c) { common++; counts.set(p, c - 1); }
    }
  }
  return {
    method,
    paragraphsBefore: pa.length,
    paragraphsAfter: pb.length,
    paragraphsUnchanged: common,
    paragraphsRemovedOrChanged: pa.length - common,
    paragraphsAddedOrChanged: pb.length - common,
    wordsBefore: wordCount(a),
    wordsAfter: wordCount(b),
    wordDelta: wordCount(b) - wordCount(a),
  };
}

/** Normalise a title for identity matching (case, punctuation, spacing). */
export function normalizeTitle(title) {
  return String(title || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

/** 0–1 similarity of two titles, after normalisation. */
export function titleSimilarity(a, b) {
  const na = normalizeTitle(a);
  const nb = normalizeTitle(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const edit = 1 - levenshtein(na, nb) / Math.max(na.length, nb.length);
  const ta = new Set(na.split(' '));
  const tb = new Set(nb.split(' '));
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  const jaccard = inter / (ta.size + tb.size - inter);
  const contains = na.includes(nb) || nb.includes(na) ? 0.85 : 0;
  return Math.max(edit, jaccard, contains);
}

/** Longest run of backticks, so exported manuscripts can be fenced without alteration. */
export function longestBacktickRun(text) {
  let max = 0;
  for (const m of String(text).matchAll(/`+/g)) max = Math.max(max, m[0].length);
  return max;
}

/**
 * Paragraph alignment for side-by-side review: [{ op: 'same'|'del'|'add', text }].
 * Returns null when the texts are too large for an exact alignment on this device.
 */
export function diffParagraphs(a, b, limit = 2_000_000) {
  const pa = paragraphs(a);
  const pb = paragraphs(b);
  const n = pa.length;
  const m = pb.length;
  if (n * m > limit) return null;
  const T = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      T[i][j] = pa[i] === pb[j] ? T[i + 1][j + 1] + 1 : Math.max(T[i + 1][j], T[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (pa[i] === pb[j]) { ops.push({ op: 'same', text: pa[i] }); i++; j++; }
    else if (T[i + 1][j] >= T[i][j + 1]) ops.push({ op: 'del', text: pa[i++] });
    else ops.push({ op: 'add', text: pb[j++] });
  }
  while (i < n) ops.push({ op: 'del', text: pa[i++] });
  while (j < m) ops.push({ op: 'add', text: pb[j++] });
  return ops;
}
