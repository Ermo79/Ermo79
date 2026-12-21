#!/usr/bin/env node
/* Reproduction: (1) raw-R (original AI, no trace, 10 games) vs Playtest 011/012 condition B, every field except run metadata;
   (2) raw-C (original AI with eduTrace, 20 diagnostic games) vs the same archive after removing trace-only fields and stats,
   confirming the instrumentation does not change play. */
const fs = require('fs'), path = require('path');
const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const ARCH = load('../playtest-011/raw-B.json');
const TRACE_STAT = k => /^eduDone_|^eduAbandon_/.test(k);
const strip = (g, tr) => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null;
  if (tr) { delete c.lordsLog; for (const p of c.players) { delete p.eduObj; delete p.eduSnap; for (const k of Object.keys(p.stats)) if (TRACE_STAT(k)) delete p.stats[k]; } }
  return JSON.stringify(c); };
let ok = true;
for (const [f, tr, label] of [['raw-R.json', false, 'original AI, no instrumentation'], ['raw-C.json', true, 'original AI with diagnostic instrumentation (trace fields removed)']]) {
  const R = load(f); const same = R.filter((g, i) => strip(g, tr) === strip(ARCH[i], false)).length; ok = ok && same === R.length;
  console.log(`Reproduction of the approved baseline (Playtest 011/012 condition B), ${label}: ${same} of ${R.length} games identical.`);
}
process.exit(ok ? 0 : 1);
