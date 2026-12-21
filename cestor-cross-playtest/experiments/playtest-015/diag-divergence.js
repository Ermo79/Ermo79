#!/usr/bin/env node
/* Playtest 015 supplementary diagnostic: games whose play diverged between conditions (same winner, rounds, VP,
   settlement history and Lord records; treasury and statistics excluded), and the size of the reward relative to the
   treasury. Descriptive only. */
const fs = require('fs'), path = require('path');
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const G = { R: LD('../playtest-014/raw-B.json'), M: LD('raw-M.json'), A: LD('raw-A.json'), B: LD('raw-B.json') };
const sig = g => JSON.stringify([g.rounds, g.winner, g.players.map(p => [p.vp, p.cityRounds, p.firstCharter, p.devLog.map(e => [e[2], e[3]])]), g.settlementsLog, (g.lordsLog || []).map(l => [l.arch, l.born, l.alive, l.stamps])]);
const out = [];
for (const [a, b] of [['R', 'M'], ['M', 'A'], ['M', 'B'], ['A', 'B']]) {
  const same = G[a].filter((g, i) => sig(g) === sig(G[b][i])).length, rs = G[a].filter((g, i) => g.rounds === G[b][i].rounds && g.winner === G[b][i].winner).length;
  out.push(`${a} vs ${b}: identical play in ${same} of 150 games; same duration and winner in ${rs}.`);
}
for (const k of ['A', 'B']) { const ps = G[k].flatMap(g => g.players), t = s => ps.reduce((x, p) => x + (p.stats[s] || 0), 0), dv = ps.reduce((x, p) => x + p.devLog.length, 0);
  const rew = t(k === 'A' ? 'svcBonus' : 'svcRelief');
  out.push(`${k}: reward ${rew} tokens over ${ps.length} Cestors (${(rew / ps.length).toFixed(2)} per Cestor, ${(rew / dv).toFixed(3)} per Development); gross production ${(t('produced') / dv).toFixed(2)} per Development; reward = ${(100 * rew / t('produced')).toFixed(1)}% of gross production.`); }
fs.writeFileSync(path.join(__dirname, 'diag-divergence.txt'), out.join('\n') + '\n'); console.log(out.join('\n'));
