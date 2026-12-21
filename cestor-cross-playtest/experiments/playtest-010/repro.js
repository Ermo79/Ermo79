#!/usr/bin/env node
/* Control reproduction: raw-R.json (no upkeep, current engine) vs the Playtest 008 control (= Generation II G1),
   game for game, every field except the run metadata (simVersion, rules object). */
const fs = require('fs'), path = require('path');
const R = JSON.parse(fs.readFileSync(path.join(__dirname, 'raw-R.json'))).games;
const A = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'playtest-008', 'raw-A.json'))).games;
const strip = g => JSON.stringify(Object.assign({}, g, { simVersion: null, rules: null }));
const same = R.filter((g, i) => strip(g) === strip(A[i])).length;
console.log(`Control reproduction without upkeep: ${same} of ${R.length} games identical to the Playtest 008 / Generation II G1 control in every field.`);
process.exit(same === R.length ? 0 : 1);
