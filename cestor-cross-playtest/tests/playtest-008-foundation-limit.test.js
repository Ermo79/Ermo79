#!/usr/bin/env node
/* Cestor Cross — Playtest 008 experimental setting: construction allowance (rules.foundationLimit).
   The setting is experimental, reversible and defaults to unlimited (0). Run: node tests/playtest-008-foundation-limit.test.js */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const PERS = ['Builder', 'Balanced', 'Warlord', 'Merchant'];
function setup(limit, seed = 8100) {
  const st = CC.newGame(CC.makeConfig({ seed, players: 4, personalities: PERS, starterPolicy: 'random', rules: { situationMode: 'none', vpTarget: 10, maxRounds: 400, foundationLimit: limit } }));
  CC.__st = st; st.phase = 'development'; st.phaseIdx = CC.PHASES.indexOf('development'); st.round = 5;
  const p = st.players[0], s = st.settlements.find(x => x.owner === p.idx);
  s.chartered = true; s.kind = 'town'; s.foundations = [];           // a chartered Town needs no resident sponsor
  for (const r of CC.RES) p.treasury[r] = 50;
  return { st, p, s };
}
test('Default rules: foundationLimit is 0 (unlimited)', () => {
  assert.strictEqual(CC.DEFAULT_RULES.foundationLimit, 0);
  const { st, p, s } = setup(0); assert.strictEqual(CC.foundationAllowance(st, p), Infinity);
  for (let i = 0; i < 8; i++) assert.ok(CC.installFoundation(st, p, s, 'Materials'), 'paid install ' + (i + 1));
});
test('Limit 4: the engine refuses the fifth paid foundation in one Development; a refusal consumes nothing', () => {
  const { st, p, s } = setup(4);
  for (let i = 0; i < 4; i++) assert.ok(CC.installFoundation(st, p, s, 'Materials'), 'paid install ' + (i + 1));
  const before = p.treasury.Materials, n = s.foundations.length;
  assert.strictEqual(CC.foundationAllowance(st, p), 0);
  assert.strictEqual(CC.installFoundation(st, p, s, 'Materials'), false);
  assert.strictEqual(CC.installBlockReason(st, p, s, 'Materials'), 'limit');
  assert.strictEqual(p.treasury.Materials, before); assert.strictEqual(s.foundations.length, n);
});
test('Limit 4: free Situation and ability foundations are exempt and do not consume the allowance', () => {
  const { st, p, s } = setup(4);
  assert.ok(CC.installFoundation(st, p, s, 'Materials', 'situation')); assert.ok(CC.installFoundation(st, p, s, 'Materials', true));
  assert.strictEqual(CC.foundationAllowance(st, p), 4);
  for (let i = 0; i < 4; i++) assert.ok(CC.installFoundation(st, p, s, 'Materials'));
  assert.ok(CC.installFoundation(st, p, s, 'Materials', true), 'ability foundation after exhaustion');
  assert.ok(CC.installFoundation(st, p, s, 'Materials', 'situation'), 'Situation foundation after exhaustion');
});
test('Limit 4: the allowance is per Cestor, does not carry over and renews in the next Development', () => {
  const { st, p, s } = setup(4);
  assert.ok(CC.installFoundation(st, p, s, 'Materials'));
  assert.strictEqual(CC.foundationAllowance(st, p), 3);
  assert.strictEqual(CC.foundationAllowance(st, st.players[1]), 4);
  st.round++; assert.strictEqual(CC.foundationAllowance(st, p), 4, 'no carry-over of the unused three');
});
console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
