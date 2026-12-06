// Markdown document generation — PCP 6.2–6.5, 9.4, Part XII.
// Manuscripts are reproduced exactly; nothing is condensed, corrected or completed.

import { displayVersion, versionFilename } from './ids.js';
import { versionsOf, designations, effectiveLabel, currentProtocolVersion } from './model.js';
import { runIntegrity, findingsFor } from './integrity.js';
import { longestBacktickRun } from './text.js';
import { LEVELS } from './vocab.js';

const dash = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));
const unk = (v, what = 'Not recorded') => (v === null || v === undefined || v === '' ? `[UNRESOLVED] ${what}` : String(v));
const vlabel = (state, id) => {
  const v = id && state.versions[id];
  return v ? `${v.id} (${displayVersion(v.major, v.minor)})` : '—';
};
const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

function recordLine(r) {
  const label = effectiveLabel(r);
  const tags = [`[${label}]`];
  if (r.verbatim) tags.push('[VERBATIM]');
  let ver = '';
  if (r.verification === 'Carried') ver = ` (Carried: ${r.carriedSource}, ${r.carriedDate})`;
  else if (r.verification) ver = ` (${r.verification})`;
  const kind = r.kind === 'decision' ? 'Author decision — ' : '';
  const ctx = r.context ? ` _Context: ${r.context}_` : '';
  const sup = r.supersededBy ? ' _(superseded by a later record)_' : '';
  const body = r.verbatim ? `\n\n  > ${r.text.split('\n').join('\n  > ')}\n` : ` ${r.text}`;
  return `- ${tags.join(' ')}${ver} ${kind}${body}${ctx}${sup} — recorded ${r.createdAt.slice(0, 10)}`;
}

function recordsFor(state, targets) {
  return state.records.filter((r) => targets.some((t) => r.target.type === t.type && r.target.id === t.id));
}

function issuesFor(state, targets) {
  return state.issues.filter((i) => targets.some((t) => i.target.type === t.type && i.target.id === t.id));
}

function fence(text) {
  const n = Math.max(3, longestBacktickRun(text) + 1);
  const f = '`'.repeat(n);
  return `${f}text\n${text}\n${f}`;
}

function classify(state, piece) {
  const project = piece.projectId ? state.projects[piece.projectId] : null;
  const modality = piece.modalityId ? state.modalities[piece.modalityId] : null;
  const form = piece.formId ? state.forms[piece.formId] : null;
  const formProto = form && form.protocolId ? state.protocols[form.protocolId] : null;
  const modProto = modality && modality.protocolId ? state.protocols[modality.protocolId] : null;
  return { project, modality, form, formProto, modProto };
}

function protoRef(p) {
  if (!p) return '—';
  const v = currentProtocolVersion(p);
  return `${p.name}${p.acronym ? ` (${p.acronym})` : ''} ${v ? `v${v.version}` : '— version not yet established'} — ${p.status}`;
}

