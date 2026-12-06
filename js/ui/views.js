// Screen renderers. Each returns escaped HTML; buttons carry data-action attributes
// that app.js handles. Nothing in this file changes state.

import { html, raw } from './dom.js';
import { fmtDate, fmtDay } from './dom.js';
import { displayVersion, versionFilename } from '../core/ids.js';
import { versionsOf, designations, effectiveLabel, currentProtocolVersion, activeSession } from '../core/model.js';
import { findingsFor } from '../core/integrity.js';
import { diffParagraphs, normalizeTitle } from '../core/text.js';
import { segmentText } from '../core/speech.js';
import { ttsSupported } from './reader.js';
import { LABEL_HELP, LEVELS, ISSUE_KINDS } from '../core/vocab.js';

// ───────────── small building blocks ─────────────

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-');
export const labelChip = (label) => html`<span class="chip lbl lbl-${slug(label)}" title="${LABEL_HELP[label] || ''}">[${label}]</span>`;
const statusChip = (s) => html`<span class="chip status st-${slug(s)}">${s}</span>`;
const idChip = (id) => html`<code class="idchip" title="Permanent identifier">${id}</code>`;
export const SPEAKER = raw('<svg class="ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>');
const btn = (action, label, { id = '', kind = '', extra = '', icon = '' } = {}) =>
  html`<button type="button" class="btn ${kind}" data-action="${action}" data-id="${id}" ${extra}>${icon ? html`<span aria-hidden="true">${icon}</span> ` : ''}${label}</button>`;
const empty = (text, action) => html`<div class="empty"><p>${text}</p>${action || ''}</div>`;
const vText = (v) => displayVersion(v.major, v.minor);

function pageHead(title, { sub, actions, back } = {}) {
  return html`<header class="page-head">
    ${back ? html`<a class="back" href="${back.href}">← ${back.label}</a>` : ''}
    <div class="page-title-row">
      <div class="page-title"><h1>${title}</h1>${sub ? html`<div class="sub">${sub}</div>` : ''}</div>
      ${actions ? html`<div class="actions">${actions}</div>` : ''}
    </div>
  </header>`;
}

function verificationText(r) {
  if (r.verification === 'Carried') return `(Carried: ${r.carriedSource}, ${r.carriedDate})`;
  return r.verification ? `(${r.verification})` : '';
}

function recordItem(r) {
  const label = effectiveLabel(r);
  return html`<li class="record ${r.supersededBy ? 'superseded' : ''}">
    <div class="record-tags">${labelChip(label)}${r.verbatim ? labelChip('VERBATIM') : ''}
      ${r.kind === 'decision' ? html`<span class="chip decision">Author decision</span>` : ''}
      <span class="muted small">${verificationText(r)}</span></div>
    ${r.verbatim ? html`<blockquote class="verbatim">${r.text}</blockquote>` : html`<p>${r.text}</p>`}
    ${r.context ? html`<p class="muted small">Context: ${r.context}</p>` : ''}
    ${r.source ? html`<p class="muted small">Source: ${r.source}</p>` : ''}
    ${label === 'RECOMMENDED' ? html`<p class="muted small">Recommendation only — not an author-approved decision.</p>` : ''}
    <div class="record-foot"><span class="muted small">${fmtDate(r.createdAt)} · ${r.createdBy}${r.supersededBy ? ' · superseded' : ''}</span>
      ${r.supersededBy ? '' : btn('supersedeRecord', 'Supersede', { id: r.id, kind: 'small ghost' })}</div>
  </li>`;
}

export function recordsSection(state, target, { title = 'Records & decisions' } = {}) {
  const recs = state.records.filter((r) => r.target.type === target.type && r.target.id === target.id);
  const live = recs.filter((r) => !r.supersededBy);
  const old = recs.filter((r) => r.supersededBy);
  return html`<section class="card">
    <div class="card-head"><h2>${title}</h2>
      <div class="actions">${btn('addRecord', 'Add record', { id: `${target.type}:${target.id}`, kind: 'small', icon: '＋' })}
      ${btn('addDecision', 'Record decision', { id: `${target.type}:${target.id}`, kind: 'small' })}</div></div>
    ${live.length ? html`<ul class="records">${live.map(recordItem)}</ul>` : html`<p class="muted">No records yet. Records carry a PCP classification label and, where it matters, a verification tag.</p>`}
    ${old.length ? html`<details><summary>Superseded records (${old.length}) — kept in the historical record</summary><ul class="records">${old.map(recordItem)}</ul></details>` : ''}
  </section>`;
}

