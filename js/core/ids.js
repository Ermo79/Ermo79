// Identifier rules — PCP Part V (5.2–5.7, 6.5).
//
// Piece ID:   10-character uppercase base-36, permanent (PCP 5.2).
// Version ID: [PieceID]v[3-digit Major]-[3-digit Minor] (PCP 5.4).
// Filename:   [PieceID]v[Major]-[Minor].md, no title suffix (PCP 6.5).

export const PIECE_ID_RE = /^[0-9A-Z]{10}$/;
export const VERSION_ID_RE = /^([0-9A-Z]{10})v(\d{3})-(\d{3})$/;
export const MAX_PIECE_NUMBER = 36 ** 10 - 1; // < Number.MAX_SAFE_INTEGER
export const MAX_VERSION_PART = 999;

export function isPieceId(id) {
  return typeof id === 'string' && PIECE_ID_RE.test(id);
}

export function isVersionId(id) {
  return typeof id === 'string' && VERSION_ID_RE.test(id);
}

export function pieceIdFromNumber(n) {
  if (!Number.isSafeInteger(n) || n < 0 || n > MAX_PIECE_NUMBER) {
    throw new RangeError(`Piece number out of range: ${n}`);
  }
  return n.toString(36).toUpperCase().padStart(10, '0');
}

export function pieceIdToNumber(id) {
  if (!isPieceId(id)) throw new TypeError(`Not a valid Piece ID: ${id}`);
  return parseInt(id, 36);
}

function pad3(n) {
  if (!Number.isInteger(n) || n < 0 || n > MAX_VERSION_PART) {
    throw new RangeError(`Version number must be an integer 0–${MAX_VERSION_PART}: ${n}`);
  }
  return String(n).padStart(3, '0');
}

export function formatVersionId(pieceId, major, minor) {
  if (!isPieceId(pieceId)) throw new TypeError(`Not a valid Piece ID: ${pieceId}`);
  if (major < 1) throw new RangeError('Major version starts at 1');
  return `${pieceId}v${pad3(major)}-${pad3(minor)}`;
}

export function parseVersionId(versionId) {
  const m = VERSION_ID_RE.exec(versionId || '');
  if (!m) throw new TypeError(`Not a valid Version ID: ${versionId}`);
  return { pieceId: m[1], major: Number(m[2]), minor: Number(m[3]) };
}

/** User-facing display (PCP 5.5): v1, v2, v3.4 — a zero minor is omitted. */
export function displayVersion(major, minor) {
  return minor === 0 ? `v${major}` : `v${major}.${minor}`;
}

export function displayVersionId(versionId) {
  const { major, minor } = parseVersionId(versionId);
  return displayVersion(major, minor);
}

/** Authoritative filename convention (PCP 6.5). */
export function versionFilename(versionId) {
  parseVersionId(versionId);
  return `${versionId}.md`;
}

export function compareVersionNumbers(a, b) {
  return a.major - b.major || a.minor - b.minor;
}

/** Internal record identifiers (not Piece/Version IDs — those follow PCP). */
export function newInternalId(prefix) {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${hex}`;
}