/** Consolidated Version Document with the eleven required sections (PCP 6.3). */
export function consolidatedVersionDocument(state, versionId, { generatedAt = new Date().toISOString() } = {}) {
  const v = state.versions[versionId];
  if (!v) throw new Error('Version not found');
  const piece = state.pieces[v.pieceId];
  const { project, modality, form, formProto, modProto } = classify(state, piece);
  const d = designations(state, piece.id);
  const all = versionsOf(state, piece.id);
  const targets = [{ type: 'piece', id: piece.id }, { type: 'version', id: v.id }];
  if (project) targets.push({ type: 'project', id: project.id });
  const recs = recordsFor(state, targets);
  const issues = issuesFor(state, targets);
  const open = issues.filter((i) => !i.resolution);
  const resolved = issues.filter((i) => i.resolution);
  const comps = state.comparisons.filter((x) => x.pieceId === piece.id);
  const findings = runIntegrity(state);
  const myFindings = [...findingsFor(findings, { type: 'version', id: v.id }), ...findingsFor(findings, { type: 'piece', id: piece.id })];
  const errors = myFindings.filter((x) => x.severity === 'error');
  const pcp = state.protocols.pro_PCP;
  const midp = state.protocols.pro_MIDP;
  const decisions = recs.filter((r) => r.kind === 'decision' || r.label === 'ESTABLISHED');

  const L = [];
  // 1
  L.push(`# ${v.id}`, '');
  L.push('## 1. Document Header and Identity', '');
  L.push(`| Field | Value |`, `|---|---|`);
  L.push(`| Title | ${esc(piece.title)} |`);
  L.push(`| Known aliases | ${esc(piece.aliases.join('; ')) || '—'} |`);
  L.push(`| Piece ID | ${piece.id} |`);
  L.push(`| Version ID | ${v.id} |`);
  L.push(`| Display version | ${displayVersion(v.major, v.minor)} |`);
  L.push(`| Filename | ${versionFilename(v.id)} |`);
  L.push(`| Project | ${project ? esc(project.title) : 'Independent piece'} |`);
  L.push(`| Modality | ${modality ? `${esc(modality.name)} — ${protoRef(modProto)}` : '[UNRESOLVED] Not classified'} |`);
  L.push(`| Form | ${form ? `${esc(form.name)} — ${protoRef(formProto)}` : '[UNRESOLVED] Not classified'} |`);
  if (piece.genre) L.push(`| Genre (descriptive) | ${esc(piece.genre)} |`);
  L.push(`| Governing protocols | ${protoRef(pcp)}; ${protoRef(midp)} |`);
  L.push(`| Generated | ${generatedAt} |`);
  L.push('');
  // 2
  L.push('## 2. Version Summary', '');
  L.push(`- Version status: ${v.status}`);
  L.push(`- Registered: ${v.registeredAt}`);
  L.push(`- Original creation date: ${unk(v.originalCreationDate)}${v.originalCreationDateSource ? ` (source: ${v.originalCreationDateSource})` : ''}`);
  L.push(`- Author-stated creation date: ${dash(v.authorStatedDate)}`);
  if (v.chronologicalPosition) L.push(`- Chronological position: ${v.chronologicalPosition}`);
  L.push(`- Source version (lineage): ${v.sourceVersionId ? vlabel(state, v.sourceVersionId) : v.lineageKnown ? 'None — original version' : '[UNRESOLVED] Unknown'}`);
  L.push(`- Chronological predecessor: ${v.chronologicalPredecessorId ? vlabel(state, v.chronologicalPredecessorId) : '—'}`);
  L.push(`- Manuscript: ${v.manuscript.availability}; ${v.manuscript.words} words; ${v.manuscript.chars} characters${v.manuscript.hash ? `; SHA-256 ${v.manuscript.hash}` : ''}`);
  L.push('');
  // 3
  L.push('## 3. Version and Comparison History', '');
  L.push('| Version ID | Display | Registered | Created | Source version | Status | Designations |', '|---|---|---|---|---|---|---|');
  for (const x of all) {
    const tags = [];
    if (x.id === d.latestSubmitted) tags.push('Latest submitted');
    if (x.id === d.latestChronological) tags.push(d.chronologyComplete ? 'Latest chronological' : 'Latest chronological (partial dates)');
    if (x.id === d.highestAllocated) tags.push('Highest allocated');
    if (x.id === d.canonical) tags.push('Canonical');
    L.push(`| ${x.id} | ${displayVersion(x.major, x.minor)} | ${x.registeredAt.slice(0, 10)} | ${dash(x.originalCreationDate || x.authorStatedDate)} | ${x.sourceVersionId || (x.lineageKnown ? 'none' : '[UNRESOLVED]')} | ${x.status} | ${tags.join(', ') || '—'} |`);
  }
  L.push('');
  L.push(`Canonical version: ${piece.canonical ? `${vlabel(state, piece.canonical.versionId)} — confirmed by ${piece.canonical.confirmedBy} on ${piece.canonical.date}` : 'Pending author designation'}`);
  L.push('');
  if (comps.length) {
    L.push('### Comparison records', '');
    for (const cmp of comps) L.push(`- ${cmp.at.slice(0, 10)} — ${cmp.summary}${cmp.stats ? ` (paragraph method: ${cmp.stats.method})` : ''}`);
    L.push('');
  }
  if (v.corrections.length) {
    L.push('### Recorded corrections to this version record', '');
    for (const c of v.corrections) L.push(`- ${c.at.slice(0, 10)} — ${c.field}: “${dash(c.previous)}” → “${dash(c.value)}”. Reason: ${c.reason} (${c.by})`);
    L.push('');
  }
  // 4
  L.push('## 4. Project Identity and Development Record', '');
  if (piece.titleHistory.length) {
    L.push('Title history:');
    for (const t of piece.titleHistory) L.push(`- “${t.title}” until ${t.until.slice(0, 10)}`);
    L.push('');
  }
  if (project) L.push(`Project: ${project.title}${project.description ? ` — ${project.description}` : ''}`, '');
  if (piece.components.length) {
    L.push('Components:');
    for (const c of piece.components) L.push(`- ${c.title}${c.representations.length ? ` — representations: ${c.representations.join(', ')}` : ''}${c.location ? ` — ${c.location}` : ''}`);
    L.push('');
  }
  const devRecs = recs.filter((r) => r.kind !== 'decision');
  L.push(devRecs.length ? devRecs.map(recordLine).join('\n') : '_No development records yet._', '');
  // 5
  L.push('## 5. Reconciliation Report', '');
  const conflicts = issues.filter((i) => i.kind !== 'question');
  if (!conflicts.length) L.push('No conflicts or cross-check gaps have been recorded for this piece.');
  for (const i of conflicts) {
    L.push(`- [${i.kind === 'cross-check-gap' ? 'CROSS-CHECK-GAP' : 'UNRESOLVED'}] ${i.text}${i.sources ? ` — Sources: ${i.sources}` : ''}${i.interpretations ? ` — Interpretations: ${i.interpretations}` : ''}${i.resolution ? ` — Resolved ${i.resolution.date}: ${i.resolution.decision}` : ' — Open'}`);
  }
  L.push('');
  // 6
  L.push('## 6. Current State and Project Assessment', '');
  L.push(`- Piece status: ${piece.status}`);
  L.push(`- Latest submitted: ${vlabel(state, d.latestSubmitted)}`);
  L.push(`- Latest chronological: ${d.latestChronological ? vlabel(state, d.latestChronological) : '[UNRESOLVED] No creation dates recorded'}${d.chronologyComplete ? '' : ' (not all versions are dated)'}`);
  L.push(`- Highest allocated: ${vlabel(state, d.highestAllocated)}`);
  L.push(`- Canonical: ${d.canonical ? vlabel(state, d.canonical) : 'Pending author designation'}`);
  L.push(`- Open issues: ${open.length}`);
  L.push('');
  L.push('Established decisions:');
  L.push(decisions.length ? decisions.map(recordLine).join('\n') : '_None recorded._');
  L.push('');
  // 7
  L.push('## 7. Current Working Manuscript', '');
  if (v.manuscript.text) {
    L.push(`[VERBATIM] Preserved exactly as supplied${v.provenance.filename ? ` from ${v.provenance.filename}` : ''}. Availability: ${v.manuscript.availability}.${v.manuscript.limitation ? ` Limitation: ${v.manuscript.limitation}` : ''}`, '');
    L.push(fence(v.manuscript.text));
  } else {
    L.push(`Manuscript not stored — availability: ${v.manuscript.availability}.${v.manuscript.limitation ? ` ${v.manuscript.limitation}` : ''} This does not establish that the text never existed (PCP 4.3, rules 18–19).`);
  }
  L.push('');
  // 8
  L.push('## 8. Open Questions and Resolution Log', '');
  const qs = open.filter((i) => i.kind === 'question');
  L.push('### Questions to Ask the Author', '');
  L.push(qs.length ? qs.map((i) => `- ${i.text}`).join('\n') : '_None._', '');
  L.push('### Unresolved', '');
  const ur = open.filter((i) => i.kind !== 'question');
  L.push(ur.length ? ur.map((i) => `- [${i.kind === 'cross-check-gap' ? 'CROSS-CHECK-GAP' : 'UNRESOLVED'}] ${i.text}`).join('\n') : '_None._', '');
  L.push('### Resolution Log', '');
  if (!resolved.length) L.push('_No resolutions recorded._');
  for (const i of resolved) {
    L.push(`- **Question/conflict:** ${i.text}`);
    if (i.sources) L.push(`  - Relevant sources: ${i.sources}`);
    if (i.interpretations) L.push(`  - Interpretations: ${i.interpretations}`);
    L.push(`  - Author decision (${i.resolution.decidedBy}, ${i.resolution.date}): ${i.resolution.decision}`);
    if (i.resolution.changes) L.push(`  - Resulting changes: ${i.resolution.changes}`);
  }
  L.push('');
  // 9
  L.push('## 9. Continuity and Resume Brief', '');
  L.push(continuityBrief(state, piece.id, { embedded: true }));
  // 10
  L.push('## 10. Audit and Provenance Record', '');
  L.push(`- Source type: ${unk(v.provenance.sourceType)}`);
  L.push(`- Source filename: ${dash(v.provenance.filename)}`);
  L.push(`- Source date: ${dash(v.provenance.sourceDate)}`);
  if (v.provenance.note) L.push(`- Provenance note: ${v.provenance.note}`);
  L.push(`- Registration date: ${v.registeredAt}`);
  L.push(`- Document location: ${dash(v.location || piece.location)}`);
  L.push('');
  const trail = state.audit.filter((a) => a.target && ((a.target.type === 'piece' && a.target.id === piece.id) || (a.target.type === 'version' && a.target.id === v.id)));
  if (trail.length) {
    L.push('Audit trail:');
    for (const a of trail) L.push(`- ${a.at} — ${a.actor}: ${a.summary}`);
    L.push('');
  }
  // 11
  const complete = errors.length === 0 && v.manuscript.availability === 'Complete';
  L.push('## 11. Completion Declaration', '');
  L.push(`- Completed: consolidated documentation for ${v.id}.`);
  L.push(`- Sources used: ${v.provenance.sourceType || 'not recorded'}${v.provenance.filename ? ` (${v.provenance.filename})` : ''}; registry records held in the PCP app.`);
  L.push(`- Records created or updated: this document (${versionFilename(v.id)}).`);
  L.push(`- Decisions established: ${decisions.length}.`);
  L.push(`- Issues remaining unresolved: ${open.length}.`);
  L.push(`- Integrity findings for this piece: ${myFindings.length ? myFindings.map((x) => `${x.severity.toUpperCase()}: ${x.message}`).join(' ') : 'none'}.`);
  L.push(`- Documentation status: **${complete ? (open.length ? 'Complete — with open questions recorded' : 'Complete') : 'Partial'}**${complete ? '' : ' — see limitations above'}.`);
  L.push('- Author approval: this generated document is not approved merely because it has been generated (PCP 12.3).');
  L.push('');
  return L.join('\n');
}

