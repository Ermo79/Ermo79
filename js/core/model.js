// The registry model. Every function here enforces PCP/MIDP rules and writes an
// append-only audit entry. Functions mutate the `state` they are given; the store
// passes them a draft copy and only saves it if the operation succeeds.

import {
  isPieceId, pieceIdFromNumber, pieceIdToNumber, formatVersionId, parseVersionId,
  displayVersion, compareVersionNumbers, newInternalId, MAX_VERSION_PART,
} from './ids.js';
import { sha256 } from './sha256.js';
import { compareTexts, diffStats, normalizeTitle, titleSimilarity, wordCount } from './text.js';
import {
  LABELS, VERIFICATIONS, PROTOCOL_STATUSES, MODALITY_STATUSES, VERSION_STATUSES,
  MANUSCRIPT_AVAILABILITY, ISSUE_KINDS, STAGE_ZERO_MODES,
} from './vocab.js';

export const SCHEMA_VERSION = 1;
export const SIMILAR_TITLE_THRESHOLD = 0.72;

export class ProtocolError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'ProtocolError';
    this.code = code;
    this.details = details;
  }
}

const fail = (code, message, details) => { throw new ProtocolError(code, message, details); };
const clean = (s) => (typeof s === 'string' ? s.trim() : s);
const list = (v) => (Array.isArray(v) ? v : String(v || '').split(/[\n,;]/)).map((x) => String(x).trim()).filter(Boolean);
const dateOnly = (iso) => (iso ? String(iso).slice(0, 10) : null);

function ctxOf(ctx = {}) {
  return { now: ctx.now || new Date().toISOString(), actor: ctx.actor || 'Author' };
}

function audit(state, ctx, action, summary, target) {
  state.audit.push({ id: newInternalId('aud'), at: ctx.now, actor: ctx.actor, action, summary, target: target || null });
}

// ───────────────────────────── State ─────────────────────────────

export function createEmptyState(ctx) {
  const c = ctxOf(ctx);
  return {
    schema: SCHEMA_VERSION,
    meta: { createdAt: c.now, author: 'Jeremy M. Smith', pieceCounter: 1, lastBackupAt: null },
    projects: {},
    pieces: {},
    versions: {},
    comparisons: [],
    records: [],
    issues: [],
    protocols: {},
    modalities: {},
    forms: {},
    snapshots: [],
    sessions: [],
    audit: [],
  };
}

// ──────────────────────── Identity checks ────────────────────────

/** MIDP 4.4 — check a title against existing titles and aliases before registering. */
export function identityCheck(state, title, { kind = 'piece', excludeId } = {}) {
  const coll = kind === 'project' ? state.projects : state.pieces;
  const n = normalizeTitle(title);
  const exact = [];
  const alias = [];
  const similar = [];
  if (!n) return { exact, alias, similar };
  for (const item of Object.values(coll)) {
    if (item.id === excludeId) continue;
    if (normalizeTitle(item.title) === n) { exact.push(item.id); continue; }
    if ((item.aliases || []).some((a) => normalizeTitle(a) === n)) { alias.push(item.id); continue; }
    const score = Math.max(titleSimilarity(title, item.title), ...(item.aliases || []).map((a) => titleSimilarity(title, a)));
    if (score >= SIMILAR_TITLE_THRESHOLD) similar.push({ id: item.id, score: Math.round(score * 100) / 100 });
  }
  similar.sort((a, b) => b.score - a.score);
  return { exact, alias, similar };
}

function enforceIdentity(state, title, kind, confirmedNew) {
  const check = identityCheck(state, title, { kind });
  const what = kind === 'project' ? 'project' : 'piece';
  if (check.exact.length || check.alias.length) {
    const id = check.exact[0] || check.alias[0];
    fail('IDENTITY_EXISTS', `“${title}” matches an existing ${what} (${id}). Open the existing record instead of registering a duplicate.`, check);
  }
  if (check.similar.length && !confirmedNew) {
    fail('IDENTITY_VERIFY', `“${title}” is similar to an existing ${what}. Confirm it is genuinely new before registering.`, check);
  }
  return check;
}

// ─────────────────────────── Projects ───────────────────────────

export function registerProject(state, input, ctx) {
  const c = ctxOf(ctx);
  const title = clean(input.title);
  if (!title) fail('REQUIRED', 'A project title is required.');
  enforceIdentity(state, title, 'project', input.identityConfirmed);
  const id = newInternalId('prj');
  state.projects[id] = {
    id,
    title,
    projectId: null, // MIDP 4.2 — Project ID convention not yet established.
    aliases: list(input.aliases),
    description: clean(input.description) || '',
    category: clean(input.category) || '',
    status: input.status || 'Active',
    modalityIds: list(input.modalityIds),
    relatedProjectIds: list(input.relatedProjectIds),
    location: clean(input.location) || '',
    titleHistory: [],
    registeredAt: c.now,
    updatedAt: c.now,
  };
  audit(state, c, 'project.register', `Registered project “${title}”`, { type: 'project', id });
  return id;
}

