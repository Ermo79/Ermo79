// Registry & system screens: protocols, modalities/forms, snapshots, integrity, activity, settings.

import { html, fmtDate, fmtDay } from './dom.js';
import { currentProtocolVersion, activeSession } from '../core/model.js';
import { LEVELS, pageHead, btn, statusChip, empty, auditItem, findingsList, notFound, recordsSection, issuesSection, targetHref } from './views.js';

const protoVersion = (p) => currentProtocolVersion(p)?.version;

function protoRow(state, p, depth) {
  const children = Object.values(state.protocols).filter((c) => c.parentId === p.id).sort((a, b) => a.name.localeCompare(b.name));
  return html`<li class="tree-item depth-${depth}">
    <a class="row-card" href="#/protocol/${p.id}">
      <div class="row-main"><div class="row-title">${p.name}${p.acronym ? html` <span class="muted">(${p.acronym})</span>` : ''}</div>
        <div class="row-meta">${LEVELS[p.level] || 'Unassigned level'}</div></div>
      <div class="row-side">${protoVersion(p) ? html`<code>v${protoVersion(p)}</code>` : html`<span class="muted small">no version yet</span>`}${statusChip(p.status)}</div>
    </a>
    ${children.length ? html`<ul class="tree">${children.map((c) => protoRow(state, c, depth + 1))}</ul>` : ''}
  </li>`;
}

export function registryView(state, _p, ui) {
  const tab = ui.registryTab || 'protocols';
  const tabs = html`<div class="tabs" role="tablist">
    <a role="tab" aria-selected="${tab === 'protocols'}" href="#/registry">Protocols</a>
    <a role="tab" aria-selected="${tab === 'modalities'}" href="#/modalities">Modalities & forms</a></div>`;
  if (tab === 'modalities') return modalitiesView(state, tabs);
  const roots = Object.values(state.protocols).filter((p) => !p.parentId && p.level > 0).sort((a, b) => a.level - b.level);
  const legacy = Object.values(state.protocols).filter((p) => !p.parentId && !(p.level > 0)).sort((a, b) => a.name.localeCompare(b.name));
  return html`${pageHead('Registry', { sub: 'PCP → MIDP → Modality protocols → Form protocols (PCP 2.1)', actions: btn('newProtocol', 'Register protocol', { kind: 'primary', icon: '＋' }) })}
  ${tabs}
  <section class="card"><div class="card-head"><h2>Protocol hierarchy</h2></div>
    <ul class="tree">${roots.map((p) => protoRow(state, p, 0))}</ul></section>
  <section class="card"><div class="card-head"><h2>Legacy & unassigned protocols</h2><span class="muted small">Histories preserved; migration relationships pending (PCP 13.3)</span></div>
    <ul class="tree">${legacy.map((p) => protoRow(state, p, 0))}</ul></section>`;
}

