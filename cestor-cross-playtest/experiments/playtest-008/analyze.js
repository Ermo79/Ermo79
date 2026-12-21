#!/usr/bin/env node
/* AI Playtest 008 — The Municipal Acceleration Experiment: analysis of raw-A..D → analysis.txt.
   A = unlimited (control), B = 12, C = 8, D = 4 ordinary paid foundations per Cestor per Development. Seeds 5000–5399 everywhere.
   Uncertainty: paired bootstrap of whole seeds (all four games of a seed resampled together), seed 20261221; 2,000 resamples for
   primary outcomes, 1,000 for secondary rows. "*" = 95% interval excludes zero; "†" = the 99.17% interval (Bonferroni over the six
   pairwise comparisons) also excludes zero. Every statistic is a ratio of seed-level sums, so the bootstrap reweights seeds.
   Win rates are unconditional (denominator = starting Cestors). */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['A', 'B', 'C', 'D'];
const LIM = { A: 0, B: 12, C: 8, D: 4 };
const LAB = k => ({ A: 'Unlimited', B: 'Limit 12', C: 'Limit 8', D: 'Limit 4' })[k];
const COMP = [['B', 'A'], ['C', 'A'], ['D', 'A'], ['C', 'B'], ['D', 'C'], ['D', 'B']];
const CLAB = ([a, b]) => `${({ A: 'U', B: '12', C: '8', D: '4' })[a]}−${({ A: 'U', B: '12', C: '8', D: '4' })[b]}`;
const RAW = {}, G = {}; for (const k of K) { RAW[k] = JSON.parse(fs.readFileSync(path.join(__dirname, `raw-${k}.json`), 'utf8')); G[k] = RAW[k].games; }
const N = G.A.length;
const out = []; const say = (...a) => out.push(a.join(' '));
const PE = new Set(['Monastery', 'Observatory']); const RES = CC.RES;
const f0 = v => v == null || Number.isNaN(v) ? '—' : String(Math.round(v));
const f1 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1);
const f2 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 100) / 100).toFixed(2);
const FM = { 0: f0, 1: f1, 2: f2 };
const sgn = (v, d = 1) => v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + FM[d](Math.abs(v));
const median = a => { a = a.filter(v => v != null); if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => { a = a.filter(v => v != null && !Number.isNaN(v)); return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; };
const pctl = (a, q) => { a = a.filter(v => v != null).sort((x, y) => x - y); return a.length ? a[Math.floor(q * (a.length - 1))] : null; };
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
const S = (p, k) => (p.stats && p.stats[k]) || 0;
const GS = (g, k) => (g.stats && g.stats[k]) || 0;
const sumS = (p, prefix) => RES.reduce((t, r) => t + S(p, prefix + r), 0);
const treas = p => RES.reduce((t, r) => t + p.treasury[r], 0);
const done = g => g.winner != null;
const winnerP = g => g.players.find(p => p.seat === g.winner);
const firstCityG = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const firstCharterG = g => { const v = g.players.map(p => p.firstCharter).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const longestIdle = g => { let best = 0, run = 0; for (let r = 1; r < g.rounds; r++) { if (!(g.foundByRound || {})[r]) { run++; best = Math.max(best, run); } else run = 0; } return best; };
const idleShare = g => { let z = 0; for (let r = 1; r < g.rounds; r++) if (!(g.foundByRound || {})[r]) z++; return 100 * z / Math.max(1, g.rounds - 1); };
const exN = p => S(p, 'exPhysical') + S(p, 'exRemote');
const gross = p => sumS(p, 'citGive_'), recv = p => sumS(p, 'citGet_');
const tradeGive = p => sumS(p, 'tradeGive_');
const advanced = p => S(p, 'stampL2') + S(p, 'stampL3') > 0;
const maxRound = p => { const c = {}; let m = 0; for (const r of p.cityRounds || []) { c[r] = (c[r] || 0) + 1; m = Math.max(m, c[r]); } return m; };
const multiRounds = (p, n) => { const c = {}; for (const r of p.cityRounds || []) c[r] = (c[r] || 0) + 1; return Object.values(c).filter(v => v >= n).length; };
const CLS = ['Face', 'Edge', 'Corner'], LEV = ['Miasak', 'Egi', 'Solu'];
const GROUPS = CLS.flatMap(c => [`${c} · ordinary`, `${c} · P/E`]);
const BINS = ['0-10 MP', '11-15 MP', '16-20 MP', '21-25 MP', '26+ MP'];
const INSTN = CC.INSTS.map(i => i.name);
const archs = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
const STG = ['S1', 'S2', 'S3', 'S4'];
const STGL = { S1: 'Before own first Charter', S2: 'First Charter → first City', S3: 'After first City (Cities 1–4)', S4: 'After fifth City' };
// devLog entry: [round, stage 1-4, paid, free, treasury by type, vp, treasury before Development, retained, chartered municipalities,
//                municipal production this Development, capacity, pending conjurations, [Corner, Edge, Face] living Lords, enrolled Lords, levels so far]
const DL = p => p.devLog || [];
const tsum = a => a.reduce((t, x) => t + x, 0);

// ------------------------------------------------------------------ bootstrap engine
const rng = CC.makeRng(20261221);
const NB = 2000;
const CNT = Array.from({ length: NB }, () => { const c = new Float64Array(N); for (let i = 0; i < N; i++) c[Math.floor(rng() * N)]++; return c; });
const ONE = new Float64Array(N).fill(1);
const qq = (arr, p) => { const s = Float64Array.from(arr).sort(); return s[Math.floor(p * (s.length - 1))]; };
function evalStat(st, nb) {
  const names = Object.keys(st.parts);
  const arr = {}; for (const k of K) { arr[k] = {}; for (const nm of names) { const a = new Float64Array(N); for (let i = 0; i < N; i++) a[i] = st.parts[nm](k, i) || 0; arr[k][nm] = a; } }
  const sums = (k, c) => { const s = {}; for (const nm of names) { const a = arr[k][nm]; let t = 0; for (let i = 0; i < N; i++) t += a[i] * c[i]; s[nm] = t; } return s; };
  const pt = K.map(k => st.val(sums(k, ONE)));
  const bs = []; for (let b = 0; b < nb; b++) bs.push(K.map(k => st.val(sums(k, CNT[b]))));
  return { pt, bs };
}
const BONF = 0.05 / 6;
const ci = (E, f) => { const v = f(E.pt); const d = E.bs.map(f).filter(x => x != null && !Number.isNaN(x)); return { v, lo: d.length ? qq(d, .025) : null, hi: d.length ? qq(d, .975) : null, blo: d.length ? qq(d, BONF / 2) : null, bhi: d.length ? qq(d, 1 - BONF / 2) : null }; };
const mark = c => (c.lo > 0 || c.hi < 0 ? '*' : '') + (c.blo > 0 || c.bhi < 0 ? '†' : '');
const ciTxt = (c, dg = 1) => c.v == null || c.lo == null ? '—' : `${sgn(c.v, dg)} [${sgn(c.lo, dg)}, ${sgn(c.hi, dg)}]${mark(c)}`;
const I = k => K.indexOf(k);
const D = (a, b) => v => v[I(a)] == null || v[I(b)] == null ? null : v[I(a)] - v[I(b)];
const pMean = (getter, filter) => ({ parts: { n: (k, i) => PG[k][i].filter(p => (!filter || filter(p)) && getter(p) != null).length, s: (k, i) => PG[k][i].reduce((t, p) => t + ((!filter || filter(p)) && getter(p) != null ? getter(p) : 0), 0) }, val: s => s.n ? s.s / s.n : null });
const gMean = (getter, filter) => ({ parts: { n: (k, i) => { const g = G[k][i]; return (!filter || filter(g)) && getter(g) != null ? 1 : 0; }, s: (k, i) => { const g = G[k][i]; const v = (!filter || filter(g)) ? getter(g) : null; return v == null ? 0 : v; } }, val: s => s.n ? s.s / s.n : null });
const gRatio = (num, den) => ({ parts: { a: (k, i) => num(G[k][i], k), b: (k, i) => den(G[k][i], k) }, val: s => s.b ? s.a / s.b : null });
const pRatio = (num, den, filter) => ({ parts: { a: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? num(p, k) : 0), 0), b: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? den(p, k) : 0), 0) }, val: s => s.b ? s.a / s.b : null });
const winRate = filter => ({ parts: { n: (k, i) => PG[k][i].filter(filter).length, w: (k, i) => PG[k][i].filter(p => filter(p) && p.won).length }, val: s => s.n ? 100 * s.w / s.n : null });
const gapStat = (fa, fb) => ({ parts: { na: (k, i) => PG[k][i].filter(fa).length, wa: (k, i) => PG[k][i].filter(p => fa(p) && p.won).length, nb: (k, i) => PG[k][i].filter(fb).length, wb: (k, i) => PG[k][i].filter(p => fb(p) && p.won).length },
  val: s => s.na && s.nb ? 100 * (s.wa / s.na - s.wb / s.nb) : null });
const wsdStat = (keyFn, keys) => { const parts = {}; keys.forEach((key, j) => { parts['n' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key).length; parts['w' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key && p.won).length; });
  return { parts, val: s => { let n = 0, a = 0, q = 0; keys.forEach((_, j) => { const nn = s['n' + j]; if (!nn) return; const r = 100 * s['w' + j] / nn; n += nn; a += nn * r; q += nn * r * r; }); const m = a / n; return Math.sqrt(Math.max(0, q / n - m * m)); } }; };