export function updateProject(state, id, patch, ctx) {
  const c = ctxOf(ctx);
  const p = state.projects[id] || fail('NOT_FOUND', 'Project not found.');
  const changes = [];
  if (patch.title !== undefined && clean(patch.title) !== p.title) {
    const title = clean(patch.title);
    if (!title) fail('REQUIRED', 'A project title is required.');
    const check = identityCheck(state, title, { kind: 'project', excludeId: id });
    if (check.exact.length || check.alias.length) fail('IDENTITY_EXISTS', `Another project already uses “${title}”.`, check);
    if (!p.aliases.includes(p.title)) p.aliases.push(p.title);
    p.titleHistory.push({ title: p.title, until: c.now });
    changes.push(`title “${p.title}” → “${title}” (previous title kept as alias)`);
    p.title = title;
  }
  for (const key of ['description', 'category', 'status', 'location']) {
    if (patch[key] !== undefined && clean(patch[key]) !== p[key]) {
      changes.push(`${key} updated`);
      p[key] = clean(patch[key]);
    }
  }
  for (const key of ['aliases', 'modalityIds', 'relatedProjectIds']) {
    if (patch[key] !== undefined) {
      const next = list(patch[key]);
      if (key === 'aliases') for (const old of p.titleHistory) if (!next.includes(old.title)) next.push(old.title);
      if (JSON.stringify(next) !== JSON.stringify(p[key])) { changes.push(`${key} updated`); p[key] = next; }
    }
  }
  if (!changes.length) return id;
  p.updatedAt = c.now;
  audit(state, c, 'project.update', `Project “${p.title}”: ${changes.join('; ')}`, { type: 'project', id });
  return id;
}

// ──────────────────────────── Pieces ────────────────────────────

/** PCP 5.2/5.3 — register a genuinely new piece and allocate its permanent Piece ID. */
export function registerPiece(state, input, ctx) {
  const c = ctxOf(ctx);
  const title = clean(input.title);
  if (!title) fail('REQUIRED', 'A piece title is required.');
  if (input.projectId && !state.projects[input.projectId]) fail('NOT_FOUND', 'Parent project not found.');
  if (input.formId && !state.forms[input.formId]) fail('NOT_FOUND', 'Form not found.');
  if (input.modalityId && !state.modalities[input.modalityId]) fail('NOT_FOUND', 'Modality not found.');
  if (input.formId && input.modalityId && state.forms[input.formId].modalityId !== input.modalityId) {
    fail('FORM_MODALITY', 'That form is not registered under the selected modality.');
  }
  enforceIdentity(state, title, 'piece', input.identityConfirmed);

  let id;
  const legacy = clean(input.legacyPieceId);
  if (legacy) {
    // PCP 13.4 — preserve existing Piece IDs during migration.
    id = legacy.toUpperCase();
    if (!isPieceId(id)) fail('INVALID_ID', 'A Piece ID must be exactly 10 characters, 0–9 and A–Z.');
    if (state.pieces[id]) fail('ID_IN_USE', `Piece ID ${id} is already assigned.`);
    state.meta.pieceCounter = Math.max(state.meta.pieceCounter, pieceIdToNumber(id) + 1);
  } else {
    do { id = pieceIdFromNumber(state.meta.pieceCounter++); } while (state.pieces[id]);
  }

  const modalityId = input.modalityId || (input.formId ? state.forms[input.formId].modalityId : null);
  state.pieces[id] = {
    id,
    title,
    aliases: list(input.aliases),
    titleHistory: [],
    projectId: input.projectId || null,
    modalityId: modalityId || null,
    formId: input.formId || null,
    genre: clean(input.genre) || '',
    status: input.status || 'In development',
    location: clean(input.location) || '',
    components: [],
    canonical: null,
    canonicalHistory: [],
    registeredAt: c.now,
    updatedAt: c.now,
    legacyId: Boolean(legacy),
  };
  audit(state, c, 'piece.register', `Registered piece “${title}” with Piece ID ${id}${legacy ? ' (preserved legacy ID)' : ''}`, { type: 'piece', id });
  return id;
}

/** PCP 5.3 — a renamed piece keeps its Piece ID; the previous title becomes a searchable alias. */
export function renamePiece(state, id, newTitle, ctx) {
  const c = ctxOf(ctx);
  const p = state.pieces[id] || fail('NOT_FOUND', 'Piece not found.');
  const title = clean(newTitle);
  if (!title) fail('REQUIRED', 'A title is required.');
  if (title === p.title) return id;
  const check = identityCheck(state, title, { kind: 'piece', excludeId: id });
  if (check.exact.length || check.alias.length) {
    fail('IDENTITY_EXISTS', `Another piece (${check.exact[0] || check.alias[0]}) already uses “${title}”.`, check);
  }
  if (!p.aliases.includes(p.title)) p.aliases.push(p.title);
  p.aliases = p.aliases.filter((a) => a !== title);
  p.titleHistory.push({ title: p.title, until: c.now });
  audit(state, c, 'piece.rename', `Renamed ${id} “${p.title}” → “${title}” (Piece ID unchanged; previous title kept as alias)`, { type: 'piece', id });
  p.title = title;
  p.updatedAt = c.now;
  return id;
}

