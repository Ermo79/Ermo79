#!/usr/bin/env node
/* Cestor Cross — Playtest 015 experimental settings: Municipal Service (rules.muniServiceReward, rules.aiMuniService; default 0).
   Run: node tests/playtest-015-municipal-service.test.js */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
// one Cestor with municipalities [kind, charteredAt, foundation resources] at L1 (x = 4 + 6i, y = 4) and no Lords of its own
function setup(towns, rules) {
  const st = CC.newGame(CC.makeConfig({ seed: 8300, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
    rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400, townUpkeep: 2, cityUpkeep: 5 }, rules || {}) }));
  const p = st.players[0]; st.round = 10;
  st.settlements = st.settlements.filter(x => x.owner !== p.idx); st.lords = st.lords.filter(l => l.owner !== p.idx); st.activeSits = [];
  towns.forEach(([kind, at, res], i) => st.settlements.push({ id: 900 + i, owner: p.idx, kind, chartered: kind !== 'village', charteredAt: at, cityAt: kind === 'city' ? at : null, sponsor: null,
    foundations: res.map((r, j) => ({ res: r, L: 1, x: 4 + 6 * i + (j % 2 ? 2 : -1), y: 4 + j })), L: 1, x: 4 + 6 * i, y: 4, name: 'T' + i }));
  for (const r of CC.RES) p.treasury[r] = 0;
  return { st, p };
}
const lord = (st, p, stamps, dx = 0, i = 0, extra) => { const l = { id: 7000 + st.lords.length, owner: p.idx, arch: 1, L: 1, x: 4 + 6 * i + dx, y: 4, life: 10, alive: true, stamps, study: null, used: new Set(), born: 5, completedDev: -1, task: null };
  Object.assign(l, extra || {}); st.lords.push(l); return l; };