// three comparisons against the control in secondary tables
const VH = first => [first, ...K.map(LAB), '12−U [CI]', '8−U [CI]', '4−U [CI]'];
function vrow(label, st, dg = 2, nb = 1000) { const E = evalStat(st, nb); return [label, ...E.pt.map(FM[dg]), ...[['B', 'A'], ['C', 'A'], ['D', 'A']].map(([a, b]) => ciTxt(ci(E, D(a, b)), dg))]; }
function vtable(first, rows) { table(VH(first), rows.map(([l, st, dg]) => vrow(l, st, dg))); }
// primary outcome block: all six comparisons with absolute and relative change
const PRIMARY = {};
function primary(label, st, dg = 2, pp = false) {
  const E = evalStat(st, NB);
  say(`### ${label}`);
  table(['Condition', ...K.map(LAB)], [['Value', ...E.pt.map(FM[dg])], ['Sample (denominator, summed over seeds)', ...K.map(k => { const nms = Object.keys(st.parts).filter(x => /^(n|b|n\d+)$/.test(x)); if (!nms.length) return '—'; let t = 0; for (const nm of nms) for (let i = 0; i < N; i++) t += st.parts[nm](k, i) || 0; return f0(t); })]]);
  table(['Comparison', pp ? 'Difference (pp) [95% CI]' : 'Difference [95% CI]', 'Relative change'], COMP.map(([a, b]) => { const c = ci(E, D(a, b)); const base = E.pt[I(b)]; return [CLAB([a, b]), ciTxt(c, dg), base ? `${sgn(100 * c.v / base, 1)}%` : '—']; }));
  PRIMARY[label] = { E, dg };
  return E;
}

// ------------------------------------------------------------------ 0. integrity
say('CESTOR CROSS — AI PLAYTEST 008 — ANALYSIS TABLES (generated by analyze.js)');
say(`Conditions: ${K.map(k => `${k} = ${LAB(k)}`).join('; ')}. Foundation cost 1, Citadel 3:1, 400 four-Cestor games each, seeds 5000–5399.`);
say('"U" = unlimited. "*" = 95% paired-bootstrap interval excludes zero; "†" = also excluded at the Bonferroni level for six comparisons (99.17%).'); say('');
say('== 0. DATA INTEGRITY ==');
const rr = key => K.map(k => RAW[k].config.rules[key] == null ? 0 : RAW[k].config.rules[key]);
table(['Check', ...K.map(LAB)], [
  ['Games run', ...K.map(k => G[k].length)], ['Engine errors', ...K.map(k => G[k].filter(g => g.error).length)], ['Unfinished (400-round cap)', ...K.map(k => G[k].filter(g => !done(g)).length)],
  ['foundationLimit (0 = unlimited)', ...rr('foundationLimit')], ['foundationCost', ...rr('foundationCost')], ['citadelRate', ...rr('citadelRate')], ['initiateOrdinaryMin', ...rr('initiateOrdinaryMin')], ['remoteCitadel', ...rr('remoteCitadel')], ['magicInitiateReduce', ...rr('magicInitiateReduce')], ['universalInitiate', ...rr('universalInitiate')],
  ['Setup signature identical to A', ...K.map(k => G[k].filter((g, i) => g.setupSignature === G.A[i].setupSignature).length)],
  ['Engine refusals of paid foundations at the limit (AI-independent enforcement; 0 = AI always stopped)', ...K.map(k => P[k].reduce((t, p) => t + S(p, 'foundLimitRefused'), 0))],
  ['Largest paid count in one Cestor-Development', ...K.map(k => Math.max(...P[k].map(p => S(p, 'cMaxDev'))))],
  ['Cestor-Developments above the limit (must be 0)', ...K.map(k => LIM[k] ? P[k].reduce((t, p) => t + DL(p).filter(e => e[2] > LIM[k]).length, 0) : '—')],
  ['Remote exchanges (must be 0)', ...K.map(k => G[k].reduce((t, g) => t + GS(g, 'exRemote'), 0))],
]);
say(`Simulator version: ${RAW.A.simVersion}. Runtimes (s): ${K.map(k => `${k} ${RAW[k].seconds.toFixed(0)}`).join(', ')}.`); say('');

