// Follow-along highlighting: the word being spoken is marked and kept on screen.
// Words are wrapped in spans only for display; the manuscript text itself is untouched (textContent is identical).

import { $ } from './dom.js';

let userScrolledAt = 0;
const markUserScroll = () => { userScrolledAt = Date.now(); };
['wheel', 'touchmove', 'keydown'].forEach((ev) => document.addEventListener(ev, (e) => {
  if (ev === 'keydown' && !['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) return;
  markUserScroll();
}, { passive: true, capture: true }));

/** Wrap each word of a paragraph element in a span (once). */
function wrapWords(para) {
  if (para.dataset.wrapped) return;
  const text = para.textContent;
  const frag = document.createDocumentFragment();
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(/\S+/g)) {
    if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
    const s = document.createElement('span');
    s.className = 'w';
    s.dataset.w = String(k++);
    s.textContent = m[0];
    frag.appendChild(s);
    last = m.index + m[0].length;
  }
  if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
  para.replaceChildren(frag);
  para.dataset.wrapped = '1';
}

/** Mark word `word` of paragraph `p` in the manuscript showing version `versionId`; scroll it into view if needed. */
export function highlightWord(versionId, p, word, { follow = true } = {}) {
  const pre = $('.manuscript[data-version]');
  if (!pre || pre.dataset.version !== versionId) return;
  const prev = pre.querySelector('.w.now');
  const para = pre.querySelector(`.para[data-p="${p}"]`);
  if (!para || word < 0) { prev?.classList.remove('now'); return; }
  wrapWords(para);
  const el = para.querySelector(`.w[data-w="${word}"]`);
  if (el === prev) return;
  prev?.classList.remove('now');
  if (!el) return;
  el.classList.add('now');
  if (follow && Date.now() - userScrolledAt > 4000) keepVisible(el, pre);
}

/** Scroll so the word sits about a quarter of the way down the visible area, above the player bar. */
function keepVisible(el, box) {
  const r = el.getBoundingClientRect();
  const bar = $('#readerBar')?.getBoundingClientRect();
  const viewBottom = Math.min(window.innerHeight, bar ? bar.top : window.innerHeight);
  const b = box.getBoundingClientRect();
  const top = Math.max(0, b.top);
  const bottom = Math.min(viewBottom, b.bottom);
  const margin = Math.max(24, Math.min(80, (bottom - top) / 5));
  if (r.top >= top + margin && r.bottom <= bottom - margin) return; // already comfortably in view
  el.style.scrollMarginTop = `${Math.round(Math.max(40, viewBottom * 0.25))}px`;
  const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
}

export function clearWords() {
  document.querySelectorAll('.manuscript .w.now').forEach((el) => el.classList.remove('now'));
}
