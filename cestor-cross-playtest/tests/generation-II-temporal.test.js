#!/usr/bin/env node
/* Cestor Cross — Generation II deterministic verification of the temporal corrections.
   PI Formal Rulings (15 Dec 2026) and Generation II Corrective Implementation instructions.
   Run: node tests/generation-II-temporal.test.js      (exit code 0 = all tests pass) */
const path = require('path'), assert = require('assert');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
let passed = 0, failed = 0; const results = [];
function test(name, fn) { try { fn(); passed++; results.push('PASS ' + name); } catch (e) { failed++; results.push('FAIL ' + name + '\n     ' + (e && e.stack || e).toString().split('\n').slice(0, 3).join('\n     ')); } }
const PERS = ['Builder', 'Balanced', 'Warlord', 'Merchant'];
function game(seed = 7000, rules = {}) {
  const cfg = CC.makeConfig({ seed, players: 4, personalities: PERS, starterPolicy: 'random', rules: Object.assign({ situationMode: 'none', vpTarget: 10, maxRounds: 400 }, rules) });
  const st = CC.newGame(cfg); CC.__st = st; return st;
}
const setPhase = (st, ph, round) => { st.phase = ph; st.phaseIdx = CC.PHASES.indexOf(ph); if (round != null) st.round = round; CC.__st = st; };
// new round boundary exactly as the engine performs it (stepPhase): used sets cleared and resting ends
const newRound = st => { st.round++; for (const l of st.lords) { l.used.clear(); l.resting = false; } };
const ARCH = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
const EXPECT_DUR = { Corner: 1, Edge: 2, Face: 3 };
const INST_NAMES = CC.INSTS.map(i => i.name);
const card = n => CC.SITUATION_DECK.find(c => c.n === n);
const activate = (st, n, extra = {}) => { const c = card(n); const s = Object.assign({ card: c, remaining: c.duration, high: null, low: null, lordHigh: null, lordLow: null, data: {}, seq: 0, round: st.round }, extra); st.activeSits.push(s); return s; };
function freeLordsOf(st, p) { for (const l of st.lords) if (l.owner === p.idx) l.alive = false; }
function conjureUntilBorn(st, p, archId, R) {
  setPhase(st, 'development', R);
  assert.ok(CC.startConjure(st, p, archId), 'startConjure refused');
  for (let r = R; r <= R + 6; r++) {
    if (r > R) newRound(st);
    setPhase(st, 'development', r);
    const before = st.lords.length; CC.advanceConjuration(st, p);
    if (st.lords.length > before) return st.lords[st.lords.length - 1];
  }
  return null;
}
// place a lord of a given archetype at a slot serving inst (re-using a starting Lord object)
function scholar(st, p, inst, lv = 0, slotPick = 0) {
  const a = ARCH.find(a => a.wedges[inst]);
  const l = st.lords.find(x => x.owner === p.idx);
  const slots = st.board.slots.filter(s => s.insts.includes(inst) && !CC.lordAt(st, s.L, s.x, s.y, l.id));
  const s = slots[slotPick];
  Object.assign(l, { arch: a.id, L: s.L, x: s.x, y: s.y, alive: true, stamps: lv ? { [inst]: lv } : {}, study: null, completedDev: -1, resting: false });
  return l;
}

