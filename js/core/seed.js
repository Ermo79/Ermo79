// Initial registry, taken only from what PCP v1.6.1 Part XIV and MIDP v1.0.0 Part XVI state.
// Nothing here is invented: unknown dates, versions and locations are left empty.

import {
  createEmptyState, registerProtocol, addProtocolVersion, registerModality, registerForm,
} from './model.js';

const SOURCE = 'PCP v1.6.1 Part XIV; MIDP v1.0.0 Part XVI';

export function seedState(ctx = {}) {
  const c = { now: ctx.now || new Date().toISOString(), actor: 'System (initial registry)' };
  const s = createEmptyState(c);

  const pcp = registerProtocol(s, {
    id: 'pro_PCP', name: 'Project Control Protocol', acronym: 'PCP', level: 1, status: 'Working Draft',
    compatibility: 'Platform-independent.',
  }, c);
  addProtocolVersion(s, pcp, {
    version: '1.6.0', date: '', versionStatus: 'Preceding version',
    source: 'CPCP / Project Continuity Protocol v1.5.7',
    summary: 'Architectural transition from Project Continuity Protocol to Project Control Protocol. Elevated PCP into the governing architectural protocol and established independent supporting-protocol version histories.',
    approvalStatus: 'Not recorded',
  }, c, { silent: true });
  addProtocolVersion(s, pcp, {
    version: '1.6.1', date: '2026-12-05', versionStatus: 'Working Draft — Pending Author Approval',
    preceding: '1.6.0', source: 'CPCP / Project Continuity Protocol v1.5.7',
    summary: 'Architectural refinement. Established the four-level architecture; each modality has its own protocol and maintains its own form registry; modular expansion; clarified registry governance, modality registration, representation distinctions, migration requirements and filename conventions.',
    approvalStatus: 'Pending author approval',
  }, c, { silent: true });

  const cpcp = registerProtocol(s, {
    id: 'pro_CPCP', name: 'Project Continuity Protocol', acronym: 'CPCP', level: 0, status: 'Registered',
    version: '1.5.7', date: '2026-12-04', versionStatus: 'Source architecture',
    summary: 'Original documentation system: authorial authority, preservation, historical continuity, classification, provenance, permanent Piece IDs, immutable Version IDs, canonical independence, Master Inventory, consolidated documentation, comparison, reconciliation and continuity workflows.',
    migration: 'Source architecture for PCP v1.6.0. Legacy functions are preserved unless the author changes them (PCP 13.1).',
    approvalStatus: 'Not recorded',
  }, c);

  const midp = registerProtocol(s, {
    id: 'pro_MIDP', name: 'Master Index Documentation Protocol', acronym: 'MIDP', level: 2, parentId: pcp,
    status: 'Working Draft', version: '1.0.0', date: '2026-12-05', versionStatus: 'Working Draft — Pending Author Approval',
    source: 'MIGP v1.1.1',
    summary: 'Initial development. Level 2 protocol maintaining the universal project index, protocol registry and modality registry; snapshot preservation; registration workflow.',
    migration: 'Source baseline MIGP v1.1.1 — migration unresolved pending reconciliation.',
    compatibility: 'Platform-independent.',
  }, c);

  for (const [acr, name] of [
    ['MIGP', 'Master Index Generation Protocol'],
    ['FGP', 'Fiction Generation Protocol'],
    ['NFGP', 'Nonfiction Generation Protocol'],
  ]) {
    registerProtocol(s, {
      id: `pro_${acr}`, name, acronym: acr, level: 0, status: 'Registered',
      version: '1.1.1', versionStatus: 'Existing baseline',
      summary: 'Existing supporting protocol baseline (PCP 13.3).',
      migration: '[UNRESOLVED] Migration, integration, replacement or retirement relationship pending review of its contents. No replacement or retirement is implied.',
      approvalStatus: 'Not recorded',
    }, c);
  }
  s.protocols.pro_MIDP.related = ['MIGP v1.1.1'];
  s.protocols.pro_PCP.related = ['CPCP v1.5.7'];
  void cpcp; void midp;

  const mods = {};
  for (const name of ['Written', 'Visual', 'Audio', 'Moving Image', 'Software and Programming']) {
    mods[name] = registerModality(s, {
      id: `mod_${name.replace(/\W+/g, '')}`, name, status: 'Proposed',
      description: 'Initial architectural candidate (PCP 14.3). Protocol not yet written or activated.',
    }, c);
  }
  for (const name of [
    'Novel Fiction', 'Novel Nonfiction', 'Short Story Fiction', 'Short Story Nonfiction', 'Essay',
    'Memoir', 'Play', 'Screenplay', 'Technical Manual', 'Scientific Journal',
  ]) {
    registerForm(s, { id: `frm_${name.replace(/\W+/g, '')}`, name, modalityId: mods.Written, status: 'Proposed' }, c);
  }

  // Keep the audit readable: replace the per-item seed entries with a single provenance entry.
  s.audit = [{ id: 'aud_seed', at: c.now, actor: c.actor, action: 'registry.seed', summary: `Initial registry created from ${SOURCE}. Candidates are registered as Proposed; nothing is marked Active.`, target: null }];
  return s;
}
