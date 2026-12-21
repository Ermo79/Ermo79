#!/usr/bin/env node
/* Playtest 014 supplementary diagnostic: Developments without placement after the first Charter (stages 2–4), by the
   engine's idle classification, per chartered Cestor; and Lords present at the first Charter. Descriptive only. */
const fs = require('fs'), path = require('path');
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const G = { C: LD('../playtest-011/raw-B.json'), D: LD('raw-D.json'), A: LD('raw-A.json'), B: LD('raw-B.json') };
const out = [];
for (const [k, gs] of Object.entries(G)) {
  const ps = gs.flatMap(g => g.players).filter(p => p.firstCharter != null), o = {};
  for (const p of ps) for (const [s, v] of Object.entries(p.stats)) { const m = /^cIdle_(\w+)_S([234])$/.exec(s); if (m) o[m[1]] = (o[m[1]] || 0) + v; }
  const tot = Object.values(o).reduce((a, b) => a + b, 0);
  const lc = ps.map(p => { const e = (p.devLog || []).find(e => e[0] >= p.firstCharter); return e ? e[12].reduce((a, b) => a + b, 0) : null; }).filter(v => v != null);
  const twoAt = ps.map(p => { const e = (p.devLog || []).find(e => e[0] >= p.firstCharter && e[12].reduce((a, b) => a + b, 0) >= 2); return e ? e[0] - p.firstCharter : null; }).filter(v => v != null);
  out.push(`${k}: chartered ${ps.length}; idle post-Charter Developments per chartered Cestor ${(tot / ps.length).toFixed(2)} — ` + Object.entries(o).sort((a, b) => b[1] - a[1]).map(([r, v]) => `${r} ${(v / ps.length).toFixed(2)}`).join(', ') +
    `; Lords at first Charter Development mean ${(lc.reduce((a, b) => a + b, 0) / lc.length).toFixed(2)} (1 Lord: ${(100 * lc.filter(v => v === 1).length / lc.length).toFixed(1)}%); rounds from Charter to a second Lord ${(twoAt.reduce((a, b) => a + b, 0) / twoAt.length).toFixed(2)}`);
}
fs.writeFileSync(path.join(__dirname, 'diag-idle.txt'), out.join('\n') + '\n'); console.log(out.join('\n'));
