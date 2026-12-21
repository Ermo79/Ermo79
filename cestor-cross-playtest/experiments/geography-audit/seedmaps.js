#!/usr/bin/env node
/* Seed-map comparison: the corrected engine reserves different board regions before terrain generation, so the same seed
   gives a different map. Compares starting terrain (frozen original vs corrected) for seeds 5000–5149. Setup only. */
const path = require('path'); const ROOT = path.join(__dirname, '..', '..');
const F = require(path.join(ROOT, 'tests', 'lib', 'frozen-engine'))();
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(ROOT, 'js', f));
let same = 0, cells = 0, diff = 0; const kinds = [0, 0, 0, 0, 0], kindsF = [0, 0, 0, 0, 0];
for (let seed = 5000; seed < 5150; seed++) {
  const mk = E => E.newGame(E.makeConfig({ seed, players: 4, rules: { situationMode: 'none' } })).board.terrain;
  const a = mk(F), b = mk(CC); let d = 0;
  for (let L = 0; L < 3; L++) for (let i = 0; i < 729; i++) { cells++; if (a[L][i] !== b[L][i]) d++; kindsF[a[L][i]]++; kinds[b[L][i]]++; }
  diff += d; if (!d) same++;
}
console.log(`seeds 5000–5149: identical maps ${same}/150; differing cells ${diff}/${cells} (${(100 * diff / cells).toFixed(1)}%)`);
console.log('terrain share original  plain/desert/mountain/river/lake: ' + kindsF.map(k => (100 * k / cells).toFixed(1) + '%').join(' / '));
console.log('terrain share corrected plain/desert/mountain/river/lake: ' + kinds.map(k => (100 * k / cells).toFixed(1) + '%').join(' / '));
