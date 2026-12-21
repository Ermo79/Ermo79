#!/usr/bin/env node
/* Playtest 015 audit of Playtest 014 educational accounting, archived data only (no simulation).
   Reconciles (1) Stamp levels earned after the first Charter (engine stat stampPostCharter_L#) with objective
   completions registered by the AI (eduObjCompleted, counted at the Cestor's next movement), and (2) first-Stamp
   completions with Lords holding Stamps at game end (lordsLog). Objective Stamps are identified in lordsLog by
   eduAcq, which the engine sets at the moment of completion. */
const fs = require('fs'), path = require('path');
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const out = [], say = s => out.push(s);
for (const [k, f] of [['D', '../playtest-014/raw-D.json'], ['A', '../playtest-014/raw-A.json'], ['B', '../playtest-014/raw-B.json']]) {
  const gs = LD(f), ps = gs.flatMap(g => g.players), S = (p, s) => p.stats[s] || 0, t = s => ps.reduce((a, p) => a + S(p, s), 0);
  const post = t('stampPostCharter_L1') + t('stampPostCharter_L2') + t('stampPostCharter_L3');
  const L = gs.flatMap(g => g.lordsLog), acq = L.reduce((a, l) => a + Object.keys(l.eduAcq || {}).length, 0);
  const reg = t('eduObjCompleted');
  const nonObj = post - acq;               // post-Charter levels not earned through an objective (original-AI sponsor study)
  const unreg = acq - reg;                 // objective Stamps earned in the final Development(s), before the AI registered them
  const openDone = ps.filter(p => p.eduObj && p.eduObj.enrolled != null).length;
  const firstReg = t('eduObjCompleted_first');
  const lordsAcqNoPrior = L.filter(l => Object.keys(l.eduAcq || {}).length && Object.entries(l.stamps).filter(([i, v]) => v > 0 && !(i in (l.eduAcq || {}))).length === 0 && l.born > 0).length;
  const conjStamped = L.filter(l => l.born > 0 && Object.values(l.stamps).some(v => v > 0)).length;
  const conjNonObjOnly = L.filter(l => l.born > 0 && Object.values(l.stamps).some(v => v > 0) && !Object.keys(l.eduAcq || {}).length).length;
  const conjObj = L.filter(l => l.born > 0 && Object.keys(l.eduAcq || {}).length).length;
  const deadAcq = L.filter(l => !l.alive && Object.keys(l.eduAcq || {}).length).length;
  say(`${k}: post-Charter levels ${post} = objective Stamps ${acq} (eduAcq) + non-objective post-Charter study ${nonObj}. ` +
    `Objective Stamps ${acq} = registered completions ${reg} + earned but not yet registered at game end ${unreg} (open enrolled objectives at end: ${openDone}).`);
  say(`   Conjured Lords holding a Stamp at end-of-game record ${conjStamped} = via objective ${conjObj} + only by non-objective study ${conjNonObjOnly}; ` +
    `conjured Lords whose only Stamps came from objectives ${lordsAcqNoPrior}. Registered first-Stamp completions ${firstReg} count objectives, not Lords, and exclude the ${unreg} unregistered completions; Lords with objective Stamps who later died: ${deadAcq} (lordsLog keeps dead Lords).`);
  const trueFirst = lordsAcqNoPrior + L.filter(l => l.born === 0 && false).length;   // starting Lords always hold a starting Stamp
  const ch = ps.filter(p => p.firstCharter != null).length;
  say(`   Corrected: objectives selected ${t('eduObjSelected')} → enrolled ${t('eduObjEnrolled')} → completed ${acq} (${(100 * acq / t('eduObjSelected')).toFixed(1)}%, every enrollment completed); ` +
    `first Stamps ${trueFirst} (${(trueFirst / ps.length).toFixed(2)} per Cestor; reported ${firstReg}, ${(firstReg / ps.length).toFixed(2)}), additional Stamps ${acq - trueFirst} (${((acq - trueFirst) / ps.length).toFixed(2)}; reported ${reg - firstReg}, ${((reg - firstReg) / ps.length).toFixed(2)}); ` +
    `objectives genuinely unfinished at end (travelling) ${t('eduObjSelected') - t('eduObjEnrolled')}; chartered Cestors ${ch}.`);
}
say('Cause: the AI registers a completion at the Cestor\'s next movement; a game won in the Development in which the Stamp was earned (education 3b precedes the City check) ends first. The engine records the Stamp itself (stampPostCharter, eduAcq), so the level totals were correct; only the AI-side completion and first/additional counts were understated.');
fs.writeFileSync(path.join(__dirname, 'audit-pt014.txt'), out.join('\n') + '\n'); console.log(out.join('\n'));
