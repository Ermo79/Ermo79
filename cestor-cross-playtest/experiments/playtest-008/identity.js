#!/usr/bin/env node
/* Playtest 008 control reproduction and setup identity.
   1. Condition A (unlimited) vs Generation II G1, game for game: winner, rounds, and for every Cestor all summary fields and every
      counter that G1 recorded (counters added for Playtest 008 are excluded because G1 could not record them).
   2. Starting configuration identity across A–D (engine setup signature: board, terrain, Archetype offers and choices, starting
      Stamps, positions, treasuries, seating, personalities, First Cestor, initial Situation deck order). */
const fs = require('path') && require('fs'), path = require('path');
const file = process.argv[2] || 'raw-A.json';
const A = JSON.parse(fs.readFileSync(path.join(__dirname, file))).games;
const G1 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'generation-II-baseline', 'raw-G1.json'))).games;
const NEW = /^(cDev_|cPaid_|cFree_|cAtLimit_|cGe\d+_|cMaxDev|cRetained_|cIdle_|dem_|demU_|demTown_|limUniquePairs|limDeferredInstalled|foundLimitRefused|attacksOn)/;
const SKIP_P = new Set(['devLog', 'stats']);
let same = 0, diffs = [];
A.forEach((g, i) => {
  const h = G1[i]; const d = [];
  if (g.winner !== h.winner) d.push('winner'); if (g.rounds !== h.rounds) d.push('rounds'); if (g.setupSignature !== h.setupSignature) d.push('setup');
  if (JSON.stringify(g.foundByRound) !== JSON.stringify(h.foundByRound)) d.push('foundByRound');
  if (JSON.stringify(g.settlementsLog) !== JSON.stringify(h.settlementsLog)) d.push('settlementsLog');
  if (JSON.stringify(g.abilityUse) !== JSON.stringify(h.abilityUse)) d.push('abilityUse');
  if (JSON.stringify(g.sitStats) !== JSON.stringify(h.sitStats)) d.push('sitStats');
  for (const [k, v] of Object.entries(h.stats || {})) if ((g.stats || {})[k] !== v) d.push('game stat ' + k);
  for (const k of Object.keys(g.stats || {})) if (!NEW.test(k) && !(k in (h.stats || {}))) d.push('extra game stat ' + k);
  g.players.forEach((p, j) => { const q = h.players[j];
    for (const k of Object.keys(q)) if (!SKIP_P.has(k) && JSON.stringify(p[k]) !== JSON.stringify(q[k])) d.push(`p${j}.${k}`);
    for (const [k, v] of Object.entries(q.stats)) if (p.stats[k] !== v) d.push(`p${j}.stats.${k}`);
    for (const k of Object.keys(p.stats)) if (!NEW.test(k) && !(k in q.stats)) d.push(`p${j}.extra ${k}`); });
  if (!d.length) same++; else diffs.push([i, d.slice(0, 5)]);
});
console.log(`Control reproduction (${file} vs Generation II G1): ${same} of ${A.length} games identical in every recorded field and counter.`);
if (diffs.length) console.log('Differences:', JSON.stringify(diffs.slice(0, 10)));
if (A.length === 400) {
  const C = ['A', 'B', 'C', 'D'].map(k => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, `raw-${k}.json`))).games; } catch (e) { return null; } });
  if (C.every(Boolean)) for (const [k, gs] of [['B', C[1]], ['C', C[2]], ['D', C[3]]]) {
    const n = gs.filter((g, i) => g.setupSignature === A[i].setupSignature && JSON.stringify(g.players.map(p => [p.personality, p.startArch, p.startInst, p.seat, p.first])) === JSON.stringify(A[i].players.map(p => [p.personality, p.startArch, p.startInst, p.seat, p.first]))).length;
    console.log(`Starting configuration identical, ${k} vs A: ${n} of 400 (setup signature + personalities, Archetypes, Stamps, seats, First Cestor).`);
  }
}
