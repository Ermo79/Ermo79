#!/usr/bin/env node
/* Reproduction check: raw-RU.json vs Playtest 010 upkeep 3/5 (raw-U.json) and raw-RL.json vs Playtest 008 allowance 8
   (raw-C.json), game for game, every field except run metadata (simVersion, rules object). */
const fs = require('fs'), path = require('path');
const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const strip = g => JSON.stringify(Object.assign({}, g, { simVersion: null, rules: null }));
let ok = true;
for (const [mine, ref, label] of [['raw-RU.json', '../playtest-010/raw-U.json', 'Playtest 010 upkeep 3/5'], ['raw-RL.json', '../playtest-008/raw-C.json', 'Playtest 008 allowance 8']]) {
  const R = load(mine), A = load(ref); const same = R.filter((g, i) => strip(g) === strip(A[i])).length; ok = ok && same === R.length;
  console.log(`Reproduction of ${label}: ${same} of ${R.length} games identical in every field.`);
}
process.exit(ok ? 0 : 1);
