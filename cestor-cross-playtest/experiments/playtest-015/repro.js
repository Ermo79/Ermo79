#!/usr/bin/env node
/* Reproduction: raw-R (Playtest 014 B configuration, Municipal Service disabled, 10 games, Playtest 015 code) vs archived
   Playtest 014 raw-B, every field except run metadata; seed identity and pairing of M, A and B. */
const fs = require('fs'), path = require('path');
const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; return JSON.stringify(c); };
const R = load('raw-R.json'), A = load('../playtest-014/raw-B.json');
const same = R.filter((g, i) => strip(g) === strip(A[i])).length;
console.log(`Reproduction, service disabled vs archived Playtest 014 B: ${same} of ${R.length} games identical.`);
const seeds = ['M', 'A', 'B'].map(c => load(`raw-${c}.json`).map(g => g.seed));
console.log('Seeds M/A/B:', seeds.map(s => `${s[0]}–${s[s.length - 1]}, ${new Set(s).size} unique`).join(' | '), '| paired with archive:', seeds.every(s => s.every((x, i) => x === A[i].seed)));
process.exit(same === R.length ? 0 : 1);
