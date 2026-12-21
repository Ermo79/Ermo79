#!/usr/bin/env node
/* Cestor Cross — Playtest 013 experimental settings: rules.aiEduStrategy (default 0) and rules.eduTrace (default 0, output only).
   Run: node tests/playtest-013-edu-strategy.test.js */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const R = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', foundationLimit: 8, townUpkeep: 2, cityUpkeep: 5 };
const run = (extra, n = 3) => CC.runBatch({ games: n, players: 4, seed: 5000, rules: Object.assign({}, R, extra), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
const strip = g => { const c = JSON.parse(JSON.stringify(g)); delete c.lordsLog; c.rules = null; for (const p of c.players) { delete p.eduObj; delete p.eduSnap; for (const k of Object.keys(p.stats)) if (/^eduDone_|^eduAbandon_/.test(k)) delete p.stats[k]; } return JSON.stringify(c); };
test('Defaults: original AI, no trace', () => { assert.strictEqual(CC.DEFAULT_RULES.aiEduStrategy, 0); assert.strictEqual(CC.DEFAULT_RULES.eduTrace, 0); });
test('eduTrace changes output only, not play', () => { const a = run({}), b = run({ eduTrace: 1 }); a.forEach((g, i) => assert.strictEqual(strip(b[i]), strip(g))); });
for (const mode of ['specialize', 'diversify']) test(`${mode}: objectives are selected only after the first Charter and complete legally`, () => {
  const gs = run({ aiEduStrategy: mode, eduTrace: 1 }, 2);
  for (const g of gs) for (const p of g.players) { assert.ok(!p.stats.eduObjSelected_S1); if (p.firstCharter == null) assert.ok(!p.stats.eduObjSelected); }
  assert.ok(gs.some(g => g.players.some(p => p.stats.eduObjCompleted > 0)));
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
