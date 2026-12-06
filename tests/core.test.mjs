import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import * as ids from '../js/core/ids.js';
import { sha256 } from '../js/core/sha256.js';
import { compareTexts, diffStats, titleSimilarity, longestBacktickRun } from '../js/core/text.js';
import * as M from '../js/core/model.js';
import { seedState } from '../js/core/seed.js';
import { runIntegrity } from '../js/core/integrity.js';
import { createSnapshot } from '../js/core/snapshots.js';
import { consolidatedVersionDocument, masterIndexDocument, continuityBrief } from '../js/core/export.js';

const ctx = (now = '2026-12-06T10:00:00.000Z') => ({ now, actor: 'Jeremy M. Smith' });
const throwsCode = (fn, code) => assert.throws(fn, (e) => e instanceof M.ProtocolError && e.code === code);

test('Piece IDs are 10-char uppercase base-36', () => {
  assert.equal(ids.pieceIdFromNumber(16), '000000000G');
  assert.equal(ids.pieceIdToNumber('000000000G'), 16);
  assert.ok(ids.isPieceId('ABCDEFGHIJ'));
  assert.ok(!ids.isPieceId('abcdefghij'));
  assert.ok(!ids.isPieceId('ABCDEFGHI'));
  assert.equal(ids.pieceIdFromNumber(ids.MAX_PIECE_NUMBER), 'ZZZZZZZZZZ');
});

test('Version IDs, display and filename follow PCP 5.4–5.5 and 6.5', () => {
  const vid = ids.formatVersionId('000000000G', 3, 4);
  assert.equal(vid, '000000000Gv003-004');
  assert.deepEqual(ids.parseVersionId(vid), { pieceId: '000000000G', major: 3, minor: 4 });
  assert.equal(ids.displayVersion(3, 4), 'v3.4');
  assert.equal(ids.displayVersion(2, 0), 'v2');
  assert.equal(ids.versionFilename(vid), '000000000Gv003-004.md');
  assert.throws(() => ids.formatVersionId('000000000G', 1, 1000));
});

test('sha256 matches Node', () => {
  for (const s of ['', 'abc', 'Ünïcødé — “quotes”\n'.repeat(50)]) {
    assert.equal(sha256(s), createHash('sha256').update(s, 'utf8').digest('hex'));
  }
});

test('text comparison', () => {
  assert.equal(compareTexts('a b', 'a b'), 'identical');
  assert.equal(compareTexts('a  b\n', 'a b'), 'whitespace-only');
  assert.equal(compareTexts('a b', 'a c'), 'different');
  const s = diffStats('one\n\ntwo\n\nthree', 'one\n\nTWO\n\nthree\n\nfour');
  assert.equal(s.paragraphsUnchanged, 2);
  assert.equal(s.paragraphsAddedOrChanged, 2);
  assert.equal(s.paragraphsRemovedOrChanged, 1);
  assert.ok(titleSimilarity('The Bells of Memory', 'Bells of Memory') > 0.72);
  assert.ok(titleSimilarity('Winter Garden', 'Rocket Manual') < 0.5);
  assert.equal(longestBacktickRun('a ```` b ` c'), 4);
});

test('seed registry reflects PCP Part XIV without activating anything', () => {
  const s = seedState(ctx());
  assert.equal(M.currentProtocolVersion(s.protocols.pro_PCP).version, '1.6.1');
  assert.equal(s.protocols.pro_PCP.versions[0].version, '1.6.0');
  assert.equal(s.protocols.pro_MIDP.parentId, 'pro_PCP');
  assert.equal(Object.keys(s.modalities).length, 5);
  assert.equal(Object.keys(s.forms).length, 10);
  assert.ok(Object.values(s.forms).every((f) => f.modalityId === 'mod_Written'));
  assert.ok(!Object.values(s.protocols).some((p) => p.status === 'Active'));
  const written = s.modalities.mod_Written;
  assert.equal(s.protocols[written.protocolId].level, 3);
  assert.equal(s.protocols[written.protocolId].parentId, 'pro_MIDP');
  const novel = s.forms.frm_NovelFiction;
  assert.equal(s.protocols[novel.protocolId].parentId, written.protocolId);
  assert.equal(runIntegrity(s).filter((f) => f.severity === 'error').length, 0);
});

