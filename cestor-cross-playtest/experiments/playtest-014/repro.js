#!/usr/bin/env node
/* Reproduction: (1) raw-R (original AI, no trace, 10 games) vs Playtest 011/012 condition B, every field except run metadata;
   (2) raw-D (Playtest 013 diversification re-run on the Playtest 014 code, 150 games) vs the archived Playtest 013 raw-D,
   after removing the Playtest 014 measurement-only fields (objective metadata, eduAcq, new counters). */
const fs = require('fs'), path = require('path');
const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const NEW_STAT = k => /^eduObjCompleted_(first|add|conj|start)$|^eduObjSel_|^eduObjSelPop_|^eduObjSelDuty_|^eduOtherLordDied$|^abilityNewStamp$|^eduDeferred|^eduProtected_/.test(k);
const strip = (g, fresh) => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null;
  if (fresh) { for (const l of c.lordsLog || []) delete l.eduAcq;
    for (const p of c.players) { if (p.eduObj) for (const k of ['first', 'conj', 'pop', 'others']) delete p.eduObj[k]; for (const k of Object.keys(p.stats)) if (NEW_STAT(k)) delete p.stats[k]; } }
  return JSON.stringify(c); };
let ok = true;
for (const [f, arch, label] of [['raw-R.json', '../playtest-011/raw-B.json', 'original AI vs approved baseline (Playtest 011/012 B)'], ['raw-D.json', '../playtest-013/raw-D.json', 'Playtest 013 diversification vs archived Playtest 013 D (new measurement fields removed)']]) {
  const R = load(f), A = load(arch); const same = R.filter((g, i) => strip(g, true) === strip(A[i], false)).length; ok = ok && same === R.length;
  console.log(`Reproduction, ${label}: ${same} of ${R.length} games identical.`);
}
const seeds = ['A', 'B'].map(c => load(`raw-${c}.json`).map(g => g.seed));
console.log('Seeds A/B:', seeds.map(s => `${s[0]}–${s[s.length - 1]}, ${new Set(s).size} unique`).join(' | '), '| paired:', seeds[0].every((s, i) => s === seeds[1][i]));
process.exit(ok ? 0 : 1);