export function updatePiece(state, id, patch, ctx) {
  const c = ctxOf(ctx);
  const p = state.pieces[id] || fail('NOT_FOUND', 'Piece not found.');
  if (patch.title !== undefined && clean(patch.title) !== p.title) renamePiece(state, id, patch.title, c);
  const changes = [];
  if (patch.projectId !== undefined && (patch.projectId || null) !== p.projectId) {
    if (patch.projectId && !state.projects[patch.projectId]) fail('NOT_FOUND', 'Project not found.');
    changes.push('parent project changed'); p.projectId = patch.projectId || null;
  }
  if (patch.formId !== undefined && (patch.formId || null) !== p.formId) {
    if (patch.formId && !state.forms[patch.formId]) fail('NOT_FOUND', 'Form not found.');
    changes.push('form changed'); p.formId = patch.formId || null;
    if (p.formId) p.modalityId = state.forms[p.formId].modalityId;
  }
  if (patch.modalityId !== undefined && (patch.modalityId || null) !== p.modalityId) {
    if (p.formId && patch.modalityId !== state.forms[p.formId].modalityId) {
      fail('FORM_MODALITY', 'The modality must match the modality of the selected form.');
    }
    changes.push('modality changed'); p.modalityId = patch.modalityId || null;
  }
  for (const key of ['status', 'location', 'genre']) {
    if (patch[key] !== undefined && clean(patch[key]) !== p[key]) { changes.push(`${key} updated`); p[key] = clean(patch[key]); }
  }
  if (patch.aliases !== undefined) {
    const next = list(patch.aliases);
    for (const old of p.titleHistory) if (!next.includes(old.title)) next.push(old.title); // former titles stay
    if (JSON.stringify(next) !== JSON.stringify(p.aliases)) { changes.push('aliases updated'); p.aliases = next; }
  }
  if (!changes.length) return id;
  p.updatedAt = c.now;
  audit(state, c, 'piece.update', `Piece ${id}: ${changes.join('; ')}`, { type: 'piece', id });
  return id;
}

/** PCP 5.1 / MIDP 9.3 — components stay attached to their parent piece. */
export function addComponent(state, pieceId, input, ctx) {
  const c = ctxOf(ctx);
  const p = state.pieces[pieceId] || fail('NOT_FOUND', 'Piece not found.');
  const title = clean(input.title);
  if (!title) fail('REQUIRED', 'A component title or description is required.');
  if (input.modalityId && !state.modalities[input.modalityId]) fail('NOT_FOUND', 'Modality not found.');
  if (input.formId && !state.forms[input.formId]) fail('NOT_FOUND', 'Form not found.');
  const comp = {
    id: newInternalId('cmp'),
    title,
    modalityId: input.modalityId || null,
    formId: input.formId || null,
    representations: list(input.representations), // e.g. "Written score (PDF)", "MIDI", "Recording (WAV)"
    location: clean(input.location) || '',
    notes: clean(input.notes) || '',
    registeredAt: c.now,
  };
  p.components.push(comp);
  p.updatedAt = c.now;
  audit(state, c, 'component.add', `Added component “${title}” to ${pieceId}`, { type: 'piece', id: pieceId });
  return comp.id;
}

// ─────────────────────────── Versions ───────────────────────────

export function versionsOf(state, pieceId) {
  return Object.values(state.versions)
    .filter((v) => v.pieceId === pieceId)
    .sort(compareVersionNumbers);
}

/** PCP 5.7 — next available identifier. Existing IDs are never reused. */
export function nextVersionNumbers(state, pieceId, kind = 'major') {
  const vs = versionsOf(state, pieceId);
  if (!vs.length) return { major: 1, minor: 0 };
  const top = vs[vs.length - 1];
  if (kind === 'minor') {
    if (top.minor >= MAX_VERSION_PART) fail('VERSION_RANGE', 'No minor numbers remain under this major version.');
    return { major: top.major, minor: top.minor + 1 };
  }
  if (top.major >= MAX_VERSION_PART) fail('VERSION_RANGE', 'No major version numbers remain.');
  return { major: top.major + 1, minor: 0 };
}

/**
 * Submit a manuscript for a piece (PCP 5.4–5.10, 8.3).
 * The text is compared with every registered version first; an identical
 * resubmission does not create a version, but the comparison is recorded.
 */
