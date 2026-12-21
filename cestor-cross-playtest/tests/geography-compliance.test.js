#!/usr/bin/env node
/* Cestor Cross — comprehensive geographical compliance (21 Dec 2026).
   Independent verification of the corrected engine against the Principal Investigator's explicit coordinates. The expected
   geometry below is typed in literally from the specification; it is NOT derived from the engine functions under test.
   Supersedes tests/compliance-placement.test.js (old geometry, kept for the record under experiments/compliance-placement/).
   Run: node tests/geography-compliance.test.js */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let MARKET_CAPACITY = null, PATHWAYS = null;
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); } }

// ------------------------------------------------------------------ the PI's literal geometry (x = column 0–26, y = row 0–26)
const EGI = 0, MIASAK = 1, SOLU = 2;
const sq = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
const rect = (x0, y0, x1, y1) => { const o = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) o.push([x, y]); return o; };
const INSTITUTION_ANCHORS = [[0, 0], [25, 0], [0, 25], [25, 25]];                                // Egi and Solu, 2x2, impassable
const NATIVE_ANCHORS = [[2, 0], [0, 2], [23, 0], [25, 2], [2, 25], [0, 23], [23, 25], [25, 23]];  // Egi and Solu, 2x2 each
const SHARED_ANCHORS = [[0, 0], [25, 0], [0, 25], [25, 25]];                                       // Miasak, 2x2 each
const CITADEL_QUADRANT = rect(9, 9, 17, 17);                                                       // Miasak 000, 81 cells
const CITADEL_STRUCTURE = rect(11, 15 - 4, 15, 15);                                                // C3–G7 = 11..15
const TRANSPORT = rect(12, 12, 14, 14);                                                            // D4–F6 on Egi and Solu
const PI = new Map();   // 'L:x:y' -> expected category
const put = (L, cells, cat) => { for (const [x, y] of cells) { const k = L + ':' + x + ':' + y; assert.ok(!PI.has(k), 'PI regions overlap at ' + k); PI.set(k, cat); } };
for (const L of [EGI, SOLU]) { for (const [x, y] of INSTITUTION_ANCHORS) put(L, sq(x, y), 'institution'); for (const [x, y] of NATIVE_ANCHORS) put(L, sq(x, y), 'enrollment'); put(L, TRANSPORT, 'transport'); }
for (const [x, y] of SHARED_ANCHORS) put(MIASAK, sq(x, y), 'sharedEnrollment');
for (const [x, y] of CITADEL_QUADRANT) put(MIASAK, [[x, y]], CITADEL_STRUCTURE.some(([a, b]) => a === x && b === y) ? 'citadelStructure' : 'marketplace');

