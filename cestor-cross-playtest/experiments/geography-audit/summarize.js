#!/usr/bin/env node
/* Geography audit — summary of the identity-verified historical replays (audit-*.json, produced by replay-audit.js).
   Archived boards are regenerated with the frozen engine (setup only) to judge each City ring against the starting terrain.
   Not formal simulations. Usage: node summarize.js > summary.txt */
const fs = require('fs'), path = require('path');
const F = require(path.join(__dirname, '..', '..', 'tests', 'lib', 'frozen-engine'))();
const D = __dirname, ROOT = path.join(D, '..', '..');
const load = f => JSON.parse(fs.readFileSync(path.join(D, f))).games;
const SETS = { R: load('audit-R.json'), A: load('audit-A.json'), B: load('audit-B.json'), C: [].concat(load('audit-C-0-50.json'), load('audit-C-50-100.json'), load('audit-C-100-150.json')) };
const ARCH = { R: 'traceR.json', A: 'raw-A.json', B: 'raw-B.json', C: 'raw-C.json' };

// authoritative geometry, written out independently (same literal coordinates as replay-audit.js)
const fp = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
const REG = [new Map(), new Map(), new Map()]; const put = (L, x, y, r) => { const k = x + ',' + y; if (!REG[L].has(k)) REG[L].set(k, r); };
for (const L of [0, 2]) { for (const [x, y] of [[0, 0], [25, 0], [0, 25], [25, 25]]) for (const [a, b] of fp(x, y)) put(L, a, b, 'institution');
  for (const [x, y] of [[2, 0], [0, 2], [23, 0], [25, 2], [2, 25], [0, 23], [23, 25], [25, 23]]) for (const [a, b] of fp(x, y)) put(L, a, b, 'enrollment');
  for (let y = 12; y <= 14; y++) for (let x = 12; x <= 14; x++) put(L, x, y, 'transport'); }
for (const [x, y] of [[0, 0], [25, 0], [0, 25], [25, 25]]) for (const [a, b] of fp(x, y)) put(1, a, b, 'sharedEnrollment');
for (let y = 9; y <= 17; y++) for (let x = 9; x <= 17; x++) put(1, x, y, x >= 11 && x <= 15 && y >= 11 && y <= 15 ? 'citadelStructure' : 'marketplace');
const reg = (L, x, y) => REG[L].get(x + ',' + y) || null;
const ringCells = (x, y) => [[x - 1, y], [x - 1, y + 1], [x + 2, y], [x + 2, y + 1], [x, y - 1], [x + 1, y - 1], [x, y + 2], [x + 1, y + 2]];