export function protocolView(state, { id }) {
  const p = state.protocols[id];
  if (!p) return notFound('Protocol');
  const parent = state.protocols[p.parentId];
  const children = Object.values(state.protocols).filter((c) => c.parentId === id);
  const modality = Object.values(state.modalities).find((m) => m.protocolId === id);
  const form = Object.values(state.forms).find((f) => f.protocolId === id);
  return html`${pageHead(p.name, {
    back: { href: '#/registry', label: 'Registry' },
    sub: html`${p.acronym ? html`<code class="idchip">${p.acronym}</code>` : ''} ${statusChip(p.status)} <span class="muted">${LEVELS[p.level] || ''}</span>`,
    actions: html`${btn('addProtocolVersion', 'Record new version', { id, kind: 'primary', icon: '＋' })}${btn('setProtocolStatus', 'Change status', { id })}${btn('editProtocol', 'Edit details', { id, kind: 'ghost' })}`,
  })}
  <section class="card"><dl class="kv">
    <dt>Current version</dt><dd>${protoVersion(p) ? `v${protoVersion(p)}` : html`<span class="muted">To be established in its protocol document</span>`}</dd>
    <dt>Parent protocol</dt><dd>${parent ? html`<a href="#/protocol/${parent.id}">${parent.name}</a>` : '—'}</dd>
    <dt>Subordinate protocols</dt><dd>${children.length ? children.map((c, i) => html`${i ? ', ' : ''}<a href="#/protocol/${c.id}">${c.name}</a>`) : '—'}</dd>
    ${modality ? html`<dt>Governs modality</dt><dd><a href="#/modality/${modality.id}">${modality.name}</a></dd>` : ''}
    ${form ? html`<dt>Governs form</dt><dd><a href="#/form/${form.id}">${form.name}</a></dd>` : ''}
    <dt>Dependencies</dt><dd>${p.dependencies.join('; ') || '—'}</dd>
    <dt>Related</dt><dd>${p.related.join('; ') || '—'}</dd>
    <dt>Compatibility</dt><dd>${p.compatibility || '—'}</dd>
    <dt>Migration</dt><dd>${p.migration || '—'}</dd>
    <dt>Authoritative document</dt><dd>${p.location || html`<span class="muted">Location not recorded</span>`}</dd>
    ${p.retirement ? html`<dt>Retirement</dt><dd>${p.retirement.date} · final version ${p.retirement.finalVersion || '—'}${p.retirement.replacementId ? html` · replaced by <a href="#/protocol/${p.retirement.replacementId}">${state.protocols[p.retirement.replacementId]?.name}</a>` : ''}${p.retirement.migration ? html`<div class="small">${p.retirement.migration}</div>` : ''}</dd>` : ''}
  </dl></section>
  <section class="card"><div class="card-head"><h2>Version history</h2><span class="muted small">Append-only (PCP 3.5)</span></div>
    ${p.versions.length ? html`<ol class="timeline">${p.versions.slice().reverse().map((v) => html`<li>
      <div class="tl-head"><strong>v${v.version}</strong> <span class="muted">${v.date || 'date not recorded'}</span> <span class="chip">${v.status}</span></div>
      ${v.summary ? html`<p>${v.summary}</p>` : ''}
      <div class="muted small">${v.preceding ? `Preceding: v${v.preceding}. ` : ''}${v.source ? `Source: ${v.source}. ` : ''}Approval: ${v.approvalStatus}${v.approvalDate ? ` (${v.approvalDate})` : ''}.${v.compatibility ? ` Compatibility: ${v.compatibility}` : ''}</div>
    </li>`)}</ol>` : html`<p class="muted">No version recorded yet.</p>`}
  </section>
  <section class="card"><div class="card-head"><h2>Status history</h2></div>
    <ul class="plain">${p.statusHistory.slice().reverse().map((s) => html`<li>${s.from ? `${s.from} → ` : ''}<strong>${s.status}</strong> <span class="muted small">${fmtDate(s.at)}${s.note ? ` — ${s.note}` : ''}</span></li>`)}</ul></section>
  ${issuesSection(state, { type: 'protocol', id })}
  ${recordsSection(state, { type: 'protocol', id })}`;
}

function modalitiesView(state, tabs) {
  const mods = Object.values(state.modalities);
  return html`${pageHead('Registry', { sub: 'Universal modality registry (MIDP VI). Each modality owns its form registry (PCP 10.2).', actions: btn('newModality', 'Register modality', { kind: 'primary', icon: '＋' }) })}
  ${tabs}
  ${mods.map((m) => {
    const forms = Object.values(state.forms).filter((f) => f.modalityId === m.id);
    const proto = state.protocols[m.protocolId];
    const pieces = Object.values(state.pieces).filter((p) => p.modalityId === m.id).length;
    return html`<section class="card">
      <div class="card-head"><h2><a href="#/modality/${m.id}">${m.name}</a></h2><div class="actions">${statusChip(m.status)}${btn('newForm', 'Add form', { id: m.id, kind: 'small', icon: '＋' })}</div></div>
      <p class="muted small">${proto ? html`<a href="#/protocol/${proto.id}">${proto.name}</a> · ${proto.status}` : 'No protocol linked'} · ${pieces} piece${pieces === 1 ? '' : 's'}</p>
      ${forms.length ? html`<ul class="chips">${forms.map((f) => html`<li><a class="chip link" href="#/form/${f.id}">${f.name} <span class="muted">· ${f.status}</span></a></li>`)}</ul>` : html`<p class="muted">No forms registered yet.</p>`}
    </section>`;
  })}`;
}

