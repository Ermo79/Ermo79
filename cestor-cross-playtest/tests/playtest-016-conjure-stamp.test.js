#!/usr/bin/env node
/* Cestor Cross — Playtest 016 experimental setting: one Initiate Stamp for each newly conjured Lord (rules.conjureStamp;
   default 0) and the output-only Lord trace (rules.lordTrace). Run: node tests/playtest-016-conjure-stamp.test.js */
// Compliance correction (21 Dec 2026): archive-reproduction checks replay on the frozen pre-correction engine (versions/experiment-019/js, tests/lib/frozen-engine.js).
const FROZEN = require('./lib/frozen-engine');
const path = require('path'), assert = require('assert'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const mk = (rules, seed = 8500) => CC.newGame(CC.makeConfig({ seed, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
  rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400, townUpkeep: 2, cityUpkeep: 5 }, rules || {}) }));
// materialize a conjured Lord of archetype `arch` for Cestor 0 (duration elapsed)
function conjure(st, arch, rules) {
  const p = st.players[0]; st.round = 10; p.templates = [arch]; p.conjuring = [{ arch, remaining: 1, started: 8 }];
  st.settlements.push({ id: 990, owner: p.idx, kind: 'town', chartered: true, charteredAt: 5, cityAt: null, sponsor: null, foundations: [], L: 1, x: 20, y: 20, name: 'T' });   // capacity
  const n0 = st.lords.length; CC.advanceConjuration(st, p); assert.strictEqual(st.lords.length, n0 + 1, 'materialized'); return { p, l: st.lords[st.lords.length - 1] };
}
const ARCHS = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
const lv1 = l => Object.entries(l.stamps).filter(([, v]) => v > 0);
test('Defaults: setting and trace off', () => { assert.strictEqual(CC.DEFAULT_RULES.conjureStamp, 0); assert.strictEqual(CC.DEFAULT_RULES.lordTrace, 0); });
test('Exactly one Initiate Stamp, in an eligible discipline, for every Archetype', () => {
  for (const a of ARCHS) { const st = mk({ conjureStamp: 1 }); const { l } = conjure(st, a.id);
    const s = lv1(l); assert.strictEqual(s.length, 1, a.name); assert.strictEqual(s[0][1], 1, 'Initiate level'); assert.ok(a.wedges[s[0][0]], 'eligible discipline'); assert.strictEqual(l.grantInst, s[0][0]); }
});
test('Corners receive their sole eligible discipline', () => {
  for (const a of ARCHS.filter(a => a.cls === 'Corner')) { const st = mk({ conjureStamp: 1 }); const { l } = conjure(st, a.id); assert.deepStrictEqual(Object.keys(l.stamps), Object.keys(a.wedges)); }
});
test('Selection policy: highest printed Initiate production, ties by resource order, deterministic and without random draws', () => {
  for (const a of ARCHS) { const g = CC.grantInst(a), w = Object.entries(a.wedges), top = Math.max(...w.map(([, x]) => x.prod[0]));
    assert.strictEqual(a.wedges[g.inst].prod[0], top); const cands = w.filter(([, x]) => x.prod[0] === top).map(([i]) => i);
    const ri = i => CC.RES.indexOf(CC.INSTS.find(x => x.name === i).res); assert.strictEqual(g.inst, cands.sort((x, y) => ri(x) - ri(y))[0]); assert.strictEqual(g.tie, cands.length > 1); }
  const st = mk({ conjureStamp: 1 }); let calls = 0; const r = st.rand; st.rand = () => { calls++; return r(); }; conjure(st, 1); st.rand = r; assert.strictEqual(calls, 0, 'no random draw');
});
test('Individual ownership: each manifestation receives its own Stamp; no inheritance from earlier manifestations', () => {
  const st = mk({ conjureStamp: 1 }); const { p, l } = conjure(st, 16); l.stamps.Conservatory = 2; l.alive = false;
  p.conjuring = [{ arch: 16, remaining: 1, started: 9 }]; CC.advanceConjuration(st, p); const l2 = st.lords[st.lords.length - 1];
  assert.notStrictEqual(l2, l); assert.deepStrictEqual(l2.stamps, { Monastery: 1 }); assert.notStrictEqual(l2.stamps, l.stamps);
  assert.ok(!l2.eduAcq || !Object.keys(l2.eduAcq).length, 'not counted as earned education');
});
test('Summoning sickness preserved; the Stamp is usable only when the Lord can act; no resources, Life or movement granted', () => {
  const st = mk({ conjureStamp: 1 }); const T0 = JSON.stringify(st.players[0].treasury); const { p, l } = conjure(st, 13);
  assert.strictEqual(l.resting, true); assert.strictEqual(CC.canUse(l, 13, 'Monastery'), false, 'resting Lord cannot use the ability');
  l.resting = false; assert.strictEqual(CC.canUse(l, 13, 'Monastery'), true); assert.strictEqual(l.life, 10); assert.ok(!l.extraMove);
  assert.strictEqual(JSON.stringify(p.treasury), T0); assert.strictEqual(p.stats.grantStamp, 1); assert.ok(!p.stats.stamps && !p.stats.stampL1, 'no education counters');
});
test('Conjuration durations unchanged (Corner 1, Edge 2, Face 3) and starting Lords unchanged', () => {
  for (const [arch, d] of [[7, 1], [15, 2], [1, 3]]) assert.strictEqual(CC.archById(arch).conjure, d);
  const a = mk({}), b = mk({ conjureStamp: 1 });
  assert.deepStrictEqual(b.lords.map(l => [l.arch, l.stamps]), a.lords.map(l => [l.arch, l.stamps])); assert.strictEqual(CC.setupSignature ? CC.setupSignature(b) : 0, CC.setupSignature ? CC.setupSignature(a) : 0);
  const st = mk({ conjureStamp: 0 }); const { l } = conjure(st, 7); assert.deepStrictEqual(l.stamps, {}, 'setting off: no Stamp');
});
test('Educational advancement: never repeats the granted Initiate; next level is Practitioner with full duration', () => {
  const st = mk({ conjureStamp: 1, aiEduStrategy: 'diversify' }); const { p, l } = conjure(st, 16); l.resting = false;
  const slot = st.board.slots.find(s => s.insts.includes('Monastery')); Object.assign(l, { L: slot.L, x: slot.x, y: slot.y });
  assert.ok(CC.enroll(st, l, 'Monastery')); assert.strictEqual(l.study.target, 2, 'Practitioner, not a repeat Initiate');
  CC.advanceEducation(st, p); assert.strictEqual(l.study.progress, 0, 'no credit in the enrollment Development');
  st.round = 11; CC.advanceEducation(st, p); assert.strictEqual(l.stamps.Monastery, 1, 'not complete after one of two intervals');
  st.round = 12; CC.advanceEducation(st, p); assert.strictEqual(l.stamps.Monastery, 2, 'Practitioner after two full intervals'); assert.strictEqual(p.stats.stampL2, 1);
  // diversification options exclude the granted discipline
  const st2 = mk({ conjureStamp: 1, aiEduStrategy: 'diversify' }); const c = conjure(st2, 7); assert.deepStrictEqual(Object.keys(c.l.stamps), ['Stadium']);
});
test('Lord trace is output only: 3 reference games identical with lordTrace on', () => {
  const arch = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments', 'playtest-014', 'raw-B.json')));
  const res = FROZEN().runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({}, arch.config.rules, { lordTrace: 1 }), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
  const TK = ['grantInst', 'died', 'tFound', 'nFound', 'tSponsor', 'tAbility', 'nAbility', 'vprod', 'eduRounds', 'activeRounds', 'accRounds', 'prodRounds'];
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null;
    for (const p of c.players) for (const k of Object.keys(p.stats)) if (/^(vprod|abilSrc_|abilCls_)/.test(k)) delete p.stats[k];
    for (const l of c.lordsLog || []) for (const k of TK) delete l[k]; return JSON.stringify(c); };
  res.forEach((g, i) => assert.ok(strip(g) === strip(arch.games[i]), 'game ' + (5000 + i)));
});
test('Reference reproduction with the setting off: 3 games identical to archived Playtest 014 B', () => {
  const arch = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments', 'playtest-014', 'raw-B.json')));
  const res = FROZEN().runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({}, arch.config.rules), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; return JSON.stringify(c); };
  res.forEach((g, i) => assert.ok(strip(g) === strip(arch.games[i]), 'game ' + (5000 + i)));
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