/** Continuity and Resume Brief (PCP 9.4) — usable without the original conversation. */
export function continuityBrief(state, pieceId, { embedded = false } = {}) {
  const piece = state.pieces[pieceId];
  const { project, modality, form } = classify(state, piece);
  const d = designations(state, piece.id);
  const vs = versionsOf(state, piece.id);
  const targets = [{ type: 'piece', id: piece.id }, ...vs.map((v) => ({ type: 'version', id: v.id }))];
  const recs = recordsFor(state, targets).filter((r) => !r.supersededBy);
  const issues = issuesFor(state, targets).filter((i) => !i.resolution);
  const decided = recs.filter((r) => r.kind === 'decision' || r.label === 'ESTABLISHED');
  const working = recs.filter((r) => r.label === 'WORKING');
  const next = recs.filter((r) => r.label === 'RECOMMENDED');
  const h = embedded ? '###' : '##';
  const L = [];
  if (!embedded) L.push(`# Continuity and Resume Brief — ${piece.title}`, '');
  L.push(`${h} Identity`, '');
  L.push(`- ${piece.title} — Piece ID ${piece.id}${piece.aliases.length ? ` (aliases: ${piece.aliases.join('; ')})` : ''}`);
  L.push(`- Project: ${project ? project.title : 'Independent piece'}; Modality: ${modality ? modality.name : '[UNRESOLVED]'}; Form: ${form ? form.name : '[UNRESOLVED]'}`);
  L.push(`- Current state: ${piece.status}; ${vs.length} registered version(s)`);
  L.push(`- Latest relevant version: ${vlabel(state, d.latestSubmitted)} (latest submitted); highest allocated ${vlabel(state, d.highestAllocated)}`);
  L.push(`- Canonical version: ${d.canonical ? vlabel(state, d.canonical) : 'Not designated'}`);
  L.push('');
  L.push(`${h} Established decisions`, '');
  L.push(decided.length ? decided.map(recordLine).join('\n') : '_None recorded._', '');
  L.push(`${h} Active work`, '');
  L.push(working.length ? working.map(recordLine).join('\n') : '_None recorded._', '');
  L.push(`${h} Unresolved questions`, '');
  L.push(issues.length ? issues.map((i) => `- ${i.kind === 'question' ? 'Question for the author' : `[${i.kind === 'cross-check-gap' ? 'CROSS-CHECK-GAP' : 'UNRESOLVED'}]`}: ${i.text}`).join('\n') : '_None._', '');
  L.push(`${h} Immediate next steps`, '');
  L.push(next.length ? next.map(recordLine).join('\n') + '\n\n_[RECOMMENDED] items are proposals, not author-approved decisions._' : '_None recorded._', '');
  L.push(`${h} Locations`, '');
  L.push(`- Piece documentation: ${dash(piece.location)}`);
  for (const v of vs) L.push(`- ${versionFilename(v.id)}${v.location ? ` — ${v.location}` : ''}`);
  L.push('');
  return L.join('\n');
}