// ---------------------------------------------------------------- 1. conjuration durations, all 26 Archetypes
test('Conjuration: every playable Archetype materializes in Development R + duration (initiating Development not counted)', () => {
  assert.strictEqual(ARCH.length, 26);
  for (const a of ARCH) {
    const st = game(7100 + a.id); const p = st.players[0]; freeLordsOf(st, p); p.templates = [a.id];
    const R = 5, l = conjureUntilBorn(st, p, a.id, R);
    assert.ok(l, `${a.name} never materialized`);
    assert.strictEqual(a.conjure, EXPECT_DUR[a.cls], `${a.name} Matrix duration`);
    assert.strictEqual(l.born, R + EXPECT_DUR[a.cls], `${a.name} (${a.cls}) born ${l.born}, expected ${R + EXPECT_DUR[a.cls]}`);
  }
});
test('Conjuration: a pending manifestation reserves capacity; death releases it immediately; templates are reusable', () => {
  const st = game(7201); const p = st.players[0]; const corner = ARCH.find(a => a.cls === 'Corner').id; p.templates = [corner];
  setPhase(st, 'development', 3);
  assert.strictEqual(CC.capacity(st, p), 1);
  assert.strictEqual(CC.startConjure(st, p, corner), false, 'capacity 1 is held by the starting Lord');
  const starter = st.lords.find(l => l.owner === p.idx); CC.killLord(st, starter, null);
  assert.ok(CC.startConjure(st, p, corner), 'slot released by death is usable at once (R3)');
  assert.strictEqual(CC.startConjure(st, p, corner), false, 'pending manifestation reserves the slot');
  CC.advanceConjuration(st, p); assert.strictEqual(p.conjuring.length, 1, 'no progress in the initiating Development');
  newRound(st); setPhase(st, 'development'); CC.advanceConjuration(st, p);
  assert.strictEqual(p.conjuring.length, 0); assert.strictEqual(st.lords[st.lords.length - 1].born, 4);
  assert.ok(p.templates.includes(corner), 'template retained (R4)');
  assert.strictEqual(CC.startConjure(st, p, corner), false, 'the new Lord now holds the slot');
});
test('Conjuration: a Charter granted before Development adds capacity in that Development (R2)', () => {
  const st = game(7202); const p = st.players[0]; const corner = ARCH.find(a => a.cls === 'Corner').id; p.templates = [corner];
  setPhase(st, 'circumstance', 6);
  const v = st.settlements.find(s => s.owner === p.idx); v.chartered = true;   // e.g. a Situation's free foundations completed a charter
  setPhase(st, 'development', 6);
  assert.strictEqual(CC.capacity(st, p), 2); assert.ok(CC.startConjure(st, p, corner));
});

// ---------------------------------------------------------------- 2. summoning sickness
function newborn(seed) {
  const st = game(seed); const p = st.players[0]; const a = ARCH.find(a => a.cls === 'Corner'); freeLordsOf(st, p); p.templates = [a.id];
  const l = conjureUntilBorn(st, p, a.id, 4); setPhase(st, 'development', l.born); return { st, p, l };
}
test('Summoning sickness: a newly materialized Lord rests for the rest of its round', () => {
  const { st, p, l } = newborn(7301);
  assert.strictEqual(l.resting, true); assert.strictEqual(CC.isResting(l), true);
  for (const k of ['move', 'negotiate', 'declare', 'enroll', 'commerce', 'claim', 'build']) assert.strictEqual(CC.canAct(st, l, k), false, k);
  setPhase(st, 'movement'); assert.strictEqual(CC.baseMovement(st, l, 6).mp, 0, 'no movement');
  const pr = CC.paths(st, l, false); let target = -1; for (let i = 0; i < pr.dist.length; i++) if (pr.dist[i] === 2) { target = i; break; }
  const r = CC.moveAlong(st, l, CC.pathTo(pr, target), 6); assert.strictEqual(r.moved, false, 'moveAlong refused');
  // institutional ability: give it a Stamp artificially, still no activation
  const inst = Object.keys(CC.archById(l.arch).wedges).find(i => CC.archById(l.arch).wedges[i]); l.stamps[inst] = 1;
  assert.strictEqual(CC.canUse(l, l.arch, inst), false, 'no institutional ability');
  p.guardian = 12; assert.strictEqual(CC.guardianReady(st, p), true); assert.strictEqual(CC.guardianReady(st, p, l), false, 'no Guardian for a resting Lord');
  // commerce: even standing on a marketplace slot since earlier rounds
  Object.assign(l, { L: 1, x: CC.MARKET[0].x, y: CC.MARKET[0].y, marketSince: 1 }); assert.strictEqual(CC.citadelEligible(st, l), false);
  // education
  const slot = st.board.slots[0]; Object.assign(l, { L: slot.L, x: slot.x, y: slot.y }); setPhase(st, 'development');
  assert.strictEqual(CC.enroll(st, l, slot.insts[0]), false, 'cannot begin education');
});
test('Summoning sickness: engine voids negotiation and declarations of a resting Lord (AI-independent)', () => {
  const { st, p, l } = newborn(7302);
  const foe = st.lords.find(x => x.owner !== p.idx && x.alive); Object.assign(foe, { L: l.L, x: l.x + 2, y: l.y });
  const saveN = CC.AI.negotiate, saveD = CC.AI.declare;
  try {
    CC.AI.negotiate = () => { l.agreement = { partner: foe.id, give: { Culture: 1 }, get: { Materials: 1 } }; foe.agreement = { partner: l.id, give: { Materials: 1 }, get: { Culture: 1 } }; };
    setPhase(st, 'negotiation'); CC.negotiation(st);
    assert.strictEqual(l.agreement, null); assert.strictEqual(foe.agreement, null, 'partner agreement void too');
    CC.AI.declare = (st2, q) => { if (q.idx === p.idx) { l.decl = { type: 'claim' }; } else foe.decl = { type: 'attack', target: l.id }; };
    setPhase(st, 'declaration'); CC.declaration(st);
    assert.deepStrictEqual(l.decl, { type: 'pass', auto: 'resting' }, 'resting Lord passes');
    assert.strictEqual(foe.decl.type, 'attack', 'a resting Lord may be targeted');
  } finally { CC.AI.negotiate = saveN; CC.AI.declare = saveD; }
  // the real AI also passes for it
  setPhase(st, 'declaration'); CC.AI.declare(st, p); assert.strictEqual(l.decl.type, 'pass');
});
test('Summoning sickness: passive presence (occupancy, capacity, sponsorship guard) and activity from the next round', () => {
  const { st, p, l } = newborn(7303);
  assert.ok(CC.lordAt(st, l.L, l.x, l.y), 'occupies space');
  assert.strictEqual(CC.canClaimSite(st, l.L, l.x, l.y, -1), false, 'blocks overlapping claims');
  assert.strictEqual(CC.livingLords(st, p).length + p.conjuring.length, 1, 'counts toward capacity');
  newRound(st); setPhase(st, 'movement');
  assert.strictEqual(l.resting, false); assert.ok(CC.baseMovement(st, l, 4).mp >= 4, 'moves next round');
  for (const k of ['negotiate', 'declare', 'commerce', 'claim']) assert.strictEqual(CC.canAct(st, l, k), true, k);
});
test('Summoning sickness: starting Lords are exempt', () => {
  const st = game(7304); setPhase(st, 'movement', 1);
  for (const l of st.lords) { assert.strictEqual(!!l.resting, false); assert.ok(CC.baseMovement(st, l, 3).mp >= 3); }
});