export function submitVersion(state, input, ctx) {
  const c = ctxOf(ctx);
  const piece = state.pieces[input.pieceId] || fail('NOT_FOUND', 'Piece not found.');
  const text = typeof input.text === 'string' ? input.text : '';
  const availability = input.availability || (text ? 'Complete' : 'Unavailable');
  if (!MANUSCRIPT_AVAILABILITY.includes(availability)) fail('INVALID', 'Unknown manuscript availability.');
  if (!text && availability === 'Complete') fail('REQUIRED', 'A complete manuscript needs its text. Otherwise mark it Unavailable, Incomplete or Damaged.');

  const existing = versionsOf(state, piece.id);

  // PCP 5.8 — compare before assigning.
  if (text) {
    for (const v of existing) {
      if (!v.manuscript.text) continue;
      const result = compareTexts(v.manuscript.text, text);
      if (result === 'identical') {
        const cmpId = recordComparison(state, c, {
          pieceId: piece.id, a: v.id, b: null, result: 'identical',
          summary: `Submitted manuscript is identical to ${v.id} (${displayVersion(v.major, v.minor)}). No new Version ID assigned.`,
        });
        audit(state, c, 'version.identical', `Identical resubmission for ${piece.id} matched ${v.id}; no version created`, { type: 'version', id: v.id });
        return { outcome: 'identical', versionId: v.id, comparisonId: cmpId };
      }
      if (result === 'whitespace-only' && !input.acceptWhitespaceDifference) {
        fail('WHITESPACE_ONLY', `The submitted text differs from ${v.id} only in whitespace or line endings. Confirm whether this is a distinct version.`, { versionId: v.id });
      }
    }
  }

  // Allocate.
  let nums;
  if (input.kind === 'manual') {
    nums = { major: Number(input.major), minor: Number(input.minor) };
    if (!Number.isInteger(nums.major) || nums.major < 1 || nums.major > MAX_VERSION_PART ||
        !Number.isInteger(nums.minor) || nums.minor < 0 || nums.minor > MAX_VERSION_PART) {
      fail('INVALID', 'Major must be 1–999 and minor 0–999.');
    }
  } else {
    nums = nextVersionNumbers(state, piece.id, input.kind === 'minor' ? 'minor' : 'major');
  }
  const id = formatVersionId(piece.id, nums.major, nums.minor);
  if (state.versions[id]) fail('ID_IN_USE', `Version ID ${id} is already allocated and cannot be reused.`);

  for (const key of ['sourceVersionId', 'chronologicalPredecessorId']) {
    const ref = input[key];
    if (ref && (!state.versions[ref] || state.versions[ref].pieceId !== piece.id)) {
      fail('NOT_FOUND', `${key === 'sourceVersionId' ? 'Source version' : 'Chronological predecessor'} must be a registered version of this piece.`);
    }
  }
  const status = input.status || 'Working';
  if (!VERSION_STATUSES.includes(status)) fail('INVALID', 'Unknown version status.');

  const seq = existing.reduce((m, v) => Math.max(m, v.submissionSeq || 0), 0) + 1;
  state.versions[id] = {
    id,
    pieceId: piece.id,
    major: nums.major,
    minor: nums.minor,
    submissionSeq: seq,
    registeredAt: c.now,
    originalCreationDate: clean(input.originalCreationDate) || null,
    originalCreationDateSource: clean(input.originalCreationDateSource) || '',
    authorStatedDate: clean(input.authorStatedDate) || null,
    chronologicalPosition: clean(input.chronologicalPosition) || '',
    sourceVersionId: input.sourceVersionId || null,
    lineageKnown: Boolean(input.sourceVersionId) || Boolean(input.lineageNone),
    chronologicalPredecessorId: input.chronologicalPredecessorId || null,
    status,
    location: clean(input.location) || '',
    provenance: {
      sourceType: clean(input.sourceType) || '',
      filename: clean(input.sourceFilename) || '',
      sourceDate: clean(input.sourceDate) || null,
      note: clean(input.provenanceNote) || '',
    },
    manuscript: {
      text, // preserved exactly as supplied (PCP 6.4)
      hash: text ? sha256(text) : null,
      words: wordCount(text),
      chars: text.length,
      availability,
      limitation: clean(input.limitation) || '',
    },
    corrections: [],
  };

  // PCP 9.1 — comparison record against the source version (or the previous highest).
  const base = input.sourceVersionId ? state.versions[input.sourceVersionId] : existing[existing.length - 1];
  let comparisonId = null;
  if (base) {
    const stats = base.manuscript.text && text ? diffStats(base.manuscript.text, text) : null;
    comparisonId = recordComparison(state, c, {
      pieceId: piece.id, a: base.id, b: id, result: stats ? 'different' : 'not-comparable',
      stats,
      summary: stats
        ? `${id} compared with ${base.id}: ${stats.wordDelta >= 0 ? '+' : ''}${stats.wordDelta} words, ${stats.paragraphsAddedOrChanged} paragraph(s) added or changed, ${stats.paragraphsRemovedOrChanged} removed or changed.`
        : `${id} could not be compared with ${base.id} because one manuscript is unavailable.`,
    });
  }
  piece.updatedAt = c.now;
  audit(state, c, 'version.register', `Registered ${id} (${displayVersion(nums.major, nums.minor)}) for “${piece.title}”`, { type: 'version', id });
  return { outcome: 'registered', versionId: id, comparisonId };
}

function recordComparison(state, c, { pieceId, a, b, result, stats = null, summary }) {
  const id = newInternalId('cmp');
  state.comparisons.push({ id, pieceId, a, b, result, stats, summary, at: c.now, notes: '' });
  return id;
}

const CORRECTABLE_VERSION_FIELDS = [
  'originalCreationDate', 'originalCreationDateSource', 'authorStatedDate', 'chronologicalPosition',
  'sourceVersionId', 'chronologicalPredecessorId', 'status', 'location',
];

/**
 * PCP 3.5 / MIDP 12.2 — version records are not silently overwritten.
 * Metadata may be changed only through an explicit, reasoned correction that keeps the old value.
 * The manuscript itself can never be corrected — submit a new version instead.
 */
