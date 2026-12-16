// Education lifecycle audit (runtime wrappers only; no simulator file modified).
// mode flags (comma list): observe | edushift (enrollment Development does not count) | fulldur | sick
const path = require('path'); const ROOT = path.join(__dirname, '../../../js');
for (const f of ['data.js','engine.js','situations-data.js','situations.js','ai.js','batch.js']) require(path.join(ROOT, f));
const mode = process.argv[2] || 'observe', cost = +(process.argv[3] || 1), N = +(process.argv[4] || 400);
const F = new Set(mode.split(',')); const EDU = F.has('edushift'), FULL = F.has('fulldur'), SICK = F.has('sick');
const rules = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost: cost, citadelRate: 3 };
const C = {}; const inc = (k, n = 1) => C[k] = (C[k] || 0) + n;
let ST = null; const nb = l => l.born > 0 && l.born === ST.round;
const LV = ['Initiate', 'Practitioner', 'Exemplar'];
const o = { enroll: CC.enroll, start: CC.startConjure, base: CC.baseMovement, neg: CC.AI.negotiate, dec: CC.AI.declare, markUse: CC.markUse };
CC.enroll = function (st, l, inst) {
  const before = l.study; const r = o.enroll(st, l, inst);
  if (r && l.study && l.study !== before) { l.study._enrolled = st.round; l.study._bonus = 0; l._lastNewStudy = l.study; l.study._blocked = 0; if (EDU) l.study.progress = -1; inc('enrollments_' + LV[l.study.target - 1]); }
  return r;
};
CC.markUse = function (st, l, inst, note) {
  if (l._justStamped && l._justStamped.round === st.round && l._justStamped.inst === inst) inc('abilityUsedInCompletionDevelopment_' + LV[l.stamps[inst] - 1]);
  if (l.study && st.phase !== 'development') inc('abilityUsedWhileEnrolled_' + st.phase);
  if (l.study && st.phase === 'development') inc('abilityUsedWhileEnrolled_development');
  return o.markUse(st, l, inst, note);
};
CC.startConjure = function (st, p, a) { const r = o.start(st, p, a); if (r && FULL) p.conjuring[p.conjuring.length - 1].remaining += 1; return r; };
if (SICK) {
  CC.baseMovement = (st, l, roll) => nb(l) ? { mp: 0, notes: [] } : o.base(st, l, roll);
  CC.AI.negotiate = function (st) { const all = st.lords; st.lords = all.filter(l => !nb(l)); try { o.neg(st); } finally { st.lords = all; } };
}
CC.AI.declare = function (st, p) {
  o.dec(st, p);
  for (const l of CC.livingLords(st, p)) {
    if (SICK && nb(l) && l.decl && l.decl.type !== 'pass') l.decl = { type: 'pass' };
    if (l.study && l.decl && l.decl.type !== 'pass') inc('declWhileEnrolled_' + l.decl.type);
  }
};
const examples = {}; const res = [];
for (let g = 0; g < N; g++) {
  const seed = 5000 + g;
  const cfg = CC.makeConfig({ seed, players: 4, personalities: ['Builder','Balanced','Warlord','Merchant'], starterPolicy: 'random', rules });
  { const r = CC.makeRng(5000 + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]); }
  const st = CC.newGame(cfg); ST = st; let guard = 0;
  while (!st.over && guard++ < 10000) {
    const nextIdx = st.phase === 'ready' || st.phaseIdx === CC.PHASES.length - 1 ? 0 : st.phaseIdx + 1;
    const next = CC.PHASES[nextIdx];
    let pre = null;
    if (next === 'development') pre = st.lords.filter(l => l.alive).map(l => ({ l, stamps: { ...l.stamps }, study: l.study, prog: l.study ? l.study.progress : null }));
    if (next === 'movement') pre = st.lords.filter(l => l.alive && l.study).map(l => ({ l, x: l.x, y: l.y, L: l.L }));
    if (next === 'negotiation') pre = st.lords.filter(l => l.alive && l.study);
    // situation effects present this Development
    if (!CC.stepPhase(st)) break;
    if (next === 'development') {
      for (const q of pre) { const l = q.l, s = q.study;
        if (s && l.study === s) { const d = s.progress - q.prog; if (d === 0) { inc('blockedDevelopments'); s._blocked++; } if (d > 1) { inc('bonusDevelopments'); s._bonus += d - 1; } }
        for (const inst of Object.keys(l.stamps)) if ((q.stamps[inst] || 0) !== l.stamps[inst]) {
          const lv = l.stamps[inst], s2 = q.study && q.study.inst === inst ? q.study : null;
          // study that completed: either pre-existing (q.study) or begun this Development (enrolled now)
          const sObj = s2 || l._lastNewStudy;
          const enr = sObj && sObj._enrolled != null ? sObj._enrolled : null;
          if (enr == null) { inc('completionUnmatched'); continue; }
          const span = st.round - enr + 1, need = st.rules.eduIntervals[lv - 1];
          inc(`span_${LV[lv - 1]}_${span}`);
          const bonus = sObj._bonus + ((q.prog == null || q.study !== sObj) ? 0 : 0), blocked = sObj._blocked;
          if (span < need) inc('completedEarly_' + LV[lv - 1]); if (span === need && !sObj._bonus && !blocked) inc('completedOnSchedule_' + LV[lv - 1]);
          if (span > need) inc('completedLate_' + LV[lv - 1]);
          if (span === 1) inc('completedInEnrollmentDevelopment_' + LV[lv - 1]);
          if (lv > 1 && l._lastComplete && l._lastComplete.inst === inst) { const gap = enr - l._lastComplete.round; inc('gapToNextLevel_' + Math.min(gap, 9)); if (gap < 1) inc('reenrolledSameDevelopment'); }
          l._lastComplete = { inst, round: st.round }; l._justStamped = { inst, round: st.round };
          const k = LV[lv - 1] + (span < need ? '_early' : '');
          if (!examples[k]) examples[k] = { seed, lord: CC.lordName(st, l), inst, enrolled: enr, completed: st.round, need, bonus: sObj._bonus, blocked };
        }
      }
    }
    if (next === 'movement') for (const q of pre) if (q.l.x !== q.x || q.l.y !== q.y || q.l.L !== q.L) inc('enrolledLordMovedAway');
    if (next === 'negotiation') for (const l of pre) if (l.agreement) inc('agreementWhileEnrolled');
    // occupancy invariants after every phase
    const live = st.lords.filter(l => l.alive);
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) if (live[i].L === live[j].L && CC.overlaps(live[i].x, live[i].y, live[j].x, live[j].y)) inc('overlapViolations');
    const bySlot = {}; for (const l of live) if (l.study) bySlot[l.study.slot] = (bySlot[l.study.slot] || 0) + 1;
    for (const k in bySlot) if (bySlot[k] > 1) inc('slotDoubleEnrolment');
    inc('occChecks');
  }
  const won = st.winner != null ? st.players[st.winner] : null, cr = won && won.cityRounds;
  res.push({ seed, rounds: st.round, winner: st.winner, vp: st.players.map(p => p.vp), startClass: st.players.map(p => CC.archById(p.startArch).cls),
    fc: st.players.map(p => p.firstCharter), fl2: st.players.map(p => p.firstL2), w510: cr && cr.length >= 10 ? cr[9] - cr[4] : null, w110: cr && cr.length >= 10 ? cr[9] - cr[0] : null,
    stamps: st.stats.stamps || 0, l2: st.stats.stampL2 || 0, l3: st.stats.stampL3 || 0 });
}
require('fs').writeFileSync(`${__dirname}/results/edu-${mode.replace(/,/g, '+')}-c${cost}.json`, JSON.stringify({ C, examples, res }));
console.log(mode, cost, JSON.stringify(C)); console.log(JSON.stringify(examples, null, 1));