// ---------------------------------------------------------------- 3. educational durations, all 8 Institutions × 3 levels
test('Education: Initiate / Practitioner / Exemplar complete after 1 / 2 / 3 full elapsed Developments at all 8 Institutions', () => {
  assert.strictEqual(INST_NAMES.length, 8);
  for (const inst of INST_NAMES) for (const lv of [0, 1, 2]) {
    const st = game(7400); const p = st.players[0]; const l = scholar(st, p, inst, lv);
    const R = 10; setPhase(st, 'development', R);
    assert.ok(CC.enroll(st, l, inst), `${inst} enroll L${lv + 1}`);
    assert.strictEqual(l.study.progress, 0, 'zero intervals at enrollment');
    CC.advanceEducation(st, p); assert.strictEqual(l.study.progress, 0, `${inst}: no credit in the enrollment Development`);
    const need = [1, 2, 3][lv];
    for (let k = 1; k <= need; k++) {
      newRound(st); setPhase(st, 'development'); CC.advanceEducation(st, p);
      if (k < need) assert.strictEqual(l.stamps[inst] || 0, lv, `${inst} L${lv + 1} too early at +${k}`);
    }
    assert.strictEqual(l.stamps[inst], lv + 1, `${inst} L${lv + 1} completes at R+${need}`);
    assert.strictEqual(l.study, null);
    assert.strictEqual(CC.enroll(st, l, inst), false, 'no new level begun in the completion Development');
  }
});
test('Education: new abilities are usable upon completion; no summoning sickness after advancement', () => {
  const st = game(7401); const p = st.players[0];
  const inst = 'Monastery'; const a = ARCH.find(a => a.wedges[inst] && a.id === 4) || ARCH.find(a => a.wedges[inst]);
  const l = scholar(st, p, inst, 0); l.arch = a.id;
  setPhase(st, 'development', 3); CC.enroll(st, l, inst); newRound(st); setPhase(st, 'development'); CC.advanceEducation(st, p);
  assert.strictEqual(l.stamps[inst], 1); assert.strictEqual(l.resting, false);
  assert.strictEqual(CC.canUse(l, l.arch, inst), true, 'ability available at completion');
});

