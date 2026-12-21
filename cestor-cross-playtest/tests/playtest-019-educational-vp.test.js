#!/usr/bin/env node
/* Cestor Cross — Playtest 019 experimental settings: educational Victory Points held by living Exemplar qualifications
   (rules.eduVP; default 0), configurable thresholds (rules.vpTarget) and the output-only score trace (rules.scoreTrace).
   Run: node tests/playtest-019-educational-vp.test.js */
// Compliance correction (21 Dec 2026): archive-reproduction checks replay on the frozen pre-correction engine (versions/experiment-019/js, tests/lib/frozen-engine.js).
const FROZEN = require('./lib/frozen-engine');
const path = require('path'), assert = require('assert'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const EV = { eduVP: 1, scoreTrace: 1, lordCapBase: 2, cityMilestone: 3 };
const ALL = ['Governance', 'Technology', 'Essence', 'Materials', 'Culture', 'Potential', 'Athleticism', 'Knowledge'];
const game = rules => CC.newGame(CC.makeConfig({ seed: 8800, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
  rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400, townUpkeep: 2, cityUpkeep: 5 }, rules) }));
function setup(rules, kind, types) {
  const st = game(rules), p = st.players[0]; st.round = 10;
  st.settlements = st.settlements.filter(x => x.owner !== p.idx); st.lords = st.lords.filter(l => l.owner !== p.idx); st.activeSits = [];
  const l = mk(st, p, 7000, 1);
  const s = { id: 900, owner: p.idx, kind, chartered: kind !== 'village', charteredAt: kind !== 'village' ? 5 : null, cityAt: null, sponsor: null,
    foundations: types.map((r, j) => ({ res: r, L: 1, x: 3 + (j % 4), y: j < 4 ? 2 : 7 })), L: 1, x: 4, y: 4, name: 'T', founded: 1 };
  st.settlements.push(s); return { st, p, l, s };
}
function mk(st, p, id, arch) { const l = { id, owner: p.idx, arch, L: 1, x: 20, y: 20, life: 10, alive: true, stamps: {}, study: null, used: new Set(), born: 0, completedDev: -1, task: null }; st.lords.push(l); return l; }
// complete one course at a real Institution slot through the ordinary advanceEducation step
function complete(st, p, l, target, k = 0) {
  const slot = st.board.slots[k]; Object.assign(l, { L: slot.L, x: slot.x, y: slot.y });
  l.study = { inst: slot.insts[0], target, progress: st.rules.eduIntervals[target - 1] - 1, slot: slot.id, started: st.round - 3 };
  CC.advanceEducation(st, p); return slot.insts[0];
}
const town2 = (st, s, id, x) => { const t = Object.assign({}, s, { id, x, kind: 'town', chartered: true, cityAwarded: false, cityAt: null, foundations: ALL.map((r, j) => ({ res: r, L: 1, x: x - 1 + (j % 4), y: j < 4 ? 2 : 7 })), name: 'U' + id }); st.settlements.push(t); return t; };
const inv = p => assert.strictEqual(p.vp, (p.muniVP || 0) + (p.eduVP || 0), 'total = municipal + living educational');

