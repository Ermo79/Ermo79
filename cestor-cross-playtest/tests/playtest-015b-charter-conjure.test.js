#!/usr/bin/env node
/* Cestor Cross — Playtest 015B experimental setting: same-Development conjuration initiation after a Municipal Charter
   (rules.charterConjure; default 0). Run: node tests/playtest-015b-charter-conjure.test.js */
// Compliance correction (21 Dec 2026): archive-reproduction checks replay on the frozen pre-correction engine (versions/experiment-019/js, tests/lib/frozen-engine.js).
const FROZEN = require('./lib/frozen-engine');
const path = require('path'), assert = require('assert'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const CORNER = 7, EDGE = 15, FACE = 1;
// Cestor 0 with `villages` unchartered villages, one living Lord, the given templates, round 10
function setup(villages, templates, rules) {
  const st = CC.newGame(CC.makeConfig({ seed: 8400, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
    rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400, townUpkeep: 2, cityUpkeep: 5, charterConjure: 1 }, rules || {}) }));
  const p = st.players[0]; st.round = 10;
  st.settlements = st.settlements.filter(x => x.owner !== p.idx); st.lords = st.lords.filter(l => l.owner !== p.idx); st.activeSits = [];
  for (let i = 0; i < villages; i++) st.settlements.push({ id: 900 + i, owner: p.idx, kind: 'village', chartered: false, charteredAt: null, cityAt: null, sponsor: null,
    foundations: [], L: 1, x: 4 + 6 * i, y: 4, name: 'V' + i });
  st.lords.push({ id: 7000, owner: p.idx, arch: 1, L: 1, x: 4, y: 4, life: 10, alive: true, stamps: {}, study: null, used: new Set(), born: 0, completedDev: -1, task: null });
  p.templates = templates.slice(); p.conjuring = [];
  return { st, p };
}
const charter = (st, p, k) => { for (const s of st.settlements.filter(s => s.owner === p.idx && !s.chartered).slice(0, k)) { s.chartered = true; s.kind = 'town'; s.charteredAt = st.round; } };
// run one whole Development with Cestor 0's construction step replaced by `build` (other Cestors build nothing)
function develop(st, build) {
  const orig = CC.AI.devBuild; CC.AI.devBuild = (s, q) => { if (q.idx === 0 && build) build(s, q); };
  try { CC.development(st); } finally { CC.AI.devBuild = orig; }
}
test('Default: setting off', () => assert.strictEqual(CC.DEFAULT_RULES.charterConjure, 0));
test('Capacity created by a Charter is used in the same Development (capacity reserved at once)', () => {
  const { st, p } = setup(1, [CORNER, FACE]);
  develop(st, (s, q) => charter(s, q, 1));
  assert.strictEqual(CC.capacity(st, p), 2); assert.strictEqual(p.conjuring.length, 1);
  assert.strictEqual(p.conjuring[0].arch, CORNER, 'ordinary template choice: shortest duration'); assert.strictEqual(p.conjuring[0].started, 10); assert.ok(p.conjuring[0].supp);
  assert.strictEqual(p.stats.scCreated, 1); assert.strictEqual(p.stats.scInitiated, 1); assert.strictEqual(p.stats.scInitiated_Corner, 1);
  const row = p.devLog[p.devLog.length - 1]; assert.strictEqual(row[11], 1, 'devLog records the reservation'); assert.strictEqual(row[10], 2);
});
test('Setting off: the same Charter leaves the new capacity unused until the next Development', () => {
  const { st, p } = setup(1, [CORNER], { charterConjure: 0 });
  develop(st, (s, q) => charter(s, q, 1)); assert.strictEqual(p.conjuring.length, 0); assert.ok(!p.stats.scCreated);
});
test('Multiple Charters in one Development: one initiation per created slot', () => {
  const { st, p } = setup(3, [CORNER, EDGE]);
  develop(st, (s, q) => charter(s, q, 3));
  assert.strictEqual(CC.capacity(st, p), 4); assert.strictEqual(p.conjuring.length, 3); assert.strictEqual(p.stats.scInitiated, 3);
  assert.ok(p.conjuring.every(c => c.started === 10 && c.remaining === 1));
});
test('Only Charter-created capacity qualifies: older unused capacity is not filled by the supplemental step', () => {
  const { st, p } = setup(2, [CORNER]); charter(st, p, 1); st.settlements.find(s => s.chartered).charteredAt = 4;   // capacity 2, one older free slot
  const n0 = CC.supplementalConjure(st, p, CC.capacity(st, p)); assert.strictEqual(n0, 0, 'no Charter this Development');
  const cap0 = CC.capacity(st, p); charter(st, p, 1); const n = CC.supplementalConjure(st, p, cap0);
  assert.strictEqual(n, 1, 'one slot created → at most one initiation, though two are free'); assert.strictEqual(p.stats.scUnusedAfter, 1);
});
test('Created capacity already occupied (living + pending at capacity) yields no initiation', () => {
  const { st, p } = setup(1, [CORNER]); const cap0 = CC.capacity(st, p);
  st.lords.push({ id: 7001, owner: p.idx, arch: 1, L: 1, x: 5, y: 4, life: 10, alive: true, stamps: {}, used: new Set(), born: 0 });   // over-capacity Lord (e.g. inherited)
  charter(st, p, 1); assert.strictEqual(CC.supplementalConjure(st, p, cap0), 0); assert.strictEqual(p.conjuring.length, 0);
});
test('Full elapsed durations: Corner R+1, Edge R+2, Face R+3; summoning sickness; full activity one round later', () => {
  for (const [arch, mat] of [[CORNER, 11], [EDGE, 12], [FACE, 13]]) {
    const { st, p } = setup(1, [arch]); const cap0 = CC.capacity(st, p); charter(st, p, 1); CC.supplementalConjure(st, p, cap0);
    CC.advanceConjuration(st, p); assert.strictEqual(p.conjuring[0].remaining, CC.archById(arch).conjure, 'no credit for the initiating Development');
    let born = null;
    for (let r = 11; r <= 14 && born == null; r++) { st.round = r; const before = st.lords.length; CC.advanceConjuration(st, p);
      if (st.lords.length > before) { born = r; const l = st.lords[st.lords.length - 1]; assert.strictEqual(l.resting, true, 'summoning sickness');
        assert.deepStrictEqual(Object.values(l.stamps || {}).filter(v => v > 0), [], 'no initial Stamps'); assert.strictEqual(l.conjStart, 10); assert.strictEqual(l.conjSupp, true); } }
    assert.strictEqual(born, mat, 'materialization for arch ' + arch);
  }
});
test('No duplicate advancement: existing conjurations advance once per Development; the new one not at all', () => {
  const { st, p } = setup(1, [EDGE]); Object.assign(st.settlements.find(s => s.id === 900), { chartered: true, kind: 'town', charteredAt: 5 });   // capacity 2: Lord + pending
  st.settlements.push({ id: 950, owner: p.idx, kind: 'village', chartered: false, charteredAt: null, cityAt: null, sponsor: null, foundations: [], L: 1, x: 20, y: 4, name: 'V9' });
  p.conjuring.push({ arch: EDGE, remaining: 2, started: 9 });
  develop(st, (s, q) => charter(s, q, 1));
  const old = p.conjuring.find(c => c.started === 9), neu = p.conjuring.find(c => c.started === 10);
  assert.strictEqual(old.remaining, 1, 'advanced exactly once in step 3b'); assert.strictEqual(neu.remaining, 2); assert.ok(neu.supp);
});
test('Same eligibility and initiation path: no template, no initiation; every initiation goes through startConjure', () => {
  const { st, p } = setup(1, []); const cap0 = CC.capacity(st, p); charter(st, p, 1); assert.strictEqual(CC.supplementalConjure(st, p, cap0), 0);
  const s2 = setup(2, [CORNER]); const c0 = CC.capacity(s2.st, s2.p); charter(s2.st, s2.p, 2);
  const orig = CC.startConjure; let calls = 0; CC.startConjure = (...a) => { calls++; return orig(...a); };
  try { CC.supplementalConjure(s2.st, s2.p, c0); } finally { CC.startConjure = orig; } assert.strictEqual(calls, 2);
});
test('Situation restrictions: no Situation card restricts or accelerates conjuration; an active Situation leaves the step unchanged', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'js', 'situations.js'), 'utf8'); assert.ok(!/conjur|templates|capacity/i.test(src), 'no conjuration hook in situation logic');
  const card = CC.SITUATION_DECK.find(c => c.n === 106); const { st, p } = setup(1, [CORNER]); st.activeSits = [{ card, remaining: 1 }];
  const cap0 = CC.capacity(st, p); charter(st, p, 1); assert.strictEqual(CC.supplementalConjure(st, p, cap0), 1); assert.strictEqual(p.conjuring[0].remaining, 1, 'card 106 does not accelerate conjuration');
});
test('Immediate termination: no initiation once the game has ended through victory', () => {
  const { st, p } = setup(1, [CORNER]);
  develop(st, (s, q) => { charter(s, q, 1); s.over = true; s.winner = q.idx; });
  assert.strictEqual(p.conjuring.length, 0); assert.ok(!p.stats.scCreated);
});
test('Reference reproduction with the setting disabled: 3 games identical to archived Playtest 014 B (seeds 5000–5002)', () => {
  const arch = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments', 'playtest-014', 'raw-B.json')));
  const res = FROZEN().runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({}, arch.config.rules), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; return JSON.stringify(c); };
  res.forEach((g, i) => assert.ok(strip(g) === strip(arch.games[i]), 'game ' + (5000 + i)));
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
