// Tiny, safe HTML templating. Every interpolated value is escaped unless it is
// itself the result of html`` (or raw()). Arrays are joined.

class Safe {
  constructor(s) { this.s = s; }
  toString() { return this.s; }
}

export const raw = (s) => new Safe(String(s));

export function escapeHtml(v) {
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function render(v) {
  if (v === null || v === undefined || v === false) return '';
  if (v instanceof Safe) return v.s;
  if (Array.isArray(v)) return v.map(render).join('');
  return escapeHtml(v);
}

export function html(strings, ...values) {
  let out = strings[0];
  for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
  return new Safe(out);
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function fmtDate(iso) {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fmtDay(iso) {
  if (!iso) return '—';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? String(iso) : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

const embedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
/** True inside an embedded preview, where downloads and the microphone are blocked. */
export const isEmbedded = embedded;

/** Save binary data as a file. Returns false where downloads are blocked. */
export function downloadBlob(filename, blob) {
  if (embedded) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

/** In an embedded preview, downloads are blocked, so show the text with a Copy button instead. */
function showExport(filename, text) {
  const dlg = document.createElement('dialog');
  dlg.className = 'sheet wide';
  dlg.innerHTML = String(html`<div class="export-sheet">
    <header class="sheet-head"><h2>${filename}</h2><button type="button" class="icon-btn" data-x aria-label="Close">✕</button></header>
    <div class="sheet-body"><p class="intro">Downloads are not available in this preview. Copy the text and save it as <code>${filename}</code>.</p>
      <textarea class="mono" rows="16" readonly>${text}</textarea></div>
    <footer class="sheet-foot"><button type="button" class="btn ghost" data-x>Close</button><button type="button" class="btn primary" data-copy>Copy</button></footer></div>`);
  document.body.appendChild(dlg);
  const close = () => { dlg.close(); dlg.remove(); };
  dlg.querySelectorAll('[data-x]').forEach((b) => b.addEventListener('click', close));
  dlg.querySelector('[data-copy]').addEventListener('click', async () => {
    const ta = dlg.querySelector('textarea');
    try { await navigator.clipboard.writeText(text); toast('Copied'); }
    catch { ta.focus(); ta.select(); toast('Select all and copy the text', 'info'); }
  });
  dlg.showModal();
}

export function download(filename, text, type = 'text/markdown') {
  if (embedded) { showExport(filename, text); return; }
  const blob = new Blob([text], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

let toastTimer;
export function toast(message, kind = 'ok') {
  let el = $('#toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = 'toast'; }, 3800);
}