// ---------------------------------------------------------------- 4. abandonment
test('Education: leaving the enrollment slot ends enrollment immediately; returning does not restore progress', () => {
  const st = game(7500); const p = st.players[0]; const l = scholar(st, p, 'Library', 1);
  setPhase(st, 'development', 4); CC.enroll(st, l, 'Library'); newRound(st); setPhase(st, 'development'); CC.advanceEducation(st, p);
  assert.strictEqual(l.study.progress, 1);
  newRound(st); setPhase(st, 'movement');
  const home = CC.nodeId(l.L, l.x, l.y); const pr = CC.paths(st, l, false); let t = -1; for (let i = 0; i < pr.dist.length; i++) if (pr.dist[i] === 1) { t = i; break; }
  const r = CC.moveAlong(st, l, CC.pathTo(pr, t), 1); assert.ok(r.moved); assert.strictEqual(l.study, null, 'abandoned on leaving');
  const pr2 = CC.paths(st, l, false); CC.moveAlong(st, l, CC.pathTo(pr2, home), 1);
  assert.strictEqual(CC.nodeId(l.L, l.x, l.y), home, 'back on the slot'); assert.strictEqual(l.study, null, 'progress not restored');
  setPhase(st, 'development'); CC.advanceEducation(st, p); assert.strictEqual(l.stamps.Library, 1);
});

// ---------------------------------------------------------------- 5. enrollment capacity
test('Enrollment capacity: three slots per Institution (two native + one shared middle), one Lord per slot', () => {
  const st = game(7600);
  for (const inst of INST_NAMES) {
    const sl = st.board.slots.filter(s => s.insts.includes(inst));
    assert.strictEqual(sl.length, 3, inst); assert.strictEqual(sl.filter(s => s.kind === 'native').length, 2);
    const mid = sl.find(s => s.kind === 'middle'); assert.strictEqual(mid.insts.length, 2, 'middle slot shared by two Institutions'); assert.strictEqual(mid.L, 1);
  }
  const p = st.players[0], q = st.players[1];
  const a = scholar(st, p, 'Bench', 0, 0); const slot = CC.slotOf(st, a);
  const b = st.lords.find(x => x.owner === q.idx); const bArch = ARCH.find(x => x.wedges.Bench); b.arch = bArch.id;
  // b cannot end on the occupied slot
  Object.assign(b, { L: slot.L, x: slot.x + 2, y: slot.y }); setPhase(st, 'movement', 5);
  CC.moveAlong(st, b, [CC.nodeId(b.L, b.x, b.y), CC.nodeId(b.L, b.x - 1, b.y), CC.nodeId(slot.L, slot.x, slot.y)], 2);
  assert.ok(!(b.L === slot.L && b.x === slot.x && b.y === slot.y), 'occupied slot cannot be entered');
  setPhase(st, 'development'); assert.strictEqual(CC.enroll(st, b, 'Bench'), false, 'not at a free slot → no enrollment');
});

// ---------------------------------------------------------------- 6. enrolled Lords: passive vs voluntary
test('Educational commitment: an enrolled Lord takes no voluntary action but keeps passive presence and defends', () => {
  const st = game(7700); const p = st.players[0]; const l = scholar(st, p, 'Stadium', 1);
  setPhase(st, 'development', 6); CC.enroll(st, l, 'Stadium');
  for (const k of ['negotiate', 'declare', 'commerce', 'claim', 'build', 'situationForfeit']) assert.strictEqual(CC.canAct(st, l, k), false, k);
  assert.strictEqual(CC.canAct(st, l, 'move'), true, 'may leave (abandoning)');
  assert.strictEqual(CC.canUse(l, l.arch, 'Stadium'), false, 'no institutional ability while enrolled');
  p.guardian = 9; assert.strictEqual(CC.guardianReady(st, p, l), false, 'no Guardian ability while enrolled');
  setPhase(st, 'declaration'); CC.AI.declare(st, p); assert.strictEqual(l.decl.type, 'pass');
  // an adjacent enemy attacks it: it defends; enrollment is retained
  const foe = st.lords.find(x => x.owner !== p.idx); Object.assign(foe, { L: l.L, x: l.x + 2, y: l.y, alive: true, life: 10 });
  foe.decl = { type: 'attack', target: l.id }; l.decl = { type: 'pass', auto: 'enrolled' };
  newRound(st); setPhase(st, 'resolution'); const a0 = st.stats.attacks || 0; CC.resolution(st);
  assert.strictEqual((st.stats.attacks || 0) - a0, 1, 'attack resolved against the enrolled Lord');
  if (l.alive) assert.ok(l.study && l.study.inst === 'Stadium', 'defending does not end enrollment');
});
test('Educational commitment: provisional reading A1 is a rule switch (reactive abilities in Resolution)', () => {
  const st = game(7701, { enrolledReactiveAbilities: true }); const p = st.players[0]; const l = scholar(st, p, 'Library', 1);
  setPhase(st, 'development', 6); CC.enroll(st, l, 'Library');
  assert.strictEqual(CC.canUse(l, l.arch, 'Library'), false, 'not outside Resolution');
  setPhase(st, 'resolution'); assert.strictEqual(CC.canUse(l, l.arch, 'Library'), true, 'reactive in Resolution when A1 = true');
});