// ------------------------------------------------------------------ 1. primary outcomes
say('== 1. PRIMARY OUTCOMES (2,000 paired whole-seed resamples; six pairwise comparisons) ==');
const w510 = g => { const p = winnerP(g); return p && p.cityRounds[9] != null ? p.cityRounds[9] - p.cityRounds[4] : null; };
const w110 = g => { const p = winnerP(g); return p && p.cityRounds[9] != null ? p.cityRounds[9] - p.cityRounds[0] : null; };
primary("Winner's fifth → tenth City interval, mean rounds (completed games)", gMean(w510), 2);
primary("Winner's first → tenth City interval, mean rounds (completed games)", gMean(w110), 2);
primary('First Municipal Charter in the game, mean round', gMean(firstCharterG), 2);
primary('First Municipal Charter, mean round per Cestor reaching one', pMean(p => p.firstCharter), 2);
primary('First City in the game, mean round', gMean(firstCityG), 2);
primary('First City, mean round per Cestor reaching one', pMean(p => p.firstCity), 2);
primary('Cestors reaching a Municipal Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0), 1, true);
primary('Cestors reaching a City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1, true);
primary('Non-winners finishing with 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1, true);
primary('Runner-up Victory Points (completed games)', gMean(g => done(g) ? Math.max(...g.players.filter(p => p.seat !== g.winner).map(p => p.vp)) : null), 2);
primary('Mean game duration (rounds)', gMean(g => g.rounds), 2);
primary('Paid foundations per Cestor-Development', pRatio(p => tsum(DL(p).map(e => e[2])), p => DL(p).length), 3 > 2 ? 2 : 2);
primary('Construction allowance utilization: paid ÷ (limit × Developments), % (limited conditions; U shows % of a 4-foundation allowance)', pRatio((p, k) => 100 * tsum(DL(p).map(e => e[2])), (p, k) => (LIM[k] || 4) * DL(p).length), 1);
primary('Unspent tokens at game end per Cestor', pMean(treas), 1);
primary('Class inequality (weighted SD of class win rates, pp)', wsdStat(p => p.cls, CLS), 2);
primary('Archetype inequality (weighted SD, 26 Archetypes, pp)', wsdStat(p => p.startArch, archs.map(a => a.id)), 2);
primary('Education beyond Initiate (% of Cestors)', pMean(p => advanced(p) ? 100 : 0), 1, true);
primary('Completed private trades per game', gMean(g => GS(g, 'trades')), 2);
primary('Development stagnation: games with ≥5 consecutive rounds without any foundation (%)', gMean(g => longestIdle(g) >= 5 ? 100 : 0), 1, true);
primary('Most Cities completed by one Cestor in one round, mean of each game\'s maximum', gMean(g => Math.max(...g.players.map(maxRound))), 2);

// ------------------------------------------------------------------ 2. construction allowance
say('== 2. CONSTRUCTION ALLOWANCE UTILIZATION ==');
say('[Per game]');
vtable('Measurement', [
  ['Paid foundations', gMean(g => g.players.reduce((t, p) => t + S(p, 'paidFound'), 0)), 2],
  ['Free foundations from Situation Cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'freeFoundSit'), 0)), 2],
  ['Free foundations from abilities (Manifestation of the Unmade)', gMean(g => g.players.reduce((t, p) => t + S(p, 'freeFoundAbility'), 0)), 2],
  ['Construction expenditure (tokens)', gMean(g => g.players.reduce((t, p) => t + S(p, 'buildSpend'), 0)), 2],
  ['Games in which the allowance prevented ≥1 affordable, placeable foundation (%)', gMean(g => g.players.some(p => S(p, 'dem_limit') > 0) ? 100 : 0), 1],
]);
say('[Per starting Cestor]');
vtable('Measurement', [
  ['Paid foundations', pMean(p => S(p, 'paidFound')), 2], ['...in villages', pMean(p => S(p, 'paidFound_village')), 2], ['...in Towns', pMean(p => S(p, 'paidFound_town')), 2],
  ['Replacement (rebuilt) foundations', pMean(p => S(p, 'rebuilt')), 2],
  ['Paid foundations per Cestor-Development', pRatio(p => tsum(DL(p).map(e => e[2])), p => DL(p).length), 2],
  ['Developments at the limit (% of Cestor-Developments)', pRatio((p, k) => LIM[k] ? 100 * DL(p).filter(e => e[2] >= LIM[k]).length : 0, p => DL(p).length), 2],
  ['Largest paid count in one Development', pMean(p => S(p, 'cMaxDev')), 2],
  ['Tokens retained because the allowance blocked otherwise affordable, placeable foundations', pMean(p => STG.reduce((t, s) => t + S(p, 'cRetained_' + s), 0)), 2],
]);
{ // exhaustion and requested-foundation accounting
  const rows = [];
  rows.push(['Cestors exhausting the allowance ≥1 time (%)', ...K.map(k => LIM[k] ? f1(100 * P[k].filter(p => DL(p).some(e => e[2] >= LIM[k])).length / P[k].length) : '—')]);
  rows.push(['Cestor-Developments exhausting the allowance (%)', ...K.map(k => LIM[k] ? f2(100 * tsum(P[k].map(p => DL(p).filter(e => e[2] >= LIM[k]).length)) / tsum(P[k].map(p => DL(p).length))) : '—')]);
  rows.push(['Mean utilization per Cestor-Development (paid ÷ limit, %)', ...K.map(k => LIM[k] ? f1(100 * mean(P[k].flatMap(p => DL(p).map(e => e[2] / LIM[k])))) : '—')]);
  rows.push(['Median utilization per Cestor-Development (%)', ...K.map(k => LIM[k] ? f1(100 * median(P[k].flatMap(p => DL(p).map(e => e[2] / LIM[k])))) : '—')]);
  rows.push(['Median utilization, Developments with ≥1 paid foundation (%)', ...K.map(k => LIM[k] ? f1(100 * median(P[k].flatMap(p => DL(p).filter(e => e[2] > 0).map(e => e[2] / LIM[k])))) : '—')]);
  for (const t of [4, 8, 12]) rows.push([`Cestor-Developments with ≥${t} paid foundations (%)`, ...K.map(k => f2(100 * tsum(P[k].map(p => DL(p).filter(e => e[2] >= t).length)) / tsum(P[k].map(p => DL(p).length))))]);
  rows.push(['Most paid foundations by one Cestor in one Development', ...K.map(k => Math.max(...P[k].map(p => S(p, 'cMaxDev'))))]);
  table(['Allowance measurement', ...K.map(LAB)], rows);
  say('-- Distribution of paid foundations per Cestor-Development (% of Cestor-Developments) --');
  const binsP = [[0, 0], [1, 3], [4, 4], [5, 7], [8, 8], [9, 11], [12, 12], [13, 19], [20, 99]];
  table(['Paid in the Development', ...K.map(LAB)], binsP.map(([a, b]) => [a === b ? String(a) : `${a}–${b === 99 ? '+' : b}`, ...K.map(k => { const all = P[k].flatMap(p => DL(p).map(e => e[2])); return f2(100 * all.filter(v => v >= a && v <= b).length / all.length); })]));
  say('-- Construction requests and outcomes. Unique = distinct (settlement, missing type) pairs over the game, each counted once per outcome; instances = per Development --');
  const cats = [['requested', 'Requested (any outcome)'], ['installed', 'Installed'], ['resources', 'Prevented by insufficient resources'], ['limit', 'Prevented exclusively by the construction allowance'], ['placement', 'Prevented by placement (no legal ring cell)'], ['sponsorship', 'Prevented by missing sponsorship (sponsor absent)'], ['sponsorshipStudy', '...sponsor absent because enrolled in education'], ['situation', 'Prevented by a Situation prohibition'], ['other', 'Other failure']];
  table(['Per Cestor: unique pairs / Development instances', ...K.map(LAB)], cats.map(([c, l]) => [l, ...K.map(k => `${f2(mean(P[k].map(p => S(p, 'demU_' + c))))} / ${c === 'requested' ? '—' : f2(mean(P[k].map(p => S(p, 'dem_' + c))))}`)]));
  table(['Allowance-blocked pairs (per Cestor)', ...K.map(LAB)], [
    ['Distinct pairs ever blocked by the allowance', ...K.map(k => f2(mean(P[k].map(p => S(p, 'limUniquePairs')))))],
    ['...installed in a later Development (deferred)', ...K.map(k => f2(mean(P[k].map(p => S(p, 'limDeferredInstalled')))))],
    ['...never installed (game ended first)', ...K.map(k => f2(mean(P[k].map(p => S(p, 'limUniquePairs') - S(p, 'limDeferredInstalled')))))],
    ['Allowance-blocked pairs as % of unique requested pairs', ...K.map(k => f2(100 * tsum(P[k].map(p => S(p, 'demU_limit'))) / tsum(P[k].map(p => S(p, 'demU_requested')))))],
    ['Allowance-blocked instances as % of all Development instances considered', ...K.map(k => { const all = P[k].reduce((t, p) => t + ['installed', 'resources', 'limit', 'placement', 'sponsorship', 'sponsorshipStudy', 'situation', 'other'].reduce((u, c) => u + S(p, 'dem_' + c), 0), 0); return f2(100 * tsum(P[k].map(p => S(p, 'dem_limit'))) / all); })],
    ['Allowance-blocked instances at Towns (% of blocked)', ...K.map(k => { const b = tsum(P[k].map(p => S(p, 'dem_limit'))); return b ? f1(100 * tsum(P[k].map(p => S(p, 'demTown_limit'))) / b) : '—'; })],
  ]);
}
say('-- Utilization by the Cestor\'s own developmental stage --');
{ const rows = [];
  for (const s of STG) {
    rows.push([`${STGL[s]}: Cestor-Developments per Cestor`, ...K.map(k => f2(mean(P[k].map(p => S(p, 'cDev_' + s)))))]);
    rows.push(['  paid foundations per Development', ...K.map(k => f2(tsum(P[k].map(p => S(p, 'cPaid_' + s))) / Math.max(1, tsum(P[k].map(p => S(p, 'cDev_' + s))))))]);
    rows.push(['  utilization of the allowance (%)', ...K.map(k => LIM[k] ? f1(100 * tsum(P[k].map(p => S(p, 'cPaid_' + s))) / Math.max(1, LIM[k] * tsum(P[k].map(p => S(p, 'cDev_' + s))))) : '—')]);
    rows.push(['  Developments at the limit (%)', ...K.map(k => LIM[k] ? f2(100 * tsum(P[k].map(p => S(p, 'cAtLimit_' + s))) / Math.max(1, tsum(P[k].map(p => S(p, 'cDev_' + s))))) : '—')]);
    for (const t of [4, 8, 12]) rows.push([`  Developments with ≥${t} paid (%)`, ...K.map(k => f2(100 * tsum(P[k].map(p => S(p, `cGe${t}_` + s))) / Math.max(1, tsum(P[k].map(p => S(p, 'cDev_' + s))))))]);
    rows.push(['  allowance-blocked instances per Cestor', ...K.map(k => f2(mean(P[k].map(p => S(p, 'dem_limit_' + s)))))]);
    rows.push(['  tokens retained by the allowance per Cestor', ...K.map(k => f2(mean(P[k].map(p => S(p, 'cRetained_' + s)))))]);
    rows.push(['  free foundations per Cestor', ...K.map(k => f2(mean(P[k].map(p => S(p, 'cFree_' + s)))))]);
  }
  table(['Stage (own milestones)', ...K.map(LAB)], rows);
  say('-- Stage in which each Cestor first reached its allowance (% of Cestors; limited conditions) --');
  table(['First binding stage', ...K.slice(1).map(LAB)], [...STG.map(s => [STGL[s], ...K.slice(1).map(k => f1(100 * P[k].filter(p => { const e = DL(p).find(e => e[2] >= LIM[k]); return e && e[1] === +s[1]; }).length / P[k].length))]), ['Never', ...K.slice(1).map(k => f1(100 * P[k].filter(p => !DL(p).some(e => e[2] >= LIM[k])).length / P[k].length))]]);
  say('-- In the unlimited control: share of each stage\'s Cestor-Developments that would have exceeded each limit --');
  table(['Stage', '>4 paid', '>8 paid', '>12 paid'], STG.map(s => { const e = P.A.flatMap(p => DL(p).filter(x => x[1] === +s[1])); return [STGL[s], ...[4, 8, 12].map(t => f2(100 * e.filter(x => x[2] > t).length / Math.max(1, e.length)) + '%')]; }));
}

// ------------------------------------------------------------------ 3. early development
say('== 3. EARLY ECONOMIC DEVELOPMENT ==');
for (const [label, f] of [['All Cestors', () => true], ['Corner · ordinary', p => p.grp === 'Corner · ordinary'], ['Distant (21+ MP to the Citadel or no legal route)', p => ['21-25 MP', '26+ MP', 'no legal route'].includes(p.dbin)], ['Face', p => p.cls === 'Face']]) {
  say(`[${label}]`);
  vtable('Measurement (per Cestor)', [
    ['Resources produced, rounds 1-5', pMean(p => S(p, 'prodR5'), f), 2], ['Resources produced, rounds 1-10', pMean(p => S(p, 'prodR10'), f), 2],
    ['Zero-production rounds', pMean(p => S(p, 'zeroProdRounds'), f), 2], ['Zero-production rounds within rounds 1-10', pMean(p => S(p, 'zeroProdR10'), f), 2],
    ['Dormant starting-village rounds', pMean(p => S(p, 'dormantRounds'), f), 2], ['Production lost to Lord absence (tokens)', pMean(p => S(p, 'dormantLost'), f), 2],
    ['Levels beyond Initiate before first Charter', pMean(p => S(p, 'eduPreCharter'), f), 2],
    ['Allowance-blocked instances before own first Charter', pMean(p => S(p, 'dem_limit_S1'), f), 2], ['Allowance-blocked instances, first Charter → first City', pMean(p => S(p, 'dem_limit_S2'), f), 2],
    ['Cestors blocked by the allowance before own first Charter (%)', pMean(p => S(p, 'dem_limit_S1') > 0 ? 100 : 0, f), 1], ['Cestors blocked between first Charter and first City (%)', pMean(p => S(p, 'dem_limit_S2') > 0 ? 100 : 0, f), 1],
    ['Reached first Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0, f), 1], ['Reached first City (%)', pMean(p => p.firstCity != null ? 100 : 0, f), 1],
  ]);
}
const MS = (label, key, f) => [label, P.A.filter(f).length, ...K.map(k => { const ps = P[k].filter(f); const v = ps.map(p => typeof key === 'function' ? key(p) : p[key]).filter(x => x != null); return `${f1(100 * v.length / ps.length)}% / ${f1(median(v))}`; })];
const SEG = [['All Cestors', () => true], ...CLS.map(c => [c, p => p.cls === c]), ...GROUPS.map(g => [g, p => p.grp === g])];
for (const [t, key] of [['Fourth distinct type held', 'fourthType'], ['Quantity-aware Charter readiness', 'charterReady'], ['First Municipal Charter', 'firstCharter'], ['First City', 'firstCity'], ['First Practitioner (own)', 'firstL2']]) {
  say(`-- ${t}: reached % / median round among those reaching it --`); table(['Group', 'n', ...K.map(LAB)], SEG.map(([l, f]) => MS(l, key, f)));
}
say('-- Paired milestone timing: the same Cestor (seed, seat) in the limited condition vs unlimited, among Cestors reaching the milestone in both --');
table(['Milestone · comparison', 'Pairs', 'Mean change (rounds)', 'Later (%)', 'Same round (%)', 'Earlier (%)', 'Reached only in U', 'Reached only in limited'], ['firstCharter', 'firstCity'].flatMap(key => K.slice(1).map(k => {
  let pairs = 0, d = 0, later = 0, same = 0, earlier = 0, onlyU = 0, onlyL = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) { const a = G.A[i].players[j][key], b = G[k][i].players[j][key];
    if (a != null && b != null) { pairs++; d += b - a; if (b > a) later++; else if (b === a) same++; else earlier++; } else if (a != null) onlyU++; else if (b != null) onlyL++; }
  return [`${key === 'firstCharter' ? 'First Charter' : 'First City'} · ${LAB(k)} − U`, pairs, sgn(d / pairs, 2), f1(100 * later / pairs), f1(100 * same / pairs), f1(100 * earlier / pairs), onlyU, onlyL]; })));
say('-- Medians of intervals (rounds; Cestors reaching both) --');
table(['Interval', ...K.map(LAB)], [['Fourth type → readiness', p => p.fourthType, p => p.charterReady], ['Readiness → first Charter', p => p.charterReady, p => p.firstCharter], ['First Charter → first City', p => p.firstCharter, p => p.firstCity]].map(([l, a, b]) => [l, ...K.map(k => f1(median(P[k].filter(p => a(p) != null && b(p) != null).map(p => b(p) - a(p)))))]));
say('-- First Charter and first City by distance band: reached % / median --');
table(['Band', 'n', ...K.map(LAB)], BINS.map(b => MS(`${b} · Charter`, 'firstCharter', p => p.dbin === b)).concat(BINS.map(b => MS(`${b} · City`, 'firstCity', p => p.dbin === b))));
say('-- Fate of the starting village at game end (Cestors) --');
table(['Outcome', ...K.map(LAB)], ['chartered', 'village', 'ghost', 'removed'].map(o => [o, ...K.map(k => P[k].filter(p => p.starterFate === o).length)]));

// ------------------------------------------------------------------ 4. City progression
say('== 4. MUNICIPAL ACCELERATION AND CITY PROGRESSION (eventual winner, completed games) ==');
{ const W = k => G[k].filter(done).map(winnerP);
  say('-- Complete ten-City progression: round of the winner\'s k-th City, mean / median --');
  table(['City', ...K.map(LAB)], Array.from({ length: 10 }, (_, j) => [`City ${j + 1}`, ...K.map(k => { const v = W(k).map(p => p.cityRounds[j]); return `${f2(mean(v))} / ${f1(median(v))}`; })]));
  say('-- Intervals between the winner\'s consecutive Cities: mean / median --');
  table(['Interval', ...K.map(LAB)], [...Array.from({ length: 9 }, (_, j) => [`${j + 1} → ${j + 2}`, j, j + 1]), ['1 → 5', 0, 4], ['5 → 10', 4, 9], ['1 → 10', 0, 9]].map(([l, a, b]) => [l, ...K.map(k => { const v = W(k).filter(p => p.cityRounds[b] != null).map(p => p.cityRounds[b] - p.cityRounds[a]); return `${f2(mean(v))} / ${f1(median(v))}`; })]));
  say('-- Paired change in each consecutive interval vs unlimited (mean rounds [95% CI], 1,000 resamples) --');
  table(['Interval', '12−U', '8−U', '4−U'], [...Array.from({ length: 9 }, (_, j) => [`${j + 1} → ${j + 2}`, j, j + 1]), ['1 → 5', 0, 4], ['5 → 10', 4, 9]].map(([l, a, b]) => { const E = evalStat(gMean(g => { const p = winnerP(g); return p && p.cityRounds[b] != null ? p.cityRounds[b] - p.cityRounds[a] : null; }), 1000); return [l, ...[['B', 'A'], ['C', 'A'], ['D', 'A']].map(([x, y]) => ciTxt(ci(E, D(x, y)), 2))]; }));
  table(['Winner measurement', ...K.map(LAB)], [
    ['Winner: own first City → victory, mean rounds', ...K.map(k => f2(mean(G[k].filter(done).map(g => g.rounds - winnerP(g).firstCity))))],
    ['Winner: Cities per round after own first City, mean', ...K.map(k => f2(mean(G[k].filter(done).map(g => { const p = winnerP(g); const d = g.rounds - p.firstCity; return d > 0 ? (p.cityRounds.length - 1) / d : null; }))))],
    ['Winner: rounds with ≥1 City after the first City, mean', ...K.map(k => f2(mean(W(k).map(p => new Set(p.cityRounds.slice(1)).size))))],
    ['Winner: largest one-round City count, mean', ...K.map(k => f2(mean(W(k).map(maxRound))))],
    ['Winner: rounds completing ≥2 Cities, mean', ...K.map(k => f2(mean(W(k).map(p => multiRounds(p, 2)))))],
    ['Winner: rounds completing ≥3 Cities, mean', ...K.map(k => f2(mean(W(k).map(p => multiRounds(p, 3)))))],
    ['Winner: share of the ten Cities completed in multi-City rounds (%)', ...K.map(k => f1(mean(W(k).map(p => { const c = {}; p.cityRounds.forEach(r => c[r] = (c[r] || 0) + 1); return 100 * Object.values(c).filter(v => v >= 2).reduce((t, v) => t + v, 0) / p.cityRounds.length; }))))],
    ['Most Cities by one Cestor in one round (max over 400 games)', ...K.map(k => Math.max(...P[k].map(maxRound)))],
    ['Mean of each game\'s largest one-round City count (any Cestor)', ...K.map(k => f2(mean(G[k].map(g => Math.max(...g.players.map(maxRound))))))],
    ['Cestor-rounds completing ≥2 Cities, per game', ...K.map(k => f2(mean(G[k].map(g => g.players.reduce((t, p) => t + multiRounds(p, 2), 0)))))],
    ['Cestor-rounds completing ≥5 Cities, per game', ...K.map(k => f2(mean(G[k].map(g => g.players.reduce((t, p) => t + multiRounds(p, 5), 0)))))],
    ['Games with any Cestor completing ≥5 Cities in one round (%)', ...K.map(k => f1(100 * G[k].filter(g => g.players.some(p => maxRound(p) >= 5)).length / N))],
  ]);
  say('-- Distribution of Cities completed per Cestor-round with ≥1 City (% of such rounds) --');
  table(['Cities in the round', ...K.map(LAB)], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => [n, ...K.map(k => { const all = P[k].flatMap(p => { const c = {}; (p.cityRounds || []).forEach(r => c[r] = (c[r] || 0) + 1); return Object.values(c); }); return f2(100 * all.filter(v => v === n).length / all.length); })]));
  say('-- Winner\'s treasury at the end of the Development of its k-th City (tokens) and paid foundations in that Development, mean --');
  const atCity = (p, j, idx) => { const r = p.cityRounds[j]; const e = DL(p).find(x => x[0] === r); return e ? (idx === 4 ? tsum(e[4]) : e[idx]) : null; };
  table(['City', ...K.map(k => LAB(k) + ' treasury'), ...K.map(k => LAB(k) + ' paid')], [0, 2, 4, 6, 8, 9].map(j => [`City ${j + 1}`, ...K.map(k => f1(mean(W(k).map(p => atCity(p, j, 4))))), ...K.map(k => f2(mean(W(k).map(p => atCity(p, j, 2)))))]));
  say('-- Winner\'s Towns awaiting completion (chartered, not yet a City) and chartered municipalities at its 1st / 5th City Development, mean --');
  table(['Measurement', ...K.map(LAB)], [0, 4].map(j => [`Chartered municipalities at City ${j + 1}`, ...K.map(k => f2(mean(W(k).map(p => atCity(p, j, 8)))))]));
}

// ------------------------------------------------------------------ 5. municipal feedback
say('== 5. MUNICIPAL ECONOMIC FEEDBACK ==');
const endTowns = (g, p) => (g.settlementsLog || []).filter(s => s.owner === p.seat && s.charteredAt != null && s.cityAt == null && s.removedAt == null).length;
const endVill = (g, p) => (g.settlementsLog || []).filter(s => s.owner === p.seat && s.kind === 'village' && s.charteredAt == null && s.removedAt == null).length;
vtable('Measurement (per game)', [
  ['Municipal Charters', gMean(g => GS(g, 'charters')), 2], ['Cities', gMean(g => GS(g, 'cities')), 2], ['Cities per game-round', gRatio(g => GS(g, 'cities'), g => g.rounds), 3 > 2 ? 2 : 2],
  ['Towns remaining incomplete at game end', gMean(g => g.players.reduce((t, p) => t + endTowns(g, p), 0)), 2], ['Villages remaining unchartered at game end', gMean(g => g.players.reduce((t, p) => t + endVill(g, p), 0)), 2],
  ['Villages founded through Lord sponsorship (Claims)', gMean(g => GS(g, 'villages')), 2], ['Lords conjured', gMean(g => GS(g, 'conjured')), 2],
]);
say('Villages established through City sponsorship: not implemented by the simulator (the Rulebook\'s City-sponsored neighbouring village is unsupported), 0 in every condition.');
vtable('Measurement (per Cestor)', [
  ['Municipal production, whole game', pMean(p => sumS(p, 'muni_')), 1],
  ...STG.map(s => [`Municipal production — ${STGL[s]}`, pMean(p => tsum(DL(p).filter(e => e[1] === +s[1]).map(e => e[9]))), 1]),
  ['Chartered municipalities, averaged over Developments', pRatio(p => tsum(DL(p).map(e => e[8])), p => DL(p).length), 2],
  ['Municipal production per chartered municipality per Development', pRatio(p => tsum(DL(p).map(e => e[9])), p => tsum(DL(p).map(e => e[8]))), 2],
  ['Treasury before Development (start of the phase), mean', pRatio(p => tsum(DL(p).map(e => e[6] || 0)), p => DL(p).length), 1],
  ['Treasury after Development, mean', pRatio(p => tsum(DL(p).map(e => tsum(e[4]))), p => DL(p).length), 1],
  ['Lord capacity, averaged over Developments', pRatio(p => tsum(DL(p).map(e => e[10])), p => DL(p).length), 2],
  ['Pending conjurations, averaged over Developments', pRatio(p => tsum(DL(p).map(e => e[11])), p => DL(p).length), 3 > 2 ? 2 : 2],
  ['Lords conjured', pMean(p => S(p, 'conjured')), 2],
  ['Living Corner Lords, averaged over Developments', pRatio(p => tsum(DL(p).map(e => e[12][0])), p => DL(p).length), 2],
  ['Living Edge Lords, averaged', pRatio(p => tsum(DL(p).map(e => e[12][1])), p => DL(p).length), 2],
  ['Living Face Lords, averaged', pRatio(p => tsum(DL(p).map(e => e[12][2])), p => DL(p).length), 2],
]);
say('-- Net treasury change across a Development (after − before), mean tokens, and % of Cestor-Developments that end richer, by stage --');
table(['Stage', ...K.map(k => LAB(k) + ' Δ'), ...K.map(k => LAB(k) + ' % richer')], STG.map(s => [STGL[s], ...K.map(k => { const e = P[k].flatMap(p => DL(p).filter(x => x[1] === +s[1] && x[6] != null)); return f1(mean(e.map(x => tsum(x[4]) - x[6]))); }),
  ...K.map(k => { const e = P[k].flatMap(p => DL(p).filter(x => x[1] === +s[1] && x[6] != null)); return f1(100 * e.filter(x => tsum(x[4]) > x[6]).length / Math.max(1, e.length)); })]));

// ------------------------------------------------------------------ 6. resources
say('== 6. RESOURCE ACCUMULATION AND ECONOMIC MANAGEMENT (per Cestor) ==');
vtable('Measurement', [
  ['Total resources produced', pMean(p => S(p, 'produced')), 1], ['Spent constructing foundations', pMean(p => S(p, 'buildSpend')), 1],
  ['Surrendered at the Citadel (gross)', pMean(gross), 1], ['Net removed by Citadel exchanges', pMean(p => gross(p) - recv(p)), 1],
  ['Given in private trades', pMean(tradeGive), 2], ['Paid for abilities (Potential + Essence)', pMean(p => sumS(p, 'abilityPay_')), 2],
  ['Spent on bridges (bridges × 6)', pMean(p => S(p, 'bridges') * 6), 2], ['Lost directly to Situations', pMean(p => S(p, 'sitLoss')), 2], ['Gained directly from Situations', pMean(p => S(p, 'sitGain')), 2],
  ['Unspent at game end', pMean(treas), 1], ['Unspent as % of produced', pMean(p => S(p, 'produced') ? 100 * treas(p) / S(p, 'produced') : null), 1],
  ['Average treasury after Development (whole game)', pMean(p => S(p, 'treasSum') / Math.max(1, S(p, 'devRounds'))), 1],
  ...STG.map(s => [`Average treasury after Development — ${STGL[s]}`, pRatio(p => tsum(DL(p).filter(e => e[1] === +s[1]).map(e => tsum(e[4]))), p => DL(p).filter(e => e[1] === +s[1]).length), 1]),
  ['Rounds with enough tokens overall but none of any missing type in sufficient number (mismatch)', pMean(p => S(p, 'mismatchRounds')), 2],
  ['Rounds holding no missing type at all (shortage)', pMean(p => S(p, 'shortageRounds')), 2],
  ['Developments with nothing left to build (all owned settlements complete or Cities)', pMean(p => S(p, 'cIdle_nothingMissing')), 2],
  ['Tokens retained because the allowance blocked construction (cumulative per Development)', pMean(p => STG.reduce((t, s) => t + S(p, 'cRetained_' + s), 0)), 2],
]);
say('-- Treasury after Development across all Cestor-Developments: percentiles by stage (tokens) --');
table(['Stage · condition', 'P10', 'P50', 'P75', 'P90', 'P99', 'Max'], STG.flatMap(s => K.map(k => { const v = P[k].flatMap(p => DL(p).filter(e => e[1] === +s[1]).map(e => tsum(e[4]))); return [`${STGL[s]} · ${LAB(k)}`, ...[.1, .5, .75, .9, .99].map(q => f0(pctl(v, q))), v.length ? Math.max(...v) : '—']; })));
say('-- Unspent tokens at game end (per Cestor): percentiles --');
table(['Condition', 'P10', 'P25', 'P50', 'P75', 'P90', 'Max'], K.map(k => { const v = P[k].map(treas); return [LAB(k), ...[.1, .25, .5, .75, .9].map(q => f0(pctl(v, q))), Math.max(...v)]; }));
say('-- Mean treasury after Development by discipline and stage (tokens) --');
table(['Discipline · stage', ...K.map(LAB)], RES.flatMap((r, ri) => ['S1', 'S3', 'S4'].map(s => [`${r} · ${STGL[s]}`, ...K.map(k => f1(mean(P[k].flatMap(p => DL(p).filter(e => e[1] === +s[1]).map(e => e[4][ri])))))])));
say('-- Unspent at end by discipline (per Cestor) --');
table(['Discipline', ...K.map(LAB)], RES.map(r => [r, ...K.map(k => f1(mean(P[k].map(p => p.treasury[r]))))]));

// ------------------------------------------------------------------ 7. VP
say('== 7. COMPETITIVE PARTICIPATION AND VICTORY POINT DISTRIBUTION ==');
const places = g => g.players.map(p => p.vp).sort((a, b) => b - a);
vtable('Measurement', [
  ['Mean non-winner VP', pMean(p => p.vp, p => !p.won), 2], ['Runner-up VP (completed games)', gMean(g => done(g) ? places(g)[1] : null), 2], ['Third-place VP', gMean(g => done(g) ? places(g)[2] : null), 2], ['Fourth-place VP', gMean(g => done(g) ? places(g)[3] : null), 2],
  ['Non-winners on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1], ['Cestors with ≥1 City (%)', pMean(p => p.vp >= 1 ? 100 : 0), 1], ['Cestors with ≥2 Cities (%)', pMean(p => p.vp >= 2 ? 100 : 0), 1], ['Cestors with ≥1 Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0), 1],
  ['Non-winners with ≥1 City (%)', pMean(p => p.vp >= 1 ? 100 : 0, p => !p.won), 1], ['Non-winners with ≥1 Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0, p => !p.won), 1],
  ['VP gap, first − second (completed games)', gMean(g => done(g) ? places(g)[0] - places(g)[1] : null), 2], ['VP gap, first − fourth', gMean(g => done(g) ? places(g)[0] - places(g)[3] : null), 2],
  ['First Cestor to found a City wins (%)', gMean(g => { if (!done(g)) return null; const fc = firstCityG(g); const w = g.players.filter(p => p.firstCity === fc); return w.some(p => p.seat === g.winner) ? 100 / w.length * w.filter(p => p.seat === g.winner).length : 0; }), 1],
  ['VP-leadership changes per game (strict leader changes)', gMean(g => { const ev = []; g.players.forEach(p => (p.cityRounds || []).forEach(r => ev.push([r, p.seat]))); ev.sort((a, b) => a[0] - b[0]); const v = [0, 0, 0, 0]; let lead = null, ch = 0;
    let i = 0; while (i < ev.length) { const r = ev[i][0]; while (i < ev.length && ev[i][0] === r) { v[ev[i][1]]++; i++; } const m = Math.max(...v); const l = v.filter(x => x === m).length === 1 ? v.indexOf(m) : null; if (l != null && l !== lead) { if (lead != null) ch++; lead = l; } } return ch; }), 2],
]);
say('-- Final VP of every starting Cestor (% of Cestors) --');
table(['Final VP', ...K.map(LAB)], Array.from({ length: 11 }, (_, v) => [v, ...K.map(k => f1(100 * P[k].filter(p => p.vp === v).length / P[k].length) + '%')]));
say('-- Victory Points of the other Cestors when the eventual winner completes its k-th City (completed games): mean of the three; runner-up at that moment; % of the three with ≥1 VP --');
{ const vpAt = (g, seat, r) => g.players.find(p => p.seat === seat).cityRounds.filter(x => x <= r).length;
  table(['Winner\'s City', ...K.map(k => LAB(k) + ' mean'), ...K.map(k => LAB(k) + ' best other'), ...K.map(k => LAB(k) + ' ≥1 VP %')], [0, 2, 4, 6, 8, 9].map(j => [`City ${j + 1}`,
    ...K.map(k => f2(mean(G[k].filter(done).flatMap(g => { const w = winnerP(g); const r = w.cityRounds[j]; return g.players.filter(p => p.seat !== g.winner).map(p => vpAt(g, p.seat, r)); })))),
    ...K.map(k => f2(mean(G[k].filter(done).map(g => { const w = winnerP(g); const r = w.cityRounds[j]; return Math.max(...g.players.filter(p => p.seat !== g.winner).map(p => vpAt(g, p.seat, r))); })))),
    ...K.map(k => f1(100 * mean(G[k].filter(done).flatMap(g => { const w = winnerP(g); const r = w.cityRounds[j]; return g.players.filter(p => p.seat !== g.winner).map(p => vpAt(g, p.seat, r) >= 1 ? 1 : 0); }))))])); }
say('-- Cities completed by non-winners after the winner\'s first City, per non-winner (completed games) --');
table(['Measurement', ...K.map(LAB)], [['Non-winner Cities after winner\'s City 1', ...K.map(k => f2(mean(G[k].filter(done).flatMap(g => { const r = winnerP(g).cityRounds[0]; return g.players.filter(p => p.seat !== g.winner).map(p => p.cityRounds.filter(x => x > r).length); }))))],
  ['Non-winner Cities after winner\'s City 5', ...K.map(k => f2(mean(G[k].filter(done).flatMap(g => { const r = winnerP(g).cityRounds[4]; return g.players.filter(p => p.seat !== g.winner).map(p => p.cityRounds.filter(x => x > r).length); }))))],
  ['Non-winner Charters after winner\'s City 1 (per non-winner)', ...K.map(k => f2(mean(G[k].filter(done).flatMap(g => { const r = winnerP(g).cityRounds[0]; return g.players.filter(p => p.seat !== g.winner).map(p => (g.settlementsLog || []).filter(s => s.owner === p.seat && s.charteredAt != null && s.charteredAt > r).length); }))))]]);

// ------------------------------------------------------------------ 8. balance
say('== 8. COMPETITIVE BALANCE (unconditional win %, denominator = starting Cestors) ==');
const wr = (label, f) => [label, winRate(f), 1];
vtable('Category', [wr('Face', p => p.cls === 'Face'), wr('Edge', p => p.cls === 'Edge'), wr('Corner', p => p.cls === 'Corner'),
  ['Face − Corner', gapStat(p => p.cls === 'Face', p => p.cls === 'Corner'), 1], ['Face − Edge', gapStat(p => p.cls === 'Face', p => p.cls === 'Edge'), 1], ['Edge − Corner', gapStat(p => p.cls === 'Edge', p => p.cls === 'Corner'), 1],
  ['Magical − ordinary Stamp (all)', gapStat(p => p.pe, p => !p.pe), 1], ...CLS.map(c => [`Magical − ordinary within ${c}`, gapStat(p => p.cls === c && p.pe, p => p.cls === c && !p.pe), 1]),
  ...GROUPS.map(g => wr(g, p => p.grp === g))]);
say('-- Starting Institution --'); vtable('Stamp', INSTN.map(i => wr(i, p => p.inst === i)));
say('-- Class × starting Stamp --'); vtable('Class · Stamp', [...new Set(P.A.map(p => `${p.cls} · ${p.inst}`))].sort().map(c => wr(c, p => `${p.cls} · ${p.inst}` === c)));
say('-- Native cosmological level --'); vtable('Native', LEV.map(l => wr(l, p => p.native === l)));
say('-- Distance to the Citadel --'); vtable('Distance', BINS.map(b => wr(b, p => p.dbin === b)));
say('-- AI personality and seating --'); vtable('Category', [...['Builder', 'Balanced', 'Warlord', 'Merchant'].map(x => wr(x, p => p.personality === x)), ...[0, 1, 2, 3].map(s => wr('Seat ' + (s + 1), p => p.seat === s)), wr('First Cestor', p => p.pos === 0)]);
say('-- All 26 playable Archetypes (unconditional win %; ≈60 starts each, 95% CI half-width ≈ ±11 pp) --');
const FOCUS = new Set(['Architect of Destiny', 'Eternal Dynast', 'Ascended Scholar', 'Living Anchor of the Present', 'Abyss Eater', 'Living Fracture', 'Dreaming Zealot', 'Prophet of Unfolding', 'Living Archive', 'Hollow Saint']);
{ const rows = archs.map(a => { const E = evalStat(winRate(p => p.startArch === a.id), 1000); return [(FOCUS.has(a.name) ? '► ' : '  ') + a.name, a.cls, [...new Set(P.A.filter(p => p.startArch === a.id).map(p => p.inst))].join('/'), P.A.filter(p => p.startArch === a.id).length, ...E.pt.map(f1), ...[['B', 'A'], ['C', 'A'], ['D', 'A']].map(([x, y]) => ciTxt(ci(E, D(x, y)), 1))]; }).sort((x, y) => +y[4] - +x[4]);
  table(['Archetype (► = focus)', 'Class', 'Stamp(s)', 'n', ...K.map(LAB), '12−U [CI]', '8−U [CI]', '4−U [CI]'], rows);
  say('-- Archetypes by win-rate band --');
  const band = k => { const b = [0, 0, 0, 0, 0]; for (const a of archs) { const ps = P[k].filter(p => p.startArch === a.id); const w = 100 * ps.filter(p => p.won).length / ps.length; b[w < 10 ? 0 : w < 20 ? 1 : w <= 30 ? 2 : w <= 40 ? 3 : 4]++; } return b; };
  const bs = K.map(band);
  table(['Band', ...K.map(LAB)], ['Below 10%', '10% to below 20%', '20% to 30% inclusive', 'Above 30% through 40%', 'Above 40%'].map((l, i) => [l, ...bs.map(b => b[i])]));
  for (const k of K) { const col = 4 + I(k); const s = rows.slice().sort((x, y) => +y[col] - +x[col]); say(`${LAB(k)}: strongest ${s.slice(0, 3).map(r => `${r[0].trim().replace('► ', '')} ${r[col]}`).join('; ')}; weakest ${s.slice(-3).reverse().map(r => `${r[0].trim().replace('► ', '')} ${r[col]}`).join('; ')}`); }
  say(''); }
say('-- Spread of win rates (weighted SD, pp) --');
vtable('Grouping', [['By Archetype (26)', wsdStat(p => p.startArch, archs.map(a => a.id)), 2], ['By starting Stamp (8)', wsdStat(p => p.inst, INSTN), 2], ['By class (3)', wsdStat(p => p.cls, CLS), 2], ['By native level (3)', wsdStat(p => p.native, LEV), 2], ['By Stamp type (magical/ordinary)', wsdStat(p => p.pe, [true, false]), 2]]);
say('-- Opportunity vs restriction: Cities and Charters reached by class (per Cestor) --');
vtable('Class', CLS.flatMap(c => [[`${c}: Cities per Cestor`, pMean(p => p.vp, p => p.cls === c), 2], [`${c}: reached a City (%)`, pMean(p => p.firstCity != null ? 100 : 0, p => p.cls === c), 1], [`${c}: winners\' mean game length`, gMean(g => done(g) && winnerP(g).startClass === c ? g.rounds : null), 2]]));

// ------------------------------------------------------------------ 9. education
say('== 9. EDUCATION AND INSTITUTIONAL PARTICIPATION ==');
vtable('Measurement (per Cestor)', [
  ['Advancing beyond Initiate (%)', pMean(p => advanced(p) ? 100 : 0), 1], ['Additional Initiate Stamps', pMean(p => S(p, 'stampL1')), 2], ['Practitioner levels', pMean(p => S(p, 'stampL2')), 2], ['Exemplar levels', pMean(p => S(p, 'stampL3')), 2],
  ['Distinct Institutions held by living Lords at end', pMean(p => p.instsHeld), 2],
  ...STG.map(s => [`Levels gained — ${STGL[s]}`, pMean(p => { const d = DL(p); let t = 0, prev = 0; for (const e of d) { if (e[1] === +s[1]) t += e[14] - prev; prev = e[14]; } return t; }), 2]),
  ['Lord-Developments spent enrolled', pMean(p => tsum(DL(p).map(e => e[13]))), 2], ['Enrollments', pMean(p => S(p, 'eduEnrolled_L1') + S(p, 'eduEnrolled_L2') + S(p, 'eduEnrolled_L3')), 2], ['...by conjured Lords', pMean(p => S(p, 'eduEnrolledConjured')), 2],
  ['Studies abandoned', pMean(p => S(p, 'eduAbandoned')), 2],
  ['Production lost to study (tokens)', pMean(p => S(p, 'dormantLostStudy')), 2], ['Production from Practitioner/Exemplar Lords', pMean(p => RES.reduce((t, r) => t + S(p, 'base_L2_' + r) + S(p, 'base_L3_' + r), 0)), 2],
]);
say('-- After an allowance-exhausted Development: enrolled Lords in the next Development vs after other Developments (association only; limited conditions) --');
table(['Condition', 'Enrolled Lords after an exhausted Development', 'Enrolled Lords after other Developments', 'n exhausted'], K.slice(1).map(k => { let a = [], b = []; for (const p of P[k]) { const d = DL(p); for (let i = 0; i + 1 < d.length; i++) (d[i][2] >= LIM[k] ? a : b).push(d[i + 1][13]); } return [LAB(k), f2(mean(a)), f2(mean(b)), a.length]; }));
say('-- Time to Practitioner / Exemplar: reached % / median round --');
table(['Milestone', ...K.map(LAB)], [['First Practitioner', 'firstL2'], ['First Exemplar', 'firstL3']].map(([l, key]) => [l, ...K.map(k => { const v = P[k].map(p => p[key]).filter(x => x != null); return `${f1(100 * v.length / P[k].length)}% / ${f1(median(v))}`; })]));

// ------------------------------------------------------------------ 10. commerce
say('== 10. COMMERCE, DIPLOMACY AND STRATEGIC INTERACTION ==');
const inter = [['Citadel exchanges', g => GS(g, 'exPhysical')], ['Trade proposals (negotiations agreed by both AIs)', g => GS(g, 'negotiations')], ['Completed private trades', g => GS(g, 'trades')],
  ['Complementary adjacent pairs (opportunities)', g => GS(g, 'compPairs')], ['...complementary but not proposed', g => GS(g, 'compPairsDeclined')], ['Betrayals', g => GS(g, 'betrayals')],
  ['Attacks', g => GS(g, 'attacks')], ['...against the VP leader', g => GS(g, 'attacksOnLeader')], ['...against other Cestors (incl. no leader yet)', g => GS(g, 'attacksOnOther')], ['Mutual attacks', g => GS(g, 'mutualAttacks')], ['Lord deaths', g => GS(g, 'deaths')],
  ['Ghost Villages created', g => GS(g, 'ghostVillages')], ['Ghost Villages reclaimed', g => GS(g, 'ghostReclaims')], ['Bridges constructed', g => GS(g, 'bridges')]];
say('[Per game]'); vtable('Measurement', inter.map(([l, f]) => [l, gMean(f), 2]));
say('[Per 10 game-rounds]'); vtable('Measurement', inter.map(([l, f]) => [l, gRatio(g => 10 * f(g), g => g.rounds), 2]));
vtable('Measurement (per Cestor)', [['Net tokens removed by the Citadel', pMean(p => gross(p) - recv(p)), 1], ['Distinct trading partners', pMean(p => (p.tradePartners || []).length), 2], ['Cestors completing ≥1 trade (%)', pMean(p => S(p, 'trades') > 0 ? 100 : 0), 1]]);

// ------------------------------------------------------------------ 11. abilities
say('== 11. INSTITUTIONAL ABILITIES AND GUARDIANS ==');
const guardKey = x => x.startsWith('Guardian · ');
const magicAbility = new Set(); for (const a of archs) for (const [inst, w] of Object.entries(a.wedges)) if (PE.has(inst)) magicAbility.add(a.name + ' — ' + w.ability);
const abSum = (g, f) => Object.entries(g.abilityUse || {}).filter(([x]) => f(x)).reduce((t, [, v]) => t + v, 0);
vtable('Measurement (per game)', [
  ['Institutional ability activations', gMean(g => abSum(g, x => !guardKey(x))), 2], ['...magical (Monastery/Observatory)', gMean(g => abSum(g, x => magicAbility.has(x))), 2], ['...ordinary Institutions', gMean(g => abSum(g, x => !guardKey(x) && !magicAbility.has(x))), 2],
  ['Guardian activations', gMean(g => abSum(g, guardKey)), 2], ['Distinct abilities activated in a game', gMean(g => Object.keys(g.abilityUse || {}).length), 2],
  ['Activations per game-round', gRatio(g => abSum(g, () => true), g => g.rounds), 2], ['Activations blocked by unaffordable P/E cost', gMean(g => GS(g, 'abilityUnaffordable')), 2],
  ['Free Materials foundations from Manifestation of the Unmade (Abyss Eater)', gMean(g => g.players.reduce((t, p) => t + S(p, 'freeFoundAbility'), 0)), 2],
]);
{ const allAb = []; for (const a of archs) { for (const w of Object.values(a.wedges)) allAb.push(a.name + ' — ' + w.ability); allAb.push('Guardian · ' + a.guardianName); }
  const cover = k => { const used = new Set(), held = new Set(); for (const g of G[k]) { Object.keys(g.abilityUse || {}).forEach(x => used.add(x)); (g.held || []).forEach(x => held.add(x)); } return { used, neverHeld: allAb.filter(x => !held.has(x) && !used.has(x)), heldNot: allAb.filter(x => held.has(x) && !used.has(x)) }; };
  const CV = K.map(cover);
  table([`Coverage across 400 games (${allAb.length} abilities)`, ...K.map(LAB)], [['Distinct abilities activated', ...CV.map(c => c.used.size)], ['...institutional', ...CV.map(c => [...c.used].filter(x => !guardKey(x)).length)], ['...magical', ...CV.map(c => [...c.used].filter(x => magicAbility.has(x)).length)], ['...Guardian', ...CV.map(c => [...c.used].filter(guardKey).length)], ['Never held', ...CV.map(c => c.neverHeld.length)], ['Held but never activated', ...CV.map(c => c.heldNot.length)]]);
  say('Never held or activated (control): ' + CV[0].neverHeld.join('; ')); say('Held but never activated (control): ' + CV[0].heldNot.join('; ')); say('');
  const tot = k => { const t = {}; for (const g of G[k]) for (const [x, v] of Object.entries(g.abilityUse || {})) t[x] = (t[x] || 0) + v; return t; };
  const un = k => { const t = {}; for (const g of G[k]) for (const [x, v] of Object.entries(g.unaffordable || {})) t[x] = (t[x] || 0) + v; return t; };
  const AU = K.map(tot), UA = K.map(un);
  say('-- Every activated ability: activations / blocked by cost, totals over 400 games --');
  table(['Ability', ...K.map(LAB)], [...new Set(AU.flatMap(Object.keys).concat(UA.flatMap(Object.keys)))].sort((a, b) => (AU[0][b] || 0) - (AU[0][a] || 0)).map(x => [x, ...K.map((k, j) => `${AU[j][x] || 0} / ${UA[j][x] || 0}`)])); }
say('-- Abyss Eater (Manifestation of the Unmade) and free foundations --');
{ const ae = archs.find(a => a.name === 'Abyss Eater');
  vtable('Measurement', [['Abyss Eater start: win %', winRate(p => p.startArch === ae.id), 1], ['Abyss Eater start: free ability foundations per Cestor', pMean(p => S(p, 'freeFoundAbility'), p => p.startArch === ae.id), 2],
    ['All Cestors: free ability foundations per Cestor', pMean(p => S(p, 'freeFoundAbility')), 2], ['Win % of Cestors with ≥1 free ability foundation', winRate(p => S(p, 'freeFoundAbility') > 0), 1], ['Win % of Cestors with ≥1 free Situation foundation', winRate(p => S(p, 'freeFoundSit') > 0), 1],
    ['Free foundations as % of all foundations installed', pRatio(p => S(p, 'freeFoundSit') + S(p, 'freeFoundAbility'), p => S(p, 'foundations')), 2]]);
  say('Note: free ability foundations per Cestor here count only those installed through the Weavery ability; the implementation installs one Materials foundation per use (Rulebook text 1/2/3 by level — the documented Abyss Eater question, unchanged).'); say(''); }

// ------------------------------------------------------------------ 12. situations
say('== 12. SITUATION CARD PERFORMANCE ==');
const sitTot = k => { const t = {}; for (const g of G[k]) for (const [n, v] of Object.entries(g.sitStats || {})) { const x = t[n] = t[n] || { r: 0, none: 0 }; x.r += v.reveals; x.none += v.noEligible; } return t; };
const ST = K.map(sitTot); const sk = (t, f) => Object.values(t).reduce((a, x) => a + x[f], 0);
table(['Measurement', ...K.map(LAB)], [['Cards revealed', ...ST.map(t => sk(t, 'r'))], ['Revealed per game', ...ST.map(t => f2(sk(t, 'r') / N))], ['Reveals with no eligible Cestor (%)', ...ST.map(t => f1(100 * sk(t, 'none') / sk(t, 'r')))]]);
vtable('Measurement (per game)', [
  ['Tokens gained directly from cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitGain'), 0)), 2], ['Tokens lost directly to cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitLoss'), 0)), 2],
  ['Production added by cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitProdGain'), 0)), 2], ['Production removed by cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'sitProdLoss'), 0)), 2],
  ['Free foundations granted by cards', gMean(g => g.players.reduce((t, p) => t + S(p, 'freeFoundSit'), 0)), 2], ['Free-foundation offers declined', gMean(g => g.players.reduce((t, p) => t + S(p, 'situationDeclined'), 0)), 2],
  ['Foundations destroyed', gMean(g => GS(g, 'foundationsDestroyed')), 2], ['Settlements removed', gMean(g => GS(g, 'settlementsRemoved')), 2],
  ['Replacement foundations installed (paid)', gMean(g => g.players.reduce((t, p) => t + S(p, 'rebuilt'), 0)), 2], ['Tokens spent rebuilding', gMean(g => g.players.reduce((t, p) => t + S(p, 'rebuildSpend'), 0)), 2],
  ['Replacements as % of paid foundations', gRatio(g => 100 * g.players.reduce((t, p) => t + S(p, 'rebuilt'), 0), g => g.players.reduce((t, p) => t + S(p, 'paidFound'), 0)), 2],
  ['Construction requests blocked by a Situation prohibition (instances)', gMean(g => g.players.reduce((t, p) => t + S(p, 'dem_situation'), 0)), 2],
]);
say('-- Focus cards: manuscript title (engine deck) and reveals / no-eligible --');
table(['Card', ...K.map(LAB)], [21, 37, 65, 67, 71, 72, 106, 107, 110, 111, 112, 120].map(n => { const c = CC.SITUATION_DECK.find(x => x.n === n); return [`#${String(n).padStart(3, '0')} ${c ? c.title : '(not found)'}`, ...ST.map(t => { const x = t[n] || { r: 0, none: 0 }; return `${x.r} / ${x.none}`; })]; }));
say('-- Every card: reveals / no-eligible --');
table(['Card', ...K.map(LAB)], CC.SITUATION_DECK.map(c => [`#${String(c.n).padStart(3, '0')} ${c.title}`, ...ST.map(t => { const x = t[c.n] || { r: 0, none: 0 }; return `${x.r}/${x.none}`; })]));