export function issuesSection(state, target) {
  const issues = state.issues.filter((i) => i.target.type === target.type && i.target.id === target.id);
  const open = issues.filter((i) => !i.resolution);
  const done = issues.filter((i) => i.resolution);
  const questions = open.filter((i) => i.kind === 'question');
  const conflicts = open.filter((i) => i.kind !== 'question');
  const item = (i) => html`<li class="issue">
    <div>${i.kind === 'question' ? html`<span class="chip q">Question for the author</span>` : labelChip(i.kind === 'cross-check-gap' ? 'CROSS-CHECK-GAP' : 'UNRESOLVED')}</div>
    <p>${i.text}</p>
    ${i.sources ? html`<p class="muted small">Sources: ${i.sources}</p>` : ''}
    ${i.interpretations ? html`<p class="muted small">Interpretations: ${i.interpretations}</p>` : ''}
    ${i.resolution
      ? html`<div class="resolution"><strong>Author decision</strong> (${i.resolution.decidedBy}, ${i.resolution.date}): ${i.resolution.decision}${i.resolution.changes ? html`<br><span class="muted small">Resulting changes: ${i.resolution.changes}</span>` : ''}</div>`
      : html`<div class="record-foot"><span class="muted small">Raised ${fmtDay(i.createdAt)}</span>${btn('resolveIssue', 'Record resolution', { id: i.id, kind: 'small' })}</div>`}
  </li>`;
  return html`<section class="card">
    <div class="card-head"><h2>Open questions & conflicts</h2>
      <div class="actions">${btn('addIssue', 'Log issue', { id: `${target.type}:${target.id}`, kind: 'small', icon: '＋' })}</div></div>
    ${!open.length ? html`<p class="muted">Nothing open.</p>` : ''}
    ${conflicts.length ? html`<h3>Unresolved in the material</h3><ul class="issues">${conflicts.map(item)}</ul>` : ''}
    ${questions.length ? html`<h3>Questions to ask the author</h3><ul class="issues">${questions.map(item)}</ul>` : ''}
    ${done.length ? html`<details><summary>Resolution log (${done.length})</summary><ul class="issues">${done.map(item)}</ul></details>` : ''}
  </section>`;
}

function findingsList(findings) {
  if (!findings.length) return '';
  return html`<ul class="findings">${findings.map((f) => html`<li class="finding ${f.severity}"><span class="sev">${f.severity}</span> ${f.message}</li>`)}</ul>`;
}

function pieceCard(state, p) {
  const vs = versionsOf(state, p.id);
  const form = state.forms[p.formId];
  const mod = state.modalities[p.modalityId];
  const project = state.projects[p.projectId];
  return html`<a class="row-card" href="#/piece/${p.id}">
    <div class="row-main">
      <div class="row-title">${p.title}</div>
      <div class="row-meta">${idChip(p.id)} ${mod ? mod.name : 'No modality'} · ${form ? form.name : 'No form'}${project ? ` · ${project.title}` : ''}</div>
      ${p.aliases.length ? html`<div class="row-meta muted">Also: ${p.aliases.join('; ')}</div>` : ''}
    </div>
    <div class="row-side">
      <span class="count">${vs.length} ver.</span>
      ${p.canonical ? html`<span class="chip canon">Canonical ${vText(state.versions[p.canonical.versionId] || { major: 0, minor: 0 })}</span>` : vs.length ? html`<span class="chip muted-chip">Canonical pending</span>` : ''}
    </div>
  </a>`;
}

// ───────────── Dashboard ─────────────