function withPiece() {
  const s = seedState(ctx());
  const projectId = M.registerProject(s, { title: 'Bells of Memory' }, ctx());
  const pieceId = M.registerPiece(s, { title: 'The Bell Tower', projectId, formId: 'frm_NovelFiction' }, ctx());
  return { s, projectId, pieceId };
}

test('piece registration allocates sequential permanent IDs and checks identity', () => {
  const { s, pieceId } = withPiece();
  assert.equal(pieceId, '0000000001');
  assert.equal(s.pieces[pieceId].modalityId, 'mod_Written');
  throwsCode(() => M.registerPiece(s, { title: 'the bell tower!' }, ctx()), 'IDENTITY_EXISTS');
  throwsCode(() => M.registerPiece(s, { title: 'The Bell Towers' }, ctx()), 'IDENTITY_VERIFY');
  const id2 = M.registerPiece(s, { title: 'The Bell Towers', identityConfirmed: true }, ctx());
  assert.equal(id2, '0000000002');
  const legacy = M.registerPiece(s, { title: 'Old Work', legacyPieceId: '000000000g' }, ctx());
  assert.equal(legacy, '000000000G');
  throwsCode(() => M.registerPiece(s, { title: 'Other', legacyPieceId: '000000000G' }, ctx()), 'ID_IN_USE');
  assert.equal(M.registerPiece(s, { title: 'Next Thing' }, ctx()), '000000000H');
});

test('rename keeps the Piece ID and makes the old title a searchable alias', () => {
  const { s, pieceId } = withPiece();
  M.renamePiece(s, pieceId, 'The Silent Tower', ctx());
  assert.equal(s.pieces[pieceId].title, 'The Silent Tower');
  assert.deepEqual(s.pieces[pieceId].aliases, ['The Bell Tower']);
  const check = M.identityCheck(s, 'The Bell Tower');
  assert.deepEqual(check.alias, [pieceId]);
  throwsCode(() => M.registerPiece(s, { title: 'The Bell Tower' }, ctx()), 'IDENTITY_EXISTS');
  // Removing aliases cannot drop a former title.
  M.updatePiece(s, pieceId, { aliases: '' }, ctx());
  assert.deepEqual(s.pieces[pieceId].aliases, ['The Bell Tower']);
});