// ------------------------------------------------------------------ 13. duration
say('== 13. GAME DURATION AND STAGNATION ==');
table(['Measurement', ...K.map(LAB)], [
  ['Completed games', ...K.map(k => G[k].filter(done).length)], ['Unfinished games (cap)', ...K.map(k => G[k].filter(g => !done(g)).length)], ['Engine errors', ...K.map(k => G[k].filter(g => g.error).length)],
  ['Mean length', ...K.map(k => f2(mean(G[k].map(g => g.rounds))))], ['Median length', ...K.map(k => f1(median(G[k].map(g => g.rounds))))],
  ['Minimum', ...K.map(k => Math.min(...G[k].map(g => g.rounds)))], ['Maximum', ...K.map(k => Math.max(...G[k].map(g => g.rounds)))],
  ['Games with ≥5 consecutive rounds without any foundation (%)', ...K.map(k => f1(100 * G[k].filter(g => longestIdle(g) >= 5).length / N))], ['Longest game-wide foundation drought, mean', ...K.map(k => f2(mean(G[k].map(longestIdle))))], ['Longest game-wide drought, max', ...K.map(k => Math.max(...G[k].map(longestIdle)))],
  ['Share of rounds without any foundation (%)', ...K.map(k => f1(mean(G[k].map(idleShare))))],
]);
const lenB = r => r <= 15 ? '≤15' : r <= 20 ? '16-20' : r <= 25 ? '21-25' : r <= 30 ? '26-30' : r <= 35 ? '31-35' : r <= 40 ? '36-40' : r <= 50 ? '41-50' : r < 400 ? '51-399' : '400 (cap)';
table(['Length (rounds)', ...K.map(LAB)], ['≤15', '16-20', '21-25', '26-30', '31-35', '36-40', '41-50', '51-399', '400 (cap)'].map(b => [b, ...K.map(k => G[k].filter(g => lenB(g.rounds) === b).length)]));
say('-- Per-Cestor construction inactivity (Developments without any foundation placed, by the AI\'s outcome that Development) --');
const idleW = ['nothingMissing', 'resources', 'placement', 'sponsorship', 'education', 'situation'];
const idleL = { nothingMissing: 'Nothing to build (all settlements complete)', resources: 'Resource-related', placement: 'Geographical / placement', sponsorship: 'Sponsor absent (geographical)', education: 'Education-related (sponsor enrolled)', situation: 'Situation-related' };
vtable('Measurement (per Cestor)', [...idleW.map(w => [idleL[w], pMean(p => S(p, 'cIdle_' + w)), 2]),
  ['Longest own run of Developments without placement', pMean(p => { let b = 0, r = 0; for (const e of DL(p)) { if (!e[2] && !e[3]) { r++; b = Math.max(b, r); } else r = 0; } return b; }), 2],
  ['Cestors with an own run of ≥5 Developments without placement (%)', pMean(p => { let b = 0, r = 0; for (const e of DL(p)) { if (!e[2] && !e[3]) { r++; b = Math.max(b, r); } else r = 0; } return b >= 5 ? 100 : 0; }), 1]]);
{ const run = (p, from) => { let best = 0, r = 0; for (const e of DL(p)) { if (e[0] <= from) continue; if (!e[2] && !e[3]) { r++; best = Math.max(best, r); } else r = 0; } return best; };
  table(['After the Cestor\'s own first Charter', ...K.map(LAB)], [
    ['Cestors with a first Charter', ...K.map(k => P[k].filter(p => p.firstCharter != null).length)],
    ['...with a run of ≥5 Developments without placement afterwards (%)', ...K.map(k => { const ps = P[k].filter(p => p.firstCharter != null); return f1(100 * ps.filter(p => run(p, p.firstCharter) >= 5).length / ps.length); })],
    ['...longest such run, mean', ...K.map(k => f2(mean(P[k].filter(p => p.firstCharter != null).map(p => run(p, p.firstCharter)))))],
    ['Games with ≥5 consecutive rounds without any foundation after the first Charter in the game (%)', ...K.map(k => f1(100 * G[k].filter(g => { const fc = firstCharterG(g); if (fc == null) return false; let r = 0, b = 0; for (let x = fc + 1; x < g.rounds; x++) { if (!(g.foundByRound || {})[x]) { r++; b = Math.max(b, r); } else r = 0; } return b >= 5; }).length / N))],
  ]); }
