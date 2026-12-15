// Playtest 005 supplementary check: PT005 differs from PT002 only in the Corner
// Potential/Essence Initiate value (2 -> 1). Games with no Corner magical start
// should therefore be identical between the two experimental batches.
const a = require('../playtest-002/raw-experimental.json').games;
const b = require('../playtest-005/raw-experimental.json').games;
const isMag = i => i === 'Monastery' || i === 'Observatory';
const sig = g => JSON.stringify(g.players.map(p => [p.vp, p.firstCharter, p.firstCity, p.stats.produced])) + '|' + g.rounds + '|' + g.winner;
let noCM = 0, noCMsame = 0, cm = 0, cmSame = 0, cmSameW = 0;
const grp = {};
for (let i = 0; i < a.length; i++) {
  const x = a[i], y = b[i];
  if (x.seed !== y.seed || x.setupSignature !== y.setupSignature) throw new Error('unpaired ' + i);
  const same = sig(x) === sig(y);
  if (x.players.some(p => p.startClass === 'Corner' && isMag(p.startInst))) { cm++; cmSame += same; cmSameW += x.winner === y.winner; }
  else { noCM++; noCMsame += same; }
  x.players.forEach((p, k) => {
    const key = p.startClass + ' · ' + (isMag(p.startInst) ? 'P/E' : 'ordinary');
    const r = grp[key] || (grp[key] = { n: 0, w2: 0, w5: 0 });
    r.n++; r.w2 += x.winner === k; r.w5 += y.winner === k;
  });
}
const out = [];
out.push('PT002 vs PT005 experimental batches (seeds 5000-5399, identical setups)');
out.push(`Games with no Corner Potential/Essence starter: ${noCM}; fully identical: ${noCMsame}`);
out.push(`Games with a Corner Potential/Essence starter: ${cm}; fully identical: ${cmSame}; same winner: ${cmSameW}`);
out.push('Start group | n | PT002 win % | PT005 win % | Difference');
for (const [k, r] of Object.entries(grp).sort()) out.push(`${k} | ${r.n} | ${(100 * r.w2 / r.n).toFixed(1)} | ${(100 * r.w5 / r.n).toFixed(1)} | ${(100 * (r.w5 - r.w2) / r.n).toFixed(1)}`);
console.log(out.join('\n'));
require('fs').writeFileSync(__dirname + '/equivalence-002.txt', out.join('\n') + '\n');