test('versions: allocation, identical resubmission, immutability, designations', () => {
  const { s, pieceId } = withPiece();
  const r1 = M.submitVersion(s, { pieceId, text: 'First draft.\n\nSecond paragraph.', originalCreationDate: '2025-01-01', lineageNone: true }, ctx('2026-12-06T10:00:00Z'));
  assert.equal(r1.versionId, `${pieceId}v001-000`);
  const r2 = M.submitVersion(s, { pieceId, text: 'First draft.\n\nSecond paragraph, revised.', kind: 'minor', sourceVersionId: r1.versionId, originalCreationDate: '2025-03-01' }, ctx('2026-12-06T11:00:00Z'));
  assert.equal(r2.versionId, `${pieceId}v001-001`);
  const cmp = s.comparisons.find((c) => c.id === r2.comparisonId);
  assert.equal(cmp.a, r1.versionId);
  assert.equal(cmp.stats.paragraphsUnchanged, 1);

  // Identical resubmission — no new version, but documented.
  const before = Object.keys(s.versions).length;
  const r3 = M.submitVersion(s, { pieceId, text: 'First draft.\n\nSecond paragraph.' }, ctx());
  assert.equal(r3.outcome, 'identical');
  assert.equal(r3.versionId, r1.versionId);
  assert.equal(Object.keys(s.versions).length, before);
  assert.equal(s.comparisons.find((c) => c.id === r3.comparisonId).result, 'identical');

  throwsCode(() => M.submitVersion(s, { pieceId, text: 'First draft.\n\n\nSecond paragraph.  ' }, ctx()), 'WHITESPACE_ONLY');

  // Newly discovered historical version gets the next available ID; chronology recorded separately.
  const r4 = M.submitVersion(s, { pieceId, text: 'An older lost draft.', originalCreationDate: '2024-06-01', status: 'Historical' }, ctx('2026-12-06T12:00:00Z'));
  assert.equal(r4.versionId, `${pieceId}v002-000`);
  throwsCode(() => M.submitVersion(s, { pieceId, text: 'x', kind: 'manual', major: 1, minor: 0 }, ctx()), 'ID_IN_USE');

  const d = M.designations(s, pieceId);
  assert.equal(d.latestSubmitted, r4.versionId);
  assert.equal(d.highestAllocated, r4.versionId);
  assert.equal(d.latestChronological, r2.versionId);
  assert.equal(d.canonical, null);

  // Canonical only with author confirmation.
  throwsCode(() => M.designateCanonical(s, pieceId, r2.versionId, { confirmedBy: 'x' }, ctx()), 'AUTHOR_ONLY');
  M.designateCanonical(s, pieceId, r2.versionId, { authorConfirmed: true, confirmedBy: 'Jeremy M. Smith', date: '2026-12-06' }, ctx());
  assert.equal(M.designations(s, pieceId).canonical, r2.versionId);
  M.designateCanonical(s, pieceId, r1.versionId, { authorConfirmed: true, confirmedBy: 'Jeremy M. Smith' }, ctx());
  assert.equal(s.pieces[pieceId].canonicalHistory[0].versionId, r2.versionId);

  // Manuscripts cannot be corrected; metadata corrections keep the old value.
  throwsCode(() => M.correctVersion(s, r1.versionId, { field: 'manuscript', value: 'x', reason: 'r' }, ctx()), 'IMMUTABLE');
  throwsCode(() => M.correctVersion(s, r1.versionId, { field: 'location', value: 'Drive' }, ctx()), 'REQUIRED');
  M.correctVersion(s, r1.versionId, { field: 'originalCreationDate', value: '2025-01-02', reason: 'Author confirmed date' }, ctx());
  assert.equal(s.versions[r1.versionId].corrections[0].previous, '2025-01-01');
  assert.equal(s.versions[r1.versionId].originalCreationDate, '2025-01-02');
});

test('unavailable manuscripts are recorded without inventing text', () => {
  const { s, pieceId } = withPiece();
  throwsCode(() => M.submitVersion(s, { pieceId, text: '' , availability: 'Complete' }, ctx()), 'REQUIRED');
  const r = M.submitVersion(s, { pieceId, text: '', availability: 'Unavailable', limitation: 'Lost file' }, ctx());
  assert.equal(s.versions[r.versionId].manuscript.text, '');
  const codes = runIntegrity(s).map((f) => f.code);
  assert.ok(codes.includes('MANUSCRIPT_UNAVAILABLE'));
});