export function dashboardView(state, _p, ui) {
  const counts = {
    projects: Object.keys(state.projects).length,
    pieces: Object.keys(state.pieces).length,
    versions: Object.keys(state.versions).length,
    protocols: Object.keys(state.protocols).length,
  };
  const errors = ui.findings.filter((f) => f.severity === 'error').length;
  const warnings = ui.findings.filter((f) => f.severity === 'warning').length;
  const openQ = state.issues.filter((i) => !i.resolution);
  const session = activeSession(state);
  const pcp = state.protocols.pro_PCP;
  const lastBackup = state.meta.lastBackupAt;
  const backupStale = !lastBackup || Date.now() - new Date(lastBackup).getTime() > 7 * 864e5;
  const recentPieces = Object.values(state.pieces).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);

  return html`
  ${pageHead('Overview', {
    sub: html`Governed by ${pcp ? `${pcp.name} v${currentProtocolVersion(pcp)?.version}` : 'PCP'} · ${pcp?.status || ''}`,
    actions: html`${btn('newPiece', 'Register piece', { kind: 'primary', icon: '＋' })}${btn('newProject', 'New project')}`,
  })}
  ${backupStale && counts.pieces ? html`<div class="banner warn">Your registry lives on this device. ${lastBackup ? `Last backup: ${fmtDay(lastBackup)}.` : 'It has never been backed up.'} ${btn('exportBackup', 'Download backup', { kind: 'small' })}</div>` : ''}
  <div class="stats">
    <a class="stat" href="#/projects"><span class="n">${counts.projects}</span><span>Projects</span></a>
    <a class="stat" href="#/pieces"><span class="n">${counts.pieces}</span><span>Pieces</span></a>
    <a class="stat" href="#/pieces"><span class="n">${counts.versions}</span><span>Versions</span></a>
    <a class="stat" href="#/registry"><span class="n">${counts.protocols}</span><span>Protocols</span></a>
  </div>
  <div class="grid2">
    <section class="card">
      <div class="card-head"><h2>Documentation session</h2></div>
      ${session
        ? html`<p><strong>Stage Zero:</strong> ${session.mode} · <strong>Addition A:</strong> ${session.additionA}</p>
               ${session.scope ? html`<p class="muted">${session.scope}</p>` : ''}
               <p class="muted small">Started ${fmtDate(session.startedAt)}. Session settings do not carry into a new session (PCP 7.2).</p>
               <div class="actions">${btn('endSession', 'End session', { kind: 'small ghost' })}</div>`
        : html`<p class="muted">No session open. Starting one records the Stage Zero mode (PCP 7.1). Protocol Addition A defaults to OFF.</p>
               <div class="actions">${btn('startSession', 'Start session', { kind: 'small' })}</div>`}
    </section>
    <section class="card">
      <div class="card-head"><h2>Integrity</h2><a class="small" href="#/integrity">Details →</a></div>
      <p>${errors ? html`<span class="chip sev-error">${errors} error${errors === 1 ? '' : 's'}</span>` : html`<span class="chip sev-ok">No errors</span>`}
         ${warnings ? html`<span class="chip sev-warning">${warnings} warning${warnings === 1 ? '' : 's'}</span>` : ''}
         <span class="chip muted-chip">${openQ.length} open question${openQ.length === 1 ? '' : 's'}</span></p>
      <div class="actions">${btn('createSnapshot', 'Save Master Index snapshot', { kind: 'small' })}${btn('exportMasterIndex', 'Export Master Index', { kind: 'small ghost' })}</div>
    </section>
  </div>
  <section class="card">
    <div class="card-head"><h2>Recently updated pieces</h2><a class="small" href="#/pieces">All pieces →</a></div>
    ${recentPieces.length ? html`<div class="rows">${recentPieces.map((p) => pieceCard(state, p))}</div>`
      : empty('No pieces registered yet. Register a piece to receive its permanent Piece ID, then submit its first manuscript version.', btn('newPiece', 'Register your first piece', { kind: 'primary' }))}
  </section>
  ${openQ.length ? html`<section class="card"><div class="card-head"><h2>Open questions & conflicts</h2></div>
    <ul class="issues compact">${openQ.slice(0, 6).map((i) => html`<li><a href="${targetHref(i.target)}">${i.kind === 'question' ? 'Question' : i.kind === 'cross-check-gap' ? '[CROSS-CHECK-GAP]' : '[UNRESOLVED]'}</a> ${i.text}</li>`)}</ul></section>` : ''}
  <section class="card">
    <div class="card-head"><h2>Recent activity</h2><a class="small" href="#/activity">Full log →</a></div>
    <ul class="audit">${state.audit.slice(-6).reverse().map(auditItem)}</ul>
  </section>`;
}

export function targetHref(t) {
  if (!t || !t.type || t.type === 'portfolio') return '#/';
  return `#/${t.type}/${encodeURIComponent(t.id)}`;
}

function auditItem(a) {
  return html`<li><span class="muted small">${fmtDate(a.at)}</span> <span>${a.summary}</span> ${a.target && a.target.id ? html`<a class="small" href="${targetHref(a.target)}">open</a>` : ''}</li>`;
}

// ───────────── Projects ─────────────