table(['Capacity-restricted Developments per Cestor', ...K.map(LAB)], [['At the allowance', ...K.map(k => LIM[k] ? f2(mean(P[k].map(p => DL(p).filter(e => e[2] >= LIM[k]).length))) : '—')]]);

// ------------------------------------------------------------------ 14. comparative
say('== 14. COMPARATIVE RESEARCH SUMMARY (generations labelled; Generation I and II controls are different rules and are not pooled) ==');
const loadX = f => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).games; } catch (e) { return null; } };
const SETS = [['Gen I control (PT007 A1 = PT006 C1)', loadX('playtest-007/raw-A1.json')], ['Gen I PT006 Cost 2', loadX('playtest-006/raw-cost2.json')], ['Gen I PT006 Cost 3', loadX('playtest-006/raw-cost3.json')],
  ['Gen I PT007 1·6:1', loadX('playtest-007/raw-A3.json')], ['Gen I PT007 1·8:1', loadX('playtest-007/raw-A4.json')], ['Gen I PT007 1·10:1', loadX('playtest-007/raw-A5.json')], ['Gen I PT007 2·6:1', loadX('playtest-007/raw-B3.json')],
  ['Gen II control (G1)', loadX('generation-II-baseline/raw-G1.json')], ['Gen II PT008 Limit 12', G.B], ['Gen II PT008 Limit 8', G.C], ['Gen II PT008 Limit 4', G.D]];