test('classification rules (PCP 4.3)', () => {
  const { s, pieceId } = withPiece();
  const target = { type: 'piece', id: pieceId };
  throwsCode(() => M.addRecord(s, { target, label: 'ESTABLISHED', text: 'x' }, ctx()), 'RULE_4_3_1');
  throwsCode(() => M.addRecord(s, { target, label: 'ESTABLISHED', verification: 'Carried', carriedSource: 's', carriedDate: 'd', text: 'x' }, ctx()), 'RULE_4_3_1');
  throwsCode(() => M.addRecord(s, { target, label: 'WORKING', verification: 'Carried', text: 'x' }, ctx()), 'RULE_4_2');
  throwsCode(() => M.addRecord(s, { target, label: 'SUPERSEDED', text: 'x' }, ctx()), 'USE_SUPERSEDE');
  const id = M.addRecord(s, { target, label: 'ESTABLISHED', verification: 'Author', text: 'The tower is in Prague.', kind: 'decision' }, ctx());
  const verb = M.addRecord(s, { target, label: 'WORKING', verbatim: true, text: '  exact   spacing  ' }, ctx());
  assert.equal(s.records.find((r) => r.id === verb).text, '  exact   spacing  ');
  const newId = M.supersedeRecord(s, id, { label: 'ESTABLISHED', verification: 'Author', text: 'The tower is in Vienna.', kind: 'decision' }, ctx());
  const old = s.records.find((r) => r.id === id);
  assert.equal(M.effectiveLabel(old), 'SUPERSEDED');
  assert.equal(old.text, 'The tower is in Prague.');
  assert.equal(s.records.find((r) => r.id === newId).supersedes, id);
});

test('issues and author-only resolution log', () => {
  const { s, pieceId } = withPiece();
  const iid = M.addIssue(s, { kind: 'question', target: { type: 'piece', id: pieceId }, text: 'Is chapter 3 cut?' }, ctx());
  throwsCode(() => M.resolveIssue(s, iid, { decision: 'Yes' }, ctx()), 'AUTHOR_ONLY');
  M.resolveIssue(s, iid, { decision: 'Yes, cut.', authorConfirmed: true, decidedBy: 'Jeremy M. Smith', date: '2026-12-06' }, ctx());
  throwsCode(() => M.resolveIssue(s, iid, { decision: 'No', authorConfirmed: true }, ctx()), 'ALREADY_RESOLVED');
});

test('protocol versions are append-only and status changes are author decisions', () => {
  const s = seedState(ctx());
  throwsCode(() => M.addProtocolVersion(s, 'pro_PCP', { version: '1.6.1' }, ctx()), 'IMMUTABLE');
  throwsCode(() => M.addProtocolVersion(s, 'pro_PCP', { version: '1.7' }, ctx()), 'INVALID_VERSION');
  M.addProtocolVersion(s, 'pro_PCP', { version: '1.6.2', summary: 'Patch' }, ctx());
  assert.equal(s.protocols.pro_PCP.versions.length, 3);
  assert.equal(s.protocols.pro_PCP.versions[2].preceding, '1.6.1');
  throwsCode(() => M.setProtocolStatus(s, 'pro_MIGP', { status: 'Retired' }, ctx()), 'AUTHOR_ONLY');
  M.setProtocolStatus(s, 'pro_MIGP', { status: 'Retired', authorConfirmed: true, replacementId: 'pro_MIDP' }, ctx());
  assert.equal(s.protocols.pro_MIGP.retirement.finalVersion, '1.1.1');
  assert.ok(s.protocols.pro_MIGP); // retired, not erased
});

test('modalities and forms register with their own protocols', () => {
  const s = seedState(ctx());
  const mid = M.registerModality(s, { name: 'Performance' }, ctx());
  const fid = M.registerForm(s, { name: 'Stand-up Set', modalityId: mid }, ctx());
  assert.equal(s.protocols[s.modalities[mid].protocolId].level, 3);
  assert.equal(s.protocols[s.forms[fid].protocolId].parentId, s.modalities[mid].protocolId);
  throwsCode(() => M.registerForm(s, { name: 'Stand-up Set', modalityId: mid }, ctx()), 'IDENTITY_EXISTS');
  throwsCode(() => M.registerPiece(s, { title: 'X', modalityId: 'mod_Audio', formId: fid }, ctx()), 'FORM_MODALITY');
});

test('snapshots are unique, chained and exclude manuscript bodies', () => {
  const { s, pieceId } = withPiece();
  M.submitVersion(s, { pieceId, text: 'Secret manuscript text' }, ctx());
  const a = createSnapshot(s, { scope: 'first' }, ctx('2026-12-06T10:00:00Z'));
  const b = createSnapshot(s, { scope: 'second' }, ctx('2026-12-06T10:00:00Z'));
  assert.notEqual(a, b);
  assert.match(a, /^MIS-20261206-100000-001$/);
  assert.equal(s.snapshots[1].previousId, a);
  assert.ok(!JSON.stringify(s.snapshots[0].data).includes('Secret manuscript text'));
  assert.ok(Object.isFrozen(s.snapshots[0]));
});

