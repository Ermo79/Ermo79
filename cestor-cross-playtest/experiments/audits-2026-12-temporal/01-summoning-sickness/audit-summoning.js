// Diagnostic audit (runtime wrappers only; no simulator file is modified).
// mode: 'observe' (no behavioural change) or 'enforce' (exploratory counterfactual: newborn Lords take no voluntary action in their round of appearance)
const path = require('path');
const ROOT = path.join(__dirname, '../../../js');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(ROOT, f));
const mode = process.argv[2] || 'observe', cost = +(process.argv[3] || 1), N = +(process.argv[4] || 400);
const rules = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost: cost, citadelRate: 3 };
const C = {}; const inc = (k, n = 1) => C[k] = (C[k] || 0) + n;
let ST = null; const nb = l => l.born > 0 && l.born === ST.round;
const examples = [];
const ex = (g, txt) => { if (examples.length < 12) examples.push(`seed ${g}: ${txt}`); };
let G = 0;
// wrappers
const o = { moveAlong: CC.moveAlong, baseMovement: CC.baseMovement, enroll: CC.enroll, citadelExchange: CC.citadelExchange, markUse: CC.markUse,
  negotiate: CC.AI.negotiate, declare: CC.AI.declare, installFoundation: CC.installFoundation };
CC.baseMovement = function (st, l, roll) {
  if (nb(l)) {
    if (mode === 'enforce') { inc('enf_moveBlocked'); return { mp: 0, notes: [] }; }
    const p = st.players[l.owner]; const before = (p.guardianUsedRound === st.round ? p.guardianUses : 0) || 0;
    const r = o.baseMovement(st, l, roll); const after = (p.guardianUsedRound === st.round ? p.guardianUses : 0) || 0;
    if (after > before) { inc('nb_guardianUsed'); ex(G, `round ${st.round}: newly conjured ${CC.lordName(st, l)} triggers its Cestor's Guardian for movement`); }
    return r;
  }
  return o.baseMovement(st, l, roll);
};
CC.moveAlong = function (st, l, pathArr, mp) {
  const r = o.moveAlong(st, l, pathArr, mp);
  if (nb(l) && r.moved) { inc('nb_moved'); inc('nb_moveMP', r.spent); if (!l._exMove) { l._exMove = 1; if (C.nb_moved <= 3) ex(G, `round ${st.round}: ${CC.lordName(st, l)} appears in Development and moves ${r.spent} MP in Movement of the same round (task: ${l.task && l.task.label})`); } }
  return r;
};
CC.enroll = function (st, l, inst) { const r = o.enroll(st, l, inst); if (nb(l) && r) inc('nb_enrolled'); return r; };
CC.citadelExchange = function (st, l, a, b) { const r = o.citadelExchange(st, l, a, b); if (nb(l) && r) inc('nb_citadel'); return r; };
CC.markUse = function (st, l, inst, note) { if (nb(l)) inc('nb_ability'); return o.markUse(st, l, inst, note); };
CC.AI.negotiate = function (st) {
  if (mode === 'enforce') { const all = st.lords; st.lords = all.filter(l => !nb(l)); try { o.negotiate(st); } finally { st.lords = all; } for (const l of all) if (nb(l)) l.agreement = null; return; }
  o.negotiate(st);
  for (const l of st.lords) if (l.alive && nb(l) && l.agreement) { inc('nb_agreement'); if (C.nb_agreement <= 2) ex(G, `round ${st.round}: newly conjured ${CC.lordName(st, l)} concludes a non-binding trade agreement in Negotiation of its first round`); }
};
CC.AI.declare = function (st, p) {
  o.declare(st, p);
  for (const l of CC.livingLords(st, p)) if (nb(l)) {
    inc('nb_lordsAtDeclaration');
    const t = l.decl ? l.decl.type : 'pass';
    if (t !== 'pass') { inc('nb_decl_' + t); l._firstDecl = { type: t, round: st.round, target: l.decl.target, partner: l.decl.partner };
      if (C['nb_decl_' + t] <= 2) ex(G, `round ${st.round}: newly conjured ${CC.lordName(st, l)} submits a ${t} declaration in Declaration of its first round (resolved round ${st.round + 1})`); }
    if (mode === 'enforce' && t !== 'pass') { l.decl = { type: 'pass' }; inc('enf_declReset'); }
  }
};
function snapProd(st) { return st.players.map(p => CC.rawProduction(st, p).reduce((t, c) => t + CC.RES.reduce((u, r) => u + c.amt[r], 0), 0)); }
const res = [];
for (let g = 0; g < N; g++) {
  const seed = 5000 + g; G = seed;
  const cfg = CC.makeConfig({ seed, players: 4, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random', rules });
  { const r = CC.makeRng(5000 + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]); }
  const st = CC.newGame(cfg); ST = st;
  let guard = 0;
  while (!st.over && guard++ < 10000) {
    const nextIdx = st.phase === 'ready' || st.phaseIdx === CC.PHASES.length - 1 ? 0 : st.phaseIdx + 1;
    const next = CC.PHASES[nextIdx];
    let pre = null, preF = null, preStats = null, preDecl = null;
    if (next === 'development') {
      // production audit: base production computable from the pre-Development state
      pre = snapProd(st);
      preStats = st.players.map(p => [p.stats.produced || 0, p.stats.sitProdGain || 0, p.stats.sitProdLoss || 0]);
      preF = { f: st.stats.foundations || 0, ch: st.stats.charters || 0, ci: st.stats.cities || 0 };
    }
    if (next === 'resolution') preDecl = st.lords.filter(l => l.alive && l._firstDecl && l._firstDecl.round === st.round - 1);
    const fsBefore = next === 'circumstance' || next === 'resolution' ? st.players.map(p => p.stats.freeFoundSit || 0) : null;
    if (!CC.stepPhase(st)) break;
    if (fsBefore) st.players.forEach((p, i) => { const d = (p.stats.freeFoundSit || 0) - fsBefore[i]; if (d) inc('freeFoundSit_in_' + next, d); });
    if (next === 'development' && pre) {
      st.players.forEach((p, i) => {
        const dp = (p.stats.produced || 0) - preStats[i][0], dg = (p.stats.sitProdGain || 0) - preStats[i][1], dl = (p.stats.sitProdLoss || 0) - preStats[i][2];
        inc('prodChecks'); if (dp !== pre[i] + dg - dl) { inc('prodMismatch'); }
      });
      inc('devFoundationsBuilt', (st.stats.foundations || 0) - preF.f); inc('devCharters', (st.stats.charters || 0) - preF.ch); inc('devCities', (st.stats.cities || 0) - preF.ci);
    }
    if (next === 'development') for (const l of st.lords) if (nb(l)) { inc('nb_lords'); if (Object.keys(l.stamps).length) inc('nb_withStamp');
      const s = st.settlements.find(s => s.L === l.L && CC.overlaps(s.x, s.y, l.x, l.y)); inc(s ? (s.chartered ? 'nb_spawn_onTownOrCity' : 'nb_spawn_onVillage') : 'nb_spawn_open'); }
    if (next === 'resolution' && preDecl) for (const l of preDecl) {
      const d = l._firstDecl;
      if (d.type === 'claim') { const s = st.settlements.find(s => s.founder === l.id && s.founded === st.round); inc(s ? 'nb_claimSucceeded' : 'nb_claimFailed'); if (s) { l._claimed = s; if (C.nb_claimSucceeded <= 2) ex(seed, `round ${st.round}: the claim declared by ${CC.lordName(st, l)} in its first round founds a village`); } }
      if (d.type === 'attack') inc('nb_attackResolved');
      if (d.type === 'trade') inc('nb_tradeResolved');
    }
    if (next === 'declaration') for (const l of st.lords) if (l._claimed && l._claimed.founded === st.round) { inc('nb_claimedVillageFoundationsSameRound', l._claimed.foundations.length); if (l._claimed.chartered) inc('nb_claimedVillageChartered'); l._claimed.__track = 1; l._claimed = null; }
    if (next === 'declaration') { // others attacking a newborn (passive)
      for (const l of st.lords) if (l.alive && l.decl && l.decl.type === 'attack') { const t = st.lords.find(x => x.id === l.decl.target); if (t && nb(t)) inc('passive_newbornTargeted'); }
    }
  }
  const won = st.winner != null ? st.players[st.winner] : null;
  const cr = won && won.cityRounds;
  // settlements founded by a first-round claim that later became Cities, and Cities of the winner among them
  const tracked = st.settlements.filter(s => s.__track);
  inc('trackedVillages', tracked.length); inc('trackedCities', tracked.filter(s => s.cityAwarded).length);
  if (won) inc('trackedWinnerCities', tracked.filter(s => s.cityAwarded && s.owner === won.idx).length);
  res.push({ seed, rounds: st.round, winner: st.winner, vp: st.players.map(p => p.vp), fc: st.players.map(p => p.firstCharter), fci: st.players.map(p => p.firstCity),
    w110: cr && cr.length >= 10 ? cr[9] - cr[0] : null, w510: cr && cr.length >= 10 ? cr[9] - cr[4] : null, cities: st.stats.cities || 0, conj: st.stats.conjured || 0,
    produced: st.players.map(p => p.stats.produced || 0), trades: st.stats.trades || 0, attacks: st.stats.attacks || 0 });
}
const fs = require('fs');
fs.writeFileSync(`${__dirname}/results/audit-${mode}-c${cost}.json`, JSON.stringify({ C, examples, res }));
console.log(mode, cost, JSON.stringify(C)); examples.forEach(e => console.log(' ', e));
