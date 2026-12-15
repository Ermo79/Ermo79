#!/usr/bin/env node
/* AI Playtest 007 — Citadel Exchange Rate (2 × 5 factorial): analysis of raw-A1..A5, raw-B1..B5 → analysis.txt.
   A = foundation cost 1, B = foundation cost 2; 1..5 = Citadel rate 3, 4, 6, 8, 10 : 1. Seeds 5000–5399 in every condition.
   Win rates use starting Cestors as the denominator (unconditional: a game without a winner gives no Cestor a win).
   Uncertainty: paired bootstrap resampling whole seeds (all ten games of a seed together), seed 20261215.
   2,000 resamples for primary outcomes, 1,000 for secondary rows, 200 for regressions. "*" = 95% interval excludes zero.
   Every statistic is a ratio of seed-level sums (Σ numerator / Σ denominator), so the bootstrap reweights seeds. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['A1', 'A2', 'A3', 'A4', 'A5', 'B1', 'B2', 'B3', 'B4', 'B5'];
const RATES = [3, 4, 6, 8, 10];
const RATE = {}, COST = {}; K.forEach((k, i) => { RATE[k] = RATES[i % 5]; COST[k] = i < 5 ? 1 : 2; });
const LAB = k => `${COST[k]}·${RATE[k]}:1`;
const RAW = {}, G = {}; for (const k of K) { RAW[k] = JSON.parse(fs.readFileSync(path.join(__dirname, `raw-${k}.json`), 'utf8')); G[k] = RAW[k].games; }
const N = G.A1.length;
const out = []; const say = (...a) => out.push(a.join(' '));
const PE = new Set(['Monastery', 'Observatory']); const RES = CC.RES;
const f0 = v => v == null || Number.isNaN(v) ? '—' : String(Math.round(v));
const f1 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1);
const f2 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 100) / 100).toFixed(2);
const FM = { 0: f0, 1: f1, 2: f2 };
const sgn = (v, d = 1) => v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + FM[d](Math.abs(v));
const median = a => { a = a.filter(v => v != null); if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => { a = a.filter(v => v != null && !Number.isNaN(v)); return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; };
function table(head, rows) {
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i])).join(' | ');
  say(line(head)); say(w.map(x => '-'.repeat(x)).join('-|-')); rows.forEach(r => say(line(r))); say('');
}
const dbin = d => d == null ? 'no legal route' : d <= 10 ? '0-10 MP' : d <= 15 ? '11-15 MP' : d <= 20 ? '16-20 MP' : d <= 25 ? '21-25 MP' : '26+ MP';
const P = {}, PG = {};
for (const k of K) { P[k] = []; PG[k] = Array.from({ length: N }, () => []);
  G[k].forEach((g, gi) => { if (g.error) return; for (const p of g.players) { const x = Object.assign({ gi, g, won: g.winner === p.seat, pe: PE.has(p.startInst), dbin: dbin(p.citDist0), cls: p.startClass, inst: p.startInst,
    grp: `${p.startClass} · ${PE.has(p.startInst) ? 'P/E' : 'ordinary'}` }, p); P[k].push(x); PG[k][gi].push(x); } }); }
const S = (p, k) => p.stats[k] || 0;
const GS = (g, k) => (g.stats && g.stats[k]) || 0;
const sumS = (p, prefix) => RES.reduce((t, r) => t + S(p, prefix + r), 0);
const treas = p => RES.reduce((t, r) => t + p.treasury[r], 0);
const done = g => g.winner != null;
const winnerP = g => g.players.find(p => p.seat === g.winner);
const firstCityG = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const longestIdle = g => { let best = 0, run = 0; for (let r = 1; r < g.rounds; r++) { if (!(g.foundByRound || {})[r]) { run++; best = Math.max(best, run); } else run = 0; } return best; };
const idleShare = g => { let z = 0; for (let r = 1; r < g.rounds; r++) if (!(g.foundByRound || {})[r]) z++; return 100 * z / Math.max(1, g.rounds - 1); };
const exN = p => S(p, 'exPhysical') + S(p, 'exRemote');
const gross = p => sumS(p, 'citGive_'), recv = p => sumS(p, 'citGet_');
const tradeGive = p => sumS(p, 'tradeGive_');
const advanced = p => S(p, 'stampL2') + S(p, 'stampL3') > 0;
const CLS = ['Face', 'Edge', 'Corner'], LEV = ['Miasak', 'Egi', 'Solu'];
const GROUPS = CLS.flatMap(c => [`${c} · ordinary`, `${c} · P/E`]);
const BINS = ['0-10 MP', '11-15 MP', '16-20 MP', '21-25 MP', '26+ MP'];
const INSTN = CC.INSTS.map(i => i.name);
const archs = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');

// ------------------------------------------------------------------ bootstrap engine
const rng = CC.makeRng(20261215);
const NB = 2000;
const CNT = Array.from({ length: NB }, () => { const c = new Float64Array(N); for (let i = 0; i < N; i++) c[Math.floor(rng() * N)]++; return c; });
const ONE = new Float64Array(N).fill(1);
const qq = (arr, p) => { const s = Float64Array.from(arr).sort(); return s[Math.floor(p * (s.length - 1))]; };
// stat = { parts: { name: (k, i) => number }, val: sums → number }
function evalStat(st, nb) {
  const names = Object.keys(st.parts);
  const arr = {}; for (const k of K) { arr[k] = {}; for (const nm of names) { const a = new Float64Array(N); for (let i = 0; i < N; i++) a[i] = st.parts[nm](k, i) || 0; arr[k][nm] = a; } }
  const sums = (k, c) => { const s = {}; for (const nm of names) { const a = arr[k][nm]; let t = 0; for (let i = 0; i < N; i++) t += a[i] * c[i]; s[nm] = t; } return s; };
  const pt = K.map(k => st.val(sums(k, ONE)));
  const bs = []; for (let b = 0; b < nb; b++) bs.push(K.map(k => st.val(sums(k, CNT[b]))));
  return { pt, bs };
}
const ci = (E, f) => { const v = f(E.pt); const d = E.bs.map(f).filter(x => x != null && !Number.isNaN(x)); return { v, lo: d.length ? qq(d, .025) : null, hi: d.length ? qq(d, .975) : null }; };
const ciTxt = (c, dg = 1) => c.v == null || c.lo == null ? '—' : `${sgn(c.v, dg)} [${sgn(c.lo, dg)}, ${sgn(c.hi, dg)}]${c.lo > 0 || c.hi < 0 ? '*' : ''}`;
const I = k => K.indexOf(k);
// stat constructors
const pMean = (getter, filter) => ({ parts: { n: (k, i) => PG[k][i].filter(p => (!filter || filter(p)) && getter(p) != null).length, s: (k, i) => PG[k][i].reduce((t, p) => t + ((!filter || filter(p)) && getter(p) != null ? getter(p) : 0), 0) }, val: s => s.n ? s.s / s.n : null });
const gMean = (getter, filter) => ({ parts: { n: (k, i) => { const g = G[k][i]; return (!filter || filter(g)) && getter(g) != null ? 1 : 0; }, s: (k, i) => { const g = G[k][i]; const v = (!filter || filter(g)) ? getter(g) : null; return v == null ? 0 : v; } }, val: s => s.n ? s.s / s.n : null });
const gRatio = (num, den) => ({ parts: { a: (k, i) => num(G[k][i]), b: (k, i) => den(G[k][i]) }, val: s => s.b ? s.a / s.b : null });
const winRate = filter => ({ parts: { n: (k, i) => PG[k][i].filter(filter).length, w: (k, i) => PG[k][i].filter(p => filter(p) && p.won).length }, val: s => s.n ? 100 * s.w / s.n : null });
const gapStat = (fa, fb) => ({ parts: { na: (k, i) => PG[k][i].filter(fa).length, wa: (k, i) => PG[k][i].filter(p => fa(p) && p.won).length, nb: (k, i) => PG[k][i].filter(fb).length, wb: (k, i) => PG[k][i].filter(p => fb(p) && p.won).length },
  val: s => s.na && s.nb ? 100 * (s.wa / s.na - s.wb / s.nb) : null });
const wsdStat = (keyFn, keys) => { const parts = {}; keys.forEach((key, j) => { parts['n' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key).length; parts['w' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key && p.won).length; });
  return { parts, val: s => { let n = 0, a = 0, q = 0; keys.forEach((_, j) => { const nn = s['n' + j]; if (!nn) return; const r = 100 * s['w' + j] / nn; n += nn; a += nn * r; q += nn * r * r; }); const m = a / n; return Math.sqrt(Math.max(0, q / n - m * m)); } }; };
// table helpers
const VHEAD = (first = 'Measurement', extra = []) => [first, ...K.map(LAB), ...extra];
const D = (a, b) => v => v[I(a)] == null || v[I(b)] == null ? null : v[I(a)] - v[I(b)];
function vrow(label, st, dg = 2, nb = 1000) { const E = evalStat(st, nb); return [label, ...E.pt.map(FM[dg]), ciTxt(ci(E, D('A5', 'A1')), dg), ciTxt(ci(E, D('B5', 'B1')), dg)]; }
const VH = (first) => VHEAD(first, ['1: 10:1 − 3:1 [CI]', '2: 10:1 − 3:1 [CI]']);
function vtable(first, rows) { table(VH(first), rows.map(([l, st, dg]) => vrow(l, st, dg))); }
// full factorial block for a primary outcome (2,000 resamples)
const PRIMARY = [];
function factorial(label, st, dg = 2) {
  const E = evalStat(st, NB);
  say(`### ${label}`);
  table(['Cost', '3:1', '4:1', '6:1', '8:1', '10:1'], [['Cost 1', ...K.slice(0, 5).map(k => FM[dg](E.pt[I(k)]))], ['Cost 2', ...K.slice(5).map(k => FM[dg](E.pt[I(k)]))]]);
  const rows = [];
  for (const c of ['A', 'B']) rows.push([`Rate vs 3:1, cost ${c === 'A' ? 1 : 2}`, '', ...[2, 3, 4, 5].map(j => ciTxt(ci(E, D(c + j, c + '1')), dg))]);
  for (const c of ['A', 'B']) rows.push([`Consecutive step, cost ${c === 'A' ? 1 : 2}`, '', ...[2, 3, 4, 5].map(j => ciTxt(ci(E, D(c + j, c + (j - 1))), dg))]);
  rows.push(['Cost 2 − cost 1 at this rate', ...[1, 2, 3, 4, 5].map(j => ciTxt(ci(E, D('B' + j, 'A' + j)), dg))]);
  rows.push(['Interaction (DiD) vs 3:1', '', ...[2, 3, 4, 5].map(j => ciTxt(ci(E, v => (v[I('B' + j)] - v[I('B1')]) - (v[I('A' + j)] - v[I('A1')])), dg))]);
  table(['Comparison [95% CI]', 'at 3:1', 'at 4:1', 'at 6:1', 'at 8:1', 'at 10:1'], rows);
  PRIMARY.push([label, E.pt.map(FM[dg])]);
  return E;
}

// ------------------------------------------------------------------ integrity
say('CESTOR CROSS — AI PLAYTEST 007 — ANALYSIS TABLES (generated by analyze.js)');
say(`Conditions: ${K.map(k => `${k} = foundation cost ${COST[k]}, Citadel ${RATE[k]}:1`).join('; ')}.`);
say('Column labels "c·r:1" = foundation cost c, Citadel rate r:1. "*" = 95% paired-bootstrap interval excludes zero.'); say('');
say('== 0. DATA INTEGRITY AND IMPLEMENTATION AUDIT ==');
const fp = g => JSON.stringify([g.winner, g.rounds, g.players.map(p => [p.vp, p.firstCharter, p.firstCity, p.stats.produced])]);
const fpX = g => JSON.stringify([g.winner, g.rounds, g.players.map(p => [p.vp, p.firstCharter, p.firstCity, p.stats.produced, p.stats.citadelExchanges || 0, p.stats.trades || 0, p.treasury])]);
const loadOld = f => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).games; } catch (e) { return null; } };
const PT6 = { c1: loadOld('playtest-006/raw-cost1.json'), c2: loadOld('playtest-006/raw-cost2.json'), c3: loadOld('playtest-006/raw-cost3.json') };
const PT5c = loadOld('playtest-005/raw-control.json');
const same = (a, b, f = fp) => a && b ? a.filter((g, i) => f(g) === f(b[i])).length : null;
const rr = key => K.map(k => RAW[k].config.rules[key] == null ? 0 : RAW[k].config.rules[key]);
table(['Check', ...K.map(LAB)], [
  ['Games run', ...K.map(k => G[k].length)], ['Engine errors', ...K.map(k => G[k].filter(g => g.error).length)], ['Unfinished (400-round cap)', ...K.map(k => G[k].filter(g => !done(g)).length)],
  ['foundationCost', ...rr('foundationCost')], ['citadelRate (ordinary)', ...rr('citadelRate')], ['initiateOrdinaryMin', ...rr('initiateOrdinaryMin')], ['remoteCitadel', ...rr('remoteCitadel')], ['magicInitiateReduce', ...rr('magicInitiateReduce')], ['universalInitiate', ...rr('universalInitiate')],
  ['Setup signature identical to A1', ...K.map(k => G[k].filter((g, i) => g.setupSignature === G.A1[i].setupSignature).length)],
  ['Remote exchanges (must be 0)', ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'exRemote'), 0))],
]);
table(['Reference check (game-for-game: winner, length, every Cestor VP/Charter/City/production, exchanges, trades, final treasury)', 'Result'], [
  ['A1 vs Playtest 006 Cost 1 (= Rulebook control)', `${same(G.A1, PT6.c1, fpX)} of ${N}`],
  ['A1 vs Playtest 005 control', `${same(G.A1, PT5c)} of ${N}`],
  ['B1 vs Playtest 006 Cost 2', `${same(G.B1, PT6.c2, fpX)} of ${N}`],
]);
say(`Simulator version: ${RAW.A1.simVersion}. Runtimes (s): ${K.map(k => `${k} ${RAW[k].seconds.toFixed(0)}`).join(', ')}.`);
{ const rows = {}; for (const a of archs) for (const inst of INSTN) { if (!a.wedges[inst]) continue; const key = `${a.cls} · ${PE.has(inst) ? 'Potential/Essence' : 'ordinary'}`; rows[key] = rows[key] || new Set(); rows[key].add([1, 2, 3].map(lv => CC.lordProd({ rules: RAW.A1.config.rules }, a, inst, lv)).join('/')); }
  table(['Production Matrix read back (Initiate/Practitioner/Exemplar)', 'Values'], Object.entries(rows).sort().map(([k, v]) => [k, [...v].join(', ')])); }
say('Starting allocation ' + JSON.stringify(CC.DEFAULT_RULES.starterTreasury) + '; bridge ' + JSON.stringify(CC.DEFAULT_RULES.bridgeCost) + '; Charter ' + CC.DEFAULT_RULES.charterTypes + ' types incl. Governance.');
say('Marketplace Situation rates in the engine: #097 absolute 1:1 (all Cestors, 1 round); #098 absolute 2:1 (high roll, 1 round); #102 absolute 4:1 (low roll, 2 rounds).'); say('');

// ------------------------------------------------------------------ PRIMARY FACTORIAL BLOCKS
say('== 1. PRIMARY OUTCOMES: FULL FACTORIAL COMPARISONS (2,000 paired resamples) ==');
say('For each outcome: the 2 × 5 grid; rate effects within each cost (vs 3:1 and consecutive steps); the cost effect at each rate;');
say('and the interaction (difference-in-differences: rate effect at cost 2 minus the same rate effect at cost 1).'); say('');
const E_ex = factorial('Citadel exchanges per game', gMean(g => GS(g, 'exPhysical') + GS(g, 'exRemote')), 1);
factorial('Citadel exchanges per 10 game-rounds', gRatio(g => 10 * (GS(g, 'exPhysical') + GS(g, 'exRemote')), g => g.rounds), 2);
factorial('Completed private trades per game', gMean(g => GS(g, 'trades')), 2);
factorial('Completed private trades per 10 game-rounds', gRatio(g => 10 * GS(g, 'trades'), g => g.rounds), 2);
factorial('Cestors completing ≥1 private trade (%)', pMean(p => S(p, 'trades') > 0 ? 100 : 0), 1);
factorial('Gross tokens surrendered at the Citadel per Cestor', pMean(gross), 1);
factorial('Net tokens removed by Citadel exchanges per Cestor (surrendered − received)', pMean(p => gross(p) - recv(p)), 1);
factorial('Unspent tokens at game end per Cestor', pMean(treas), 1);
factorial('Game completion (%)', gMean(g => done(g) ? 100 : 0), 1);
factorial('Game length, mean rounds (all games; unfinished counted at the cap)', gMean(g => g.rounds), 2);
factorial('Cestors reaching a first Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0), 1);
factorial('First Charter, mean round (Cestors reaching one)', pMean(p => p.firstCharter), 2);
factorial('Winner: first → tenth City, mean rounds (completed games)', gMean(g => { const p = winnerP(g); return p && p.cityRounds[9] != null ? p.cityRounds[9] - p.cityRounds[0] : null; }), 2);
factorial('Winner: fifth → tenth City, mean rounds (completed games)', gMean(g => { const p = winnerP(g); return p && p.cityRounds[9] != null ? p.cityRounds[9] - p.cityRounds[4] : null; }), 2);
factorial('Education beyond Initiate (%)', pMean(p => advanced(p) ? 100 : 0), 1);
factorial('Class inequality (weighted SD of class win rates, pp)', wsdStat(p => p.cls, CLS), 2);
factorial('Archetype inequality (weighted SD, 26 Archetypes, pp)', wsdStat(p => p.startArch, archs.map(a => a.id)), 2);
factorial('Face − Corner win-rate gap (pp)', gapStat(p => p.cls === 'Face', p => p.cls === 'Corner'), 1);
factorial('Games with ≥5 consecutive completed rounds without any foundation (%)', gMean(g => longestIdle(g) >= 5 ? 100 : 0), 1);
factorial('Non-winners finishing with 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1);
factorial('Starting-village dormancy, rounds per Cestor', pMean(p => S(p, 'dormantRounds')), 2);

// ------------------------------------------------------------------ A. marketplace
say('== A. MARKETPLACE ACTIVITY AND RESOURCE LOSSES ==');
say('[Per game]');
vtable('Measurement', [
  ['Citadel exchanges', gMean(g => GS(g, 'exPhysical')), 2],
  ['...per 10 game-rounds', gRatio(g => 10 * GS(g, 'exPhysical'), g => g.rounds), 2],
  ['Tokens surrendered (gross)', gMean(g => g.players.reduce((t, p) => t + gross(p), 0)), 1],
  ['Tokens received', gMean(g => g.players.reduce((t, p) => t + recv(p), 0)), 1],
  ['Net tokens removed (gross − received)', gMean(g => g.players.reduce((t, p) => t + gross(p) - recv(p), 0)), 1],
]);
say('[Per starting Cestor]');
vtable('Measurement', [
  ['Citadel exchanges', pMean(exN), 2],
  ['Physical Citadel arrivals (all game)', pMean(p => S(p, 'citVisits')), 2],
  ['Physical Citadel arrivals before first Charter', pMean(p => S(p, 'citVisitsPre')), 2],
  ['Exchanges before first Charter', pMean(p => S(p, 'exPre')), 2],
  ['Exchanges between first Charter and first City', pMean(p => S(p, 'exMid')), 2],
  ['Exchanges after first City', pMean(p => S(p, 'exPost')), 2],
  ['Tokens surrendered (gross)', pMean(gross), 1],
  ['...before first Charter', pMean(p => S(p, 'exGrossPre')), 1],
  ['...first Charter → first City', pMean(p => S(p, 'exGrossMid')), 1],
  ['...after first City', pMean(p => S(p, 'exGrossPost')), 1],
  ['Tokens received', pMean(recv), 1],
  ['Net tokens removed', pMean(p => gross(p) - recv(p)), 1],
  ['Net removed as % of production', pMean(p => S(p, 'produced') ? 100 * (gross(p) - recv(p)) / S(p, 'produced') : null), 1],
  ['Cestors making ≥1 exchange (%)', pMean(p => exN(p) > 0 ? 100 : 0), 1],
  ['Situation-modified exchanges (rate ≠ ordinary)', pMean(p => S(p, 'exSit')), 2],
  ['...at a favorable rate', pMean(p => S(p, 'exFavorable')), 2],
  ['...at a premium (worse) rate', pMean(p => S(p, 'exPremium')), 2],
  ['Tokens saved vs ordinary rate by Situation rates (negative = extra paid)', pMean(p => S(p, 'exSitSaved')), 2],
  ['Lord-rounds at the market with an unmet need, nothing affordable (cannot afford)', pMean(p => S(p, 'exCannotAfford')), 2],
  ['Lord-rounds at the market with an unmet need, tokens held but reserved (declined)', pMean(p => S(p, 'exDeclined')), 2],
  ['Treasury before an exchange, mean tokens (Cestors exchanging)', { parts: { n: (k, i) => PG[k][i].reduce((t, p) => t + exN(p), 0), s: (k, i) => PG[k][i].reduce((t, p) => t + S(p, 'exTreasBefore'), 0) }, val: s => s.n ? s.s / s.n : null }, 1],
  ['Average treasury after Development', pMean(p => S(p, 'treasSum') / Math.max(1, S(p, 'devRounds'))), 1],
]);
say('-- Effective exchange rates actually paid (all 400 games): transactions and gross tokens surrendered at each rate --');
{ const rates = [...new Set(K.flatMap(k => G[k].flatMap(g => Object.keys(g.stats || {}).filter(x => x.startsWith('exRateN_')).map(x => +x.slice(8)))))].sort((a, b) => a - b);
  table(['Rate paid', ...K.map(LAB)], rates.flatMap(r => [[`${r}:1 transactions`, ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'exRateN_' + r), 0))], [`${r}:1 tokens surrendered`, ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'exRateGive_' + r), 0))]]));
  table(['Measurement', ...K.map(LAB)], [
    ['Mean effective rate (tokens surrendered per token received)', ...K.map(k => { let a = 0, b = 0; for (const p of P[k]) { a += gross(p); b += recv(p); } return f2(a / b); })],
    ['Share of transactions at a Situation rate (%)', ...K.map(k => { let a = 0, b = 0; for (const p of P[k]) { a += S(p, 'exSit'); b += exN(p); } return f1(100 * a / b); })],
    ['Share of transactions at a rate better than ordinary (%)', ...K.map(k => { let a = 0, b = 0; for (const p of P[k]) { a += S(p, 'exFavorable'); b += exN(p); } return f1(100 * a / b); })],
    ['Share of tokens received through favorable-rate transactions (%)', ...K.map(k => { let a = 0, b = 0; for (const p of P[k]) { a += S(p, 'exFavorable'); b += recv(p); } return f1(100 * a / b); })],
  ]); }
say('-- Exchanges by discipline (per Cestor): tokens surrendered / tokens acquired --');
table(['Discipline', ...K.map(LAB)], RES.map(r => [r, ...K.map(k => `${f1(mean(P[k].map(p => S(p, 'citGive_' + r))))}/${f1(mean(P[k].map(p => S(p, 'citGet_' + r))))}`)]));
say('-- Exchanges per Cestor by start group and by starting Stamp --');
table(['Group', 'n', ...K.map(LAB)], [...GROUPS.map(g => [g, P.A1.filter(p => p.grp === g).length, ...K.map(k => f2(mean(P[k].filter(p => p.grp === g).map(exN))))]),
  ...INSTN.map(i => [i, P.A1.filter(p => p.inst === i).length, ...K.map(k => f2(mean(P[k].filter(p => p.inst === i).map(exN))))])]);
say('-- Theoretical cost of acquiring a foundation entirely through ordinary exchanges (tokens surrendered; net removed) --');
table(['Rate', 'Cost 1 surrendered', 'Cost 1 net removed', 'Cost 2 surrendered', 'Cost 2 net removed'], RATES.map(r => [`${r}:1`, r, r - 1, 2 * r, 2 * (r - 1)]));

// ------------------------------------------------------------------ B. private commerce
say('== B. PRIVATE COMMERCE AND DIPLOMACY ==');
say('[Per game]');
vtable('Measurement', [
  ['Trade proposals (non-binding negotiations agreed by both AIs)', gMean(g => GS(g, 'negotiations')), 2],
  ['Completed private trades', gMean(g => GS(g, 'trades')), 2],
  ['...per 10 game-rounds', gRatio(g => 10 * GS(g, 'trades'), g => g.rounds), 2],
  ['Tokens transferred privately (both sides)', gMean(g => g.players.reduce((t, p) => t + tradeGive(p), 0)), 2],
  ['Failed trades: partner declared an attack (betrayal)', gMean(g => g.players.reduce((t, p) => t + S(p, 'tradeFailBetrayed'), 0)), 2],
  ['Failed trades: no matching commitment (other declaration)', gMean(g => g.players.reduce((t, p) => t + S(p, 'tradeFailNoMatch'), 0)), 2],
  ['Failed trades: commercial dispute (#103), per Cestor side', gMean(g => g.players.reduce((t, p) => t + S(p, 'tradeFailDispute'), 0)), 2],
  ['Failed trades: treasury could not pay, per Cestor side', gMean(g => g.players.reduce((t, p) => t + S(p, 'tradeFailPay'), 0)), 2],
  ['Betrayals', gMean(g => GS(g, 'betrayals')), 2],
  ['Games with no completed private trade (%)', gMean(g => GS(g, 'trades') ? 0 : 100), 1],
  ['Private trades as % of all completed exchange transactions (trades + Citadel exchanges)', gRatio(g => 100 * GS(g, 'trades'), g => GS(g, 'trades') + GS(g, 'exPhysical')), 1],
  ['Tokens transferred privately as % of tokens surrendered at the Citadel', gRatio(g => 100 * g.players.reduce((t, p) => t + tradeGive(p), 0), g => g.players.reduce((t, p) => t + gross(p), 0)), 1],
]);
say('[Per starting Cestor]');
vtable('Measurement', [
  ['Completed private trades', pMean(p => S(p, 'trades')), 2],
  ['Cestors completing ≥1 trade (%)', pMean(p => S(p, 'trades') > 0 ? 100 : 0), 1],
  ['Distinct trading partners', pMean(p => (p.tradePartners || []).length), 2],
  ['Tokens given privately', pMean(tradeGive), 2],
  ['Tokens received privately', pMean(p => sumS(p, 'tradeGet_')), 2],
]);
say('-- Completed trades per Cestor by AI personality --');
table(['Personality', ...K.map(LAB)], ['Builder', 'Balanced', 'Warlord', 'Merchant'].map(x => [x, ...K.map(k => f2(mean(P[k].filter(p => p.personality === x).map(p => S(p, 'trades')))))]));

// ------------------------------------------------------------------ C. trade opportunities
say('== C. TRADE OPPORTUNITIES AND AI LIMITATIONS (per game; counted in the Negotiation phase) ==');
vtable('Measurement', [
  ['Adjacent opposing Lord pairs evaluated (pair-rounds)', gMean(g => GS(g, 'adjPairs')), 1],
  ['...with complementary surplus and need (a feasible deal under the AI valuation)', gMean(g => GS(g, 'compPairs')), 2],
  ['...complementary but not proposed (personality willingness roll failed)', gMean(g => GS(g, 'compPairsDeclined')), 2],
  ['Proposals (both AIs agreed non-binding terms)', gMean(g => GS(g, 'negotiations')), 2],
  ['Completed trades', gMean(g => GS(g, 'trades')), 2],
  ['Adjacent pairs per 10 game-rounds', gRatio(g => 10 * GS(g, 'adjPairs'), g => g.rounds), 2],
  ['Complementary share of adjacent pairs (%)', gRatio(g => 100 * GS(g, 'compPairs'), g => GS(g, 'adjPairs')), 1],
  ['Proposals as % of complementary pairs', gRatio(g => 100 * GS(g, 'negotiations'), g => GS(g, 'compPairs')), 1],
  ['Completed as % of proposals', gRatio(g => 100 * GS(g, 'trades'), g => GS(g, 'negotiations')), 1],
]);
say('Notes: a pair counts once per Negotiation phase in which neither Lord already holds an agreement. Complementary = at least one token type in which each side has surplus the other wants (AI reservation), capped at 3 per side. Pairs that are not adjacent cannot trade under the rules and are not counted as missed opportunities.'); say('');

// ------------------------------------------------------------------ D. balance
say('== D. COMPETITIVE BALANCE (unconditional win %, denominator = starting Cestors; fair share 25% in completed games) ==');
const wr = (label, f) => [label, winRate(f), 1];
say('-- Class, gaps, groups --');
vtable('Category', [wr('Face', p => p.cls === 'Face'), wr('Edge', p => p.cls === 'Edge'), wr('Corner', p => p.cls === 'Corner'),
  ['Face − Corner', gapStat(p => p.cls === 'Face', p => p.cls === 'Corner'), 1], ['Face − Edge', gapStat(p => p.cls === 'Face', p => p.cls === 'Edge'), 1], ['Edge − Corner', gapStat(p => p.cls === 'Edge', p => p.cls === 'Corner'), 1],
  ['Magical − ordinary (all)', gapStat(p => p.pe, p => !p.pe), 1], ...CLS.map(c => [`Magical − ordinary within ${c}`, gapStat(p => p.cls === c && p.pe, p => p.cls === c && !p.pe), 1]),
  ...GROUPS.map(g => wr(g, p => p.grp === g))]);
say('-- Starting Institution --'); vtable('Stamp', INSTN.map(i => wr(i, p => p.inst === i)));
say('-- Class × starting Stamp --'); vtable('Class · Stamp', [...new Set(P.A1.map(p => `${p.cls} · ${p.inst}`))].sort().map(c => wr(c, p => `${p.cls} · ${p.inst}` === c)));
say('-- Native level --'); vtable('Native', LEV.map(l => wr(l, p => p.native === l)));
say('-- Distance to the Citadel --'); vtable('Distance', BINS.map(b => wr(b, p => p.dbin === b)));
vtable('Distance × Stamp type', BINS.flatMap(b => [[b, false], [b, true]]).filter(([b, m]) => P.A1.filter(p => p.dbin === b && p.pe === m).length >= 20).map(([b, m]) => wr(`${b} · ${m ? 'P/E' : 'ordinary'}`, p => p.dbin === b && p.pe === m)));
say('-- All 26 Archetypes (unconditional win %) --');
{ const rows = archs.map(a => { const E = evalStat(winRate(p => p.startArch === a.id), 1000); return [a.name, a.cls, [...new Set(P.A1.filter(p => p.startArch === a.id).map(p => p.inst))].join('/'), P.A1.filter(p => p.startArch === a.id).length, ...E.pt.map(f1), ciTxt(ci(E, D('A5', 'A1')), 1), ciTxt(ci(E, D('B5', 'B1')), 1)]; }).sort((x, y) => +y[4] - +x[4]);
  table(['Archetype', 'Class', 'Stamp(s)', 'n', ...K.map(LAB), '1: 10−3 [CI]', '2: 10−3 [CI]'], rows);
  say('-- Archetypes by win-rate band (unconditional) --');
  const band = k => { const b = [0, 0, 0, 0, 0]; for (const a of archs) { const ps = P[k].filter(p => p.startArch === a.id); const w = 100 * ps.filter(p => p.won).length / ps.length; b[w < 10 ? 0 : w < 20 ? 1 : w <= 30 ? 2 : w <= 40 ? 3 : 4]++; } return b; };
  const bs = K.map(band);
  table(['Band', ...K.map(LAB)], ['Below 10%', '10% to below 20%', '20% to 30% inclusive', 'Above 30% through 40%', 'Above 40%'].map((l, i) => [l, ...bs.map(b => b[i])]));
  for (const k of K) { const col = 4 + I(k); const s = rows.slice().sort((x, y) => +y[col] - +x[col]); say(`${LAB(k)}: strongest ${s.slice(0, 3).map(r => `${r[0]} ${r[col]}`).join('; ')}; weakest ${s.slice(-3).reverse().map(r => `${r[0]} ${r[col]}`).join('; ')}`); }
  say(''); }
say('-- Spread of win rates (weighted SD, pp) --');
vtable('Grouping', [['By Archetype (26)', wsdStat(p => p.startArch, archs.map(a => a.id)), 2], ['By starting Stamp (8)', wsdStat(p => p.inst, INSTN), 2], ['By class (3)', wsdStat(p => p.cls, CLS), 2], ['By native level (3)', wsdStat(p => p.native, LEV), 2], ['By Stamp type', wsdStat(p => p.pe, [true, false]), 2]]);
say('-- Win rates conditional on game completion (completed games only) --');
{ const cw = f => k => { const ps = P[k].filter(p => done(p.g) && f(p)); return f1(100 * ps.filter(p => p.won).length / Math.max(1, ps.length)); };
  table(['Category', ...K.map(LAB)], [['Face', ...K.map(cw(p => p.cls === 'Face'))], ['Edge', ...K.map(cw(p => p.cls === 'Edge'))], ['Corner', ...K.map(cw(p => p.cls === 'Corner'))], ['Games completed', ...K.map(k => G[k].filter(done).length)]]); }
say('-- Logistic regression of victory (reference Face, ordinary Stamp, Miasak; distance per 5 MP); point estimates for all, 95% CI (200 resamples) for the four corner conditions --');
{ const FEAT = ['Intercept', 'Edge (vs Face)', 'Corner (vs Face)', 'Potential/Essence Stamp', 'Native Egi', 'Native Solu', 'Distance to Citadel (per 5 MP)'];
  const xrow = p => [1, p.cls === 'Edge' ? 1 : 0, p.cls === 'Corner' ? 1 : 0, p.pe ? 1 : 0, p.native === 'Egi' ? 1 : 0, p.native === 'Solu' ? 1 : 0, (p.citDist0 == null ? 30 : p.citDist0) / 5];
  function logit(rows) { const k = rows[0][0].length; let b = new Array(k).fill(0);
    for (let it = 0; it < 25; it++) { const H = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0);
      for (const [x, y] of rows) { let z = 0; for (let j = 0; j < k; j++) z += b[j] * x[j]; const pr = 1 / (1 + Math.exp(-z)), w = pr * (1 - pr); for (let j = 0; j < k; j++) { g[j] += (y - pr) * x[j]; for (let m = 0; m < k; m++) H[j][m] += w * x[j] * x[m]; } }
      for (let j = 0; j < k; j++) H[j][j] += 1e-6; const A = H.map((r, i) => [...r, g[i]]);
      for (let i = 0; i < k; i++) { let mx = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[mx][i])) mx = r; [A[i], A[mx]] = [A[mx], A[i]]; for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let m = i; m <= k; m++) A[r][m] -= f * A[i][m]; } }
      const step = A.map((r, i) => r[k] / r[i]); b = b.map((v, i) => v + step[i]); if (Math.max(...step.map(Math.abs)) < 1e-8) break; }
    return b; }
  const XS = {}; for (const k of K) XS[k] = PG[k].map(ps => ps.map(p => [xrow(p), p.won ? 1 : 0]));
  const fit = (k, c) => { const rows = []; for (let i = 0; i < N; i++) for (let t = 0; t < c[i]; t++) rows.push(...XS[k][i]); return logit(rows); };
  const pt = K.map(k => fit(k, ONE));
  const corner = ['A1', 'A5', 'B1', 'B5']; const bb = {}; for (const k of corner) bb[k] = CNT.slice(0, 200).map(c => fit(k, c));
  const r2 = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
  table(['Term (log-odds)', ...K.map(LAB)], FEAT.map((f, j) => [f, ...pt.map(b => r2(b[j]))]));
  table(['Term: 95% CI', ...corner.map(LAB), '10:1 − 3:1 at cost 1', '10:1 − 3:1 at cost 2'], FEAT.map((f, j) => [f, ...corner.map(k => `[${r2(qq(bb[k].map(b => b[j]), .025))}, ${r2(qq(bb[k].map(b => b[j]), .975))}]`),
    ...[['A5', 'A1'], ['B5', 'B1']].map(([x, y]) => { const d = bb[x].map((b, i) => b[j] - bb[y][i][j]); return `${r2(pt[I(x)][j] - pt[I(y)][j])} [${r2(qq(d, .025))}, ${r2(qq(d, .975))}]`; })]));
  say('(Adjusted associations, not causes.)'); say(''); }

// ------------------------------------------------------------------ E. early development
say('== E. EARLY ECONOMIC DEVELOPMENT AND MUNICIPAL CHARTERS ==');
for (const [label, f] of [['All Cestors', () => true], ['Corner · ordinary', p => p.grp === 'Corner · ordinary'], ['Face', p => p.cls === 'Face']]) {
  say(`[${label}]`);
  vtable('Measurement (per Cestor)', [
    ['Resources produced, rounds 1-5', pMean(p => S(p, 'prodR5'), f), 2], ['Resources produced, rounds 1-10', pMean(p => S(p, 'prodR10'), f), 2],
    ['Zero-production rounds', pMean(p => S(p, 'zeroProdRounds'), f), 2], ['Zero-production rounds within rounds 1-10', pMean(p => S(p, 'zeroProdR10'), f), 2],
    ['Dormant starting-village rounds', pMean(p => S(p, 'dormantRounds'), f), 2], ['...from Citadel travel/waiting', pMean(p => S(p, 'dormantCitadel'), f), 2], ['...from education travel', pMean(p => S(p, 'dormantStudy'), f), 2],
    ['Production lost to Lord absence (tokens)', pMean(p => S(p, 'dormantLost'), f), 2],
    ['Construction tokens spent before first Charter', pMean(p => S(p, 'buildSpendPre'), f), 2],
    ['Reached first Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0, f), 1], ['Reached first City (%)', pMean(p => p.firstCity != null ? 100 : 0, f), 1],
  ]);
}
const MS = (label, key, f) => [label, P.A1.filter(f).length, ...K.map(k => { const ps = P[k].filter(f); const v = ps.map(p => typeof key === 'function' ? key(p) : p[key]).filter(x => x != null); return `${f1(100 * v.length / ps.length)}% / ${f1(median(v))}`; })];
const SEG = [['All Cestors', () => true], ...CLS.map(c => [c, p => p.cls === c]), ...GROUPS.map(g => [g, p => p.grp === g])];
for (const [t, key] of [['Fourth distinct type held', 'fourthType'], ['Quantity-aware Charter readiness', 'charterReady'], ['First Municipal Charter', 'firstCharter'], ['First City', 'firstCity'], ['First marketplace exchange', 'firstExchange']]) {
  say(`-- ${t}: reached % / median round among those reaching it --`); table(['Group', 'n', ...K.map(LAB)], SEG.map(([l, f]) => MS(l, key, f)));
}
say('-- Medians of intervals (rounds; Cestors reaching both) --');
table(['Interval', ...K.map(LAB)], [['Fourth type → readiness', p => p.fourthType, p => p.charterReady], ['Readiness → first Charter', p => p.charterReady, p => p.firstCharter], ['First Charter → first City', p => p.firstCharter, p => p.firstCity]].map(([l, a, b]) => [l, ...K.map(k => f1(median(P[k].filter(p => a(p) != null && b(p) != null).map(p => b(p) - a(p)))))]));
say('-- First Charter by distance band and Stamp type: reached % / median --');
table(['Group', 'n', ...K.map(LAB)], BINS.flatMap(b => [[b, false], [b, true]]).filter(([b, m]) => P.A1.filter(p => p.dbin === b && p.pe === m).length >= 20).map(([b, m]) => MS(`${b} · ${m ? 'P/E' : 'ordinary'}`, 'firstCharter', p => p.dbin === b && p.pe === m)));
say('-- Fate of the starting village at game end (Cestors) --');
table(['Outcome', ...K.map(LAB)], ['chartered', 'village', 'ghost', 'removed'].map(o => [o, ...K.map(k => P[k].filter(p => p.starterFate === o).length)]));

// ------------------------------------------------------------------ F. municipal / late game
say('== F. MUNICIPAL ECONOMY AND LATE-GAME ACCELERATION ==');
vtable('Measurement (per game)', [
  ['Municipal Charters', gMean(g => GS(g, 'charters')), 2], ['Cities', gMean(g => GS(g, 'cities')), 2], ['Cities per game-round', gRatio(g => GS(g, 'cities'), g => g.rounds), 2],
  ['Lords conjured', gMean(g => GS(g, 'conjured')), 2], ['Conjured after the Cestor\'s first Charter', gMean(g => g.players.reduce((t, p) => t + S(p, 'conjuredPostCharter'), 0)), 2],
  ['Settlements founded (incl. starting)', gMean(g => (g.settlementsLog || []).length), 2],
]);
vtable('Measurement (per Cestor)', [
  ['Municipal production, whole game', pMean(p => sumS(p, 'muni_')), 1], ['...before own first City', pMean(p => S(p, 'muniPreCity')), 1], ['...after own first City', pMean(p => S(p, 'muniPostCity')), 1],
  ['Construction tokens before first City', pMean(p => S(p, 'buildSpendPre') + S(p, 'buildSpendMid')), 1], ['Construction tokens after first City', pMean(p => S(p, 'buildSpendPost')), 1],
  ['Living Lords, averaged over rounds', pMean(p => S(p, 'lordRounds') / Math.max(1, p.g.rounds)), 2],
]);
say('-- The winner\'s k-th City: median round (completed games) --');
{ const W = k => G[k].filter(done).map(winnerP);
  table(['City', ...K.map(LAB)], Array.from({ length: 10 }, (_, j) => [`City ${j + 1}`, ...K.map(k => f1(median(W(k).map(p => p.cityRounds[j]))))]));
  say('-- Intervals between the winner\'s Cities: mean / median (completed games) --');
  table(['Interval', ...K.map(LAB)], [...Array.from({ length: 9 }, (_, j) => [`${j + 1} → ${j + 2}`, j, j + 1]), ['1 → 5', 0, 4], ['5 → 10', 4, 9], ['1 → 10', 0, 9]].map(([l, a, b]) => [l, ...K.map(k => { const v = W(k).filter(p => p.cityRounds[b] != null).map(p => p.cityRounds[b] - p.cityRounds[a]); return `${f2(mean(v))} / ${f1(median(v))}`; })]));
  const maxRound = p => { const c = {}; let m = 0; for (const r of p.cityRounds) { c[r] = (c[r] || 0) + 1; m = Math.max(m, c[r]); } return m; };
  table(['Winner measurement', ...K.map(LAB)], [
    ['Winner: own first City → victory, mean', ...K.map(k => f2(mean(W(k).map(p => p.g ? null : null).concat(G[k].filter(done).map(g => g.rounds - winnerP(g).firstCity)))))],
    ['Winner: Cities per round after own first City, mean', ...K.map(k => f2(mean(G[k].filter(done).map(g => { const p = winnerP(g); const d = g.rounds - p.firstCity; return d > 0 ? (p.cityRounds.length - 1) / d : null; }))))],
    ['Most Cities by one Cestor in one round (max over games)', ...K.map(k => Math.max(...P[k].map(maxRound)))],
    ['Mean of each game\'s largest one-round City count', ...K.map(k => f2(mean(G[k].map(g => Math.max(...g.players.map(maxRound))))))],
  ]); }

// ------------------------------------------------------------------ G. resources
say('== G. RESOURCE ACCUMULATION AND SCARCITY (per Cestor) ==');
vtable('Measurement', [
  ['Total resources produced', pMean(p => S(p, 'produced')), 1], ['Spent constructing foundations', pMean(p => S(p, 'buildSpend')), 1],
  ['Surrendered at the Citadel (gross)', pMean(gross), 1], ['Net removed by Citadel exchanges', pMean(p => gross(p) - recv(p)), 1],
  ['Given in private trades', pMean(tradeGive), 2], ['Paid for abilities (Potential + Essence)', pMean(p => sumS(p, 'abilityPay_')), 2],
  ['Spent on bridges (bridges × 6)', pMean(p => S(p, 'bridges') * 6), 2], ['Lost directly to Situations', pMean(p => S(p, 'sitLoss')), 2], ['Gained directly from Situations', pMean(p => S(p, 'sitGain')), 2],
  ['Unspent at game end', pMean(treas), 1], ['Unspent as % of produced', pMean(p => S(p, 'produced') ? 100 * treas(p) / S(p, 'produced') : null), 1],
  ['Average treasury after Development', pMean(p => S(p, 'treasSum') / Math.max(1, S(p, 'devRounds'))), 1],
  ['Rounds holding some but too few of a missing type', pMean(p => S(p, 'partialHoldRounds')), 2],
  ['Rounds with enough tokens overall but not enough of any missing type', pMean(p => S(p, 'mismatchRounds')), 2],
  ['Rounds holding no missing type at all', pMean(p => S(p, 'shortageRounds')), 2],
  ['Share of rounds with a mismatch (%)', pMean(p => 100 * S(p, 'mismatchRounds') / Math.max(1, S(p, 'devRounds'))), 1],
  ['Share of rounds with a shortage (%)', pMean(p => 100 * S(p, 'shortageRounds') / Math.max(1, S(p, 'devRounds'))), 1],
]);
say('-- Distribution of unspent tokens at game end (per Cestor): 10th / 25th / 50th / 75th / 90th percentile --');
table(['Condition', 'P10', 'P25', 'P50', 'P75', 'P90', 'Max'], K.map(k => { const v = P[k].map(treas); return [LAB(k), ...[.1, .25, .5, .75, .9].map(q => f0(qq(v, q))), Math.max(...v)]; }));
say('-- Unspent at end by discipline (per Cestor) --');
table(['Discipline', ...K.map(LAB)], RES.map(r => [r, ...K.map(k => f1(mean(P[k].map(p => p.treasury[r]))))]));
say('-- Construction tokens by discipline (per Cestor) --');
table(['Discipline', ...K.map(LAB)], RES.map(r => [r, ...K.map(k => f1(mean(P[k].map(p => S(p, 'buildSpend_' + r)))))]));

// ------------------------------------------------------------------ H. education
say('== H. EDUCATION AND INSTITUTIONAL DIVERSIFICATION ==');
for (const [label, f] of [['All Cestors', () => true], ...GROUPS.map(g => [g, p => p.grp === g])]) {
  say(`[${label}]`);
  vtable('Measurement (per Cestor)', [
    ['Advancing beyond Initiate (%)', pMean(p => advanced(p) ? 100 : 0, f), 1], ['Practitioner levels', pMean(p => S(p, 'stampL2'), f), 2], ['Exemplar levels', pMean(p => S(p, 'stampL3'), f), 2],
    ['Additional Initiate Stamps (new Institutions)', pMean(p => S(p, 'stampL1'), f), 2], ['Distinct Institutions held by living Lords at end', pMean(p => p.instsHeld, f), 2],
    ['Levels beyond Initiate before first Charter', pMean(p => S(p, 'eduPreCharter'), f), 2], ['Levels beyond Initiate after first Charter', pMean(p => S(p, 'stampPostCharter_L2') + S(p, 'stampPostCharter_L3'), f), 2],
    ['Production lost to study (tokens)', pMean(p => S(p, 'dormantLostStudy'), f), 2], ['Production from Practitioner/Exemplar Lords', pMean(p => RES.reduce((t, r) => t + S(p, 'base_L2_' + r) + S(p, 'base_L3_' + r), 0), f), 2],
  ]);
}
vtable('Measurement (per game)', [['Education levels', gMean(g => GS(g, 'stamps')), 2], ['Education levels per game-round', gRatio(g => GS(g, 'stamps'), g => g.rounds), 3 > 2 ? 2 : 2],
  ...INSTN.map(i => [`${i} levels (Practitioner + Exemplar)`, gMean(g => g.players.reduce((t, p) => t + S(p, 'stampL2_' + i) + S(p, 'stampL3_' + i), 0)), 2])]);
say('-- Time to Practitioner / Exemplar: reached % / median round --');
table(['Milestone', ...K.map(LAB)], [['First Practitioner', 'firstL2'], ['First Exemplar', 'firstL3']].map(([l, key]) => [l, ...K.map(k => { const v = P[k].map(p => p[key]).filter(x => x != null); return `${f1(100 * v.length / P[k].length)}% / ${f1(median(v))}`; })]));
say('-- Did advancing pay? Win % of Cestors who advanced vs did not (association only) --');
table(['Condition', 'Advanced n', 'Win %', 'Not advanced n', 'Win %'], K.map(k => { const a = P[k].filter(advanced), n = P[k].filter(p => !advanced(p)); return [LAB(k), a.length, f1(100 * a.filter(p => p.won).length / a.length), n.length, f1(100 * n.filter(p => p.won).length / n.length)]; }));

// ------------------------------------------------------------------ I. geography
say('== I. GEOGRAPHICAL ACCESSIBILITY AND DORMANCY ==');
for (const [label, f] of [['All Cestors', () => true], ['Corner · ordinary', p => p.grp === 'Corner · ordinary'], ['Face', p => p.cls === 'Face']]) {
  say(`[${label}]`);
  vtable('Measurement (per Cestor)', [
    ['Citadel-bound movement points before first Charter', pMean(p => S(p, 'citTravelMP'), f), 1], ['Rounds with a Citadel-bound move before first Charter', pMean(p => S(p, 'citTravelRounds'), f), 2],
    ['Physical Citadel arrivals before first Charter', pMean(p => S(p, 'citVisitsPre'), f), 2], ['Exchanges before first Charter', pMean(p => S(p, 'exPreCharter'), f), 2], ['Exchanges after first Charter', pMean(p => S(p, 'exPostCharter'), f), 2],
    ['Starting-village departures', pMean(p => S(p, 'starterDepartures'), f), 2], ['Starting-village returns', pMean(p => S(p, 'starterReturns'), f), 2],
    ['Dormancy from marketplace travel', pMean(p => S(p, 'dormantCitadel'), f), 2], ['Dormancy from education travel', pMean(p => S(p, 'dormantStudy'), f), 2],
  ]);
}
say('-- First City reached % by distance band --');
table(['Band', 'n', ...K.map(LAB)], BINS.map(b => [b, P.A1.filter(p => p.dbin === b).length, ...K.map(k => { const ps = P[k].filter(p => p.dbin === b); return f1(100 * ps.filter(p => p.firstCity != null).length / ps.length); })]));

// ------------------------------------------------------------------ J. abilities
say('== J. SPECIAL ABILITIES AND GUARDIANS ==');
const guardKey = x => x.startsWith('Guardian · ');
const magicAbility = new Set(); for (const a of archs) for (const [inst, w] of Object.entries(a.wedges)) if (PE.has(inst)) magicAbility.add(a.name + ' — ' + w.ability);
const abSum = (g, f) => Object.entries(g.abilityUse || {}).filter(([x]) => f(x)).reduce((t, [, v]) => t + v, 0);
vtable('Measurement (per game)', [
  ['Institutional ability activations', gMean(g => abSum(g, x => !guardKey(x))), 2], ['...magical (Monastery/Observatory)', gMean(g => abSum(g, x => magicAbility.has(x))), 2], ['...ordinary Institutions', gMean(g => abSum(g, x => !guardKey(x) && !magicAbility.has(x))), 2],
  ['Guardian activations', gMean(g => abSum(g, guardKey)), 2], ['Distinct abilities activated in a game', gMean(g => Object.keys(g.abilityUse || {}).length), 2],
  ['Activations per game-round', gRatio(g => abSum(g, () => true), g => g.rounds), 2], ['Paid (P/E) activations', gMean(g => g.players.reduce((t, p) => t + S(p, 'spellCasts'), 0)), 2], ['Activations blocked by unaffordable P/E cost', gMean(g => GS(g, 'abilityUnaffordable')), 2],
]);
{ const allAb = []; for (const a of archs) { for (const w of Object.values(a.wedges)) allAb.push(a.name + ' — ' + w.ability); allAb.push('Guardian · ' + a.guardianName); }
  const cover = k => { const used = new Set(), held = new Set(); for (const g of G[k]) { Object.keys(g.abilityUse || {}).forEach(x => used.add(x)); (g.held || []).forEach(x => held.add(x)); } return { used, neverHeld: allAb.filter(x => !held.has(x) && !used.has(x)).length, heldNot: allAb.filter(x => held.has(x) && !used.has(x)).length }; };
  const CV = K.map(cover);
  table(['Coverage across 400 games (82 abilities)', ...K.map(LAB)], [['Distinct abilities activated', ...CV.map(c => c.used.size)], ['...institutional (of 56)', ...CV.map(c => [...c.used].filter(x => !guardKey(x)).length)], ['...magical (of 14)', ...CV.map(c => [...c.used].filter(x => magicAbility.has(x)).length)], ['...Guardian (of 26)', ...CV.map(c => [...c.used].filter(guardKey).length)], ['Never held', ...CV.map(c => c.neverHeld)], ['Held but never activated', ...CV.map(c => c.heldNot)]]);
  const tot = k => { const t = {}; for (const g of G[k]) for (const [x, v] of Object.entries(g.abilityUse || {})) t[x] = (t[x] || 0) + v; return t; };
  const un = k => { const t = {}; for (const g of G[k]) for (const [x, v] of Object.entries(g.unaffordable || {})) t[x] = (t[x] || 0) + v; return t; };
  const AU = K.map(tot), UA = K.map(un);
  say('-- Resource-generating and converting abilities (activations, totals over 400 games) --');
  const RG = [['The Empty Vessel', 'generates'], ['Through the Cracks', 'generates'], ['Memory Returned to the Void', 'converts'], ['The Stories That Might Have Been', 'converts'], ['Return to Potential', 'converts'], ['The Supplies of Tomorrow', 'converts'], ['The Possible Made Practical', 'converts'], ['Prepared Storehouses', 'generates'], ['Manifestation of the Unmade', 'free foundation'], ['The Transparent Bargain', 'generates (on trade)'], ['The Promise of Tomorrow', 'generates'], ['Else Made Form', 'generates (paid)']];
  const nameOf = s => [...new Set(AU.flatMap(Object.keys).concat(allAb))].find(x => x.endsWith('— ' + s)) || s;
  table(['Ability', 'Type', ...K.map(LAB)], RG.map(([s, t]) => [nameOf(s), t, ...AU.map(u => u[nameOf(s)] || 0)]));
  say('-- Every ability: activations (A1, A5, B1, B5) and prevented by cost (A1, A5, B1, B5) --');
  const ks = ['A1', 'A5', 'B1', 'B5'];
  table(['Ability', ...ks.map(k => 'Act ' + LAB(k)), ...ks.map(k => 'Blocked ' + LAB(k))], [...new Set(AU.flatMap(Object.keys).concat(UA.flatMap(Object.keys)))].sort((a, b) => (AU[0][b] || 0) - (AU[0][a] || 0)).map(x => [x, ...ks.map(k => AU[I(k)][x] || 0), ...ks.map(k => UA[I(k)][x] || 0)])); }

// ------------------------------------------------------------------ K. situations
say('== K. SITUATION CARD PERFORMANCE ==');
const sitTot = k => { const t = {}; for (const g of G[k]) for (const [n, v] of Object.entries(g.sitStats || {})) { const x = t[n] = t[n] || { r: 0, none: 0, high: 0, hw: 0 }; x.r += v.reveals; x.none += v.noEligible; for (const i of v.highs || []) { x.high++; if (g.winner === i) x.hw++; } } return t; };
const ST = K.map(sitTot); const sk = (t, f) => Object.values(t).reduce((a, x) => a + x[f], 0);
table(['Measurement', ...K.map(LAB)], [['Cards revealed', ...ST.map(t => sk(t, 'r'))], ['Revealed per game', ...ST.map(t => f2(sk(t, 'r') / N))], ['Reveals with no eligible Cestor (%)', ...ST.map(t => f1(100 * sk(t, 'none') / sk(t, 'r')))]]);
vtable('Measurement (per game)', [
  ['Tokens gained directly from cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitGain'), 0)), 2], ['Tokens lost directly to cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitLoss'), 0)), 2],
  ['Production added by cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitProdGain'), 0)), 2], ['Production removed by cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitProdLoss'), 0)), 2],
  ['Free foundations granted', gMean(g => g.players.reduce((t, p) => t + S(p, 'freeFoundSit'), 0)), 2], ['Foundations destroyed', gMean(g => GS(g, 'foundationsDestroyed')), 2],
  ['Settlements removed', gMean(g => GS(g, 'settlementsRemoved')), 2], ['Tokens spent rebuilding', gMean(g => g.players.reduce((t, p) => t + S(p, 'rebuildSpend'), 0)), 2],
]);
say('-- Marketplace Situation Cards (#097–#104), totals over 400 games --');
{ const rows = [];
  for (const n of [97, 98, 99, 100, 101, 102, 103, 104]) {
    const card = CC.SITUATION_DECK.find(c => c.n === n);
    rows.push([`#${String(n).padStart(3, '0')} ${card.title}`, 'reveals', ...ST.map(t => (t[n] || { r: 0 }).r)]);
    if (card.fx && card.fx.roll) rows.push(['', 'no-eligible %', ...ST.map(t => t[n] ? f1(100 * t[n].none / t[n].r) : '—')]);
    rows.push(['', 'exchanges while active', ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'mktEx_' + n), 0))]);
    if ([97, 98, 102].includes(n)) {
      rows.push(['', 'exchanges at the card rate', ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'mktCardEx_' + n), 0))]);
      rows.push(['', 'tokens surrendered at card rate', ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'mktCardGive_' + n), 0))]);
      rows.push(['', 'tokens saved vs ordinary (− = extra)', ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'mktCardSaved_' + n), 0))]);
    }
    if (card.fx && card.fx.roll && card.fx.high) rows.push(['', 'high-roll Cestor won %', ...ST.map(t => t[n] && t[n].high ? f1(100 * t[n].hw / t[n].high) : '—')]);
  }
  table(['Card', 'Measure', ...K.map(LAB)], rows); }
say('-- Every card: reveals / no-effect % (dice cards) --');
table(['Card', ...K.map(LAB)], CC.SITUATION_DECK.map(c => [`#${String(c.n).padStart(3, '0')} ${c.title}`, ...ST.map(t => { const x = t[c.n] || { r: 0, none: 0 }; return c.fx && c.fx.roll ? `${x.r}/${f0(100 * x.none / Math.max(1, x.r))}%` : String(x.r); })]));

// ------------------------------------------------------------------ L. combat
say('== L. COMBAT AND OTHER STRATEGIC INTERACTION ==');
const inter = [['Attacks', 'attacks'], ['Mutual attacks', 'mutualAttacks'], ['Lord deaths', 'deaths'], ['Betrayals', 'betrayals'], ['Bridges constructed', 'bridges'], ['Ghost Villages created', 'ghostVillages'], ['Ghost Villages reclaimed', 'ghostReclaims']];
say('[Per game]'); vtable('Measurement', inter.map(([l, k]) => [l, gMean(g => GS(g, k)), 2]).concat([['Guardian activations', gMean(g => abSum(g, guardKey)), 2]]));
say('[Per 10 game-rounds]'); vtable('Measurement', inter.map(([l, k]) => [l, gRatio(g => 10 * GS(g, k), g => g.rounds), 2]));

// ------------------------------------------------------------------ M. duration
say('== M. GAME DURATION, COMPLETION AND STAGNATION ==');
table(['Measurement', ...K.map(LAB)], [
  ['Completed games', ...K.map(k => G[k].filter(done).length)], ['Unfinished games (cap)', ...K.map(k => G[k].filter(g => !done(g)).length)], ['Engine errors', ...K.map(k => G[k].filter(g => g.error).length)],
  ['Median length, all games (cap counted as ≥400)', ...K.map(k => f1(median(G[k].map(g => g.rounds))))], ['Mean length, all games (restricted at 400)', ...K.map(k => f2(mean(G[k].map(g => g.rounds))))],
  ['Mean length, completed games only', ...K.map(k => f2(mean(G[k].filter(done).map(g => g.rounds))))], ['Minimum', ...K.map(k => Math.min(...G[k].map(g => g.rounds)))], ['Maximum', ...K.map(k => Math.max(...G[k].map(g => g.rounds)))],
  ['First City in the game, median round', ...K.map(k => f1(median(G[k].map(firstCityG))))],
]);
const lenB = r => r <= 15 ? '≤15' : r <= 20 ? '16-20' : r <= 25 ? '21-25' : r <= 30 ? '26-30' : r <= 40 ? '31-40' : r <= 50 ? '41-50' : r < 400 ? '51-399' : '400 (cap)';
table(['Length (rounds)', ...K.map(LAB)], ['≤15', '16-20', '21-25', '26-30', '31-40', '41-50', '51-399', '400 (cap)'].map(b => [b, ...K.map(k => G[k].filter(g => lenB(g.rounds) === b).length)]));
say('-- Time to victory (Kaplan–Meier; unfinished games right-censored at the cap): share of games won by round R --');
table(['By round', ...K.map(LAB)], [15, 20, 25, 30, 40, 50, 75, 100, 400].map(R => [R, ...K.map(k => f1(100 * G[k].filter(g => done(g) && g.rounds <= R).length / N))]));
vtable('Measurement', [
  ['Games with ≥5 consecutive completed rounds without a foundation (%)', gMean(g => longestIdle(g) >= 5 ? 100 : 0), 1], ['Longest foundation-free run, mean rounds', gMean(longestIdle), 2],
  ['Share of completed rounds without a foundation (%)', gMean(idleShare), 1], ['Mean final VP, all Cestors', pMean(p => p.vp), 2], ['Non-winners finishing on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1],
  ['Cestors reaching first Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0), 1], ['Cestors reaching first City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1],
]);
table(['Final VP', ...K.map(LAB)], Array.from({ length: 11 }, (_, v) => [v, ...K.map(k => f1(100 * P[k].filter(p => p.vp === v).length / P[k].length) + '%')]));
{ const unf = K.flatMap(k => G[k].map((g, i) => [k, i, g]).filter(([, , g]) => !done(g)));
  say(`-- Unfinished games: ${unf.length} in total --`);
  if (unf.length) table(['Cond', 'Seed', 'VP', 'Charters', 'Cities', 'Lords', 'Treasury', 'Last milestone round', 'Drought at cap', 'Foundations in last 50 rounds', 'Unaffordable market Lord-rounds'], unf.map(([k, i, g]) => {
    const sl = g.settlementsLog || []; const last = Math.max(0, ...sl.map(s => Math.max(s.founded || 0, s.charteredAt || 0, s.cityAt || 0)));
    let dr = 0; for (let r = g.rounds; r >= 1 && !(g.foundByRound || {})[r]; r--) dr++;
    let f50 = 0; for (const [r, v] of Object.entries(g.foundByRound || {})) if (+r > g.rounds - 50) f50 += v;
    return [LAB(k), g.seed, g.players.map(p => p.vp).join('/'), sl.filter(s => s.charteredAt != null).length, GS(g, 'cities'), g.players.map(p => p.lords).join('/'), g.players.map(treas).join('/'), last, dr, f50, g.players.reduce((t, p) => t + S(p, 'exCannotAfford'), 0)]; })); }

// ------------------------------------------------------------------ N. secondary
say('== N. SECONDARY BALANCE ==');
vtable('Category', [...['Builder', 'Balanced', 'Warlord', 'Merchant'].map(x => wr(x, p => p.personality === x)), ...[0, 1, 2, 3].map(s => wr('Seat ' + (s + 1), p => p.seat === s)), wr('First Cestor', p => p.pos === 0)]);
say('-- Same winner as A1 (paired seeds) --'); table(['Condition', ...K.map(LAB)], [['Same winner as A1', ...K.map(k => G[k].filter((g, i) => g.winner === G.A1[i].winner).length)], ['Same winner as B1', ...K.map(k => G[k].filter((g, i) => g.winner === G.B1[i].winner).length)]]);

// ------------------------------------------------------------------ O. comparative
say('== O. COMPARATIVE SUMMARY: CONTROL, PLAYTESTS 002–006 AND SELECTED 007 CONDITIONS ==');
const SETS = [['Control', G.A1], ['PT002', loadOld('playtest-002/raw-experimental.json')], ['PT003', loadOld('playtest-003/raw-experimental.json')], ['PT004', loadOld('playtest-004/raw-experimental.json')], ['PT005', loadOld('playtest-005/raw-experimental.json')], ['PT006 C2', PT6.c2], ['PT006 C3', PT6.c3], ['007 1·6:1', G.A3], ['007 1·10:1', G.A5], ['007 2·6:1', G.B3], ['007 2·10:1', G.B5]];
const metrics = games => {
  const ps = games.flatMap(g => g.players.map(p => ({ won: g.winner === p.seat, cls: p.startClass, pe: PE.has(p.startInst), inst: p.startInst, arch: p.startArch, p, g })));
  const w_ = f => { const s = ps.filter(f); return 100 * s.filter(x => x.won).length / s.length; };
  const ws = key => { const t = {}; for (const x of ps) { const y = t[key(x)] = t[key(x)] || [0, 0]; y[0]++; if (x.won) y[1]++; } let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(q / n - m * m); };
  const w = games.filter(done); const used = new Set(); games.forEach(g => Object.keys(g.abilityUse || {}).forEach(k => used.add(k)));
  const has = k => games.some(g => g.players.some(p => p.stats[k] != null));
  return [100 * w.length / games.length, w_(x => x.cls === 'Face'), w_(x => x.cls === 'Edge'), w_(x => x.cls === 'Corner'), w_(x => x.cls === 'Face') - w_(x => x.cls === 'Corner'), ws(x => x.cls), ws(x => x.arch), ws(x => x.inst), w_(x => x.pe) - w_(x => !x.pe),
    median(ps.map(x => x.p.firstCharter)), median(games.map(firstCityG)), median(games.map(g => g.rounds)), mean(games.map(g => g.rounds)), mean(w.map(g => g.rounds - winnerP(g).firstCity)),
    100 * ps.filter(x => (x.p.stats.stampL2 || 0) + (x.p.stats.stampL3 || 0) > 0).length / ps.length, has('dormantRounds') ? mean(ps.map(x => x.p.stats.dormantRounds || 0)) : null,
    mean(ps.map(x => RES.reduce((t, k) => t + x.p.treasury[k], 0))), used.size, mean(games.map(g => GS(g, 'attacks'))), mean(games.map(g => GS(g, 'trades'))), has('exPhysical') ? mean(games.map(g => GS(g, 'exPhysical'))) : null,
    100 * ps.filter(x => !x.won && x.p.vp === 0).length / ps.filter(x => !x.won).length];
};
const ML = ['Games completed (%)', 'Face win %', 'Edge win %', 'Corner win %', 'Face − Corner gap', 'Class inequality (wSD)', 'Archetype inequality (wSD)', 'Stamp inequality (wSD)', 'Magical − ordinary', 'Median first Charter', 'Median first City in game', 'Median game length', 'Mean game length', 'Winner first City → victory, mean', 'Education beyond Initiate %', 'Dormant starting-village rounds', 'Unspent tokens per Cestor', 'Distinct abilities (of 82)', 'Attacks per game', 'Private trades per game', 'Citadel exchanges per game', 'Non-winners on 0 VP %'];
const MV = SETS.map(([, g]) => g ? metrics(g) : null);
table(['Measurement', ...SETS.map(s => s[0])], ML.map((l, i) => [l, ...MV.map(m => m && m[i] != null ? f1(m[i]) : 'n/a')]));
say('== P. TEN-CONDITION SUMMARY TABLE ==');
const summ = k => { const g = G[k], ps = P[k], w = g.filter(done);
  const ws = key => { const t = {}; for (const x of ps) { const y = t[key(x)] = t[key(x)] || [0, 0]; y[0]++; if (x.won) y[1]++; } let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(q / n - m * m); };
  const wr_ = f => 100 * ps.filter(p => f(p) && p.won).length / ps.filter(f).length;
  let gr = 0, rc = 0; for (const p of ps) { gr += gross(p); rc += recv(p); }
  const used = new Set(); g.forEach(x => Object.keys(x.abilityUse || {}).forEach(a => used.add(a)));
  return { 'Foundation cost': COST[k], 'Ordinary Citadel rate': RATE[k] + ':1', 'Actual mean effective rate': f2(gr / rc), 'Games completed %': f1(100 * w.length / N),
    'Face win %': f1(wr_(p => p.cls === 'Face')), 'Edge win %': f1(wr_(p => p.cls === 'Edge')), 'Corner win %': f1(wr_(p => p.cls === 'Corner')), 'Face − Corner gap': f1(wr_(p => p.cls === 'Face') - wr_(p => p.cls === 'Corner')),
    'Class inequality (wSD)': f1(ws(p => p.cls)), 'Archetype inequality (wSD)': f1(ws(p => p.startArch)), 'Stamp inequality (wSD)': f1(ws(p => p.inst)), 'Magical − ordinary': f1(wr_(p => p.pe) - wr_(p => !p.pe)),
    'First Charter reached %': f1(100 * ps.filter(p => p.firstCharter != null).length / ps.length), 'Median first Charter': f1(median(ps.map(p => p.firstCharter))), 'Median first City (Cestors)': f1(median(ps.map(p => p.firstCity))),
    'Mean game length': f2(mean(g.map(x => x.rounds))), 'Median game length': f1(median(g.map(x => x.rounds))),
    'Winner 1st → 10th City, mean': f2(mean(w.map(x => { const p = winnerP(x); return p.cityRounds[9] - p.cityRounds[0]; }))), 'Winner 5th → 10th City, mean': f2(mean(w.map(x => { const p = winnerP(x); return p.cityRounds[9] - p.cityRounds[4]; }))),
    'Education beyond Initiate %': f1(100 * ps.filter(advanced).length / ps.length), 'Additional Stamps per Cestor': f2(mean(ps.map(p => S(p, 'stampL1')))), 'Dormant starting-village rounds': f1(mean(ps.map(p => S(p, 'dormantRounds')))),
    'Citadel exchanges per game': f1(mean(g.map(x => GS(x, 'exPhysical')))), 'Citadel exchanges per 10 rounds': f2(10 * g.reduce((t, x) => t + GS(x, 'exPhysical'), 0) / g.reduce((t, x) => t + x.rounds, 0)),
    'Private trades per game': f2(mean(g.map(x => GS(x, 'trades')))), 'Private trades per 10 rounds': f2(10 * g.reduce((t, x) => t + GS(x, 'trades'), 0) / g.reduce((t, x) => t + x.rounds, 0)),
    'Net market loss per Cestor': f1((gr - rc) / ps.length), 'Unspent per Cestor': f1(mean(ps.map(treas))), 'Distinct abilities (of 82)': used.size,
    'Games with ≥5-round building drought %': f1(100 * g.filter(x => longestIdle(x) >= 5).length / N), 'Non-winners on 0 VP %': f1(100 * ps.filter(p => !p.won && p.vp === 0).length / ps.filter(p => !p.won).length) }; };
{ const SM = K.map(summ); table(['Measurement', ...K.map(LAB)], Object.keys(SM[0]).map(m => [m, ...SM.map(s => s[m])])); }
say('-- All 26 Archetypes across Control, PT002–006 and all ten PT007 conditions (unconditional win %) --');
{ const OLD = [['PT002', SETS[1][1]], ['PT003', SETS[2][1]], ['PT004', SETS[3][1]], ['PT005', SETS[4][1]], ['PT006 C3', PT6.c3]];
  const wrA = (games, id) => { const ps = games.flatMap(x => x.players.filter(p => p.startArch === id).map(p => x.winner === p.seat)); return 100 * ps.filter(Boolean).length / ps.length; };
  table(['Archetype', 'Class', 'n', ...OLD.map(o => o[0]), ...K.map(LAB)], archs.map(a => [a.name, a.cls, P.A1.filter(p => p.startArch === a.id).length, ...OLD.map(([, g]) => g ? f1(wrA(g, a.id)) : 'n/a'), ...K.map(k => f1(wrA(G[k], a.id)))]).sort((x, y) => +y[3 + OLD.length] - +x[3 + OLD.length])); }

fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n'));
console.log(out.length + ' lines written to analysis.txt');