// ---------------------------------------------------------------- 7. Situation-modified education
function sitCase(inst, cards, lv, seed = 7800) {
  const st = game(seed); const p = st.players[0]; const l = scholar(st, p, inst, lv); setPhase(st, 'development', 8);
  return { st, p, l, act: (n, extra) => activate(st, n, extra) };
}
test('Situations: double progress (#9 Library) = 2 units per eligible interval; nothing in the enrollment Development', () => {
  const { st, p, l, act } = sitCase('Library', [], 1); act(9);
  CC.enroll(st, l, 'Library'); CC.advanceEducation(st, p); assert.strictEqual(l.study.progress, 0, 'enrollment Development: no credit even with a bonus');
  newRound(st); setPhase(st, 'development'); CC.advanceEducation(st, p);
  assert.strictEqual(l.stamps.Library, 2, 'Practitioner (need 2) after one doubled interval');
});
test('Situations: +1 bonus (#26 Monastery), excess discarded, one level per Development', () => {
  const { st, p, l, act } = sitCase('Monastery', [], 0); act(26);
  CC.enroll(st, l, 'Monastery'); newRound(st); setPhase(st, 'development'); CC.advanceEducation(st, p);
  assert.strictEqual(l.stamps.Monastery, 1); assert.strictEqual(l.study, null, 'excess progress discarded');
  assert.strictEqual(CC.enroll(st, l, 'Monastery'), false, 'no second level / re-enrollment in the same Development');
});
test('Situations: prohibition (#3 Stadium) and targeted block (#30) override bonuses', () => {
  let c = sitCase('Stadium', [], 0); c.act(3); CC.enroll(c.st, c.l, 'Stadium'); newRound(c.st); setPhase(c.st, 'development'); CC.advanceEducation(c.st, c.p);
  assert.strictEqual(c.l.study.progress, 0); assert.ok(!c.l.stamps.Stadium);
  c = sitCase('Monastery', [], 0, 7801); CC.enroll(c.st, c.l, 'Monastery'); newRound(c.st); setPhase(c.st, 'development');
  c.act(26); c.act(30, { lordLow: c.l.id }); CC.advanceEducation(c.st, c.p);
  assert.strictEqual(c.l.study.progress, 0, 'block overrides +1'); assert.ok(!c.l.stamps.Monastery);
});
test('Situations: #30/#54 select eligible enrolled Lords when the card is revealed', () => {
  const st = game(7802, { situationMode: 'deck' }); const p = st.players[0]; const l = scholar(st, p, 'Observatory', 0);
  setPhase(st, 'development', 9); CC.enroll(st, l, 'Observatory');
  newRound(st); setPhase(st, 'circumstance');
  st.sitDeck.push(card(54));
  // reveal through the engine's Circumstance procedure (stepPhase from Declaration starts the next round)
  st.phase = 'declaration'; st.phaseIdx = CC.PHASES.length - 1; st.round--; CC.stepPhase(st);
  const s = st.activeSits.find(x => x.card.n === 54); assert.ok(s, '#54 active'); assert.strictEqual(s.lordLow, l.id, 'enrolled Lord selected at reveal');
});