export function projectsView(state) {
  const list = Object.values(state.projects).sort((a, b) => a.title.localeCompare(b.title));
  return html`${pageHead('Projects', { sub: 'Overall creative or technical undertakings. A project may span several modalities (PCP 2.7).', actions: btn('newProject', 'New project', { kind: 'primary', icon: '＋' }) })}
  ${list.length ? html`<div class="rows">${list.map((p) => {
    const n = Object.values(state.pieces).filter((x) => x.projectId === p.id).length;
    return html`<a class="row-card" href="#/project/${p.id}"><div class="row-main"><div class="row-title">${p.title}</div>
      <div class="row-meta">${p.category || 'Project'}${p.aliases.length ? ` · also ${p.aliases.join('; ')}` : ''}</div></div>
      <div class="row-side">${statusChip(p.status)}<span class="count">${n} piece${n === 1 ? '' : 's'}</span></div></a>`;
  })}</div>` : empty('No projects yet. Pieces can also exist independently of a project.', btn('newProject', 'Create a project', { kind: 'primary' }))}`;
}

export function projectView(state, { id }, ui) {
  const p = state.projects[id];
  if (!p) return notFound('Project');
  const pieces = Object.values(state.pieces).filter((x) => x.projectId === id);
  const mods = p.modalityIds.map((m) => state.modalities[m]?.name).filter(Boolean);
  const related = p.relatedProjectIds.map((r) => state.projects[r]).filter(Boolean);
  return html`${pageHead(p.title, {
    back: { href: '#/projects', label: 'Projects' },
    sub: html`${statusChip(p.status)} <span class="muted">Project ID: [UNRESOLVED] convention not yet established (MIDP 4.2)</span>`,
    actions: html`${btn('newPiece', 'Add piece', { id: `project:${id}`, kind: 'primary', icon: '＋' })}${btn('editProject', 'Edit', { id })}`,
  })}
  <section class="card"><dl class="kv">
    <dt>Description</dt><dd>${p.description || '—'}</dd>
    <dt>Category / purpose</dt><dd>${p.category || '—'}</dd>
    <dt>Aliases</dt><dd>${p.aliases.join('; ') || '—'}</dd>
    <dt>Modalities</dt><dd>${mods.join(', ') || '—'}</dd>
    <dt>Related projects</dt><dd>${related.length ? related.map((r, i) => html`${i ? ', ' : ''}<a href="#/project/${r.id}">${r.title}</a>`) : '—'}</dd>
    <dt>Documentation location</dt><dd>${p.location || '—'}</dd>
    <dt>Registered</dt><dd>${fmtDate(p.registeredAt)}</dd>
    <dt>Last updated</dt><dd>${fmtDate(p.updatedAt)}</dd>
  </dl></section>
  <section class="card"><div class="card-head"><h2>Pieces in this project</h2></div>
    ${pieces.length ? html`<div class="rows">${pieces.map((x) => pieceCard(state, x))}</div>` : html`<p class="muted">No pieces yet.</p>`}
  </section>
  ${issuesSection(state, { type: 'project', id })}
  ${recordsSection(state, { type: 'project', id })}
  ${findingsList(findingsFor(ui.findings, { type: 'project', id }))}`;
}

// ───────────── Pieces ─────────────

export function piecesView(state, _p, ui) {
  const q = ui.query || '';
  const nq = normalizeTitle(q);
  const mod = ui.modFilter || '';
  let list = Object.values(state.pieces);
  if (mod) list = list.filter((p) => p.modalityId === mod);
  if (q) {
    const uq = q.trim().toUpperCase();
    list = list.filter((p) =>
      p.id.includes(uq) ||
      normalizeTitle(p.title).includes(nq) ||
      p.aliases.some((a) => normalizeTitle(a).includes(nq)) ||
      versionsOf(state, p.id).some((v) => v.id.toUpperCase().includes(uq)));
  }
  list.sort((a, b) => a.title.localeCompare(b.title));
  return html`${pageHead('Pieces', { sub: 'Individually identifiable works, each with a permanent Piece ID.', actions: btn('newPiece', 'Register piece', { kind: 'primary', icon: '＋' }) })}
  <div class="toolbar">
    <input type="search" id="pieceSearch" placeholder="Search title, alias, Piece ID or Version ID" value="${q}" aria-label="Search pieces">
    <select id="modFilter" aria-label="Filter by modality"><option value="">All modalities</option>
      ${Object.values(state.modalities).map((m) => html`<option value="${m.id}" ${m.id === mod ? 'selected' : ''}>${m.name}</option>`)}</select>
  </div>
  ${list.length ? html`<div class="rows">${list.map((p) => pieceCard(state, p))}</div>`
    : Object.keys(state.pieces).length ? empty('No pieces match.') : empty('No pieces registered yet.', btn('newPiece', 'Register a piece', { kind: 'primary' }))}`;
}

