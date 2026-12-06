// Generic form dialog. Fields:
// { name, label, type: text|textarea|select|date|checkbox|number|file|info, options, required,
//   help, value, showIf(values), revealOn: 'ERROR_CODE', rows, placeholder, mono, accept }
// onSubmit(values) may throw; the error is shown inside the dialog and the dialog stays open.

import { html, escapeHtml, $, $$ } from './dom.js';

let seq = 0;

function fieldHtml(f, idp) {
  const id = `${idp}_${f.name}`;
  const req = f.required ? html`<span class="req" aria-hidden="true">*</span>` : '';
  const help = f.help ? html`<small class="help" id="${id}_h">${f.help}</small>` : '';
  const describedBy = f.help ? `${id}_h` : '';
  const hiddenAttr = f.revealOn ? 'hidden' : '';
  const wrap = (inner, cls = '') => html`<div class="field ${cls}" data-field="${f.name}" ${f.revealOn ? html`data-reveal="${f.revealOn}"` : ''} ${hiddenAttr}>${inner}</div>`;
  switch (f.type) {
    case 'info':
      return wrap(html`<div class="info-box">${f.html || f.label}</div>`);
    case 'checkbox':
      return wrap(html`<label class="check"><input type="checkbox" id="${id}" name="${f.name}" ${f.value ? 'checked' : ''} aria-describedby="${describedBy}"> <span>${f.label}</span></label>${help}`, 'field-check');
    case 'textarea':
      return wrap(html`<label for="${id}">${f.label}${req}</label>
        <textarea id="${id}" name="${f.name}" rows="${f.rows || 4}" ${f.required ? 'required' : ''} ${f.mono ? html`class="mono"` : ''} placeholder="${f.placeholder || ''}" aria-describedby="${describedBy}" spellcheck="${f.mono ? 'false' : 'true'}">${f.value ?? ''}</textarea>${help}`);
    case 'select':
      return wrap(html`<label for="${id}">${f.label}${req}</label>
        <select id="${id}" name="${f.name}" ${f.required ? 'required' : ''} aria-describedby="${describedBy}">
          ${f.options.map((o) => {
            const opt = typeof o === 'string' ? { value: o, label: o } : o;
            return html`<option value="${opt.value}" ${String(opt.value) === String(f.value ?? '') ? 'selected' : ''}>${opt.label}</option>`;
          })}
        </select>${help}`);
    case 'file':
      return wrap(html`<label for="${id}">${f.label}</label>
        <input type="file" id="${id}" name="${f.name}" accept="${f.accept || ''}" aria-describedby="${describedBy}">${help}`);
    default:
      return wrap(html`<label for="${id}">${f.label}${req}</label>
        <input id="${id}" name="${f.name}" type="${f.type || 'text'}" value="${f.value ?? ''}" ${f.required ? 'required' : ''} placeholder="${f.placeholder || ''}" aria-describedby="${describedBy}" ${f.type === 'number' ? html`inputmode="numeric"` : ''} autocomplete="off">${help}`);
  }
}

function readValues(form, fields) {
  const v = {};
  for (const f of fields) {
    if (f.type === 'info') continue;
    const el = form.elements[f.name];
    if (!el) continue;
    v[f.name] = f.type === 'checkbox' ? el.checked : f.type === 'file' ? el.files?.[0] || null : el.value;
  }
  return v;
}

export function openForm({ title, intro, fields, submitLabel = 'Save', onSubmit, danger = false, wide = false }) {
  const idp = `f${++seq}`;
  const dlg = document.createElement('dialog');
  dlg.className = `sheet ${wide ? 'wide' : ''}`;
  dlg.setAttribute('aria-labelledby', `${idp}_title`);
  dlg.innerHTML = String(html`
    <form method="dialog" novalidate>
      <header class="sheet-head">
        <h2 id="${idp}_title">${title}</h2>
        <button type="button" class="icon-btn" data-close aria-label="Close">✕</button>
      </header>
      <div class="sheet-body">
        ${intro ? html`<p class="intro">${intro}</p>` : ''}
        ${fields.map((f) => fieldHtml(f, idp))}
        <div class="form-error" role="alert" hidden></div>
      </div>
      <footer class="sheet-foot">
        <button type="button" class="btn ghost" data-close>Cancel</button>
        <button type="submit" class="btn ${danger ? 'danger' : 'primary'}">${submitLabel}</button>
      </footer>
    </form>`);
  document.body.appendChild(dlg);
  const form = $('form', dlg);
  const errBox = $('.form-error', dlg);

  const applyVisibility = () => {
    const values = readValues(form, fields);
    for (const f of fields) {
      if (!f.showIf) continue;
      const el = $(`[data-field="${f.name}"]`, dlg);
      if (el) el.hidden = !f.showIf(values);
    }
  };
  form.addEventListener('input', applyVisibility);
  form.addEventListener('change', applyVisibility);
  applyVisibility();

  const close = () => { dlg.close(); dlg.remove(); };
  $$('[data-close]', dlg).forEach((b) => b.addEventListener('click', close));
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errBox.hidden = true;
    const values = readValues(form, fields);
    for (const f of fields) {
      const el = $(`[data-field="${f.name}"]`, dlg);
      if (f.required && el && !el.hidden && !String(values[f.name] ?? '').trim()) {
        errBox.textContent = `${f.label} is required.`;
        errBox.hidden = false;
        form.elements[f.name]?.focus();
        return;
      }
    }
    const btn = $('button[type=submit]', dlg);
    btn.disabled = true;
    try {
      await onSubmit(values);
      close();
    } catch (err) {
      console.warn(err);
      const reveal = $$(`[data-reveal="${err.code}"]`, dlg);
      reveal.forEach((el) => { el.hidden = false; });
      errBox.innerHTML = '';
      const p = document.createElement('p');
      p.textContent = err.message || String(err);
      errBox.appendChild(p);
      if (err.detailsHtml) errBox.insertAdjacentHTML('beforeend', err.detailsHtml);
      errBox.hidden = false;
      errBox.scrollIntoView({ block: 'nearest' });
    } finally {
      btn.disabled = false;
    }
  });

  dlg.showModal();
  const first = $('input:not([type=checkbox]):not([type=file]), textarea, select', dlg);
  if (first && window.matchMedia('(pointer: fine)').matches) first.focus();
  return dlg;
}

export function confirmDialog({ title, message, confirmLabel = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    let done = false;
    const dlg = openForm({
      title, submitLabel: confirmLabel, danger,
      fields: [{ name: '_m', type: 'info', label: message }],
      onSubmit: () => { done = true; resolve(true); },
    });
    dlg.addEventListener('close', () => { if (!done) resolve(false); });
  });
}

export function readFileText(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

export { escapeHtml };