const T = p => CC.RES.reduce((t, r) => t + p.treasury[r], 0);
const A = { muniServiceReward: 'production' }, B = { muniServiceReward: 'upkeep' };
test('Defaults: no service reward, no service AI', () => { assert.strictEqual(CC.DEFAULT_RULES.muniServiceReward, 0); assert.strictEqual(CC.DEFAULT_RULES.aiMuniService, 0); });
test('A: a resident Lord with a matching Stamp adds exactly one matching token', () => {
  const { st, p } = setup([['town', 2, ['Knowledge', 'Governance', 'Materials', 'Culture']]], A); lord(st, p, { Library: 1 });
  CC.produce(st, p); assert.strictEqual(p.treasury.Knowledge, 2); assert.strictEqual(T(p), 5); assert.strictEqual(p.stats.svcBonus, 1);
});
test('Ineligible: no matching foundation; enrolled; resting; dead; not resident; unchartered village', () => {
  for (const [stamps, extra, dx] of [[{ Weavery: 0, Stadium: 2 }, {}, 0], [{ Library: 1 }, { study: { inst: 'Bench' } }, 0], [{ Library: 1 }, { resting: true }, 0], [{ Library: 1 }, { alive: false }, 0], [{ Library: 1 }, {}, 3]]) {
    const { st, p } = setup([['town', 2, ['Knowledge', 'Governance', 'Materials', 'Culture']]], A); lord(st, p, stamps, dx, 0, extra);
    CC.produce(st, p); assert.strictEqual(T(p), 4, JSON.stringify(extra) + dx); assert.ok(!p.stats.svcOpp); }
  const { st, p } = setup([['village', null, ['Knowledge']]], A); lord(st, p, { Library: 1 }); CC.produce(st, p); assert.ok(!p.stats.svcOpp);
});
test('Caps: one contribution per municipality and per Lord; Stamps, duplicates and mastery do not multiply', () => {
  const { st, p } = setup([['city', 2, ['Knowledge', 'Knowledge', 'Materials', 'Governance']]], A);
  lord(st, p, { Library: 3, Weavery: 2, Bench: 1 }, -1); lord(st, p, { Library: 1 }, 1);
  CC.produce(st, p); assert.strictEqual(T(p), 5); assert.strictEqual(p.stats.svcOpp, 1);
  const s2 = setup([['town', 2, ['Knowledge', 'Culture']], ['town', 2, ['Knowledge', 'Culture']]], A); lord(s2.st, s2.p, { Library: 1 }, 0, 0);
  CC.produce(s2.st, s2.p); assert.strictEqual(T(s2.p), 5, 'the other municipality has no resident Lord');
});
test('Situation prohibition takes precedence (card 15 bans Knowledge); another matching discipline may qualify', () => {
  const card = CC.SITUATION_DECK.find(c => c.n === 15);
  let { st, p } = setup([['town', 2, ['Knowledge', 'Governance', 'Materials', 'Culture']]], A); st.activeSits = [{ card, remaining: 2 }]; lord(st, p, { Library: 2 });
  CC.produce(st, p); assert.strictEqual(p.treasury.Knowledge, 0); assert.strictEqual(T(p), 3); assert.ok(!p.stats.svcOpp);
  ({ st, p } = setup([['town', 2, ['Knowledge', 'Governance', 'Materials', 'Culture']]], A)); st.activeSits = [{ card, remaining: 2 }]; lord(st, p, { Library: 2, Weavery: 1 });
  CC.produce(st, p); assert.strictEqual(p.treasury.Materials, 2); assert.strictEqual(p.treasury.Knowledge, 0);
});
test('A: choice among several disciplines follows construction needs, deterministic', () => {
  const { st, p } = setup([['town', 2, ['Knowledge', 'Materials', 'Governance', 'Culture']]], A); lord(st, p, { Library: 1, Weavery: 1 });
  const want = CC.AI.serviceChoice(st, p, ['Materials', 'Knowledge']); CC.produce(st, p); assert.strictEqual(p.treasury[want], 2);
  assert.strictEqual(CC.AI.serviceChoice(st, p, ['Materials', 'Knowledge']), CC.AI.serviceChoice(st, p, ['Knowledge', 'Materials']));
});
test('B: upkeep Town 2 → 1 and City 5 → 4; no production reward; never below zero', () => {
  const { st, p } = setup([['town', 2, ['Knowledge', 'Governance']], ['city', 2, ['Knowledge', 'Governance']], ['town', 10, ['Knowledge']]], B);
  lord(st, p, { Library: 1 }, 0, 0); lord(st, p, { Library: 1 }, 0, 1); lord(st, p, { Library: 1 }, 0, 2);
  CC.produce(st, p); assert.strictEqual(T(p), 5, 'no bonus token'); p.treasury.Potential = 20;
  CC.payUpkeep(st, p); assert.strictEqual(p.stats.upkeepOwed, 5); assert.strictEqual(p.stats.upkeepPaid, 5); assert.strictEqual(p.stats.svcRelief, 2);
  assert.strictEqual(p.stats.svcOpp, 3, 'the new Town is eligible but owes nothing');
});
test('B: relief applies only in the Development it was earned; M (no reward) changes nothing', () => {
  const { st, p } = setup([['town', 2, ['Knowledge', 'Governance']]], B); lord(st, p, { Library: 1 }); CC.produce(st, p); st.round = 11; p.treasury.Potential = 9;
  CC.payUpkeep(st, p); assert.strictEqual(p.stats.upkeepOwed, 2);
  const m = setup([['town', 2, ['Knowledge', 'Governance']]], { aiMuniService: 1 }); lord(m.st, m.p, { Library: 1 }); CC.produce(m.st, m.p); m.p.treasury.Potential = 9;
  assert.strictEqual(T(m.p), 11); CC.payUpkeep(m.st, m.p); assert.strictEqual(m.p.stats.upkeepOwed, 2); assert.strictEqual(m.p.stats.svcOpp, 1);
});
test('Service AI disabled with no reward reproduces Playtest 014 B play', () => {
  const R = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', foundationLimit: 8, townUpkeep: 2, cityUpkeep: 5, aiEduStrategy: 'diversify', eduGate: 'division' };
  const run = x => CC.runBatch({ games: 2, players: 4, seed: 5000, rules: Object.assign({}, R, x), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
  const a = run({}), b = run({ aiMuniService: 0, muniServiceReward: 0 }); a.forEach((g, i) => assert.strictEqual(JSON.stringify(b[i]), JSON.stringify(g)));
  const m = run({ aiMuniService: 1 }); assert.ok(m.some(g => g.players.some(p => p.stats.svcSelected > 0)));
  for (const g of m) for (const p of g.players) if (p.firstCharter == null) assert.ok(!p.stats.svcSelected);
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