export function pieceView(state, { id }, ui) {
  const p = state.pieces[id];
  if (!p) return notFound('Piece');
  const vs = versionsOf(state, id);
  const d = designations(state, id);
  const project = state.projects[p.projectId];
  const mod = state.modalities[p.modalityId];
  const form = state.forms[p.formId];
  const formProto = form && state.protocols[form.protocolId];
  const comps = state.comparisons.filter((c) => c.pieceId === id).slice().reverse();
  const picked = ui.pieceVersion && ui.pieceVersion[id];
  const shown = state.versions[picked]?.pieceId === id ? state.versions[picked] : state.versions[d.canonical || d.latestSubmitted] || null;
  const vl = (vid) => (vid && state.versions[vid] ? html`<a href="#/version/${vid}">${vText(state.versions[vid])}</a> <code class="small">${vid}</code>` : html`<span class="muted">—</span>`);

  return html`${pageHead(p.title, {
    back: project ? { href: `#/project/${project.id}`, label: project.title } : { href: '#/pieces', label: 'Pieces' },
    sub: html`${idChip(p.id)} ${statusChip(p.status)} ${p.aliases.length ? html`<span class="muted">Also known as: ${p.aliases.join('; ')}</span>` : ''}`,
    actions: html`${btn('listen', 'Listen', { id: shown ? shown.id : '', kind: 'primary', icon: SPEAKER })}${vs.length ? btn('submitVersion', 'Add new version', { id, icon: '＋' }) : ''}${btn('renamePiece', 'Rename', { id })}${btn('editPiece', 'Edit', { id })}${btn('exportBrief', 'Resume brief', { id, kind: 'ghost', icon: '⤓' })}`,
  })}
  ${shown ? manuscriptCard(state, shown, { picker: html`<label class="ms-picker"><span class="sr-only">Version to show</span>
      <select id="versionPicker" data-piece="${id}">${pickerOrder(vs, d.canonical).map((v) => html`<option value="${v.id}" ${v.id === shown.id ? 'selected' : ''}>${vText(v)}${v.id === d.canonical ? ' · Canonical' : ''}${v.id === d.latestSubmitted && v.id !== d.canonical ? ' · Latest' : ''}</option>`)}</select></label>`,
      canonicalNote: shown.id === d.canonical
        ? html`<span class="chip canon">★ Canonical version</span>`
        : html`<span class="muted small">${d.canonical ? `Not the canonical version — the canonical is ${vText(state.versions[d.canonical])}.` : 'No canonical version chosen yet.'}</span>${btn('designateCanonical', `Make ${vText(shown)} canonical`, { id: shown.id, kind: 'small' })}` })
    : html`<section class="card manuscript-card"><div class="card-head"><h2>Manuscript</h2></div>
      ${empty('No manuscript yet. Add the text of this piece to read it here and listen to it. It becomes version 1.', html`${btn('submitVersion', 'Add the manuscript', { id, kind: 'primary', icon: '＋' })} ${btn('listen', 'Listen', { id: '', kind: 'listen-btn', icon: SPEAKER })}`)}</section>`}
  <section class="card">
    <div class="card-head"><h2>Designations</h2><span class="muted small">Independent — never collapsed into one label (PCP 5.6, 5.9)</span></div>
    <dl class="designations">
      <div><dt>Latest submitted</dt><dd>${vl(d.latestSubmitted)}</dd></div>
      <div><dt>Latest chronological</dt><dd>${vl(d.latestChronological)}${vs.length && !d.chronologyComplete ? html`<div class="muted small">Not all versions are dated</div>` : ''}</dd></div>
      <div><dt>Highest allocated</dt><dd>${vl(d.highestAllocated)}</dd></div>
      <div><dt>Canonical</dt><dd>${p.canonical ? html`${vl(p.canonical.versionId)}<div class="muted small">Confirmed by ${p.canonical.confirmedBy}, ${p.canonical.date}</div>` : html`<span class="muted">Pending author designation</span>`}</dd></div>
    </dl>
  </section>
  <section class="card">
    <div class="card-head"><h2>Versions</h2></div>
    ${vs.length ? html`<div class="table-wrap"><table class="table">
      <thead><tr><th>Version</th><th>Version ID</th><th>Created</th><th>Registered</th><th>Source</th><th>Status</th><th>Words</th><th></th></tr></thead>
      <tbody>${vs.slice().reverse().map((v) => html`<tr>
        <td><a href="#/version/${v.id}"><strong>${vText(v)}</strong></a></td>
        <td><code>${v.id}</code></td>
        <td>${v.originalCreationDate || v.authorStatedDate || html`<span class="muted">unknown</span>`}</td>
        <td>${fmtDay(v.registeredAt)}</td>
        <td>${v.sourceVersionId ? vText(state.versions[v.sourceVersionId]) : v.lineageKnown ? 'original' : html`<span class="muted">[UNRESOLVED]</span>`}</td>
        <td>${v.status}${v.manuscript.availability !== 'Complete' ? html` <span class="chip sev-warning">${v.manuscript.availability}</span>` : ''}</td>
        <td>${v.manuscript.words.toLocaleString()}</td>
        <td class="tags">${v.id === d.canonical ? html`<span class="chip canon">Canonical</span>` : ''}${v.id === d.latestSubmitted ? html`<span class="chip">Latest</span>` : ''}</td>
      </tr>`)}</tbody></table></div>`
      : html`<p class="muted">No versions yet.</p>`}
  </section>
  <div class="grid2">
    <section class="card"><div class="card-head"><h2>Classification</h2></div><dl class="kv">
      <dt>Project</dt><dd>${project ? html`<a href="#/project/${project.id}">${project.title}</a>` : 'Independent piece'}</dd>
      <dt>Modality</dt><dd>${mod ? html`<a href="#/modality/${mod.id}">${mod.name}</a>` : html`<span class="muted">[UNRESOLVED]</span>`}</dd>
      <dt>Form</dt><dd>${form ? html`<a href="#/form/${form.id}">${form.name}</a>` : html`<span class="muted">[UNRESOLVED]</span>`}</dd>
      <dt>Form protocol</dt><dd>${formProto ? html`<a href="#/protocol/${formProto.id}">${formProto.name}</a> · ${formProto.status}` : '—'}</dd>
      <dt>Genre</dt><dd>${p.genre || '—'} <span class="muted small">(descriptive only)</span></dd>
      <dt>Location</dt><dd>${p.location || '—'}</dd>
      <dt>Registered</dt><dd>${fmtDate(p.registeredAt)}${p.legacyId ? ' · legacy ID preserved' : ''}</dd>
    </dl></section>
    <section class="card"><div class="card-head"><h2>Components</h2>${btn('addComponent', 'Add', { id, kind: 'small', icon: '＋' })}</div>
      ${p.components.length ? html`<ul class="plain">${p.components.map((c) => html`<li><strong>${c.title}</strong>
        <span class="muted small">${[state.modalities[c.modalityId]?.name, state.forms[c.formId]?.name].filter(Boolean).join(' · ')}</span>
        ${c.representations.length ? html`<div class="small">Representations: ${c.representations.join(', ')}</div>` : ''}
        ${c.location ? html`<div class="small muted">${c.location}</div>` : ''}</li>`)}</ul>`
      : html`<p class="muted">Distinct parts of this work, e.g. a score, its MIDI file and a recording of the same composition (PCP 2.8).</p>`}
    </section>
  </div>
  ${issuesSection(state, { type: 'piece', id })}
  ${recordsSection(state, { type: 'piece', id })}
  <section class="card"><div class="card-head"><h2>Comparison records</h2></div>
    ${comps.length ? html`<ul class="plain">${comps.map((c) => html`<li><span class="muted small">${fmtDate(c.at)}</span> ${c.summary}
      ${c.a && c.b ? html` <a class="small" href="#/compare/${c.a}/${c.b}">view</a>` : ''}</li>`)}</ul>` : html`<p class="muted">None yet.</p>`}
  </section>
  ${p.titleHistory.length || p.canonicalHistory.length ? html`<section class="card"><div class="card-head"><h2>History</h2></div>
    ${p.titleHistory.length ? html`<h3>Former titles</h3><ul class="plain">${p.titleHistory.map((t) => html`<li>“${t.title}” — until ${fmtDate(t.until)}</li>`)}</ul>` : ''}
    ${p.canonicalHistory.length ? html`<h3>Earlier canonical designations</h3><ul class="plain">${p.canonicalHistory.map((c) => html`<li>${c.versionId} — confirmed by ${c.confirmedBy} ${c.date}; ended ${fmtDay(c.endedAt)}${c.endedReason ? ` (${c.endedReason})` : ''}</li>`)}</ul>` : ''}
  </section>` : ''}
  ${findingsFor(ui.findings, { type: 'piece', id }).length ? html`<section class="card"><div class="card-head"><h2>Integrity notes</h2></div>${findingsList(findingsFor(ui.findings, { type: 'piece', id }))}</section>` : ''}`;
}

/** The manuscript itself, with read-aloud. Shown first on piece and version pages. */
/** Canonical first, then the rest newest first. */
function pickerOrder(vs, canonicalId) {
  const rest = vs.slice().reverse().filter((v) => v.id !== canonicalId);
  const canon = vs.find((v) => v.id === canonicalId);
  return canon ? [canon, ...rest] : rest;
}

function manuscriptCard(state, v, { picker = null, canonicalNote = null } = {}) {

  return html`<section class="card manuscript-card">
    <div class="card-head ms-head">
      <div class="actions"><h2>Manuscript</h2>${labelChip('VERBATIM')}</div>
      ${picker || html`<span class="muted small">${vText(v)} · ${v.manuscript.words.toLocaleString()} words</span>`}
    </div>
    <div class="ms-actions">
      ${btn('listen', `Listen to ${vText(v)}`, { id: v.id, kind: 'primary listen-btn', icon: SPEAKER })}
      ${v.manuscript.text ? btn('copyManuscript', 'Copy text', { id: v.id, kind: 'ghost small' }) : ''}
      ${picker ? html`<a class="small" href="#/version/${v.id}">Version details →</a>` : ''}
    </div>
    ${canonicalNote ? html`<div class="ms-canon">${canonicalNote}</div>` : ''}
    ${v.manuscript.limitation ? html`<p class="banner warn">${v.manuscript.limitation}</p>` : ''}
    ${v.manuscript.text ? html`<pre class="manuscript" tabindex="0" data-version="${v.id}">${segmentText(v.manuscript.text).map((sg) => (sg.para === null ? sg.text : html`<span class="para" data-p="${sg.para}">${sg.text}</span>`))}</pre>`
      : html`<p class="muted">No text stored for ${vText(v)} (${v.manuscript.availability}). A missing record does not establish that the text never existed.</p>`}
    <p class="muted small">Preserved exactly as supplied. To change it, add a new version — earlier versions are always kept (PCP 6.4).</p>
  </section>`;
}

export function versionView(state, { id }, ui) {
  const v = state.versions[id];
  if (!v) return notFound('Version');
  const p = state.pieces[v.pieceId];
  const d = designations(state, p.id);
  const tags = [];
  if (id === d.latestSubmitted) tags.push('Latest submitted');
  if (id === d.latestChronological) tags.push('Latest chronological');
  if (id === d.highestAllocated) tags.push('Highest allocated');
  const others = versionsOf(state, p.id).filter((x) => x.id !== id);
  const ref = (vid) => (vid && state.versions[vid] ? html`<a href="#/version/${vid}">${vText(state.versions[vid])}</a> <code class="small">${vid}</code>` : null);
  return html`${pageHead(`${p.title} — ${vText(v)}`, {
    back: { href: `#/piece/${p.id}`, label: p.title },
    sub: html`<code class="idchip">${v.id}</code> <span class="muted">${versionFilename(v.id)}</span>
      ${id === d.canonical ? html`<span class="chip canon">Canonical</span>` : ''} ${tags.map((t) => html`<span class="chip">${t}</span>`)}`,
    actions: html`${btn('exportVersionDoc', 'Export documentation', { id, kind: 'primary', icon: '⤓' })}
      ${id === d.canonical ? btn('withdrawCanonical', 'Withdraw canonical', { id: p.id, kind: 'ghost' }) : btn('designateCanonical', 'Designate canonical', { id })}
      ${btn('correctVersion', 'Record correction', { id, kind: 'ghost' })}`,
  })}
  ${manuscriptCard(state, v)}
  <div class="grid2">
    <section class="card"><div class="card-head"><h2>Identity & chronology</h2></div><dl class="kv">
      <dt>Status</dt><dd>${v.status}</dd>
      <dt>Original creation date</dt><dd>${v.originalCreationDate || html`<span class="muted">[UNRESOLVED] not recorded</span>`}${v.originalCreationDateSource ? html` <span class="muted small">(${v.originalCreationDateSource})</span>` : ''}</dd>
      <dt>Author-stated date</dt><dd>${v.authorStatedDate || '—'}</dd>
      <dt>Chronological position</dt><dd>${v.chronologicalPosition || '—'}</dd>
      <dt>Registered</dt><dd>${fmtDate(v.registeredAt)} (submission #${v.submissionSeq})</dd>
      <dt>Source version</dt><dd>${ref(v.sourceVersionId) || (v.lineageKnown ? 'None — original' : html`<span class="muted">[UNRESOLVED] unknown</span>`)}</dd>
      <dt>Chronological predecessor</dt><dd>${ref(v.chronologicalPredecessorId) || '—'}</dd>
      <dt>Location</dt><dd>${v.location || '—'}</dd>
    </dl></section>
    <section class="card"><div class="card-head"><h2>Provenance</h2></div><dl class="kv">
      <dt>Source type</dt><dd>${v.provenance.sourceType || html`<span class="muted">not recorded</span>`}</dd>
      <dt>Source filename</dt><dd>${v.provenance.filename || '—'}</dd>
      <dt>Source date</dt><dd>${v.provenance.sourceDate || '—'}</dd>
      <dt>Note</dt><dd>${v.provenance.note || '—'}</dd>
      <dt>Manuscript</dt><dd>${v.manuscript.availability} · ${v.manuscript.words.toLocaleString()} words · ${v.manuscript.chars.toLocaleString()} characters</dd>
      <dt>Fingerprint</dt><dd><code class="small wrap">${v.manuscript.hash || '—'}</code></dd>
    </dl></section>
  </div>
  ${others.length ? html`<section class="card"><div class="card-head"><h2>Compare</h2></div>
    <div class="toolbar"><select id="compareWith" aria-label="Compare with version">${others.map((o) => html`<option value="${o.id}">${vText(o)} — ${o.id}</option>`)}</select>
    ${btn('compareWith', 'Compare', { id, kind: 'small' })}</div></section>` : ''}
  ${v.corrections.length ? html`<section class="card"><div class="card-head"><h2>Corrections</h2></div>
    <ul class="plain">${v.corrections.map((c) => html`<li><strong>${c.field}</strong>: “${c.previous ?? '—'}” → “${c.value ?? '—'}” <div class="muted small">${c.reason} · ${c.by} · ${fmtDate(c.at)}</div></li>`)}</ul></section>` : ''}
  ${issuesSection(state, { type: 'version', id })}
  ${recordsSection(state, { type: 'version', id })}
  ${findingsFor(ui.findings, { type: 'version', id }).length ? html`<section class="card"><div class="card-head"><h2>Integrity notes</h2></div>${findingsList(findingsFor(ui.findings, { type: 'version', id }))}</section>` : ''}`;
}

export function compareView(state, { a, b }) {
  const va = state.versions[a];
  const vb = state.versions[b];
  if (!va || !vb) return notFound('Version');
  const p = state.pieces[va.pieceId];
  const ops = diffParagraphs(va.manuscript.text, vb.manuscript.text);
  const counts = ops ? ops.reduce((m, o) => ((m[o.op] = (m[o.op] || 0) + 1), m), {}) : null;
  return html`${pageHead(`Compare ${vText(va)} → ${vText(vb)}`, { back: { href: `#/piece/${p.id}`, label: p.title }, sub: html`<code>${va.id}</code> → <code>${vb.id}</code>` })}
  <section class="card">
    ${!va.manuscript.text || !vb.manuscript.text ? html`<p class="muted">One of these manuscripts is unavailable, so the texts cannot be compared.</p>`
      : !ops ? html`<p class="muted">These manuscripts are too large for a paragraph-by-paragraph view on this device. The comparison record on the piece page still lists the change statistics.</p>`
      : html`<p class="legend"><span class="chip">${counts.same || 0} unchanged</span> <span class="chip diff-del">${counts.del || 0} only in ${vText(va)}</span> <span class="chip diff-add">${counts.add || 0} only in ${vText(vb)}</span></p>
        <div class="diff">${ops.map((o) => html`<div class="d-${o.op}"><span class="d-mark" aria-hidden="true">${o.op === 'add' ? '+' : o.op === 'del' ? '−' : ''}</span><span class="sr-only">${o.op === 'add' ? 'Added: ' : o.op === 'del' ? 'Removed: ' : ''}</span>${o.text}</div>`)}</div>`}
    <p class="muted small">Reading aid only. Comparison does not decide which source is correct (PCP 9.2).</p>
  </section>`;
}

export function notFound(what) {
  return html`${pageHead(`${what} not found`, { back: { href: '#/', label: 'Overview' } })}<p class="muted">This record does not exist in the registry on this device.</p>`;
}

export { LEVELS, ISSUE_KINDS, pageHead, btn, statusChip, idChip, empty, auditItem, findingsList };