const metrics = games => {
  const ps = games.flatMap(g => g.players.map(p => ({ won: g.winner === p.seat, cls: p.startClass, inst: p.startInst, arch: p.startArch, p, g })));
  const w_ = f => { const s = ps.filter(f); return 100 * s.filter(x => x.won).length / s.length; };
  const ws = key => { const t = {}; for (const x of ps) { const y = t[key(x)] = t[key(x)] || [0, 0]; y[0]++; if (x.won) y[1]++; } let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(q / n - m * m); };
  const w = games.filter(done); const used = new Set(); games.forEach(g => Object.keys(g.abilityUse || {}).forEach(k => used.add(k)));
  return { 'Mean game length': f2(mean(games.map(g => g.rounds))), 'Median game length': f1(median(games.map(g => g.rounds))), 'Cestors reaching a Charter %': f1(100 * ps.filter(x => x.p.firstCharter != null).length / ps.length),
    'First Charter in game, mean round': f2(mean(games.map(firstCharterG))), 'First City in game, mean round': f2(mean(games.map(firstCityG))),
    'Winner 1st → 10th City, mean': f2(mean(w.map(w110))), 'Winner 5th → 10th City, mean': f2(mean(w.map(w510))), 'Most Cities in one Cestor-round (max)': Math.max(...ps.map(x => maxRound(x.p))),
    'Mean of each game\'s max one-round Cities': f2(mean(games.map(g => Math.max(...g.players.map(maxRound))))),
    'Non-winners on 0 VP %': f1(100 * ps.filter(x => !x.won && x.p.vp === 0).length / ps.filter(x => !x.won).length), 'Runner-up VP': f2(mean(w.map(g => places(g)[1]))),
    'Class inequality (wSD)': f1(ws(x => x.cls)), 'Archetype inequality (wSD)': f1(ws(x => x.arch)), 'Face − Corner gap': f1(w_(x => x.cls === 'Face') - w_(x => x.cls === 'Corner')),
    'Unspent tokens per Cestor': f1(mean(ps.map(x => RES.reduce((t, k) => t + x.p.treasury[k], 0)))), 'Education beyond Initiate %': f1(100 * ps.filter(x => (x.p.stats.stampL2 || 0) + (x.p.stats.stampL3 || 0) > 0).length / ps.length),
    'Private trades per game': f2(mean(games.map(g => GS(g, 'trades')))), 'Distinct abilities activated (all games)': used.size };
};
{ const MV = SETS.map(([, g]) => g ? metrics(g) : null); const keys = Object.keys(MV.find(Boolean));
  for (const part of [SETS.slice(0, 7), SETS.slice(7)]) { const idx = part.map(s => SETS.indexOf(s)); table(['Measurement', ...part.map(s => s[0])], keys.map(m => [m, ...idx.map(i => MV[i] ? MV[i][m] : 'n/a')])); } }

fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.length + ' lines written to analysis.txt');
