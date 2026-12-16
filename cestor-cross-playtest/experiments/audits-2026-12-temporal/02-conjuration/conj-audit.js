// Conjuration lifecycle audit (runtime wrappers only; no simulator file modified).
// mode: observe | fulldur (conjuration does not advance in the round it begins) | sick (summoning sickness only) | both
const path = require('path'); const ROOT = path.join(__dirname, '../../../js');
for (const f of ['data.js','engine.js','situations-data.js','situations.js','ai.js','batch.js']) require(path.join(ROOT, f));
const mode = process.argv[2] || 'observe', cost = +(process.argv[3] || 1), N = +(process.argv[4] || 400);
const FULL = mode === 'fulldur' || mode === 'both', SICK = mode === 'sick' || mode === 'both';
const rules = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost: cost, citadelRate: 3 };
const C = {}; const inc = (k, n = 1) => C[k] = (C[k] || 0) + n;
let ST = null, PH = null; const nb = l => l.born > 0 && l.born === ST.round;
const o = { start: CC.startConjure, base: CC.baseMovement, neg: CC.AI.negotiate, dec: CC.AI.declare };
let REG = [];
CC.startConjure = function (st, p, archId) {
  const capBefore = CC.capacity(st, p), roundCap = p._capRoundStart;
  const r = o.start(st, p, archId); if (!r) return r;
  const e = p.conjuring[p.conjuring.length - 1];
  e._phase = st.phase; e._owner = p.idx; e._cls = CC.archById(archId).cls; e._dur = CC.archById(archId).conjure;
  if (FULL) e.remaining += 1; // do not let the start round count toward the duration
  REG.push(e); inc('started_' + e._cls); inc('startPhase_' + st.phase);
  if (capBefore > roundCap) inc('startedUsingCapacityGainedThisRound');
  const pend = p.conjuring.length; C.maxPending = Math.max(C.maxPending || 0, pend);
  return r;
};
if (SICK) {
  CC.baseMovement = (st, l, roll) => nb(l) ? { mp: 0, notes: [] } : o.base(st, l, roll);
  CC.AI.negotiate = function (st) { const all = st.lords; st.lords = all.filter(l => !nb(l)); try { o.neg(st); } finally { st.lords = all; } };
  CC.AI.declare = function (st, p) { o.dec(st, p); for (const l of CC.livingLords(st, p)) if (nb(l) && l.decl && l.decl.type !== 'pass') l.decl = { type: 'pass' }; };
}
const res = [], lifecycle = { Corner: [], Edge: [], Face: [] };
for (let g = 0; g < N; g++) {
  const seed = 5000 + g;
  const cfg = CC.makeConfig({ seed, players: 4, personalities: ['Builder','Balanced','Warlord','Merchant'], starterPolicy: 'random', rules });
  { const r = CC.makeRng(5000 + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]); }
  const st = CC.newGame(cfg); ST = st; REG = [];
  let guard = 0;
  while (!st.over && guard++ < 10000) {
    const nextIdx = st.phase === 'ready' || st.phaseIdx === CC.PHASES.length - 1 ? 0 : st.phaseIdx + 1;
    const next = CC.PHASES[nextIdx];
    if (next === 'circumstance') st.players.forEach(p => p._capRoundStart = CC.capacity(st, { idx: p.idx }) );
    const before = st.lords.length;
    if (!CC.stepPhase(st)) break;
    PH = next;
    // capacity invariant after every phase
    for (const p of st.players) { const used = CC.livingLords(st, p).length + p.conjuring.length, cap = CC.capacity(st, p);
      inc('capChecks'); if (used > cap) { inc('capOver'); inc('capOver_in_' + next); } }
    // new Lords this phase
    for (const l of st.lords.slice(before)) {
      inc('appear_in_' + next);
      const e = REG.find(e => !e._done && e._owner === l.owner && e.arch === l.arch && !st.players[l.owner].conjuring.includes(e));
      if (!e) { inc('appearUnmatched'); continue; }
      e._done = 1; const d = l.born - e.started; inc(`delay_${e._cls}_${d}`);
      if (d !== e._dur) inc('delayDiffersFromMatrix'); if (d < e._dur) inc('delayShort'); if (d < 1) inc('sameRoundManifest_' + e._cls);
      if (lifecycle[e._cls].length < 1) lifecycle[e._cls].push({ seed, owner: st.players[l.owner].name, name: CC.lordName(st, l), started: e.started, born: l.born });
      // first voluntary action after birth (observe) recorded via stats below
    }
  }
  const won = st.winner != null ? st.players[st.winner] : null, cr = won && won.cityRounds;
  // class of conjured lords by owner class
  res.push({ seed, rounds: st.round, winner: st.winner, vp: st.players.map(p => p.vp), startClass: st.players.map(p => CC.archById(p.startArch).cls),
    fc: st.players.map(p => p.firstCharter), w510: cr && cr.length >= 10 ? cr[9] - cr[4] : null, w110: cr && cr.length >= 10 ? cr[9] - cr[0] : null,
    conj: st.stats.conjured || 0, conjCls: ['Corner','Edge','Face'].map(c => REG.filter(e => e._cls === c && e._done).length) });
}
require('fs').writeFileSync(`${__dirname}/results/conj-${mode}-c${cost}.json`, JSON.stringify({ C, lifecycle, res }));
console.log(mode, cost, JSON.stringify(C)); console.log(JSON.stringify(lifecycle));
