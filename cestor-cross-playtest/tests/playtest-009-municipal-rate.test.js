#!/usr/bin/env node
/* Cestor Cross — Playtest 009 experimental setting: municipal production rate (rules.municipalRate, default 1).
   Run: node tests/playtest-009-municipal-rate.test.js */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
function town(rate) {
  const st = CC.newGame(CC.makeConfig({ seed: 8200, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random',
    rules: { situationMode: 'none', vpTarget: 10, maxRounds: 400, municipalRate: rate } }));
  CC.__st = st; const p = st.players[0];
  for (const s of st.settlements.filter(x => x.owner === p.idx)) { s.chartered = false; s.kind = 'village'; s.sponsor = null; }   // no village production
  const s = st.settlements.find(x => x.owner === p.idx); s.chartered = true; s.kind = 'town';
  s.foundations = [{ res: 'Materials', L: s.L, x: s.x, y: s.y }];                       // one eligible foundation
  return { st, p };
}
test('Default rules: municipalRate is 1 (100%)', () => assert.strictEqual(CC.DEFAULT_RULES.municipalRate, 1));
for (const [rate, expect] of [[1, 4], [0.75, 3], [0.5, 2], [0.25, 1]]) test(`Rate ${rate * 100}%: one foundation yields ${expect} tokens over four Developments, remainder carried`, () => {
  const { st, p } = town(rate); const before = p.treasury.Materials; const seq = [];
  for (let d = 0; d < 4; d++) { st.round = 5 + d; const b = p.treasury.Materials; CC.produce(st, p); seq.push(p.treasury.Materials - b); }
  assert.strictEqual(p.treasury.Materials - before, expect, 'sequence ' + seq.join(','));
  assert.ok(seq.every(v => v === 0 || v === 1));
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
