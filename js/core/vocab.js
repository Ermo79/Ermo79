// Controlled vocabularies taken from PCP v1.6.1 and MIDP v1.0.0.

// PCP 4.1 — information labels ([VERBATIM] is a separate flag, used alongside another label).
export const LABELS = [
  'ESTABLISHED',
  'WORKING',
  'EXPLORATORY',
  'RECOMMENDED',
  'REJECTED',
  'UNRESOLVED',
  'SUPERSEDED',
  'INTENT UNKNOWN',
  'CROSS-CHECK-GAP',
  'DRAFT-ARTIFACT',
];

export const LABEL_HELP = {
  ESTABLISHED: 'Confirmed fact. Requires (Direct) or (Author) verification.',
  WORKING: 'Material currently being developed.',
  EXPLORATORY: 'A possibility that has not been adopted.',
  RECOMMENDED: 'A proposed course of action — not author-approved.',
  REJECTED: 'A direction the author has rejected.',
  UNRESOLVED: 'A genuine question or conflict found in the material.',
  SUPERSEDED: 'Replaced by a later decision or version (kept in the record).',
  'INTENT UNKNOWN': 'Intended meaning or purpose cannot be established.',
  'CROSS-CHECK-GAP': 'A mismatch between sources or records that needs investigation.',
  'DRAFT-ARTIFACT': 'Damaged, incomplete, corrupted or apparently unintended source material.',
};

// PCP 4.2 — verification tags.
export const VERIFICATIONS = ['Direct', 'Author', 'Carried'];

// PCP 3.7 — protocol status.
export const PROTOCOL_STATUSES = [
  'Proposed',
  'Registered',
  'Under Development',
  'Working Draft',
  'Active',
  'Suspended',
  'Retired',
  'Superseded',
];

// MIDP 6.5 — modality status (also used for forms).
export const MODALITY_STATUSES = ['Proposed', 'Registered', 'Under Development', 'Active', 'Suspended', 'Retired'];

// PCP 2.1 — architectural levels.
export const LEVELS = {
  1: 'Level 1 — Project Control Protocol',
  2: 'Level 2 — Master Index Documentation Protocol',
  3: 'Level 3 — Modality Documentation Protocol',
  4: 'Level 4 — Form Documentation Protocol',
  0: 'Legacy / unassigned (pending migration)',
};

// MIDP 4.5 — descriptive version statuses (designations like canonical are separate).
export const VERSION_STATUSES = ['Working', 'Historical', 'Archived', 'Rejected by author as preferred direction', 'Unverified'];

export const MANUSCRIPT_AVAILABILITY = ['Complete', 'Incomplete', 'Damaged', 'Unavailable'];

export const PROJECT_STATUSES = ['Active', 'Paused', 'Complete', 'Archived', 'Unresolved'];
export const PIECE_STATUSES = ['In development', 'Complete', 'Paused', 'Archived', 'Unresolved'];

// PCP 4.5 — provenance source types.
export const SOURCE_TYPES = [
  'Author-supplied manuscript',
  'Original conversation',
  'Original document',
  'Prior documentation version',
  'Direct author confirmation',
  'Carried-forward information',
  'Other',
];

// Issues: PCP 4.3 rule 21 keeps assistant questions apart from genuine conflicts.
export const ISSUE_KINDS = {
  unresolved: 'Unresolved conflict or question in the material [UNRESOLVED]',
  'cross-check-gap': 'Mismatch between sources [CROSS-CHECK-GAP]',
  question: 'Question to ask the author',
};

// PCP 7.1 — Stage Zero modes, recorded on documentation sessions.
export const STAGE_ZERO_MODES = ['Reconstruct', 'Update', 'Carry-Forward', 'Begin', 'Baseline'];