/** Master Index as Markdown (MIDP 13.1–13.5). */
export function masterIndexDocument(state, { generatedAt = new Date().toISOString() } = {}) {
  const L = [];
  const midp = state.protocols.pro_MIDP;
  L.push('# Master Index', '');
  L.push(`Generated ${generatedAt} under ${protoRef(midp)}.`, '');
  const snap = state.snapshots[state.snapshots.length - 1];
  L.push(`Latest snapshot: ${snap ? `${snap.id} (${snap.createdAt}) — ${snap.idStatus}` : 'none yet'}`, '');

  L.push('## Projects', '');
  const projects = Object.values(state.projects).sort((a, b) => a.title.localeCompare(b.title));
  if (!projects.length) L.push('_No projects registered._', '');
  for (const p of projects) {
    L.push(`### ${p.title}`, '');
    L.push(`- Project ID: [UNRESOLVED] Convention not yet established (MIDP 4.2)`);
    if (p.aliases.length) L.push(`- Aliases: ${p.aliases.join('; ')}`);
    L.push(`- Status: ${p.status}; registered ${p.registeredAt.slice(0, 10)}; updated ${p.updatedAt.slice(0, 10)}`);
    if (p.description) L.push(`- Description: ${p.description}`);
    const mods = p.modalityIds.map((id) => state.modalities[id]?.name).filter(Boolean);
    if (mods.length) L.push(`- Modalities: ${mods.join(', ')}`);
    const rel = p.relatedProjectIds.map((id) => state.projects[id]?.title).filter(Boolean);
    if (rel.length) L.push(`- Related projects: ${rel.join(', ')}`);
    if (p.location) L.push(`- Location: ${p.location}`);
    const ps = Object.values(state.pieces).filter((x) => x.projectId === p.id);
    L.push(`- Pieces: ${ps.length ? ps.map((x) => `${x.title} (${x.id})`).join('; ') : 'none'}`);
    L.push('');
  }

  L.push('## Pieces', '');
  L.push('| Piece ID | Title | Project | Modality / Form | Versions | Latest submitted | Highest allocated | Canonical |', '|---|---|---|---|---|---|---|---|');
  for (const p of Object.values(state.pieces).sort((a, b) => a.id.localeCompare(b.id))) {
    const d = designations(state, p.id);
    const vs = versionsOf(state, p.id);
    const mod = state.modalities[p.modalityId]?.name || '—';
    const form = state.forms[p.formId]?.name || '—';
    L.push(`| ${p.id} | ${esc(p.title)}${p.aliases.length ? ` _(aka ${esc(p.aliases.join('; '))})_` : ''} | ${esc(state.projects[p.projectId]?.title || '—')} | ${esc(mod)} / ${esc(form)} | ${vs.map((v) => displayVersion(v.major, v.minor)).join(', ') || '—'} | ${d.latestSubmitted || '—'} | ${d.highestAllocated || '—'} | ${d.canonical ? `${d.canonical} (${p.canonical.date})` : 'Pending'} |`);
  }
  L.push('');

  L.push('## Protocol Registry', '');
  L.push('| Protocol | Level | Version | Status | Parent | Location | Migration / notes |', '|---|---|---|---|---|---|---|');
  for (const p of Object.values(state.protocols).sort((a, b) => (a.level || 9) - (b.level || 9) || a.name.localeCompare(b.name))) {
    const cur = currentProtocolVersion(p);
    L.push(`| ${esc(p.name)}${p.acronym ? ` (${p.acronym})` : ''} | ${LEVELS[p.level] ? LEVELS[p.level].split(' — ')[0] : p.level} | ${cur ? cur.version : 'Not yet established'} | ${p.status} | ${esc(state.protocols[p.parentId]?.acronym || state.protocols[p.parentId]?.name || '—')} | ${esc(p.location || '—')} | ${esc(p.migration || p.compatibility || '—')} |`);
  }
  L.push('');

  L.push('## Modality Registry', '');
  L.push('| Modality | Protocol | Status | Registered |', '|---|---|---|---|');
  for (const m of Object.values(state.modalities)) {
    L.push(`| ${esc(m.name)} | ${esc(state.protocols[m.protocolId]?.name || '—')} | ${m.status} | ${m.registeredAt.slice(0, 10)} |`);
  }
  L.push('');

  L.push('## Universal Form Lookup', '');
  L.push('_Reference only — each modality protocol’s form registry is authoritative (MIDP 7.2)._', '');
  L.push('| Form | Parent modality | Form protocol | Status |', '|---|---|---|---|');
  for (const f of Object.values(state.forms)) {
    L.push(`| ${esc(f.name)} | ${esc(state.modalities[f.modalityId]?.name || '—')} | ${esc(state.protocols[f.protocolId]?.name || '—')} | ${f.status} |`);
  }
  L.push('');
  return L.join('\n');
}