export function correctVersion(state, versionId, { field, value, reason }, ctx) {
  const c = ctxOf(ctx);
  const v = state.versions[versionId] || fail('NOT_FOUND', 'Version not found.');
  if (!CORRECTABLE_VERSION_FIELDS.includes(field)) fail('IMMUTABLE', `“${field}” cannot be corrected. Manuscripts and Version IDs are immutable.`);
  if (!clean(reason)) fail('REQUIRED', 'A correction must state its reason.');
  let next = clean(value) || null;
  if (field === 'sourceVersionId' || field === 'chronologicalPredecessorId') {
    if (next && (!state.versions[next] || state.versions[next].pieceId !== v.pieceId)) fail('NOT_FOUND', 'Referenced version must belong to the same piece.');
    if (next === versionId) fail('INVALID', 'A version cannot reference itself.');
  }
  if (field === 'status' && !VERSION_STATUSES.includes(next)) fail('INVALID', 'Unknown version status.');
  const previous = v[field] ?? null;
  if (previous === next) return null;
  v.corrections.push({ id: newInternalId('cor'), field, previous, value: next, reason: clean(reason), at: c.now, by: c.actor });
  v[field] = next;
  if (field === 'sourceVersionId') v.lineageKnown = Boolean(next) || v.lineageKnown;
  audit(state, c, 'version.correct', `Correction to ${versionId}: ${field} “${previous ?? '—'}” → “${next ?? '—'}” (${clean(reason)})`, { type: 'version', id: versionId });
  return v.corrections[v.corrections.length - 1].id;
}

/** PCP 5.9 — only the author designates canonical; confirmation and date are recorded. */
export function designateCanonical(state, pieceId, versionId, { authorConfirmed, confirmedBy, date, note }, ctx) {
  const c = ctxOf(ctx);
  const p = state.pieces[pieceId] || fail('NOT_FOUND', 'Piece not found.');
  const v = state.versions[versionId];
  if (!v || v.pieceId !== pieceId) fail('NOT_FOUND', 'That version does not belong to this piece.');
  if (authorConfirmed !== true) fail('AUTHOR_ONLY', 'Only the author can designate a canonical version. Author confirmation is required.');
  if (!clean(confirmedBy)) fail('REQUIRED', 'Record who confirmed the designation.');
  if (p.canonical) p.canonicalHistory.push({ ...p.canonical, endedAt: c.now });
  p.canonical = { versionId, confirmedBy: clean(confirmedBy), date: clean(date) || dateOnly(c.now), note: clean(note) || '', recordedAt: c.now };
  p.updatedAt = c.now;
  audit(state, c, 'piece.canonical', `${clean(confirmedBy)} designated ${versionId} as canonical for “${p.title}”`, { type: 'piece', id: pieceId });
}

export function withdrawCanonical(state, pieceId, { authorConfirmed, confirmedBy, reason }, ctx) {
  const c = ctxOf(ctx);
  const p = state.pieces[pieceId] || fail('NOT_FOUND', 'Piece not found.');
  if (!p.canonical) return;
  if (authorConfirmed !== true) fail('AUTHOR_ONLY', 'Only the author can withdraw a canonical designation.');
  p.canonicalHistory.push({ ...p.canonical, endedAt: c.now, endedReason: clean(reason) || '' , endedBy: clean(confirmedBy) || c.actor });
  p.canonical = null;
  audit(state, c, 'piece.canonical.withdraw', `Canonical designation withdrawn for “${p.title}” — now pending`, { type: 'piece', id: pieceId });
}

/** PCP 5.6 / MIDP 9.4 — independent designations, never collapsed into one label. */
export function designations(state, pieceId) {
  const vs = versionsOf(state, pieceId);
  const p = state.pieces[pieceId];
  if (!vs.length) {
    return { latestSubmitted: null, latestChronological: null, chronologyComplete: true, highestAllocated: null, canonical: p?.canonical?.versionId || null };
  }
  const latestSubmitted = vs.reduce((a, b) => ((b.submissionSeq || 0) > (a.submissionSeq || 0) ? b : a)).id;
  const highestAllocated = vs[vs.length - 1].id;
  const dated = vs.filter((v) => v.originalCreationDate || v.authorStatedDate);
  const key = (v) => v.originalCreationDate || v.authorStatedDate;
  const latestChronological = dated.length ? dated.reduce((a, b) => (key(b) > key(a) ? b : a)).id : null;
  return {
    latestSubmitted,
    latestChronological,
    chronologyComplete: dated.length === vs.length,
    highestAllocated,
    canonical: p?.canonical?.versionId || null,
  };
}

// ──────────────────── Information records (PCP Part IV) ────────────────────

export function validateRecord(input) {
  const label = input.label;
  if (!LABELS.includes(label)) fail('INVALID_LABEL', 'Choose a classification label.');
  if (!clean(input.text)) fail('REQUIRED', 'The record needs content.');
  const ver = input.verification || null;
  if (ver && !VERIFICATIONS.includes(ver)) fail('INVALID', 'Unknown verification tag.');
  // PCP 4.3 rule 1.
  if (label === 'ESTABLISHED' && ver !== 'Direct' && ver !== 'Author') {
    fail('RULE_4_3_1', '[ESTABLISHED] requires (Direct) or (Author) verification.');
  }
  // PCP 4.2 — (Carried: source, date).
  if (ver === 'Carried' && (!clean(input.carriedSource) || !clean(input.carriedDate))) {
    fail('RULE_4_2', '(Carried) information must state its source and date.');
  }
  if (label === 'SUPERSEDED') {
    fail('USE_SUPERSEDE', 'Records become [SUPERSEDED] by superseding them with a later record, so the relationship is preserved.');
  }
}

