#!/usr/bin/env node
/* Cestor Cross — Playtest 010 experimental setting: municipal upkeep (rules.townUpkeep / cityUpkeep, default 0).
   Run: node tests/playtest-010-municipal-upkeep.test.js */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
function setup(kinds, rules) {
  const st = CC.newGame(CC.makeConfig({ seed: 8300, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
    rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400, townUpkeep: 3, cityUpkeep: 5 }, rules || {}) }));
  CC.__st = st; const p = st.players[0]; st.round = 10;
  st.settlements = st.settlements.filter(x => x.owner !== p.idx);
  kinds.forEach(([kind, at], i) => st.settlements.push({ id: 900 + i, owner: p.idx, kind, chartered: kind !== 'village', charteredAt: at, cityAt: kind === 'city' ? at : null, foundations: [], L: 1, x: i, y: 0 }));
  for (const r of CC.RES) p.treasury[r] = 0;
  return { st, p };
}
const T = p => CC.RES.reduce((t, r) => t + p.treasury[r], 0);
test('Default rules: no upkeep', () => { assert.strictEqual(CC.DEFAULT_RULES.townUpkeep, 0); assert.strictEqual(CC.DEFAULT_RULES.cityUpkeep, 0); });
test('Village 0, Town 3, City 5 (not 8); any disciplines', () => {
  const { st, p } = setup([['village', null], ['town', 4], ['city', 6]]); p.treasury.Materials = 10; p.treasury.Culture = 10;
  CC.payUpkeep(st, p); assert.strictEqual(T(p), 12); assert.strictEqual(p.stats.upkeepPaid, 8); assert.ok(!p.stats.upkeepShort);
});
test('Newly chartered Town / completed City pays from the following Development', () => {
  const { st, p } = setup([['town', 10], ['city', 10]]); p.treasury.Materials = 20; p.stats.produced = 0;
  CC.payUpkeep(st, p); assert.strictEqual(T(p), 20, 'none this round');
  st.round = 11; CC.payUpkeep(st, p); assert.strictEqual(T(p), 12, '3 + 5 next round');
});
test('Shortfall: surrender what is available, record owed/paid/shortfall, nothing destroyed', () => {
  const { st, p } = setup([['city', 2], ['city', 3]]); p.treasury.Knowledge = 4; const n = st.settlements.length;
  CC.payUpkeep(st, p); assert.strictEqual(T(p), 0); assert.strictEqual(p.stats.upkeepOwed, 10); assert.strictEqual(p.stats.upkeepPaid, 4);
  assert.strictEqual(p.stats.upkeepShort, 6); assert.strictEqual(p.stats.upkeepShortDevs, 1); assert.strictEqual(st.settlements.length, n);
  assert.ok(st.settlements.every(s => s.kind === 'city' || s.owner !== p.idx));
});
test('Payment spends surplus before tokens reserved for intended foundations', () => {
  const { st, p } = setup([['town', 2]]); const s = st.settlements.find(x => x.id === 900);
  s.foundations = [{ res: 'Governance' }, { res: 'Materials' }, { res: 'Culture' }, { res: 'Knowledge' }];
  p.treasury.Technology = 1; p.treasury.Potential = 5;   // Technology reserved (missing in the Town); Potential is surplus
  CC.payUpkeep(st, p); assert.strictEqual(p.treasury.Technology, 1); assert.strictEqual(p.treasury.Potential, 2);
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