// ---------------------------------------------------------------- 8. production timing (Ruling 3) and phase transitions in full games
test('Full games: production timing, conjuration/education spans and eligibility hold at every phase transition (24 seeds)', () => {
  let checks = 0;
  for (let g = 0; g < 24; g++) {
    const st = CC.newGame(CC.makeConfig({ seed: 9000 + g, players: 4, personalities: PERS, starterPolicy: 'random', rules: { situationMode: 'deck', vpTarget: 10, maxRounds: 400 } }));
    const started = new Map(), enrolled = new Map(); let guard = 0;
    const oS = CC.startConjure, oE = CC.enroll;
    CC.startConjure = (s, p, a) => { const r = oS(s, p, a); if (r) started.set(p.conjuring[p.conjuring.length - 1], s.round); return r; };
    CC.enroll = (s, l, i) => { const b = l.study; const r = oE(s, l, i); if (r && l.study !== b) enrolled.set(l.study, s.round); return r; };
    try {
      while (!st.over && guard++ < 5000) {
        const nextIdx = st.phase === 'ready' || st.phaseIdx === CC.PHASES.length - 1 ? 0 : st.phaseIdx + 1, next = CC.PHASES[nextIdx];
        let pre = null, posBefore = null, pend = null, stampsBefore = null;
        if (next === 'development') { const eduSit = CC.sitHooks(st, 'edu').length > 0; for (const l of st.lords) if (l.study && eduSit) l.study._sit = true;
          pre = st.players.map(p => [CC.rawProduction(st, p).reduce((t, c) => t + CC.RES.reduce((u, r) => u + c.amt[r], 0), 0), p.stats.produced || 0, p.stats.sitProdGain || 0, p.stats.sitProdLoss || 0]);
          pend = st.players.map(p => p.conjuring.slice()); stampsBefore = st.lords.map(l => [l, Object.assign({}, l.stamps), l.study]); }
        if (next === 'movement') posBefore = st.lords.map(l => [l, l.L, l.x, l.y]);
        const nLords = st.lords.length;
        if (!CC.stepPhase(st)) break;
        if (next === 'development') {
          st.players.forEach((p, i) => { const d = (p.stats.produced || 0) - pre[i][1], g2 = (p.stats.sitProdGain || 0) - pre[i][2], l2 = (p.stats.sitProdLoss || 0) - pre[i][3];
            assert.strictEqual(d, pre[i][0] + g2 - l2, `seed ${st.seed} R${st.round}: production differs from start-of-production board`); checks++; });
          for (const [l, sb, study] of stampsBefore) for (const inst of Object.keys(l.stamps)) if ((sb[inst] || 0) !== l.stamps[inst] && study && study.inst === inst && enrolled.has(study)) {
            const span = st.round - enrolled.get(study), need = st.rules.eduIntervals[l.stamps[inst] - 1];
            if (!study._sit && !(CC.sitHooks(st, 'edu').length)) assert.strictEqual(span, need, `education span seed ${st.seed}`);
            assert.ok(span >= 1, 'never completed in the enrollment Development'); checks++;
          }
          for (const l of st.lords.slice(nLords)) {
            assert.strictEqual(l.resting, true);
            const e = pend[l.owner].find(c => c.arch === l.arch && !st.players[l.owner].conjuring.includes(c));
            assert.ok(e, 'manifestation matched'); assert.strictEqual(l.born - started.get(e), CC.archById(l.arch).conjure, `conjuration span seed ${st.seed}`);
            pend[l.owner].splice(pend[l.owner].indexOf(e), 1); checks++;
          }
        }
        if (next === 'movement') for (const [l, L, x, y] of posBefore) if (l.resting) { assert.ok(l.L === L && l.x === x && l.y === y, 'resting Lord moved'); checks++; }
        if (next === 'negotiation') for (const l of st.lords) if (l.agreement) { assert.ok(!l.resting && !l.study, 'ineligible Lord negotiated'); checks++; }
        if (next === 'declaration') for (const l of st.lords) if (l.alive && (l.resting || l.study)) { assert.strictEqual(l.decl.type, 'pass'); checks++; }
      }
    } finally { CC.startConjure = oS; CC.enroll = oE; }
  }
  assert.ok(checks > 1000, 'checks ran: ' + checks);
});
test('Determinism: identical seeds give identical games', () => {
  const run = () => CC.runBatch({ games: 3, players: 4, seed: 5000, rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck' }, personalities: PERS, shufflePersonalities: true, starterPolicy: 'random' })
    .map(g => [g.seed, g.rounds, g.winner, g.players.map(p => p.vp).join()].join('|')).join(';');
  assert.strictEqual(run(), run());
});
test('Version: simulator reports Generation II and the Generation I engine is preserved', () => {
  assert.ok(/generation-II/.test(CC.SIM_VERSION));
  const fs = require('fs'); const g1 = fs.readFileSync(path.join(__dirname, '..', 'versions', 'generation-I', 'js', 'engine.js'), 'utf8');
  assert.ok(g1.includes("experiment-007'"), 'Generation I engine preserved');
});

console.log(results.join('\n')); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