const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '—';
const f2 = v => (Math.round(v * 100) / 100).toFixed(2);
const lines = [];
const P = s => lines.push(s);
const REGIONS = ['institution', 'enrollment', 'sharedEnrollment', 'citadelStructure', 'marketplace', 'transport'];
const pooled = {};
function analyse(name, games) {
  const arch = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments', 'playtest-019', ARCH[name])));
  const r = { n: games.length, same: games.filter(g => g.same).length };
  const allCores = games.flatMap(g => g.cores.map(c => Object.assign({ g: g.g }, c)));
  r.cores = allCores.length; r.coresStarter = allCores.filter(c => c.starter).length;
  r.coreReserved = allCores.filter(c => c.regs.length).length; r.gamesCoreReserved = games.filter(g => g.cores.some(c => c.regs.length)).length;
  r.coreByRegion = Object.fromEntries(REGIONS.map(z => [z, allCores.filter(c => c.regs.includes(z)).length]));
  r.straddle = allCores.filter(c => c.straddle).length; r.straddleStarter = allCores.filter(c => c.straddle && c.starter).length; r.gamesStraddle = games.filter(g => g.cores.some(c => c.straddle)).length;
  r.desertCore = allCores.filter(c => c.desert).length;
  r.edge = games.reduce((t, g) => t + g.edge, 0); r.gamesEdge = games.filter(g => g.edge).length; r.diag = games.reduce((t, g) => t + g.diag, 0);
  r.anyIllegalCore = allCores.filter(c => c.regs.length || c.straddle || c.desert).length;
  const fEv = games.flatMap(g => g.found); r.found = fEv.length;
  r.foundReserved = fEv.filter(f => f.reg).length; r.foundByRegion = Object.fromEntries(REGIONS.map(z => [z, fEv.filter(f => f.reg === z).length]));
  r.foundDesert = fEv.filter(f => f.desert).length; r.gamesFoundBad = games.filter(g => g.found.some(f => f.reg || f.desert)).length;
  r.foundHow = {}; for (const f of fEv) if (f.reg || f.desert) r.foundHow[f.how] = (r.foundHow[f.how] || 0) + 1;
  r.endBadF = allCores.reduce((t, c) => t + c.badF, 0); r.ringNotOrth = allCores.filter(c => !c.ringOk).length;
  r.moves = games.reduce((t, g) => t + g.moves, 0); r.solidMoves = games.reduce((t, g) => t + g.solidMoves, 0); r.solidSteps = games.reduce((t, g) => t + g.solidSteps, 0);
  r.endSolid = games.reduce((t, g) => t + g.endSolid, 0); r.gamesSolid = games.filter(g => g.solidMoves).length;
  r.trans = games.reduce((t, g) => t + g.transitions, 0); r.transIllegal = games.reduce((t, g) => t + g.transIllegalPlace, 0); r.transMid = games.reduce((t, g) => t + g.transMidMove, 0);
  r.enroll = games.reduce((t, g) => t + g.enroll, 0); r.exchanges = games.reduce((t, g) => t + g.exchanges, 0); r.stuck = games.reduce((t, g) => t + g.stuck, 0);
  // Cities: legal ring under the true geometry and the archived board's starting terrain
  let cities = 0, cityRingBad = 0, cityIllegal = 0, winnerIllegalCity = 0, ringLegalHist = Array(9).fill(0);
  for (const g of games) {
    const cfg = F.makeConfig({ players: 4, seed: g.seed, rules: arch.config.rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random' });
    const T = F.newGame(cfg).board.terrain; let winBad = false;
    for (const c of g.cores.filter(c => c.city)) { cities++;
      const legal = ringCells(c.x, c.y).filter(([x, y]) => x >= 0 && y >= 0 && x < 27 && y < 27 && !reg(c.L, x, y) && T[c.L][y * 27 + x] === F.T_PLAIN).length;
      ringLegalHist[legal]++; if (legal < 8) cityRingBad++;
      const bad = c.regs.length || c.straddle || c.desert || c.badF || legal < 8; if (bad) { cityIllegal++; if (c.owner === g.winner) winBad = true; } }
    if (winBad) winnerIllegalCity++;
  }
  Object.assign(r, { cities, cityRingBad, cityIllegal, winnerIllegalCity, ringLegalHist });
  const B = games.map(g => g.bridges);
  r.br = { tried: B.reduce((t, b) => t + b.tried, 0), built: B.reduce((t, b) => t + b.built, 0), games: B.filter(b => b.built).length, spend: B.reduce((t, b) => t + b.spend, 0), discount: B.reduce((t, b) => t + b.discount, 0),
    crossMoves: B.reduce((t, b) => t + b.crossMoves, 0), crossLords: B.reduce((t, b) => t + b.crossLords, 0), gainSlots: B.reduce((t, b) => t + b.gainSlots, 0), gainSettl: B.reduce((t, b) => t + b.gainSettlements, 0), gainAnchors: B.reduce((t, b) => t + b.gainAnchors, 0),
    task: B.reduce((t, b) => { for (const [k, v] of Object.entries(b.task)) t[k] = (t[k] || 0) + v; return t; }, {}), stuck: r.stuck };
  return r;
}
const res = {}; for (const [k, g] of Object.entries(SETS)) res[k] = analyse(k, g);
const keys = Object.keys(res), tot = f => keys.reduce((t, k) => t + f(res[k]), 0);
const row = (label, f, fmt) => P(label.padEnd(58) + keys.map(k => String(fmt ? fmt(res[k]) : f(res[k])).padStart(10)).join('') + String(fmt ? '' : tot(f)).padStart(10));
P('GEOGRAPHY AUDIT — historical replays of archived Playtest 019 (R, A, B, C), original engine, true geometry. Not formal simulations.');
P(''.padEnd(58) + keys.map(k => k.padStart(10)).join('') + 'pooled'.padStart(10));
row('Games replayed', r => r.n); row('Identical to archive', r => r.same);
P('— cores (every settlement ever founded, incl. starters and removed)');
row('Cores', r => r.cores); row('  of which starter villages', r => r.coresStarter);
row('Cores on reserved territory', r => r.coreReserved); row('  games with at least one', r => r.gamesCoreReserved);
for (const z of REGIONS) row('    touching ' + z, r => r.coreByRegion[z]);
row('Cores straddling a quadrant boundary', r => r.straddle); row('  of which starter villages', r => r.straddleStarter); row('  games with at least one', r => r.gamesStraddle);
row('Cores on desert', r => r.desertCore); row('Core pairs touching along an edge', r => r.edge); row('  games with at least one', r => r.gamesEdge);
row('Core pairs touching diagonally (provisionally legal)', r => r.diag); row('Cores illegal for any geographic reason', r => r.anyIllegalCore);
P('— foundations (installed during play: paid, ability, Situation; starter foundations in end-state count only)');
row('Foundations installed', r => r.found); row('  on reserved territory', r => r.foundReserved);
for (const z of REGIONS) row('    on ' + z, r => r.foundByRegion[z]);
row('  on desert', r => r.foundDesert); row('  games with an illegal foundation', r => r.gamesFoundBad);
row('  illegal ones paid', r => r.foundHow.paid || 0); row('  illegal ones ability', r => r.foundHow.ability || 0); row('  illegal ones Situation', r => r.foundHow.situation || 0);
row('End-state foundations illegal (reserved/terrain)', r => r.endBadF); row('Settlements with a non-orthogonal foundation', r => r.ringNotOrth);
P('— Cities');
row('Cities', r => r.cities); row('Cities whose ring has < 8 legal cells', r => r.cityRingBad); row('Cities illegal for any geographic reason', r => r.cityIllegal);
row('Games whose winner held such a City', r => r.winnerIllegalCity);
P('  legal ring cells per City (0..8): ' + keys.map(k => k + ' ' + res[k].ringLegalHist.join('/')).join(' · '));
P('— movement and level changes');
row('Lord moves', r => r.moves); row('Moves entering an Institution or the Citadel structure', r => r.solidMoves); row('  steps doing so', r => r.solidSteps);
row('Moves ending inside such a structure', r => r.endSolid); row('  games with at least one', r => r.gamesSolid);
row('Level changes', r => r.trans); row('  at an illegal place (not transport ↔ marketplace)', r => r.transIllegal); row('  inside a Movement (not a whole-Movement transfer)', r => r.transMid);
P('— enrollment and marketplace (old positions; none coincide with the authoritative ones)');
row('Enrollments (all at old slot positions)', r => r.enroll); row('Citadel exchanges (all at old marketplace slots)', r => r.exchanges);
P('— bridges');
row('Bridge attempts', r => r.br.tried); row('Bridges built', r => r.br.built); row('Games with a bridge', r => r.br.games);
row('Resources spent on bridges', r => r.br.spend); row('Laboratory discount (of 6 per bridge)', r => r.br.discount);
row('Moves crossing a bridge', r => r.br.crossMoves); row('Lords (per game, summed) that crossed', r => r.br.crossLords);
row('Reach gained by building: enrollment slots', r => r.br.gainSlots); row('  settlements', r => r.br.gainSettl); row('  positions (anchors)', r => r.br.gainAnchors);
row('"No legal route" events (stuck)', r => r.br.stuck);
P('  bridge-building Lord tasks: ' + keys.map(k => k + ' ' + JSON.stringify(res[k].br.task)).join(' · '));
console.log(lines.join('\n'));
fs.writeFileSync(path.join(D, 'summary.json'), JSON.stringify(res, null, 1));