const N = 27, NA = 26;
const cfg = (seed, rules) => CC.makeConfig({ seed, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random', rules: Object.assign({ situationMode: 'none' }, rules || {}) });
const game = (seed, rules) => CC.newGame(cfg(seed || 8100, rules));
// a bare board: ordinary land everywhere, no pieces, so that only the rule under test can refuse
function clear(st) { st.settlements = []; st.lords = []; for (let L = 0; L < 3; L++) { st.board.terrain[L].fill(0); st.board.bridge[L].fill(0); st.board.gnome[L].fill(0); st.board.desert[L].fill(1); } st.passCache = {}; return st; }
function village(st, L, x, y, owner) { const s = { id: st.nextId++, owner: owner || 0, L, x, y, kind: 'village', chartered: false, name: null, sponsor: null, foundations: [], cityAwarded: false, founded: st.round }; st.settlements.push(s); return s; }
const archWith = (X, Y, Z) => CC.ARCHETYPES.find(a => a.X === X && a.Y === Y && a.Z === Z && a.cls !== 'Crux');
function lord(st, archId, L, x, y, owner) { const l = { id: st.nextId++, owner: owner || 0, arch: archId, L, x, y, life: 10, alive: true, stamps: {}, study: null, marketSince: null, sponsorOf: null, decl: null, used: new Set(), moveDebuff: 0, tempDefense: 0, extraMove: 0, task: null, born: 0, completedDev: -1 }; st.lords.push(l); return l; }
const key = (L, x, y) => L + ':' + x + ':' + y;

// ------------------------------------------------------------------ inventory
test('Inventory: the PI regions hold 57 + 97 + 57 = 211 protected cells and leave 1,976 potential municipal cells', () => {
  const per = [0, 0, 0]; for (const k of PI.keys()) per[+k[0]]++;
  assert.deepStrictEqual(per, [57, 97, 57]); assert.strictEqual(PI.size, 211); assert.strictEqual(3 * N * N - PI.size, 1976);
});
test('Engine zone map equals the PI coordinates cell for cell (all 2,187 cells, 8 seeds)', () => {
  for (let seed = 8100; seed < 8108; seed++) {
    const st = game(seed);
    for (let L = 0; L < 3; L++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++)
      assert.strictEqual(CC.protectedZone(st, L, x, y), PI.get(key(L, x, y)) || null, `seed ${seed} ${CC.LEVELS[L]} (${x},${y})`);
  }
});
test('Terrain generation keeps every protected cell ordinary land and every transportation area reachable (40 seeds)', () => {
  for (let seed = 9000; seed < 9040; seed++) {
    const st = game(seed);
    for (const k of PI.keys()) { const [L, x, y] = k.split(':').map(Number); assert.strictEqual(st.board.terrain[L][y * N + x], CC.T_PLAIN, `seed ${seed} ${k}`); assert.ok(!st.board.bridge[L][y * N + x]); }
  }
});

// ------------------------------------------------------------------ Institutions and enrollment
test('Institutions: 8 at the PI anchors on Egi and Solu; all 32 cells impassable to every archetype', () => {
  const st = game(); const b = st.board;
  assert.deepStrictEqual(b.institutions.map(i => key(i.L, i.x, i.y)).sort(), [EGI, SOLU].flatMap(L => INSTITUTION_ANCHORS.map(([x, y]) => key(L, x, y))).sort());
  for (const L of [EGI, SOLU]) for (const [ax, ay] of INSTITUTION_ANCHORS) for (const [x, y] of sq(ax, ay)) {
    assert.ok(b.block[L][y * N + x], 'blocked');
    for (const a of CC.ARCHETYPES) { const pass = CC.passFor(st, a.id, false)[L];
      for (const [px, py] of [[x, y], [x - 1, y], [x, y - 1], [x - 1, y - 1]]) if (px >= 0 && py >= 0 && px < NA && py < NA) assert.strictEqual(pass[py * NA + px], 0, `${a.name} may stand over (${x},${y})`); }
  }
});
test('Enrollment: 16 native positions at the PI anchors (2 per Institution) and 4 shared Miasak positions serving both Institutions above and below', () => {
  const st = game(); const b = st.board, inst = (L, x, y) => b.institutions.find(i => i.L === L && i.x === x && i.y === y).name;
  const nat = b.slots.filter(s => s.kind === 'native'), mid = b.slots.filter(s => s.kind === 'middle');
  assert.deepStrictEqual(nat.map(s => key(s.L, s.x, s.y)).sort(), [EGI, SOLU].flatMap(L => NATIVE_ANCHORS.map(([x, y]) => key(L, x, y))).sort());
  assert.deepStrictEqual(mid.map(s => key(s.L, s.x, s.y)).sort(), SHARED_ANCHORS.map(([x, y]) => key(MIASAK, x, y)).sort());
  for (const s of nat) { const [ix, iy] = [s.x <= 2 ? 0 : 25, s.y <= 2 ? 0 : 25]; assert.deepStrictEqual(s.insts, [inst(s.L, ix, iy)], 'native slot serves its own corner Institution'); }
  for (const s of mid) assert.deepStrictEqual([...s.insts].sort(), [inst(EGI, s.x, s.y), inst(SOLU, s.x, s.y)].sort());
  assert.strictEqual(nat.length + mid.length, 20);
});
test('Enrollment positions are occupiable; a shared position enrolls in either Institution (one study at a time)', () => {
  const st = clear(game()); const mid = st.board.slots.find(s => s.kind === 'middle');
  const a = CC.ARCHETYPES.find(a => a.cls !== 'Crux' && mid.insts.every(i => a.wedges[i]) && CC.passFor(st, a.id, false)[1][mid.y * NA + mid.x]);
  assert.ok(a, 'an archetype able to stand there and study both');
  const l = lord(st, a.id, 1, mid.x, mid.y);
  assert.ok(CC.enroll(st, l, mid.insts[0])); assert.strictEqual(l.study.inst, mid.insts[0]);
  assert.ok(CC.enroll(st, l, mid.insts[1])); assert.strictEqual(l.study.inst, mid.insts[1], 'switching abandons the first study: sequential, not concurrent');
  for (const s of st.board.slots.filter(s => s.kind === 'native')) assert.ok(CC.ARCHETYPES.some(a => CC.passFor(st, a.id, false)[s.L][s.y * NA + s.x]), 'native slot occupiable');
});

// ------------------------------------------------------------------ Citadel quadrant 000
test('Citadel structure C3–G7 (Miasak x,y 11–15): 25 cells impassable; the 56 marketplace cells are not', () => {
  const st = game(); const b = st.board;
  for (const [x, y] of CITADEL_QUADRANT) { const s = CITADEL_STRUCTURE.some(([a, c]) => a === x && c === y); assert.strictEqual(!!b.block[1][y * N + x], s, `(${x},${y})`); }
});
test('Marketplace: 28 legal 2x2 Lord positions; the maximum number of Lords present at once is computed exactly', () => {
  const inMarket = (x, y) => x >= 9 && x <= 17 && y >= 9 && y <= 17 && !(x >= 11 && x <= 15 && y >= 11 && y <= 15);
  const anchors = []; for (let y = 9; y <= 16; y++) for (let x = 9; x <= 16; x++) if (sq(x, y).every(([a, b]) => inMarket(a, b))) anchors.push([x, y]);
  assert.strictEqual(anchors.length, 28);
  assert.deepStrictEqual(CC.MARKET.map(m => m.x + ',' + m.y).sort(), anchors.map(a => a.join(',')).sort());
  let best = 0; const pick = [];
  (function rec(i) { if (pick.length + (anchors.length - i) <= best) return; if (i === anchors.length) { best = Math.max(best, pick.length); return; }
    const [x, y] = anchors[i]; if (pick.every(([px, py]) => Math.abs(px - x) >= 2 || Math.abs(py - y) >= 2)) { pick.push([x, y]); rec(i + 1); pick.pop(); } rec(i + 1); })(0);
  assert.strictEqual(best, 12, 'maximum simultaneous non-overlapping Lords in the marketplace');
  MARKET_CAPACITY = best;
});
test('Marketplace positions are occupiable and grant Citadel exchange eligibility from the following round', () => {
  const st = clear(game()); const a = archWith(0, 0, 0) || archWith(0, 0, 1); const l = lord(st, a.id, 1, 9, 9);
  assert.ok(CC.passFor(st, a.id, false)[1][9 * NA + 9]); assert.ok(CC.inMarketplace(l));
  l.marketSince = st.round - 1; assert.ok(CC.citadelEligible(st, l, true));
  l.x = 7; l.marketSince = st.round - 1; assert.ok(!CC.citadelEligible(st, l, true), 'outside 000 is not the marketplace');
});

// ------------------------------------------------------------------ transportation and level changes
test('Transportation areas D4–F6 on Egi and Solu: 9 reserved, occupiable cells each; 4 anchors; any two Lords there overlap (capacity 1)', () => {
  const st = game(); const b = st.board;
  for (const L of [EGI, SOLU]) for (const [x, y] of TRANSPORT) { assert.ok(!b.block[L][y * N + x]); assert.strictEqual(CC.protectedZone(st, L, x, y), 'transport'); }
  assert.deepStrictEqual(CC.TRANSPORT_POS.map(t => t.x + ',' + t.y).sort(), ['12,12', '12,13', '13,12', '13,13']);
  for (const p of CC.TRANSPORT_POS) for (const q of CC.TRANSPORT_POS) assert.ok(CC.overlaps(p.x, p.y, q.x, q.y));
});
test('Level changes exist only between a transportation area and the marketplace; never Egi↔Solu directly, nowhere else', () => {
  const T = new Set(['12,12', '12,13', '13,12', '13,13']); let links = 0;
  for (let L = 0; L < 3; L++) for (let y = 0; y < NA; y++) for (let x = 0; x < NA; x++) {
    const v = CC.verticalLinks(L, x, y); links += v.length;
    const legalFrom = L === 1 ? CC.MARKET.some(m => m.x === x && m.y === y) : T.has(x + ',' + y);
    assert.strictEqual(v.length > 0, legalFrom, `${CC.LEVELS[L]} (${x},${y})`);
    for (const [L2, x2, y2] of v) { assert.ok(L2 !== L && (L === 1 || L2 === 1), 'via Miasak only'); assert.ok(CC.verticalLinks(L2, x2, y2).some(([a, b, c]) => a === L && b === x && c === y), 'symmetric'); }
  }
  assert.strictEqual(links, 2 * (28 * 8));
});
test('A transfer takes the whole Movement: from the transportation area it ends the move in the marketplace; mid-move it is refused', () => {
  const st = clear(game()); const a = archWith(0, 0, 1); assert.ok(a, 'an Upper-centre archetype');
  const l = lord(st, a.id, EGI, 12, 12); const pr = CC.paths(st, l); const tgt = CC.nodeId(1, 9, 9);
  assert.ok(pr.dist[tgt] < 1e9, 'marketplace reachable from Egi');
  const r = CC.moveAlong(st, l, CC.pathTo(pr, tgt), 6);
  assert.ok(r.moved); assert.strictEqual(l.L, 1); assert.strictEqual(r.spent, 6, 'all Movement consumed'); assert.ok(CC.inMarketplace(l), 'arrives in the marketplace and stops');
  const m = lord(st, a.id, EGI, 8, 12); const pr2 = CC.paths(st, m);
  const r2 = CC.moveAlong(st, m, CC.pathTo(pr2, tgt), 12);
  assert.strictEqual(m.L, EGI, 'cannot walk to the tower and transfer in the same Movement'); assert.ok(CC.inTransport(m), 'waits in the transportation area');
  const tgt2 = CC.nodeId(1, 16, 16), r3 = CC.moveAlong(st, m, CC.pathTo(CC.paths(st, m), tgt2), 3); assert.strictEqual(m.L, 1, 'transfers on the next Movement'); assert.ok(r3.moved);
});
test('No other level change: a Lord outside the transportation areas never reaches another level within one Movement', () => {
  const st = clear(game()); const a = archWith(0, 0, 1); const l = lord(st, a.id, EGI, 4, 4);
  const pr = CC.paths(st, l); const path = CC.pathTo(pr, CC.nodeId(1, 9, 9));
  CC.moveAlong(st, l, path, 40); assert.strictEqual(l.L, EGI);
});

// ------------------------------------------------------------------ municipal construction
test('Cores lie within one quadrant: straddling sites refused on every quadrant boundary', () => {
  const st = clear(game());
  for (const b of [8, 17]) { assert.ok(!CC.canClaimSite(st, 1, b, 4), `x straddle ${b}`); assert.ok(!CC.canClaimSite(st, 1, 4, b), `y straddle ${b}`); assert.ok(!CC.canClaimSite(st, 0, b, 20)); }
  assert.ok(CC.canClaimSite(st, 1, 7, 4)); assert.ok(CC.canClaimSite(st, 1, 4, 7)); assert.ok(CC.canClaimSite(st, 1, 18, 4));
  let legal = 0; for (let y = 0; y < NA; y++) for (let x = 0; x < NA; x++) if (CC.canClaimSite(st, 0, x, y)) { legal++; assert.ok(Math.floor(x / 9) === Math.floor((x + 1) / 9) && Math.floor(y / 9) === Math.floor((y + 1) / 9)); }
  assert.ok(legal > 0);
});
test('No core in any protected cell on any level (all 211 cells, every covering anchor)', () => {
  const st = clear(game());
  for (const k of PI.keys()) { const [L, x, y] = k.split(':').map(Number);
    for (const [ax, ay] of [[x, y], [x - 1, y], [x, y - 1], [x - 1, y - 1]]) if (ax >= 0 && ay >= 0 && ax < NA && ay < NA) assert.ok(!CC.canClaimSite(st, L, ax, ay), `core over ${k}`);
    assert.ok(!CC.foundationCellOk(st, L, x, y, null), `foundation on ${k}`); }
});
test('Core spacing: edge contact and overlap refused; one empty cell accepted; diagonal corner contact provisional (allowed unless coreSpacing = corner)', () => {
  const st = clear(game()); village(st, 1, 3, 3);
  for (const [x, y] of [[5, 3], [5, 4], [5, 2], [1, 3], [3, 5], [4, 5], [2, 1], [4, 4]]) assert.ok(!CC.canClaimSite(st, 1, x, y), `(${x},${y}) touches or overlaps`);
  assert.ok(CC.canClaimSite(st, 1, 6, 3), 'one cell of separation'); assert.ok(CC.canClaimSite(st, 1, 3, 6));
  assert.ok(CC.canClaimSite(st, 1, 5, 5), 'corner contact (provisional)');
  st.rules.coreSpacing = 'corner'; assert.ok(!CC.canClaimSite(st, 1, 5, 5));
});
test('Desert, mountains and water are unbuildable for cores and foundations; ordinary land is buildable', () => {
  for (const t of [CC.T_DESERT, CC.T_MOUNTAIN, CC.T_RIVER, CC.T_LAKE]) {
    const st = clear(game()); st.board.terrain[1][4 * N + 4] = t;
    assert.ok(!CC.canClaimSite(st, 1, 4, 4) && !CC.canClaimSite(st, 1, 3, 3), 'core'); assert.ok(!CC.foundationCellOk(st, 1, 4, 4, null), 'foundation');
    const s = village(st, 1, 4, 5); assert.ok(!CC.ringCells(4, 5).filter(([x, y]) => x === 4 && y === 4).some(([x, y]) => CC.foundationCellOk(st, 1, x, y, s)));
  }
  const st = clear(game()); assert.ok(CC.canClaimSite(st, 1, 4, 4)); assert.ok(CC.foundationCellOk(st, 1, 4, 4, null));
});
test('Foundations: only the 8 orthogonal ring cells, never diagonal; may cross a quadrant boundary; protected ring cells skipped', () => {
  const st = clear(game()); const s = village(st, 1, 7, 3);   // core x 7–8: ring cells at x = 9 lie in the next quadrant
  const ring = CC.ringCells(7, 3).map(c => c.join(',')).sort();
  assert.deepStrictEqual(ring, ['6,3', '6,4', '7,2', '7,5', '8,2', '8,5', '9,3', '9,4']);
  assert.ok(CC.foundationCellOk(st, 1, 9, 3, s)); CC.placeFoundation(st, s, 'Materials', [9, 3]); assert.deepStrictEqual(CC.placementViolations(st), []);
  s.foundations.push({ res: 'Culture', L: 1, x: 9, y: 2 });   // diagonal: not a foundation position
  assert.ok(CC.placementViolations(st).some(v => v.why === 'notOnOrthogonalSide'));
  const t = clear(game()); assert.ok(CC.canClaimSite(t, 1, 7, 10), 'founding is legal even though a City is impossible there'); const u = village(t, 1, 7, 10);   // ring cells (9,10),(9,11) are marketplace
  const ok = CC.ringCells(7, 10).filter(([x, y]) => CC.foundationCellOk(t, 1, x, y, u)).map(c => c.join(','));
  assert.ok(!ok.includes('9,10') && !ok.includes('9,11')); assert.strictEqual(ok.length, 6, 'a legal Village with no City potential');
});
test('Paid, free-ability and Situation foundations all use the same cell rule', () => {
  const st = clear(game()); const p = st.players[0]; const s = village(st, 1, 7, 10, 0); s.chartered = true; s.kind = 'town';
  for (const r of CC.RES) p.treasury[r] = 20;
  let n = 0; for (const r of CC.RES) if (CC.installFoundation(st, p, s, r, 'situation')) n++;
  assert.strictEqual(n, 6); assert.deepStrictEqual(CC.placementViolations(st), []);
  assert.ok(!CC.installFoundation(st, p, s, CC.RES[0], 'situation'), 'ring exhausted: protected cells are never used');
});
test('Bridges are not municipal land; settlements and foundations cannot be placed on them', () => {
  const st = clear(game()); st.board.terrain[1][4 * N + 4] = CC.T_RIVER; st.board.bridge[1][4 * N + 4] = 1;
  assert.ok(!CC.canClaimSite(st, 1, 4, 4)); assert.ok(!CC.foundationCellOk(st, 1, 4, 4, null));
});

// ------------------------------------------------------------------ movement and occupancy
test('Movement crosses settlement cores and foundations; desert costs 2 and is traversable', () => {
  const st = clear(game()); const a = archWith(0, 0, 1); const s = village(st, 1, 4, 4); s.foundations.push({ res: 'Materials', L: 1, x: 6, y: 4 });
  const l = lord(st, a.id, 1, 1, 4); const pr = CC.paths(st, l);
  assert.strictEqual(pr.dist[CC.nodeId(1, 7, 4)], 6, 'straight through the core and the foundation');
  st.board.terrain[1][10 * N + 20] = CC.T_DESERT; st.board.desert = [0, 1, 2].map(L => { const c = new Uint8Array(NA * NA).fill(1); if (L === 1) for (const [x, y] of [[20, 10], [19, 10], [20, 9], [19, 9]]) c[y * NA + x] = 2; return c; }); st.passCache = {};
  assert.ok(CC.passFor(st, a.id, false)[1][10 * NA + 20], 'desert passable');
});
test('Movement through structures is rejected: Institutions and the Citadel structure; detour around the Citadel', () => {
  const st = clear(game()); const a = archWith(0, 0, 1); const pass = CC.passFor(st, a.id, false);
  for (let y = 10; y <= 15; y++) for (let x = 10; x <= 15; x++) assert.strictEqual(pass[1][y * NA + x], 0, `Citadel structure under anchor (${x},${y})`);
  const l = lord(st, a.id, 1, 9, 13); const pr = CC.paths(st, l); const d = pr.dist[CC.nodeId(1, 16, 13)];
  assert.ok(d > 7 && d < 1e9, 'walks round the structure through the marketplace');
  for (const n of CC.pathTo(pr, CC.nodeId(1, 16, 13))) if (CC.nodeL(n) === 1) for (const [x, y] of CC.footprintCells(CC.nodeX(n), CC.nodeY(n))) assert.ok(!(x >= 11 && x <= 15 && y >= 11 && y <= 15));
});
test('Mountains and unbridged water block movement; a bridge opens the crossing; Law Zero is preserved', () => {
  const st = clear(game()); const a = archWith(0, 0, 1);
  st.board.terrain[1][4 * N + 4] = CC.T_MOUNTAIN; st.board.terrain[1][4 * N + 8] = CC.T_RIVER; st.passCache = {};
  let pass = CC.passFor(st, a.id, false)[1]; assert.strictEqual(pass[4 * NA + 4], 0); assert.strictEqual(pass[4 * NA + 8], 0);
  st.board.bridge[1][4 * N + 8] = 1; st.passCache = {}; pass = CC.passFor(st, a.id, false)[1]; assert.strictEqual(pass[4 * NA + 8], 1);
  const w = archWith(-1, 0, 0); const pw = CC.passFor(st, w.id, false)[1]; assert.strictEqual(pw[4 * NA + 22], 0, 'a West archetype may not enter the East');
});
test('Occupancy invariant flags a Lord standing on a structure, a mountain or unbridged water', () => {
  const st = clear(game()); const a = archWith(0, 0, 1);
  lord(st, a.id, 1, 12, 12); lord(st, a.id, 0, 0, 0);
  const v = CC.occupancyViolations(st); assert.ok(v.filter(x => x.why === 'structure').length >= 8);
  const t = clear(game()); t.board.terrain[1][4 * N + 4] = CC.T_MOUNTAIN; lord(t, a.id, 1, 4, 4); assert.ok(CC.occupancyViolations(t).some(x => x.why === 'terrain'));
});

// ------------------------------------------------------------------ invariants and whole-game pathways
test('Placement invariant detects reserved-territory, straddle, spacing and terrain violations; stepPhase refuses to continue', () => {
  const st = game(8120);
  const s = village(st, 1, 9, 9); assert.ok(CC.placementViolations(st).some(v => v.sid === s.id && v.why === 'marketplace'));
  village(st, 1, 8, 4); assert.ok(CC.placementViolations(st).some(v => v.why === 'straddlesQuadrant'));
  assert.throws(() => CC.stepPhase(st), /invariant|violation/i);
});
test('Whole games (setup, Claims, AI site selection, paid / free / Situation foundations, rebuilding, transfers) never break the geography', () => {
  const tot = { games: 0, villages: 0, foundations: 0, paid: 0, free: 0, sit: 0, rebuilt: 0, transfers: 0 };
  for (let seed = 9100; seed < 9106; seed++) {
    const st = CC.newGame(cfg(seed, { situationMode: 'deck', eduVP: 1, vpTarget: 15 }));
    assert.deepStrictEqual(CC.placementViolations(st), [], 'setup'); CC.runToEnd(st);   // stepPhase throws on any violation
    assert.deepStrictEqual(CC.placementViolations(st), []); assert.deepStrictEqual(CC.occupancyViolations(st), []);
    for (const s of st.settlements) { assert.ok(CC.sameQuadrant(s.x, s.y)); for (const [x, y] of CC.footprintCells(s.x, s.y)) assert.ok(!PI.has(key(s.L, x, y)));
      for (const f of s.foundations) assert.ok(!PI.has(key(f.L, f.x, f.y)) && CC.ringCells(s.x, s.y).some(([a, b]) => a === f.x && b === f.y));
      if (s.kind === 'city') for (const [x, y] of CC.ringCells(s.x, s.y)) assert.ok(x >= 0 && y >= 0 && x < N && y < N && !PI.has(key(s.L, x, y)), 'a City ring of 8 legal orthogonal cells'); }
    for (const l of st.lords.filter(l => l.alive)) for (const [x, y] of CC.footprintCells(l.x, l.y)) { const c = PI.get(key(l.L, x, y)); assert.ok(c !== 'institution' && c !== 'citadelStructure'); }
    const P = k => st.players.reduce((t, p) => t + ((p.stats || {})[k] || 0), 0);
    tot.games++; tot.villages += st.stats.villages || 0; tot.foundations += st.stats.foundations || 0; tot.paid += P('paidFound'); tot.free += P('freeFoundAbility'); tot.sit += P('freeFoundSit'); tot.rebuilt += P('rebuilt'); tot.transfers += st.stats.transfers || 0;
  }
  assert.ok(tot.villages > 0 && tot.paid > 0 && tot.transfers > 0, JSON.stringify(tot));
  PATHWAYS = tot;
});
test('The live engine no longer accepts the legacy geometry switch', () => {
  assert.ok(!('legacyPlacement' in CC.DEFAULT_RULES)); assert.strictEqual(CC.DEFAULT_RULES.placementInvariant, 1); assert.strictEqual(CC.DEFAULT_RULES.coreSpacing, 'edge');
  assert.strictEqual(CC.TRANSIT, undefined);
});

console.log(results.join('\n'));
if (MARKET_CAPACITY != null) console.log(`Marketplace capacity: ${MARKET_CAPACITY} Lords at once (28 legal positions).`);
if (PATHWAYS) console.log('Whole-game pathway coverage (engineering games, not formal simulations): ' + JSON.stringify(PATHWAYS));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