test('integrity detects a tampered manuscript', () => {
  const { s, pieceId } = withPiece();
  const r = M.submitVersion(s, { pieceId, text: 'Original' }, ctx());
  s.versions[r.versionId].manuscript.text = 'Changed';
  assert.ok(runIntegrity(s).some((f) => f.code === 'MANUSCRIPT_CHANGED'));
});

test('consolidated document has all 11 sections and preserves the manuscript', () => {
  const { s, pieceId } = withPiece();
  const text = 'Line with ``` backticks\n\n  indented   spacing\nend';
  const r = M.submitVersion(s, { pieceId, text, sourceType: 'Author-supplied manuscript', sourceFilename: 'tower.docx' }, ctx());
  M.addIssue(s, { kind: 'question', target: { type: 'piece', id: pieceId }, text: 'Which ending?' }, ctx());
  const doc = consolidatedVersionDocument(s, r.versionId);
  for (let i = 1; i <= 11; i++) assert.match(doc, new RegExp(`^## ${i}\\. `, 'm'));
  assert.ok(doc.includes(`\`\`\`\`text\n${text}\n\`\`\`\``));
  assert.match(doc, /Which ending\?/);
  assert.match(doc, /Documentation status: \*\*Complete — with open questions recorded\*\*/);
  assert.match(continuityBrief(s, pieceId), /Continuity and Resume Brief/);
  assert.match(masterIndexDocument(s), /0000000001/);
});

test('documentation sessions default Addition A to OFF', () => {
  const s = seedState(ctx());
  M.startSession(s, { mode: 'Begin' }, ctx());
  assert.equal(M.activeSession(s).additionA, 'OFF');
  M.startSession(s, { mode: 'Update', additionA: 'BATCH' }, ctx());
  assert.equal(s.sessions.filter((x) => !x.endedAt).length, 1);
});

test('paragraph diff', async () => {
  const { diffParagraphs } = await import('../js/core/text.js');
  const ops = diffParagraphs('a\n\nb\n\nc', 'a\n\nB\n\nc');
  assert.deepEqual(ops.map((o) => o.op), ['same', 'del', 'add', 'same']);
});

test('read-aloud segmentation preserves the exact manuscript text', async () => {
  const { segmentText, paragraphsForReading, chunkForSpeech, rankVoices } = await import('../js/core/speech.js');
  const text = '  Title\r\n\r\nFirst para line one\nline two.\n\n\n   Second   para.  \n';
  const segs = segmentText(text);
  assert.equal(segs.map((s) => s.text).join(''), text);
  assert.deepEqual(paragraphsForReading(text), ['Title', 'First para line one line two.', 'Second para.']);
  const long = 'This is a sentence. '.repeat(30);
  const chunks = chunkForSpeech(long.trim(), 200);
  assert.ok(chunks.every((c) => c.length <= 200));
  assert.equal(chunks.join(' ').replace(/\s+/g, ' '), long.trim());
  const ranked = rankVoices([
    { name: 'Zarvox', lang: 'en-US', localService: true, voiceURI: 'z' },
    { name: 'Samantha', lang: 'en-US', localService: true, voiceURI: 's' },
    { name: 'Microsoft Aria Online (Natural)', lang: 'en-US', localService: false, voiceURI: 'a' },
    { name: 'Thomas', lang: 'fr-FR', localService: true, voiceURI: 't' },
  ], 'en-US');
  assert.equal(ranked[0].voice.voiceURI, 'a');
  assert.ok(ranked[0].natural);
  assert.equal(ranked[ranked.length - 1].voice.voiceURI, 'z');
});
