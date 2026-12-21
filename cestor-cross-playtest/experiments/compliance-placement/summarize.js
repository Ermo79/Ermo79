#!/usr/bin/env node
/* Aggregates the replay audits (audit-*.json) into impact.txt. Descriptive only. */
const fs = require('fs'), path = require('path');
const conds = ['R', 'A', 'B', 'C'], lines = [];
const P = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '—';
for (const c of conds) {
  let games = [];
  for (const f of fs.readdirSync(__dirname).filter(f => new RegExp(`^audit-${c}(-\\d+-\\d+)?\\.json$`).test(f)).sort((a, b) => (+(a.split('-')[2] || 0)) - (+(b.split('-')[2] || 0))))
    games = games.concat(JSON.parse(fs.readFileSync(path.join(__dirname, f))).games);
  if (!games.length) continue;
  games.sort((a, b) => a.g - b.g);
  const same = games.filter(g => g.same).length, aff = games.filter(g => g.cores.length || g.foundEvents.length);
  const cores = games.flatMap(g => g.cores.map(x => Object.assign({ g: g.g, winner: g.winner, rounds: g.rounds }, x)));
  const fe = games.flatMap(g => g.foundEvents.map(x => Object.assign({ g: g.g }, x)));
  const reg = {}; for (const x of cores) for (const r of x.regs) reg['core:' + r] = (reg['core:' + r] || 0) + 1;
  for (const x of fe) reg['foundation:' + x.reg] = (reg['foundation:' + x.reg] || 0) + 1;
  const how = {}; for (const x of fe) how[x.how] = (how[x.how] || 0) + 1;
  const coreFirst = cores.length ? Math.min(...cores.map(x => x.founded)) : null, fFirst = fe.length ? Math.min(...fe.map(x => x.r)) : null;
  const firstPer = aff.map(g => Math.min(...g.cores.map(x => x.founded).concat(g.foundEvents.map(x => x.r))));
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  const starters = cores.filter(x => x.starter).length;
  const cities = cores.filter(x => x.cityAt != null), towns = cores.filter(x => x.charteredAt != null);
  const winCities = cores.filter(x => x.cityAt != null && x.owner === x.winner);
  const totalCities = games.reduce((t, g) => t + g.cities, 0);
  const winnerGames = games.filter(g => g.winner != null && g.cores.some(x => x.owner === g.winner && x.cityAt != null)).length;
  const partial = cores.filter(x => x.cells < 4).length;
  const fOutsideCore = fe.filter(x => !cores.some(c => c.g === x.g && c.sid === x.sid)).length;
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'playtest-019', c === 'R' ? 'traceR.json' : `raw-${c}.json`))).games;
  const paidAll = raw.reduce((t, g) => t + g.players.reduce((u, p) => u + ((p.stats || {}).paidFound || 0), 0), 0), paidBad = fe.filter(x => x.how === 'paid').length;
  const bridges = games.reduce((t, g) => t + g.bridges.length, 0);
  lines.push(`== ${c} (${games.length} games; replay identity ${same}/${games.length}) ==`,
    `Affected games: ${aff.length} (${P(aff.length, games.length)}). Illegal settlement cores: ${cores.length} (${(cores.length / games.length).toFixed(2)} per game; ${partial} partly inside; ${starters} starting Villages). Illegal foundations placed: ${fe.length} (${(fe.length / games.length).toFixed(1)} per game; ${fOutsideCore} belonging to Villages whose core is outside the region).`,
    `By region: ${JSON.stringify(reg)}. Foundations by source: ${JSON.stringify(how)}. Bridges touching protected cells: ${bridges} (infrastructure, not municipal).`,
    `Share of all paid foundations placed in protected cells: ${paidBad} of ${paidAll} = ${P(paidBad, paidAll)}.`,
    `Earliest: core round ${coreFirst}, foundation round ${fFirst}; median first occurrence per affected game: round ${med(firstPer)}.`,
    `Illegal cores that became Towns: ${towns.length}; Cities: ${cities.length} = ${P(cities.length, totalCities)} of all ${totalCities} Cities recognized; Cities of the eventual winner: ${winCities.length}; games whose winner held at least one such City: ${winnerGames} (${P(winnerGames, games.length)}).`);
}
const txt = lines.join('\n');
fs.writeFileSync(path.join(__dirname, 'impact.txt'), txt + '\n'); console.log(txt);
