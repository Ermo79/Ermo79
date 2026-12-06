// Master Index snapshots — MIDP Part VIII.
//
// The final snapshot identifier convention is still pending author approval (MIDP 8.3).
// The app uses a clearly-labelled PROVISIONAL identifier that is unique, sortable and
// supports many snapshots on the same day: MIS-YYYYMMDD-HHMMSS-NNN, where NNN is the
// day's sequence number. Snapshots are never modified or deleted by the app.

import { runIntegrity } from './integrity.js';
import { currentProtocolVersion } from './model.js';
import { newInternalId } from './ids.js';

export const SNAPSHOT_ID_STATUS = '[WORKING] Provisional identifier — final convention pending author approval (MIDP 8.3)';

export function provisionalSnapshotId(state, nowIso) {
  const d = new Date(nowIso);
  const p2 = (n) => String(n).padStart(2, '0');
  const day = `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`;
  const time = `${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}`;
  const sameDay = state.snapshots.filter((s) => s.id.startsWith(`MIS-${day}-`)).length;
  let seq = sameDay + 1;
  let id;
  do { id = `MIS-${day}-${time}-${String(seq++).padStart(3, '0')}`; } while (state.snapshots.some((s) => s.id === id));
  return id;
}

/** Registry state without manuscript bodies (manuscripts are immutable and referenced by hash). */
export function registryView(state) {
  const versions = {};
  for (const [id, v] of Object.entries(state.versions)) {
    const { text, ...rest } = v.manuscript;
    versions[id] = { ...v, manuscript: rest };
  }
  return JSON.parse(JSON.stringify({
    meta: state.meta,
    projects: state.projects,
    pieces: state.pieces,
    versions,
    comparisons: state.comparisons,
    records: state.records,
    issues: state.issues,
    protocols: state.protocols,
    modalities: state.modalities,
    forms: state.forms,
  }));
}

export function createSnapshot(state, { scope, actor }, ctx = {}) {
  const now = ctx.now || new Date().toISOString();
  const id = provisionalSnapshotId(state, now);
  const midp = Object.values(state.protocols).find((p) => p.acronym === 'MIDP');
  const findings = runIntegrity(state);
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warnings = findings.filter((f) => f.severity === 'warning').length;
  const previous = state.snapshots[state.snapshots.length - 1] || null;
  const snap = {
    id,
    idStatus: SNAPSHOT_ID_STATUS,
    createdAt: now,
    author: actor || ctx.actor || 'Author',
    midpVersion: midp ? currentProtocolVersion(midp)?.version || null : null,
    sequence: state.snapshots.length + 1,
    scope: (scope || '').trim() || 'General registry snapshot',
    previousId: previous ? previous.id : null,
    integrity: { errors, warnings, status: errors ? 'Partial — integrity errors present' : warnings ? 'Complete with warnings' : 'Complete' },
    counts: {
      projects: Object.keys(state.projects).length,
      pieces: Object.keys(state.pieces).length,
      versions: Object.keys(state.versions).length,
      protocols: Object.keys(state.protocols).length,
      modalities: Object.keys(state.modalities).length,
      forms: Object.keys(state.forms).length,
    },
    data: registryView(state),
  };
  Object.freeze(snap);
  state.snapshots.push(snap);
  state.audit.push({ id: newInternalId('aud'), at: now, actor: ctx.actor || 'Author', action: 'snapshot.create', summary: `Created Master Index snapshot ${id} (${snap.integrity.status})`, target: { type: 'snapshot', id } });
  return id;
}