export function modalityView(state, { id }) {
  const m = state.modalities[id];
  if (!m) return notFound('Modality');
  const proto = state.protocols[m.protocolId];
  const forms = Object.values(state.forms).filter((f) => f.modalityId === id);
  const pieces = Object.values(state.pieces).filter((p) => p.modalityId === id);
  return html`${pageHead(`${m.name} modality`, {
    back: { href: '#/modalities', label: 'Modalities & forms' },
    sub: statusChip(m.status),
    actions: html`${btn('newForm', 'Add form', { id, kind: 'primary', icon: '＋' })}${btn('setModalityStatus', 'Change status', { id })}`,
  })}
  <section class="card"><dl class="kv">
    <dt>Description</dt><dd>${m.description || '—'}</dd>
    <dt>Documentation protocol</dt><dd>${proto ? html`<a href="#/protocol/${proto.id}">${proto.name}</a> · ${proto.status}` : '—'}</dd>
    <dt>Registered</dt><dd>${fmtDate(m.registeredAt)}</dd>
    <dt>Related modalities</dt><dd>${m.related.join('; ') || '—'}</dd>
  </dl></section>
  <section class="card"><div class="card-head"><h2>Form registry</h2><span class="muted small">Authoritative for this modality</span></div>
    ${forms.length ? html`<div class="rows">${forms.map((f) => html`<a class="row-card" href="#/form/${f.id}"><div class="row-main"><div class="row-title">${f.name}</div>
      <div class="row-meta">${state.protocols[f.protocolId]?.name || 'No protocol'}</div></div><div class="row-side">${statusChip(f.status)}</div></a>`)}</div>` : html`<p class="muted">No forms yet.</p>`}
  </section>
  <section class="card"><div class="card-head"><h2>Pieces</h2></div>
    ${pieces.length ? html`<ul class="plain">${pieces.map((p) => html`<li><a href="#/piece/${p.id}">${p.title}</a> <code class="small">${p.id}</code></li>`)}</ul>` : html`<p class="muted">None.</p>`}</section>`;
}

