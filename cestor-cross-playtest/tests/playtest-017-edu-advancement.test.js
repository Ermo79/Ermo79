#!/usr/bin/env node
/* Cestor Cross — Playtest 017 experimental settings: educational mastery requirements for municipal advancement
   (rules.eduCharterReq, rules.eduCityReq; default 0), the mastery-oriented AI (aiEduStrategy 'mastery') and the
   output-only inactivity trace (rules.inactTrace). Run: node tests/playtest-017-edu-advancement.test.js */
// Compliance correction (21 Dec 2026): archive-reproduction checks replay on the frozen pre-correction engine (versions/experiment-019/js, tests/lib/frozen-engine.js).
const FROZEN = require('./lib/frozen-engine');
const path = require('path'), assert = require('assert'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const A = { eduCharterReq: 2, eduCityReq: 3 }, B = { eduCityReq: 3 };
const ALL = ['Governance', 'Technology', 'Essence', 'Materials', 'Culture', 'Potential', 'Athleticism', 'Knowledge'];
// Cestor 0 with one settlement and one Lord standing on it
function setup(rules, kind, types, stamps) {
  const st = CC.newGame(CC.makeConfig({ seed: 8600, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
    rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400, townUpkeep: 2, cityUpkeep: 5 }, rules) }));
  const p = st.players[0]; st.round = 10;
  st.settlements = st.settlements.filter(x => x.owner !== p.idx); st.lords = st.lords.filter(l => l.owner !== p.idx); st.activeSits = [];
  const l = { id: 7000, owner: p.idx, arch: 1, L: 1, x: 4, y: 4, life: 10, alive: true, stamps: stamps || {}, study: null, used: new Set(), born: 0, completedDev: -1, task: null, sponsorOf: 900 };
  st.lords.push(l);
  const s = { id: 900, owner: p.idx, kind, chartered: kind !== 'village', charteredAt: kind !== 'village' ? 5 : null, cityAt: null, sponsor: kind === 'village' ? l.id : null, qualLord: kind === 'town' ? l.id : undefined,
    foundations: types.map((r, j) => ({ res: r, L: 1, x: 3 + (j % 4), y: j < 4 ? 2 : 7 })), L: 1, x: 4, y: 4, name: 'T', founded: 1 };
  st.settlements.push(s);
  return { st, p, l, s };
}
const four = ['Governance', 'Technology', 'Materials', 'Culture'];
test('Defaults: requirements and trace off', () => { assert.strictEqual(CC.DEFAULT_RULES.eduCharterReq, 0); assert.strictEqual(CC.DEFAULT_RULES.eduCityReq, 0); assert.strictEqual(CC.DEFAULT_RULES.inactTrace, 0); });
test('A Charter gate: Initiate (even several Initiates) is not enough; Practitioner in one discipline is', () => {
  let { st, s } = setup(A, 'village', four, { Monastery: 1, Library: 1, Stadium: 1 }); assert.strictEqual(CC.charterEligible(st, s), false);
  ({ st, s } = setup(A, 'village', four, { Monastery: 2 })); assert.strictEqual(CC.charterEligible(st, s), true);
  ({ st, s } = setup(B, 'village', four, {})); assert.strictEqual(CC.charterEligible(st, s), true, 'B: no Charter requirement');
  ({ st, s } = setup({}, 'village', four, {})); assert.strictEqual(CC.charterEligible(st, s), true, 'off: unchanged');
});
test('Village founding and foundation installation are not restricted by education', () => {
  const { st, p, s } = setup(A, 'village', ['Governance'], {}); p.treasury.Culture = 3;
  assert.ok(CC.installFoundation(st, p, s, 'Culture')); assert.strictEqual(CC.settlementTypes(s).size, 2);
});
test('Delayed Charter: infrastructure-ready Village waits (no capacity), then is chartered at Development re-evaluation', () => {
  const { st, p, l, s } = setup(A, 'village', four, { Monastery: 1 });
  CC.eduAdvance(st, p); assert.strictEqual(s.chartered, false); assert.strictEqual(CC.capacity(st, p), 1); assert.strictEqual(p.stats.qWaitCharter, 1); assert.strictEqual(s.readyAt, 10);
  l.stamps.Monastery = 2; l.x = 20; l.y = 20;   // qualified, and away from the Village
  st.round = 11; CC.eduAdvance(st, p); assert.strictEqual(s.chartered, true); assert.strictEqual(CC.capacity(st, p), 2); assert.strictEqual(s.qualLord, l.id, 'sponsor identity kept for City qualification');
  assert.strictEqual(l.sponsorOf, null, 'the Lord is free to travel, study or work');
});
test('Delayed City: fully built Town awaits Exemplar — no VP, no Archetype card; awarded once qualified, without residency', () => {
  const { st, p, l, s } = setup(B, 'town', ALL, { Monastery: 2 }); const deck = st.archDeck.length;
  CC.checkCity(st, p, s); CC.eduAdvance(st, p); assert.strictEqual(s.kind, 'town'); assert.strictEqual(p.vp, 0); assert.strictEqual(st.archDeck.length, deck); assert.strictEqual(p.stats.qWaitCity, 1);
  l.stamps.Monastery = 3; l.x = 20; l.y = 20; st.round = 12; CC.eduAdvance(st, p);
  assert.strictEqual(s.kind, 'city'); assert.strictEqual(p.vp, 1); assert.strictEqual(st.archDeck.length, deck - 1); assert.strictEqual(s.cityAt, 12); assert.strictEqual(l.qualCities, 1);
});
test('Town production is independent of the qualifying Lord (absent, studying)', () => {
  const { st, p, l, s } = setup(B, 'town', four, { Monastery: 1 }); l.x = 20; l.y = 20; l.study = { inst: 'Monastery', target: 2, progress: 0, slot: -1, started: 9 };
  for (const r of CC.RES) p.treasury[r] = 0; CC.produce(st, p); assert.strictEqual(CC.RES.reduce((t, r) => t + p.treasury[r], 0), 4);
});
test('Sponsor replacement: only after death, only by a living friendly Lord present at the Town; status never revoked', () => {
  const { st, p, l, s } = setup(B, 'town', ALL, { Monastery: 3 });
  const o = { id: 7001, owner: p.idx, arch: 7, L: 1, x: 4, y: 4, life: 10, alive: true, stamps: { Stadium: 1 }, study: null, used: new Set(), born: 3, completedDev: -1 }; st.lords.push(o);
  l.stamps.Monastery = 2; CC.eduAdvance(st, p); assert.strictEqual(s.qualLord, l.id, 'living sponsor is not replaced');
  l.alive = false; o.x = 30; CC.eduAdvance(st, p); assert.strictEqual(s.qualLord, l.id, 'absent Lord cannot assume');
  o.x = 4; CC.eduAdvance(st, p); assert.strictEqual(s.qualLord, o.id); assert.strictEqual(p.stats.qualReplaced, 1); assert.strictEqual(s.kind, 'town');
  o.stamps.Stadium = 3; CC.eduAdvance(st, p); assert.strictEqual(s.kind, 'city');
  o.alive = false; CC.eduAdvance(st, p); assert.strictEqual(s.kind, 'city'); assert.strictEqual(p.vp, 1); assert.strictEqual(s.chartered, true, 'status not revoked');
});
test('One Exemplar may qualify several Towns; education is not consumed', () => {
  const { st, p, l, s } = setup(B, 'town', ALL, { Library: 3 });
  const s2 = Object.assign({}, s, { id: 901, x: 14, foundations: ALL.map((r, j) => ({ res: r, L: 1, x: 13 + (j % 4), y: j < 4 ? 2 : 7 })), name: 'U' }); st.settlements.push(s2);
  CC.eduAdvance(st, p); assert.strictEqual(s.kind, 'city'); assert.strictEqual(s2.kind, 'city'); assert.strictEqual(l.qualCities, 2); assert.strictEqual(l.stamps.Library, 3);
});
test('Death of a Town qualifier before City is recorded', () => {
  const { st, l, p } = setup(B, 'town', four, { Library: 1 }); CC.killLord(st, l, null); assert.strictEqual(p.stats.qualDied, 1);
});
test('Mandatory objective (AI): sponsor of an anticipated Village is sent to study before the first Charter', () => {
  const { st, p, l } = setup(Object.assign({ aiEduStrategy: 'mastery' }, A), 'village', ['Governance', 'Technology'], { Monastery: 1 });
  CC.AI.movement(st, p, 3); assert.ok(l.req, 'mandatory objective'); assert.strictEqual(l.req.level, 2); assert.ok(l.task.type === 'study' && l.task.req);
  assert.strictEqual(p.stats.reqSelectedPre, 1, 'allowed before the first Charter despite a single Lord');
});
test('Inactivity trace and requirement settings leave a 3-game reference identical (trace output only; settings off)', () => {
  const arch = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments', 'playtest-014', 'raw-B.json')));
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; for (const p of c.players) for (const k of Object.keys(p.stats)) if (/^in_/.test(k)) delete p.stats[k];
    for (const l of c.lordsLog || []) { delete l.id; delete l.qualCities; delete l.died; } return JSON.stringify(c); };
  for (const extra of [{}, { inactTrace: 1 }]) {
    const res = FROZEN().runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({}, arch.config.rules, extra), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
    res.forEach((g, i) => assert.ok(strip(g) === strip(arch.games[i]), JSON.stringify(extra) + ' game ' + (5000 + i))); }
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
