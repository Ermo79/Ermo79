#!/usr/bin/env node
/* Cestor Cross — Playtest 014 experimental setting rules.eduGate (default 0) on the Playtest 013 diversification strategy.
   Run: node tests/playtest-014-edu-gate.test.js */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const R = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', foundationLimit: 8, townUpkeep: 2, cityUpkeep: 5, aiEduStrategy: 'diversify', eduTrace: 1 };
const run = (extra, n = 2) => CC.runBatch({ games: n, players: 4, seed: 5000, rules: Object.assign({}, R, extra), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
test('Default: no gate', () => assert.strictEqual(CC.DEFAULT_RULES.eduGate, 0));
test('Original AI is unaffected by the gate setting', () => { const r = { aiEduStrategy: 0, eduTrace: 0 }; const a = run(r), b = run(Object.assign({ eduGate: 'division' }, r));
  a.forEach((g, i) => { const x = JSON.parse(JSON.stringify(g)), y = JSON.parse(JSON.stringify(b[i])); x.rules = y.rules = null; assert.strictEqual(JSON.stringify(y), JSON.stringify(x)); }); });
test('manpower: every objective selected with at least two active Lords', () => { for (const g of run({ eduGate: 'manpower' })) for (const p of g.players) { assert.ok(!p.stats.eduObjSelPop_1); assert.ok(!p.stats.eduObjSelected_S1); } });
test('division: never selects a Lord with an economic duty', () => { const gs = run({ eduGate: 'division' });
  for (const g of gs) for (const p of g.players) for (const d of ['exchanger', 'sponsor', 'claim']) assert.ok(!p.stats['eduObjSelDuty_' + d]);
  assert.ok(gs.some(g => g.players.some(p => p.stats.eduObjCompleted > 0))); });
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
