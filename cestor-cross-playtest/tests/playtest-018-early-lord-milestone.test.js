#!/usr/bin/env node
/* Cestor Cross — Playtest 018 experimental settings: early Lord availability (rules.lordCapBase; default 1), the
   civilization-wide educational milestone for the first City (rules.cityMilestone; default 0), its AI objective, and the
   output-only opening trace (rules.openTrace). Run: node tests/playtest-018-early-lord-milestone.test.js */
// Compliance correction (21 Dec 2026): archive-reproduction checks replay on the frozen pre-correction engine (versions/experiment-019/js, tests/lib/frozen-engine.js).
const FROZEN = require('./lib/frozen-engine');
const path = require('path'), assert = require('assert'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const MS = { cityMilestone: 3 }, CAP = { lordCapBase: 2 };
const ALL = ['Governance', 'Technology', 'Essence', 'Materials', 'Culture', 'Potential', 'Athleticism', 'Knowledge'];
const game = rules => CC.newGame(CC.makeConfig({ seed: 8700, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
  rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400, townUpkeep: 2, cityUpkeep: 5 }, rules) }));
// Cestor 0 with one settlement and one Lord standing on it
function setup(rules, kind, types, stamps) {
  const st = game(rules), p = st.players[0]; st.round = 10;
  st.settlements = st.settlements.filter(x => x.owner !== p.idx); st.lords = st.lords.filter(l => l.owner !== p.idx); st.activeSits = [];
  const l = { id: 7000, owner: p.idx, arch: 1, L: 1, x: 4, y: 4, life: 10, alive: true, stamps: stamps || {}, study: null, used: new Set(), born: 0, completedDev: -1, task: null, sponsorOf: kind === 'village' ? 900 : null };
  st.lords.push(l);
  const s = { id: 900, owner: p.idx, kind, chartered: kind !== 'village', charteredAt: kind !== 'village' ? 5 : null, cityAt: null, sponsor: kind === 'village' ? l.id : null,
    foundations: types.map((r, j) => ({ res: r, L: 1, x: 3 + (j % 4), y: j < 4 ? 2 : 7 })), L: 1, x: 4, y: 4, name: 'T', founded: 1 };
  st.settlements.push(s);
  return { st, p, l, s };
}
const town2 = (st, s, id, x) => { const t = Object.assign({}, s, { id, x, kind: 'town', chartered: true, charteredAt: 5, sponsor: null, foundations: ALL.map((r, j) => ({ res: r, L: 1, x: x - 1 + (j % 4), y: j < 4 ? 2 : 7 })), name: 'U' + id }); st.settlements.push(t); return t; };
// complete Exemplar education at a real Institution slot through the ordinary advanceEducation step
function studyToExemplar(st, p, l) {
  const slot = st.board.slots[0]; Object.assign(l, { L: slot.L, x: slot.x, y: slot.y });
  l.study = { inst: slot.insts[0], target: 3, progress: st.rules.eduIntervals[2] - 1, slot: slot.id, started: st.round - 3 };
  CC.advanceEducation(st, p); return slot.insts[0];
}