function resolveTarget(state, target) {
  if (!target || target.type === 'portfolio') return { type: 'portfolio', id: null };
  const coll = { project: state.projects, piece: state.pieces, version: state.versions, protocol: state.protocols, modality: state.modalities, form: state.forms }[target.type];
  if (!coll || !coll[target.id]) fail('NOT_FOUND', 'Record target not found.');
  return { type: target.type, id: target.id };
}

export function addRecord(state, input, ctx) {
  const c = ctxOf(ctx);
  validateRecord(input);
  const target = resolveTarget(state, input.target);
  const rec = {
    id: newInternalId('rec'),
    target,
    label: input.label,
    verbatim: Boolean(input.verbatim),
    kind: input.kind === 'decision' ? 'decision' : 'note',
    verification: input.verification || null,
    carriedSource: clean(input.carriedSource) || '',
    carriedDate: clean(input.carriedDate) || '',
    text: input.verbatim ? input.text : clean(input.text), // [VERBATIM] text is kept exactly
    context: clean(input.context) || '',
    source: clean(input.source) || '',
    createdAt: c.now,
    createdBy: c.actor,
    supersededBy: null,
    supersedes: input.supersedes || null,
  };
  state.records.push(rec);
  audit(state, c, 'record.add', `Added [${rec.label}]${rec.verbatim ? ' [VERBATIM]' : ''} ${rec.kind} to ${target.type}${target.id ? ` ${target.id}` : ''}`, target);
  return rec.id;
}

/** PCP 4.3 rules 14, 23 — the earlier record stays, explicitly marked as superseded. */
export function supersedeRecord(state, recordId, input, ctx) {
  const c = ctxOf(ctx);
  const old = state.records.find((r) => r.id === recordId) || fail('NOT_FOUND', 'Record not found.');
  if (old.supersededBy) fail('ALREADY_SUPERSEDED', 'This record has already been superseded.');
  const newId = addRecord(state, { ...input, target: old.target, supersedes: old.id }, c);
  old.supersededBy = newId;
  old.supersededAt = c.now;
  audit(state, c, 'record.supersede', `Record [${old.label}] superseded by a later record`, old.target);
  return newId;
}

export function effectiveLabel(rec) {
  return rec.supersededBy ? 'SUPERSEDED' : rec.label;
}

// ─────────────── Issues, questions and resolution log (PCP 4.4, 9.3) ───────────────

export function addIssue(state, input, ctx) {
  const c = ctxOf(ctx);
  if (!ISSUE_KINDS[input.kind]) fail('INVALID', 'Unknown issue kind.');
  if (!clean(input.text)) fail('REQUIRED', 'Describe the question or conflict.');
  const target = resolveTarget(state, input.target);
  const issue = {
    id: newInternalId('iss'),
    kind: input.kind,
    target,
    text: clean(input.text),
    sources: clean(input.sources) || '',
    interpretations: clean(input.interpretations) || '',
    raisedBy: clean(input.raisedBy) || c.actor,
    createdAt: c.now,
    resolution: null,
  };
  state.issues.push(issue);
  audit(state, c, 'issue.add', `Logged ${input.kind === 'question' ? 'question for the author' : `[${input.kind === 'cross-check-gap' ? 'CROSS-CHECK-GAP' : 'UNRESOLVED'}] issue`}`, target);
  return issue.id;
}

export function resolveIssue(state, issueId, input, ctx) {
  const c = ctxOf(ctx);
  const issue = state.issues.find((i) => i.id === issueId) || fail('NOT_FOUND', 'Issue not found.');
  if (issue.resolution) fail('ALREADY_RESOLVED', 'This issue already has a recorded resolution.');
  if (input.authorConfirmed !== true) fail('AUTHOR_ONLY', 'Resolutions record an author decision and need the author’s confirmation.');
  if (!clean(input.decision)) fail('REQUIRED', 'Record the author’s decision.');
  issue.resolution = {
    decision: clean(input.decision),
    date: clean(input.date) || dateOnly(c.now),
    changes: clean(input.changes) || '',
    decidedBy: clean(input.decidedBy) || c.actor,
    recordedAt: c.now,
  };
  audit(state, c, 'issue.resolve', `Resolved issue: ${issue.text.slice(0, 80)}`, issue.target);
}

// ─────────────────────── Protocol registry (MIDP Part V) ───────────────────────