test('Defaults: educational VP and score trace off; threshold 10', () => { assert.strictEqual(CC.DEFAULT_RULES.eduVP, 0); assert.strictEqual(CC.DEFAULT_RULES.scoreTrace, 0); assert.strictEqual(CC.DEFAULT_RULES.vpTarget, 10); });
test('Exemplar completion grants one VP; no Archetype card; Initiate and Practitioner grant none; off = no VP', () => {
  const { st, p, l } = setup(EV, 'town', ['Governance']); const deck = st.archDeck.length, tpl = p.templates.length;
  complete(st, p, l, 1); complete(st, p, l, 2); assert.strictEqual(p.vp, 0, 'no VP below Exemplar');
  complete(st, p, l, 3); assert.strictEqual(p.vp, 1); assert.strictEqual(p.eduVP, 1); assert.strictEqual(p.eduVPEarned, 1); assert.strictEqual(l.eduVP, 1); assert.strictEqual(p.muniVP || 0, 0); inv(p);
  assert.strictEqual(st.archDeck.length, deck); assert.strictEqual(p.templates.length, tpl, 'no card for education');
  const o = setup({ cityMilestone: 3 }, 'town', ['Governance']); complete(o.st, o.p, o.l, 3); assert.strictEqual(o.p.vp, 0, 'setting off: no educational VP');
});
test('Several Exemplar qualifications on one Lord each count (Face up to 4)', () => {
  const { st, p, l } = setup(EV, 'town', ['Governance']); complete(st, p, l, 3, 0);
  const k = st.board.slots.findIndex(s => s.insts[0] !== st.board.slots[0].insts[0]); complete(st, p, l, 3, k);
  assert.strictEqual(l.eduVP, 2); assert.strictEqual(p.vp, 2); assert.strictEqual(p.stats.eduVPEarned, 2); inv(p);
});
test('Combat death removes all of that Lord’s educational VP once; attacker gains nothing; never negative', () => {
  const { st, p, l } = setup(EV, 'town', ['Governance']); complete(st, p, l, 3, 0); const k = st.board.slots.findIndex(s => s.insts[0] !== st.board.slots[0].insts[0]); complete(st, p, l, 3, k);
  const q = st.players[1], foe = st.lords.find(x => x.owner === q.idx), qv = q.vp; p.muniVP = 8; p.vp += 8;   // 8 Cities + 2 educational = 10 (example scaled)
  CC.killLord(st, l, foe); assert.strictEqual(p.vp, 8); assert.strictEqual(p.eduVP, 0); assert.strictEqual(p.eduVPLost, 2); assert.strictEqual(p.stats.eduVPLost_combat, 2); assert.strictEqual(q.vp, qv, 'no VP for the attacker');
  CC.killLord(st, l, foe); assert.strictEqual(p.vp, 8, 'no duplicate deduction'); assert.strictEqual(p.eduVPLost, 2); inv(p);
  const e = st.scoreLog.filter(x => x.t === 'loss'); assert.strictEqual(e.length, 1); assert.strictEqual(e[0].d, -2); assert.strictEqual(e[0].k, q.idx);
});
test('Non-combat death is deducted the same way and recorded separately', () => {
  const { st, p, l } = setup(EV, 'town', ['Governance']); complete(st, p, l, 3); CC.killLord(st, l, null);
  assert.strictEqual(p.vp, 0); assert.strictEqual(p.stats.eduVPLost_other, 1); assert.strictEqual(p.stats.death_other, 1); inv(p);
});
test('Replacement Lords start without VP and earn their own; the first-Exemplar milestone stays achieved after death', () => {
  const { st, p, l, s } = setup(EV, 'town', ALL); complete(st, p, l, 3); assert.strictEqual(p.exMilestone, 10); CC.killLord(st, l, null);
  assert.strictEqual(p.exMilestone, 10, 'milestone permanent'); CC.msAdvance(st, p); assert.strictEqual(s.kind, 'city', 'City still recognized'); assert.strictEqual(p.vp, 1); assert.strictEqual(p.muniVP, 1); assert.strictEqual(p.eduVP, 0);
  const r = mk(st, p, 7005, 1); r.born = 12; assert.strictEqual(r.eduVP || 0, 0); st.round = 14; complete(st, p, r, 3); assert.strictEqual(p.vp, 2); assert.strictEqual(r.eduVP, 1); inv(p);
});
test('Separate City and educational accounting; City card rewards preserved', () => {
  const { st, p, l, s } = setup(EV, 'town', ALL); complete(st, p, l, 3); const deck = st.archDeck.length; CC.msAdvance(st, p);
  assert.strictEqual(p.muniVP, 1); assert.strictEqual(p.eduVP, 1); assert.strictEqual(p.vp, 2); assert.strictEqual(st.archDeck.length, deck - 1, 'City draws its card'); inv(p);
});
test('Victory through either path at thresholds 10, 15 and 20; no premature victory', () => {
  for (const T of [10, 15, 20]) {
    let { st, p, l } = setup(Object.assign({ vpTarget: T }, EV), 'town', ['Governance']); p.muniVP = T - 1; p.vp = T - 1; p.exMilestone = 1;
    complete(st, p, l, 2); assert.ok(!st.over, 'Practitioner does not score'); complete(st, p, l, 3); assert.ok(st.over && st.winner === p.idx, 'educational path wins at ' + T); assert.strictEqual(p.vp, T);
    ({ st, p, l } = setup(Object.assign({ vpTarget: T }, EV), 'town', ALL)); complete(st, p, l, 3); p.muniVP = T - 3; p.vp = T - 2;   // T−3 Cities + 1 Exemplar
    const s2 = town2(st, st.settlements.find(x => x.id === 900), 901, 14); CC.checkCity(st, p, s2); assert.ok(!st.over, 'T−1 is not a win');
    CC.killLord(st, l, null); assert.strictEqual(p.vp, T - 2); const s3 = town2(st, s2, 902, 24); CC.checkCity(st, p, s3); assert.ok(!st.over, 'loss reflected before the next award');
    const s4 = town2(st, s3, 903, 34); CC.checkCity(st, p, s4); assert.ok(st.over && st.winner === p.idx, 'municipal path wins at ' + T); assert.strictEqual(p.vp, T); inv(p); }
});
test('Integration: score invariants hold, winners at or above the threshold, nothing scored after victory (thresholds 10/15)', () => {
  for (const T of [10, 15]) {
    const res = CC.runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({ situationMode: 'deck', eduTrace: 1, aiEduStrategy: 'mastery', eduGate: 'division', foundationLimit: 8, townUpkeep: 2, cityUpkeep: 5, vpTarget: T }, EV), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
    for (const g of res) { assert.ok(!g.error); const w = g.players.find(p => p.seat === g.winner); assert.ok(w.vp >= T && w.vp <= T, 'winner exactly reaches threshold');
      for (const p of g.players) { assert.strictEqual(p.vp, p.muniVP + p.eduVP); assert.strictEqual(p.eduVPEarned - p.eduVPLost, p.eduVP); assert.strictEqual(p.muniVP, p.cityRounds.length);
        assert.strictEqual(g.lordsLog.filter(l => l.owner === p.seat && l.alive).reduce((t, l) => t + l.eduVP, 0), p.eduVP); assert.ok(p.eduVP >= 0); }
      const last = g.scoreLog[g.scoreLog.length - 1]; assert.strictEqual(last.o, g.winner); assert.strictEqual(last.vps[g.winner], T, 'the last score event is the winning award'); } }
});
test('Settings off and score trace on leave a 3-game reference identical to archived Playtest 018 C', () => {
  const arch = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments', 'playtest-018', 'raw-C.json')));
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; delete c.scoreLog; for (const p of c.players) for (const k of Object.keys(p.stats)) if (/^(atk_|dec_|expo_|acc_|defPre|death_)/.test(k)) delete p.stats[k];
    for (const l of c.lordsLog || []) { delete l.eduVP; delete l.eduVPMax; delete l.killedBy; delete l.deathEx; } return JSON.stringify(c); };
  for (const extra of [{}, { scoreTrace: 1 }, { eduVP: 0, vpTarget: 10 }]) {
    const res = FROZEN().runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({}, arch.config.rules, extra), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
    res.forEach((g, i) => assert.ok(strip(g) === strip(arch.games[i]), JSON.stringify(extra) + ' game ' + (5000 + i))); }
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
