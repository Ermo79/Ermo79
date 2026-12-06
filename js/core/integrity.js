// Integrity and quality control — PCP 6.6, MIDP Part XII.
// Returns findings; never "fixes" anything silently.

import { isPieceId, isVersionId, parseVersionId } from './ids.js';
import { sha256 } from './sha256.js';
import { versionsOf, designations } from './model.js';

const f = (severity, code, message, target) => ({ severity, code, message, target });

export function runIntegrity(state, { verifyHashes = true } = {}) {
  const out = [];
  const pieces = Object.values(state.pieces);

  // Identifier integrity (MIDP 12.2).
  for (const p of pieces) {
    if (!isPieceId(p.id)) out.push(f('error', 'BAD_PIECE_ID', `Piece “${p.title}” has an invalid Piece ID (${p.id}).`, { type: 'piece', id: p.id }));
    if (p.projectId && !state.projects[p.projectId]) out.push(f('error', 'BROKEN_REF', `Piece ${p.id} references a missing project.`, { type: 'piece', id: p.id }));
    if (p.formId && !state.forms[p.formId]) out.push(f('error', 'BROKEN_REF', `Piece ${p.id} references a missing form.`, { type: 'piece', id: p.id }));
    if (p.modalityId && !state.modalities[p.modalityId]) out.push(f('error', 'BROKEN_REF', `Piece ${p.id} references a missing modality.`, { type: 'piece', id: p.id }));
    if (!p.modalityId) out.push(f('info', 'NO_MODALITY', `Piece ${p.id} “${p.title}” has no modality assigned.`, { type: 'piece', id: p.id }));
    if (!p.formId) out.push(f('info', 'NO_FORM', `Piece ${p.id} “${p.title}” has no form assigned.`, { type: 'piece', id: p.id }));

    const vs = versionsOf(state, p.id);
    if (!vs.length) out.push(f('info', 'NO_VERSIONS', `Piece ${p.id} “${p.title}” has no registered versions yet.`, { type: 'piece', id: p.id }));
    const d = designations(state, p.id);
    if (vs.length && !p.canonical) out.push(f('info', 'CANONICAL_PENDING', `Canonical version for ${p.id} “${p.title}” is pending author designation.`, { type: 'piece', id: p.id }));
    if (p.canonical) {
      const cv = state.versions[p.canonical.versionId];
      if (!cv || cv.pieceId !== p.id) out.push(f('error', 'BROKEN_REF', `Canonical designation for ${p.id} points to a missing version.`, { type: 'piece', id: p.id }));
      if (!p.canonical.confirmedBy || !p.canonical.date) out.push(f('error', 'CANONICAL_UNCONFIRMED', `Canonical designation for ${p.id} lacks author confirmation or date.`, { type: 'piece', id: p.id }));
    }
    if (vs.length > 1 && !d.chronologyComplete) {
      out.push(f('info', 'CHRONOLOGY_INCOMPLETE', `Some versions of ${p.id} have no creation date, so the latest chronological version is not fully established.`, { type: 'piece', id: p.id }));
    }
  }

  // Version integrity (MIDP 12.3).
  const hashes = new Map();
  for (const v of Object.values(state.versions)) {
    const t = { type: 'version', id: v.id };
    if (!isVersionId(v.id)) { out.push(f('error', 'BAD_VERSION_ID', `Invalid Version ID ${v.id}.`, t)); continue; }
    const parsed = parseVersionId(v.id);
    if (parsed.pieceId !== v.pieceId || parsed.major !== v.major || parsed.minor !== v.minor) {
      out.push(f('error', 'VERSION_ID_MISMATCH', `Version ID ${v.id} does not match its recorded piece or numbers.`, t));
    }
    if (!state.pieces[v.pieceId]) out.push(f('error', 'ORPHAN_VERSION', `Version ${v.id} belongs to a missing piece.`, t));
    for (const key of ['sourceVersionId', 'chronologicalPredecessorId']) {
      if (v[key] && !state.versions[v[key]]) out.push(f('error', 'BROKEN_REF', `Version ${v.id} references a missing ${key === 'sourceVersionId' ? 'source version' : 'chronological predecessor'}.`, t));
    }
    if (v.manuscript.text) {
      if (verifyHashes && sha256(v.manuscript.text) !== v.manuscript.hash) out.push(f('error', 'MANUSCRIPT_CHANGED', `Manuscript for ${v.id} no longer matches its recorded fingerprint.`, t));
      const other = hashes.get(v.manuscript.hash);
      if (other && state.versions[other].pieceId === v.pieceId) out.push(f('warning', 'DUPLICATE_TEXT', `${v.id} has the same manuscript as ${other}.`, t));
      else hashes.set(v.manuscript.hash, v.id);
    } else {
      out.push(f('warning', 'MANUSCRIPT_UNAVAILABLE', `Manuscript for ${v.id} is not stored (${v.manuscript.availability}). The version exists; its text is unavailable.`, t));
    }
    if (v.manuscript.availability === 'Damaged' || v.manuscript.availability === 'Incomplete') {
      out.push(f('warning', 'MANUSCRIPT_LIMITED', `Manuscript for ${v.id} is marked ${v.manuscript.availability}.`, t));
    }
    if (!v.sourceVersionId && !v.lineageKnown && (v.major > 1 || v.minor > 0)) {
      out.push(f('info', 'LINEAGE_UNRESOLVED', `Source lineage of ${v.id} is not recorded [UNRESOLVED].`, t));
    }
    if (!v.originalCreationDate && !v.authorStatedDate) {
      out.push(f('info', 'NO_CREATION_DATE', `${v.id} has no creation date recorded.`, t));
    }
  }

  // Records (PCP 4.3).
  for (const r of state.records) {
    if (r.label === 'ESTABLISHED' && r.verification !== 'Direct' && r.verification !== 'Author') {
      out.push(f('error', 'RULE_4_3_1', 'An [ESTABLISHED] record lacks (Direct) or (Author) verification.', r.target));
    }
    if (r.supersededBy && !state.records.some((x) => x.id === r.supersededBy)) {
      out.push(f('error', 'BROKEN_REF', 'A superseded record points to a missing replacement.', r.target));
    }
  }

  // Protocols (MIDP 12.5).
  for (const p of Object.values(state.protocols)) {
    const t = { type: 'protocol', id: p.id };
    if (p.parentId && !state.protocols[p.parentId]) out.push(f('error', 'BROKEN_REF', `${p.name} references a missing parent protocol.`, t));
    if (!p.versions.length && !['Proposed', 'Registered'].includes(p.status)) out.push(f('warning', 'NO_VERSION', `${p.name} has no recorded version.`, t));
    if (!p.location && p.versions.length) out.push(f('info', 'NO_LOCATION', `${p.name}: authoritative document location not recorded.`, t));
  }
  for (const m of Object.values(state.modalities)) {
    if (m.protocolId && !state.protocols[m.protocolId]) out.push(f('error', 'BROKEN_REF', `Modality ${m.name} references a missing protocol.`, { type: 'modality', id: m.id }));
  }
  for (const fm of Object.values(state.forms)) {
    if (!state.modalities[fm.modalityId]) out.push(f('error', 'BROKEN_REF', `Form ${fm.name} references a missing modality.`, { type: 'form', id: fm.id }));
    if (fm.protocolId && !state.protocols[fm.protocolId]) out.push(f('error', 'BROKEN_REF', `Form ${fm.name} references a missing protocol.`, { type: 'form', id: fm.id }));
  }

  // Open issues.
  for (const i of state.issues) {
    if (!i.resolution) out.push(f('info', i.kind === 'question' ? 'OPEN_QUESTION' : 'OPEN_ISSUE', `${i.kind === 'question' ? 'Question for the author' : 'Unresolved'}: ${i.text}`, i.target));
  }

  // Snapshot chain (MIDP 12.6).
  const ids = new Set();
  for (const s of state.snapshots) {
    if (ids.has(s.id)) out.push(f('error', 'SNAPSHOT_COLLISION', `Duplicate snapshot identifier ${s.id}.`, { type: 'snapshot', id: s.id }));
    ids.add(s.id);
  }

  const order = { error: 0, warning: 1, info: 2 };
  return out.sort((a, b) => order[a.severity] - order[b.severity]);
}

export function findingsFor(findings, target) {
  return findings.filter((x) => x.target && x.target.type === target.type && x.target.id === target.id);
}