export function registerProtocol(state, input, ctx) {
  const c = ctxOf(ctx);
  const name = clean(input.name);
  if (!name) fail('REQUIRED', 'A protocol name is required.');
  if (Object.values(state.protocols).some((p) => normalizeTitle(p.name) === normalizeTitle(name))) {
    fail('IDENTITY_EXISTS', `A protocol named “${name}” is already registered.`);
  }
  const status = input.status || 'Proposed';
  if (!PROTOCOL_STATUSES.includes(status)) fail('INVALID', 'Unknown protocol status.');
  if (input.parentId && !state.protocols[input.parentId]) fail('NOT_FOUND', 'Parent protocol not found.');
  const id = input.id || newInternalId('pro');
  if (state.protocols[id]) fail('ID_IN_USE', 'Protocol identifier already in use.');
  state.protocols[id] = {
    id,
    name,
    acronym: clean(input.acronym) || '',
    level: Number(input.level ?? 0),
    parentId: input.parentId || null,
    status,
    location: clean(input.location) || '',
    dependencies: list(input.dependencies),
    related: list(input.related),
    compatibility: clean(input.compatibility) || '',
    migration: clean(input.migration) || '',
    versions: [],
    statusHistory: [{ status, at: c.now, note: 'Registered' }],
    retirement: null,
    registeredAt: c.now,
  };
  if (clean(input.version)) addProtocolVersion(state, id, input, c, { silent: true });
  audit(state, c, 'protocol.register', `Registered protocol ${name}${input.acronym ? ` (${input.acronym})` : ''} — ${status}`, { type: 'protocol', id });
  return id;
}

const SEMVER_RE = /^\d+\.\d+\.\d+$/;

/** PCP 3.3–3.5 — each version is appended; earlier version records are never overwritten. */
export function addProtocolVersion(state, protocolId, input, ctx, { silent = false } = {}) {
  const c = ctxOf(ctx);
  const p = state.protocols[protocolId] || fail('NOT_FOUND', 'Protocol not found.');
  const version = clean(input.version);
  if (!SEMVER_RE.test(version || '')) fail('INVALID_VERSION', 'Protocol versions use Major.Minor.Patch, e.g. 1.6.1.');
  if (p.versions.some((v) => v.version === version)) fail('IMMUTABLE', `Version ${version} is already recorded and cannot be overwritten.`);
  const prev = p.versions[p.versions.length - 1];
  p.versions.push({
    version,
    date: clean(input.date) || null,
    status: clean(input.versionStatus) || clean(input.status) || p.status,
    preceding: clean(input.preceding) || (prev ? prev.version : null),
    source: clean(input.source) || '',
    summary: clean(input.summary) || '',
    compatibility: clean(input.versionCompatibility) || '',
    approvalStatus: clean(input.approvalStatus) || 'Pending author approval',
    approvalDate: clean(input.approvalDate) || null,
    recordedAt: c.now,
  });
  if (!silent) audit(state, c, 'protocol.version', `${p.acronym || p.name} version ${version} recorded`, { type: 'protocol', id: protocolId });
}

export function currentProtocolVersion(p) {
  return p.versions.length ? p.versions[p.versions.length - 1] : null;
}

/** PCP 3.7–3.8 — status changes are logged; retirement keeps the full record. */
export function setProtocolStatus(state, protocolId, input, ctx) {
  const c = ctxOf(ctx);
  const p = state.protocols[protocolId] || fail('NOT_FOUND', 'Protocol not found.');
  const status = input.status;
  if (!PROTOCOL_STATUSES.includes(status)) fail('INVALID', 'Unknown protocol status.');
  if (['Active', 'Retired', 'Superseded', 'Suspended'].includes(status) && input.authorConfirmed !== true) {
    fail('AUTHOR_ONLY', `Changing a protocol to ${status} is an author decision (PCP 1.4, 3.7).`);
  }
  if (input.replacementId && !state.protocols[input.replacementId]) fail('NOT_FOUND', 'Replacement protocol not found.');
  p.statusHistory.push({ status, from: p.status, at: c.now, note: clean(input.note) || '' });
  p.status = status;
  if (status === 'Retired' || status === 'Superseded') {
    const cur = currentProtocolVersion(p);
    p.retirement = {
      date: clean(input.date) || dateOnly(c.now),
      finalVersion: cur ? cur.version : null,
      replacementId: input.replacementId || null,
      migration: clean(input.migration) || '',
    };
  }
  audit(state, c, 'protocol.status', `${p.acronym || p.name} status → ${status}`, { type: 'protocol', id: protocolId });
}

export function updateProtocolDetails(state, protocolId, patch, ctx) {
  const c = ctxOf(ctx);
  const p = state.protocols[protocolId] || fail('NOT_FOUND', 'Protocol not found.');
  const changed = [];
  for (const key of ['acronym', 'location', 'compatibility', 'migration']) {
    if (patch[key] !== undefined && clean(patch[key]) !== p[key]) { p[key] = clean(patch[key]); changed.push(key); }
  }
  for (const key of ['dependencies', 'related']) {
    if (patch[key] !== undefined) { const n = list(patch[key]); if (JSON.stringify(n) !== JSON.stringify(p[key])) { p[key] = n; changed.push(key); } }
  }
  if (patch.parentId !== undefined && (patch.parentId || null) !== p.parentId) {
    if (patch.parentId && !state.protocols[patch.parentId]) fail('NOT_FOUND', 'Parent protocol not found.');
    if (patch.parentId === protocolId) fail('INVALID', 'A protocol cannot be its own parent.');
    p.parentId = patch.parentId || null; changed.push('parent');
  }
  if (changed.length) audit(state, c, 'protocol.update', `${p.acronym || p.name}: ${changed.join(', ')} updated`, { type: 'protocol', id: protocolId });
}

// ─────────────────── Modality & form registries (MIDP VI–VII) ───────────────────