test('Defaults: capacity base 1, milestone and trace off', () => {
  assert.strictEqual(CC.DEFAULT_RULES.lordCapBase, 1); assert.strictEqual(CC.DEFAULT_RULES.cityMilestone, 0); assert.strictEqual(CC.DEFAULT_RULES.openTrace, 0);
});
test('Initial capacity two with the ordinary starting setup (one Lord, its Initiate Stamp, starter Village; nothing granted)', () => {
  const a = game({}), b = game(CAP);
  for (const st of [a, b]) for (const p of st.players) assert.strictEqual(CC.livingLords(st, p).length, 1);
  const sig = st => JSON.stringify({ lords: st.lords.map(l => [l.owner, l.arch, l.L, l.x, l.y, l.stamps]), sets: st.settlements.map(s => [s.owner, s.kind, s.foundations.map(f => f.res)]), tr: st.players.map(p => [p.treasury, p.templates]) });
  assert.strictEqual(sig(a), sig(b), 'identical setup');
  for (const p of b.players) { assert.strictEqual(CC.capacity(b, p), 2); assert.strictEqual(CC.capacity(a, p), 1); }
});
test('Charter capacity increases: 2 + Charters; death frees capacity normally', () => {
  const { st, p, l, s } = setup(CAP, 'village', ['Governance'], { Monastery: 1 }); assert.strictEqual(CC.capacity(st, p), 2);
  s.chartered = true; s.kind = 'town'; assert.strictEqual(CC.capacity(st, p), 3); town2(st, s, 901, 14); assert.strictEqual(CC.capacity(st, p), 4);
  p.templates = [1]; assert.ok(CC.startConjure(st, p, 1)); assert.ok(CC.startConjure(st, p, 1)); assert.ok(CC.startConjure(st, p, 1)); assert.ok(!CC.startConjure(st, p, 1), 'full');
  l.alive = false; assert.ok(CC.startConjure(st, p, 1), 'death frees a slot');
});
test('First-round conjuration with ordinary durations (Corner 1 / Edge 2 / Face 3) and summoning sickness (full activity round 3/4/5)', () => {
  const res = CC.runBatch({ games: 4, players: 4, seed: 5000, rules: Object.assign({ situationMode: 'deck', eduTrace: 1, openTrace: 1 }, CAP), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
  let n = 0;
  for (const g of res) for (const p of g.players) {
    const c = g.lordsLog.filter(l => l.owner === p.seat && l.born > 0).sort((a, b) => a.born - b.born)[0]; if (!c) continue; n++;
    const dur = { Corner: 1, Edge: 2, Face: 3 }[c.cls];
    assert.strictEqual(c.conjStart, 1, 'initiated in the first Development'); assert.strictEqual(c.born, 1 + dur, 'ordinary elapsed intervals');
    assert.strictEqual(CC.archById(c.arch).conjure, dur); assert.strictEqual(c.arch, p.startArch, 'ordinary template selection (only template held)'); }
  assert.ok(n >= 12);
  const { st, p } = setup(CAP, 'village', ['Governance'], {}); p.templates = [1]; CC.startConjure(st, p, 1);
  st.round = 11; for (let r = 0; r < CC.archById(1).conjure; r++) { CC.advanceConjuration(st, p); st.round++; }
  const nl = CC.livingLords(st, p).find(l => l.born > 0); assert.ok(nl, 'materialized'); assert.strictEqual(CC.isResting(nl), true, 'summoning sickness');
});
test('Milestone eligibility: Practitioner or several lower Stamps do not qualify; a fully built Town stays a Town (no VP, no card)', () => {
  const { st, p, l, s } = setup(MS, 'town', ALL, { Monastery: 2, Library: 2, Stadium: 1 }); const deck = st.archDeck.length;
  CC.checkCity(st, p, s); CC.msAdvance(st, p);
  assert.strictEqual(s.kind, 'town'); assert.strictEqual(p.vp, 0); assert.strictEqual(st.archDeck.length, deck); assert.strictEqual(p.stats.msWaitCity, 1); assert.strictEqual(s.cityReadyAt, 10);
});
test('Milestone recorded at actual Exemplar completion by any owned Lord (no tie to the Town, no residence); City then recognized at re-evaluation', () => {
  const { st, p, l, s } = setup(MS, 'town', ALL, {}); CC.msAdvance(st, p); assert.strictEqual(s.kind, 'town');
  const o = { id: 7002, owner: p.idx, arch: 1, L: 1, x: 0, y: 0, life: 10, alive: true, stamps: {}, study: null, used: new Set(), born: 4, completedDev: -1 }; st.lords.push(o);
  st.round = 12; const inst = studyToExemplar(st, p, o);
  assert.strictEqual(o.stamps[inst], 3); assert.strictEqual(p.exMilestone, 12); assert.strictEqual(p.exMilestoneLord, o.id); assert.strictEqual(p.stats.msAchieved, 1);
  CC.msAdvance(st, p); assert.strictEqual(s.kind, 'city'); assert.strictEqual(p.vp, 1); assert.strictEqual(s.cityAt, 12); assert.strictEqual(p.stats.msCityReeval, 1);
  CC.msAdvance(st, p); CC.checkCity(st, p, s); assert.strictEqual(p.vp, 1, 'no duplicate VP');
});
test('Milestone is permanent after the Exemplar dies; later Cities need nothing more; installation unrestricted', () => {
  const { st, p, l, s } = setup(MS, 'village', ['Governance'], {}); p.treasury.Culture = 2;
  assert.ok(CC.installFoundation(st, p, s, 'Culture'), 'installation before the milestone');
  const t = town2(st, s, 901, 14); CC.msAdvance(st, p); assert.strictEqual(t.kind, 'town');
  st.round = 13; studyToExemplar(st, p, l); CC.killLord(st, l, null); assert.strictEqual(l.alive, false);
  CC.msAdvance(st, p); assert.strictEqual(t.kind, 'city', 'milestone not revoked by death'); assert.strictEqual(p.exMilestone, 13);
  const u = town2(st, s, 902, 24); u.foundations.pop(); CC.msAdvance(st, p); assert.strictEqual(u.kind, 'town', 'infrastructure still required');
  u.foundations.push({ res: 'Knowledge', L: 1, x: 26, y: 7 }); CC.checkCity(st, p, u); assert.strictEqual(u.kind, 'city', 'ordinary recognition, no further requirement'); assert.strictEqual(p.vp, 2);
});
test('Several waiting Towns recognized in one Development; no premature victory beyond the target', () => {
  const { st, p, l, s } = setup(MS, 'town', ALL, {}); town2(st, s, 901, 14); town2(st, s, 902, 24); p.vp = 8;
  CC.msAdvance(st, p); assert.strictEqual(p.vp, 8);
  studyToExemplar(st, p, l); CC.msAdvance(st, p);
  assert.strictEqual(p.vp, 10); assert.strictEqual(st.over, true); assert.strictEqual(st.winner, p.idx);
  assert.strictEqual(st.settlements.filter(x => x.kind === 'city').length, 2, 'the game ends at the target; the third Town is not processed');
});
test('Milestone AI: not selected with one active Lord unless progression is blocked; with two, a protected sponsor is spared', () => {
  let { st, p, l } = setup(Object.assign({ aiEduStrategy: 'mastery', eduGate: 'division' }, MS), 'village', ['Governance', 'Technology'], { Monastery: 1 });
  CC.AI.movement(st, p, 3); assert.ok(!l.req, 'single Lord, no blockage'); assert.strictEqual(p.stats.msWaitLords, 1);
  const o = { id: 7003, owner: p.idx, arch: 1, L: 1, x: 6, y: 6, life: 10, alive: true, stamps: {}, study: null, used: new Set(), born: 4, completedDev: -1, task: null }; st.lords.push(o);
  CC.AI.movement(st, p, 3); assert.ok(o.req && o.req.ms && o.req.level === 3, 'the non-sponsor is chosen'); assert.ok(!l.req); assert.ok(o.task.type === 'study' && o.task.req);
  assert.strictEqual(p.stats.msSelPreCharter, 1); assert.ok(!p.stats.msSelOverride);
  ({ st, p, l } = setup(Object.assign({ aiEduStrategy: 'mastery' }, MS), 'town', ALL, { Monastery: 1 }));
  CC.AI.movement(st, p, 3); assert.ok(l.req && l.req.ms, 'sole Lord may pursue the milestone when progression is blocked'); assert.strictEqual(p.stats.msSelSolo, 1);
  st.round = 14; p.exMilestone = 14; CC.AI.movement(st, p, 3); assert.ok(!l.req, 'objective released after the milestone'); assert.strictEqual(p.stats.msObjCompleted, 1);
});
test('Settings off and opening trace on leave a 3-game reference identical to archived Playtest 017 M', () => {
  const arch = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments', 'playtest-017', 'raw-M.json')));
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; for (const p of c.players) for (const k of Object.keys(p.stats)) if (/^(opC_|opT_|stampPostL3_|conjNoSite)/.test(k)) delete p.stats[k];
    for (const l of c.lordsLog || []) delete l.conjStart; return JSON.stringify(c); };
  for (const extra of [{}, { openTrace: 1 }, { lordCapBase: 1, cityMilestone: 0 }]) {
    const res = FROZEN().runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({}, arch.config.rules, extra), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
    res.forEach((g, i) => assert.ok(strip(g) === strip(arch.games[i]), JSON.stringify(extra) + ' game ' + (5000 + i))); }
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