export function formView(state, { id }) {
  const f = state.forms[id];
  if (!f) return notFound('Form');
  const m = state.modalities[f.modalityId];
  const proto = state.protocols[f.protocolId];
  const pieces = Object.values(state.pieces).filter((p) => p.formId === id);
  return html`${pageHead(f.name, {
    back: { href: `#/modality/${m?.id}`, label: `${m?.name} modality` },
    sub: statusChip(f.status),
    actions: btn('setFormStatus', 'Change status', { id }),
  })}
  <section class="card"><dl class="kv">
    <dt>Parent modality</dt><dd>${m ? html`<a href="#/modality/${m.id}">${m.name}</a>` : '—'}</dd>
    <dt>Form protocol</dt><dd>${proto ? html`<a href="#/protocol/${proto.id}">${proto.name}</a> · ${proto.status}${protoVersion(proto) ? ` · v${protoVersion(proto)}` : ''}` : '—'}</dd>
    <dt>Registered</dt><dd>${fmtDate(f.registeredAt)}</dd>
  </dl></section>
  <section class="card"><div class="card-head"><h2>Pieces in this form</h2></div>
    ${pieces.length ? html`<ul class="plain">${pieces.map((p) => html`<li><a href="#/piece/${p.id}">${p.title}</a> <code class="small">${p.id}</code></li>`)}</ul>` : html`<p class="muted">None.</p>`}</section>`;
}

// ───────────── Snapshots ─────────────

export function snapshotsView(state) {
  const list = state.snapshots.slice().reverse();
  return html`${pageHead('Master Index snapshots', {
    sub: 'Saved registry states. Snapshots are never overwritten (MIDP 8.2).',
    actions: btn('createSnapshot', 'Save snapshot', { kind: 'primary', icon: '＋' }),
  })}
  <div class="banner info">Snapshot identifiers use a provisional format (MIS-date-time-sequence). The final convention is still pending your approval (MIDP 8.3).</div>
  ${list.length ? html`<div class="rows">${list.map((s) => html`<a class="row-card" href="#/snapshot/${s.id}">
    <div class="row-main"><div class="row-title"><code>${s.id}</code></div><div class="row-meta">${s.scope} · ${fmtDate(s.createdAt)}</div></div>
    <div class="row-side"><span class="chip ${s.integrity.errors ? 'sev-error' : s.integrity.warnings ? 'sev-warning' : 'sev-ok'}">${s.integrity.status}</span></div></a>`)}</div>`
    : empty('No snapshots yet.', btn('createSnapshot', 'Save the first snapshot', { kind: 'primary' }))}`;
}

export function snapshotView(state, { id }) {
  const s = state.snapshots.find((x) => x.id === id);
  if (!s) return notFound('Snapshot');
  const now = {
    projects: Object.keys(state.projects).length, pieces: Object.keys(state.pieces).length, versions: Object.keys(state.versions).length,
    protocols: Object.keys(state.protocols).length, modalities: Object.keys(state.modalities).length, forms: Object.keys(state.forms).length,
  };
  return html`${pageHead(s.id, {
    back: { href: '#/snapshots', label: 'Snapshots' },
    sub: html`<span class="muted">${s.idStatus}</span>`,
    actions: html`${btn('exportSnapshot', 'Download snapshot', { id, kind: 'primary', icon: '⤓' })}`,
  })}
  <section class="card"><dl class="kv">
    <dt>Created</dt><dd>${fmtDate(s.createdAt)} by ${s.author}</dd>
    <dt>Sequence</dt><dd>#${s.sequence}</dd>
    <dt>Scope</dt><dd>${s.scope}</dd>
    <dt>MIDP version</dt><dd>${s.midpVersion ? `v${s.midpVersion}` : '—'}</dd>
    <dt>Previous snapshot</dt><dd>${s.previousId ? html`<a href="#/snapshot/${s.previousId}">${s.previousId}</a>` : 'None — first snapshot'}</dd>
    <dt>Integrity</dt><dd>${s.integrity.status} (${s.integrity.errors} errors, ${s.integrity.warnings} warnings)</dd>
  </dl></section>
  <section class="card"><div class="card-head"><h2>Registry state</h2></div>
    <div class="table-wrap"><table class="table"><thead><tr><th>Records</th><th>In snapshot</th><th>Now</th></tr></thead>
    <tbody>${Object.keys(s.counts).map((k) => html`<tr><td>${k}</td><td>${s.counts[k]}</td><td>${now[k]}${now[k] !== s.counts[k] ? html` <span class="chip">changed</span>` : ''}</td></tr>`)}</tbody></table></div>
  </section>`;
}

// ───────────── Integrity & activity ─────────────

export function integrityView(state, _p, ui) {
  const groups = ['error', 'warning', 'info'].map((sev) => [sev, ui.findings.filter((f) => f.severity === sev)]);
  return html`${pageHead('Integrity checks', { sub: 'Quality control across identifiers, references, versions and records (MIDP XII). Nothing is fixed automatically.' })}
  ${groups.map(([sev, list]) => html`<section class="card"><div class="card-head"><h2>${sev === 'error' ? 'Errors' : sev === 'warning' ? 'Warnings' : 'Notes & open items'} (${list.length})</h2></div>
    ${list.length ? html`<ul class="findings">${list.map((f) => html`<li class="finding ${f.severity}"><span class="sev">${f.code}</span> ${f.message} ${f.target && f.target.id ? html`<a class="small" href="${targetHref(f.target)}">open</a>` : ''}</li>`)}</ul>` : html`<p class="muted">None.</p>`}
  </section>`)}`;
}

export function activityView(state, _p, ui) {
  const q = (ui.activityQuery || '').toLowerCase();
  const list = state.audit.slice().reverse().filter((a) => !q || a.summary.toLowerCase().includes(q) || a.action.includes(q));
  return html`${pageHead('Activity log', { sub: 'Append-only audit trail of every change (PCP 4.5 provenance).' })}
  <div class="toolbar"><input type="search" id="activitySearch" placeholder="Filter activity" value="${ui.activityQuery || ''}" aria-label="Filter activity"></div>
  <section class="card"><ul class="audit">${list.slice(0, 500).map(auditItem)}</ul>
  ${list.length > 500 ? html`<p class="muted small">Showing the latest 500 of ${list.length}. Export a backup for the full log.</p>` : ''}</section>`;
}

// ───────────── Settings ─────────────

export function settingsView(state, _p, ui) {
  const session = activeSession(state);
  return html`${pageHead('Settings & data')}
  <section class="card"><div class="card-head"><h2>Author</h2></div>
    <p>Actions are recorded as <strong>${state.meta.author}</strong>. Author decisions — canonical versions, resolutions, protocol activation — always ask for explicit confirmation.</p>
    <div class="actions">${btn('editAuthor', 'Change name', { kind: 'small' })}</div></section>
  <section class="card"><div class="card-head"><h2>Documentation session</h2></div>
    ${session ? html`<p>Open: Stage Zero <strong>${session.mode}</strong>, Addition A <strong>${session.additionA}</strong>.</p>${btn('endSession', 'End session', { kind: 'small ghost' })}`
      : html`<p class="muted">No open session.</p>${btn('startSession', 'Start session', { kind: 'small' })}`}
  </section>
  <section class="card"><div class="card-head"><h2>My voice</h2></div>
    <p>Record your own voice, train it, and have Listen read your manuscripts in it — offline, on this device.</p>
    <div class="actions"><a class="btn small" href="#/voice">Open My voice</a></div></section>
  <section class="card"><div class="card-head"><h2>Your data</h2></div>
    <p>Everything is stored on this device${ui.memoryOnly ? html` — <strong>but storage is unavailable here, so changes will be lost when you close the app.</strong>` : ''}.
      ${ui.persisted ? 'The browser has agreed to keep it persistently.' : 'The browser may clear it under storage pressure, so keep backups.'}
      To move between your phone and computer, download a backup on one and import it on the other.</p>
    <p class="muted small">Last backup download: ${state.meta.lastBackupAt ? fmtDate(state.meta.lastBackupAt) : 'never'}. The app also keeps up to 14 daily safety copies on this device.</p>
    <div class="actions wrap">
      ${btn('exportBackup', 'Download full backup (.json)', { kind: 'primary', icon: '⤓' })}
      ${btn('importBackup', 'Import backup', {})}
      ${btn('restoreDaily', 'Restore a daily copy', { kind: 'ghost' })}
      ${btn('exportMasterIndex', 'Export Master Index (.md)', { kind: 'ghost' })}
    </div>
  </section>
  <section class="card"><div class="card-head"><h2>About</h2></div>
    <p>Implements the Project Control Protocol v${currentProtocolVersion(state.protocols.pro_PCP)?.version || '—'} and the Master Index Documentation Protocol v${currentProtocolVersion(state.protocols.pro_MIDP)?.version || '—'}, both working drafts pending author approval.</p>
    <p class="muted small">Registry created ${fmtDay(state.meta.createdAt)} · ${state.audit.length} audit entries · ${state.snapshots.length} snapshots</p>
  </section>
  <section class="card danger-zone"><div class="card-head"><h2>Start over</h2></div>
    <p class="muted">Replaces this registry with a fresh one. The current registry is kept as a safety copy first.</p>
    ${btn('resetRegistry', 'Reset registry', { kind: 'danger small' })}
  </section>`;
}