export function registerModality(state, input, ctx) {
  const c = ctxOf(ctx);
  const name = clean(input.name);
  if (!name) fail('REQUIRED', 'A modality name is required.');
  if (Object.values(state.modalities).some((m) => normalizeTitle(m.name) === normalizeTitle(name))) fail('IDENTITY_EXISTS', `Modality “${name}” is already registered.`);
  const status = input.status || 'Proposed';
  if (!MODALITY_STATUSES.includes(status)) fail('INVALID', 'Unknown modality status.');
  let protocolId = input.protocolId || null;
  if (protocolId && !state.protocols[protocolId]) fail('NOT_FOUND', 'Protocol not found.');
  if (!protocolId && input.createProtocol !== false) {
    // MIDP 6.6 — each modality has its own dedicated Modality Documentation Protocol.
    const midp = Object.values(state.protocols).find((p) => p.acronym === 'MIDP');
    protocolId = registerProtocol(state, {
      name: `${name} Modality Documentation Protocol`,
      acronym: clean(input.protocolAcronym) || '',
      level: 3,
      parentId: midp ? midp.id : null,
      status: 'Proposed',
    }, c);
  }
  const id = input.id || newInternalId('mod');
  state.modalities[id] = {
    id, name,
    identifier: clean(input.identifier) || '',
    description: clean(input.description) || '',
    protocolId,
    status,
    related: list(input.related),
    dependencies: list(input.dependencies),
    compatibility: clean(input.compatibility) || '',
    registeredAt: c.now,
    statusHistory: [{ status, at: c.now }],
  };
  audit(state, c, 'modality.register', `Registered modality ${name} — ${status}`, { type: 'modality', id });
  return id;
}

export function setRegistryStatus(state, type, id, status, { authorConfirmed, note } = {}, ctx) {
  const c = ctxOf(ctx);
  const coll = type === 'form' ? state.forms : state.modalities;
  const item = coll[id] || fail('NOT_FOUND', `${type} not found.`);
  if (!MODALITY_STATUSES.includes(status)) fail('INVALID', 'Unknown status.');
  if (['Active', 'Retired', 'Suspended'].includes(status) && authorConfirmed !== true) {
    fail('AUTHOR_ONLY', `Changing a ${type} to ${status} is an author decision.`);
  }
  item.statusHistory.push({ status, from: item.status, at: c.now, note: clean(note) || '' });
  item.status = status;
  audit(state, c, `${type}.status`, `${item.name} status → ${status}`, { type, id });
}

/** MIDP 7.4 — a form is registered under its parent modality's form registry. */
export function registerForm(state, input, ctx) {
  const c = ctxOf(ctx);
  const name = clean(input.name);
  const mod = state.modalities[input.modalityId] || fail('NOT_FOUND', 'A form must be registered under an existing modality.');
  if (!name) fail('REQUIRED', 'A form name is required.');
  if (Object.values(state.forms).some((f) => f.modalityId === mod.id && normalizeTitle(f.name) === normalizeTitle(name))) {
    fail('IDENTITY_EXISTS', `Form “${name}” is already in the ${mod.name} form registry.`);
  }
  const status = input.status || 'Proposed';
  if (!MODALITY_STATUSES.includes(status)) fail('INVALID', 'Unknown form status.');
  let protocolId = input.protocolId || null;
  if (!protocolId && input.createProtocol !== false) {
    protocolId = registerProtocol(state, {
      name: `${name} Documentation Protocol`, level: 4, parentId: mod.protocolId, status: 'Proposed',
    }, c);
  }
  const id = input.id || newInternalId('frm');
  state.forms[id] = {
    id, name,
    identifier: clean(input.identifier) || '',
    modalityId: mod.id,
    protocolId,
    status,
    related: list(input.related),
    dependencies: list(input.dependencies),
    registeredAt: c.now,
    statusHistory: [{ status, at: c.now }],
  };
  audit(state, c, 'form.register', `Registered form ${name} in the ${mod.name} form registry`, { type: 'form', id });
  return id;
}

// ─────────────────── Documentation sessions (PCP Part VII) ───────────────────

/** Records a working session's Stage Zero mode and Protocol Addition A setting (default OFF). */
export function startSession(state, input, ctx) {
  const c = ctxOf(ctx);
  if (!STAGE_ZERO_MODES.includes(input.mode)) fail('INVALID', 'Choose a Stage Zero mode.');
  const additionA = input.additionA || 'OFF';
  if (!['OFF', 'SINGLE-INPUT', 'BATCH'].includes(additionA)) fail('INVALID', 'Unknown Protocol Addition A setting.');
  for (const s of state.sessions) if (!s.endedAt) s.endedAt = c.now;
  const id = newInternalId('ses');
  state.sessions.push({ id, mode: input.mode, additionA, scope: clean(input.scope) || '', startedAt: c.now, endedAt: null });
  audit(state, c, 'session.start', `Documentation session started — Stage Zero: ${input.mode}; Addition A: ${additionA}`, null);
  return id;
}

export function endSession(state, ctx) {
  const c = ctxOf(ctx);
  const s = state.sessions.find((x) => !x.endedAt);
  if (!s) return;
  s.endedAt = c.now;
  audit(state, c, 'session.end', 'Documentation session ended', null);
}

export function activeSession(state) {
  return state.sessions.find((s) => !s.endedAt) || null;
}
