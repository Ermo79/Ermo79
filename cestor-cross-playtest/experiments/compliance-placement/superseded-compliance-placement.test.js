#!/usr/bin/env node
// SUPERSEDED (geography correction, 21 Dec 2026) by tests/geography-compliance.test.js; kept for the record. It targets the
// intermediate compliance-placement engine (old geometry, rules.legacyPlacement), which no longer exists, and is not run.
/* Cestor Cross — engine compliance correction: protected board regions and municipal placement.
   Institution footprints, enrollment positions (native and shared middle-level), the whole neutral Citadel macrocoordinate
   000 (Miasak, 81 cells) and the transit entrances must never hold a settlement core or a resource foundation. Movement,
   enrollment, the marketplace and transit stay unchanged. rules.legacyPlacement = 1 reproduces archived games.
   Run: node tests/compliance-placement.test.js */
const path = require('path'), assert = require('assert'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const N = CC.N || 27, NA = N - 1;
const cfg = (seed, rules) => CC.makeConfig({ seed, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random', rules: Object.assign({ situationMode: 'none' }, rules || {}) });
const game = (seed, rules) => CC.newGame(cfg(seed || 8100, rules));
const zone = (st, L, x, y) => CC.protectedZone(st, L, x, y);
const fpZones = (st, L, x, y) => CC.footprintCells(x, y).map(([cx, cy]) => zone(st, L, cx, cy)).filter(Boolean);
// a bare board region: plain terrain, no pieces, no Lords, so that only the protected-region rule can refuse a placement
function clear(st) { st.settlements = []; st.lords = []; for (let L = 0; L < 3; L++) { st.board.terrain[L].fill(0); st.board.bridge[L].fill(0); st.board.gnome[L].fill(0); } st.passCache = {}; }
function village(st, p, L, x, y) { const s = { id: st.nextId++, owner: p.idx, L, x, y, kind: 'village', chartered: true, name: 'Test', sponsor: null, foundations: [], cityAwarded: false, founded: st.round }; st.settlements.push(s); return s; }
const ALL = ['Governance', 'Technology', 'Essence', 'Materials', 'Culture', 'Potential', 'Athleticism', 'Knowledge'];

test('Defaults: correction on, invariant on; legacy geometry only on request', () => {
  assert.strictEqual(CC.DEFAULT_RULES.legacyPlacement, 0); assert.strictEqual(CC.DEFAULT_RULES.placementInvariant, 1);
});
test('Geometry: 8 Institution footprints, 16 native and 4 shared middle enrollment positions, 81 cells of 000, 2 outer transit entrances', () => {
  const st = game(); const b = st.board, count = {};
  for (let L = 0; L < 3; L++) for (let i = 0; i < N * N; i++) { const z = CC.ZONE[b.zone[L][i]]; if (z) count[L + ':' + z] = (count[L + ':' + z] || 0) + 1; }
  assert.strictEqual(b.institutions.length, 8); assert.strictEqual(b.slots.filter(s => s.kind === 'native').length, 16); assert.strictEqual(b.slots.filter(s => s.kind === 'middle').length, 4);
  for (const i of b.institutions) { assert.ok(i.L === 0 || i.L === 2); assert.ok([3, 21].includes(i.x) && [3, 21].includes(i.y), 'corner macrocoordinate'); }
  for (const s of b.slots.filter(s => s.kind === 'middle')) { assert.strictEqual(s.L, 1); assert.strictEqual(s.insts.length, 2, 'shared by the two Institutions of its corner'); }
  for (const inst of CC.INSTS) assert.strictEqual(b.slots.filter(s => s.insts.includes(inst.name)).length, 3, inst.name + ': two native + one middle');
  assert.deepStrictEqual(count, { '0:institution': 16, '2:institution': 16, '0:slotNative': 32, '2:slotNative': 32, '1:slotMiddle': 16, '1:citadel000': 81, '0:transit': 4, '2:transit': 4 });
});
test('All 81 cells of 000: no foundation cell, no core over any of them', () => {
  const st = game(); clear(st);
  for (let y = 9; y <= 17; y++) for (let x = 9; x <= 17; x++) {
    assert.strictEqual(zone(st, 1, x, y), 'citadel000', `${x},${y}`);
    assert.strictEqual(CC.foundationCellOk(st, 1, x, y, null), false, `foundation ${x},${y}`);
    for (const [ax, ay] of [[x, y], [x - 1, y], [x, y - 1], [x - 1, y - 1]]) if (ax >= 0 && ay >= 0 && ax < NA && ay < NA) assert.strictEqual(CC.canClaimSite(st, 1, ax, ay), false, `core ${ax},${ay}`);
  }
});
test('Every Institution footprint and every enrollment position: no core (incl. partial overlap), no foundation', () => {
  const st = game(); clear(st); let n = 0;
  for (const area of st.board.institutions.concat(st.board.slots)) for (const [cx, cy] of CC.footprintCells(area.x, area.y)) {
    assert.strictEqual(CC.foundationCellOk(st, area.L, cx, cy, null), false); n++;
    for (let dy = -1; dy <= 0; dy++) for (let dx = -1; dx <= 0; dx++) { const ax = cx + dx, ay = cy + dy; if (ax >= 0 && ay >= 0 && ax < NA && ay < NA) assert.strictEqual(CC.canClaimSite(st, area.L, ax, ay), false, `core ${area.L}:${ax},${ay}`); }
  }
  assert.strictEqual(n, (8 + 20) * 4);
});
test('Exhaustive sweep: a core is legal exactly when no footprint cell is protected (on a bare board)', () => {
  const st = game(); clear(st);
  for (let L = 0; L < 3; L++) for (let y = 0; y < NA; y++) for (let x = 0; x < NA; x++) assert.strictEqual(CC.canClaimSite(st, L, x, y), fpZones(st, L, x, y).length === 0, `${L}:${x},${y}`);
  for (let L = 0; L < 3; L++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) assert.strictEqual(CC.foundationCellOk(st, L, x, y, null), !zone(st, L, x, y), `${L}:${x},${y}`);
});
test('Legal construction immediately outside 000 and outside an Institution area', () => {
  const st = game(); clear(st);
  assert.ok(CC.canClaimSite(st, 1, 7, 12), 'west of 000 (cells 7–8)'); assert.ok(!CC.canClaimSite(st, 1, 8, 12), 'cell 9 is in 000');
  assert.ok(CC.canClaimSite(st, 1, 18, 12), 'east of 000 (cells 18–19)'); assert.ok(!CC.canClaimSite(st, 1, 17, 12));
  assert.ok(CC.canClaimSite(st, 1, 12, 7) && !CC.canClaimSite(st, 1, 12, 8) && CC.canClaimSite(st, 1, 12, 18) && !CC.canClaimSite(st, 1, 12, 17), 'north and south');
  assert.ok(CC.foundationCellOk(st, 1, 8, 12, null) && CC.foundationCellOk(st, 1, 18, 12, null));
  const i = st.board.institutions[0]; assert.ok(CC.canClaimSite(st, i.L, i.x + 4, i.y + 4), 'diagonal neighbour of the Institution area');
});
test('Foundations around a legal core next to 000: ring capacity excludes protected cells; paid, free and situation foundations stay outside', () => {
  const st = game(); clear(st); const p = st.players[0]; st.rules.foundationLimit = 99;
  const s = village(st, p, 1, 7, 12);   // ring cells (9,12) and (9,13) lie in 000
  assert.strictEqual(CC.ringRoom(st, s), 6); assert.strictEqual(CC.ringQuality(st, 1, 7, 12, s), 6);
  for (const r of ALL) p.treasury[r] = 20;
  const how = [undefined, true, 'situation', undefined, true, 'situation', undefined, true];
  let ok = 0; ALL.forEach((r, k) => { if (CC.installFoundation(st, p, s, r, how[k])) ok++; });
  assert.strictEqual(ok, 6, 'only six legal ring cells'); assert.strictEqual(CC.placementViolations(st).length, 0);
  assert.ok(s.foundations.every(f => !zone(st, 1, f.x, f.y)));
});
test('Rebuilding after destroyed foundations and Town/City upgrades never use protected cells', () => {
  const st = game(); clear(st); const p = st.players[0]; st.rules.foundationLimit = 99;
  const inst = st.board.institutions.find(i => i.L === 0); const s = village(st, p, 0, inst.x + 4, inst.y);   // ring touches a native slot of this Institution
  for (const r of ALL) p.treasury[r] = 20;
  for (const r of ALL) CC.installFoundation(st, p, s, r);
  const before = s.foundations.length; CC.destroyFoundations(st, s, 2); for (const r of ALL) CC.installFoundation(st, p, s, r);
  assert.ok(before > 0 && before < 8, 'ring partly protected'); assert.strictEqual(s.foundations.length, before, 'rebuilt into legal cells only'); assert.strictEqual(CC.placementViolations(st).length, 0);
  s.kind = 'town'; s.chartered = true; CC.checkCity(st, p, s); assert.strictEqual(CC.placementViolations(st).length, 0);
});
test('Founding: Claim resolution refuses protected sites; Ghost Villages inside a protected region cannot be reclaimed', () => {
  const st = game(); clear(st); const p = st.players[0];
  const l = { id: 9001, owner: p.idx, arch: 1, L: 1, x: 12, y: 16, life: 10, alive: true, stamps: {}, study: null, used: new Set(), born: 0, completedDev: -1, task: null, sponsorOf: null };
  st.lords.push(l); st.round = 5; CC.resolveClaim(st, l); assert.strictEqual(st.settlements.length, 0, 'claim inside 000 fails');
  Object.assign(l, { x: 18, y: 16 }); CC.resolveClaim(st, l); assert.strictEqual(st.settlements.length, 1, 'claim just outside succeeds');
  st.settlements = [{ id: 77, owner: null, formerOwner: 1, L: 1, x: 10, y: 16, kind: 'ghost', foundations: [], chartered: false }];
  Object.assign(l, { x: 10, y: 16, sponsorOf: null }); CC.resolveClaim(st, l); assert.strictEqual(st.settlements[0].kind, 'ghost', 'protected ghost not reclaimed');
});
test('Setup: starting Villages and free foundations are legal on 200 boards', () => {
  for (let k = 0; k < 200; k++) { const st = game(7000 + k); assert.deepStrictEqual(CC.placementViolations(st), [], 'seed ' + (7000 + k)); }
});
test('Invariant: an illegal piece is detected and stops the game', () => {
  const st = game(); const p = st.players[0]; village(st, p, 1, 12, 16);
  assert.ok(CC.placementViolations(st).length >= 4);
  assert.throws(() => CC.stepPhase(st), /Placement invariant/);
});
test('Enrollment continues at every native and middle-level position', () => {
  const st = game(); let n = 0;
  for (const slot of st.board.slots) for (const inst of slot.insts) {
    const a = CC.ARCHETYPES.find(x => x.cls !== 'Crux' && x.wedges[inst]);
    const l = { id: 9100 + n, owner: 0, arch: a.id, L: slot.L, x: slot.x, y: slot.y, life: 10, alive: true, stamps: {}, study: null, used: new Set(), born: -5, completedDev: -1, task: null };
    st.lords.push(l); assert.ok(CC.enroll(st, l, inst), `${inst} at slot ${slot.id}`); st.lords.pop(); n++;
  }
  assert.strictEqual(n, 24);
});
test('Movement, marketplace and transit unchanged: passability identical with and without the correction', () => {
  const a = game(8100), b = game(8100, { legacyPlacement: 1 });
  for (const arch of CC.ARCHETYPES) { if (arch.cls === 'Crux') continue;
    const pa = CC.passFor(a, arch.id, false), pb = CC.passFor(b, arch.id, false);
    for (let L = 0; L < 3; L++) assert.deepStrictEqual(Array.from(pa[L]), Array.from(pb[L]), arch.name); }
  const legal = CC.ARCHETYPES.filter(x => x.cls !== 'Crux').filter(x => { const pa = CC.passFor(a, x.id, false); return CC.MARKET.some(m => pa[1][CC.anchorIdx(m.x, m.y)]); });
  assert.ok(legal.length > 0, 'marketplace still enterable');
});
test('AI agreement: every founding objective the AI pursues is outside protected regions (6 full games, invariant on)', () => {
  for (let g = 0; g < 6; g++) {
    const st = CC.newGame(cfg(6100 + g, { situationMode: 'deck' })); let claims = 0;
    while (!st.over && st.round < 120) { CC.stepPhase(st);
      if (st.phase === 'movement') for (const l of st.lords) if (l.alive && l.task && l.task.type === 'claim' && l.task.site) { claims++;
        const t = l.task.site, ghost = st.settlements.some(s => s.kind === 'ghost' && s.L === t.L && s.x === t.x && s.y === t.y);
        if (!ghost) assert.strictEqual(fpZones(st, t.L, t.x, t.y).length, 0, `seed ${6100 + g} round ${st.round}`); } }
    assert.ok(claims > 0); assert.deepStrictEqual(CC.placementViolations(st), []);
  }
});
test('Legacy geometry reproduces archived Playtest 019 B (3 games); the corrected engine does not use it', () => {
  const arch = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'experiments', 'playtest-019', 'raw-B.json')));
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; return JSON.stringify(c); };
  const run = extra => CC.runBatch({ games: 3, players: 4, seed: 5000, rules: Object.assign({}, arch.config.rules, extra), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
  run({ legacyPlacement: 1 }).forEach((g, i) => assert.strictEqual(strip(g), strip(arch.games[i]), 'game ' + (5000 + i)));
  run({}).forEach(g => assert.ok(!g.error, g.error));
});

console.log(results.join('\n'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
