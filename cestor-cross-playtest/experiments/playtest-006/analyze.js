#!/usr/bin/env node
/* AI Playtest 006 — Foundation Construction Cost: analysis of raw-cost1/2/3.json → analysis.txt (plain text).
   Three paired conditions on seeds 5000–5399: A = cost 1 (control), B = cost 2, C = cost 3.
   Win rates use starting Cestors as the denominator. Uncertainty: 95% intervals from a paired bootstrap that resamples
   whole seeds (all three games of a seed together): 1,000 resamples for win rates, gaps, spreads and per-game rows;
   400 for per-Cestor mean rows; 300 for regressions. "*" marks an interval that excludes zero. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const load = c => JSON.parse(fs.readFileSync(path.join(__dirname, `raw-${c}.json`), 'utf8'));
const K = ['A', 'B', 'C'], FILE = { A: 'cost1', B: 'cost2', C: 'cost3' }, LAB = { A: 'Cost 1', B: 'Cost 2', C: 'Cost 3' };
const RAW = {}, G = {}; for (const k of K) { RAW[k] = load(FILE[k]); G[k] = RAW[k].games; }
const N = G.A.length;
const out = []; const say = (...a) => out.push(a.join(' '));
const PE = new Set(['Monastery', 'Observatory']); const RES = CC.RES;
const f1 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1);
const f2 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 100) / 100).toFixed(2);
const sgn = (v, d = 1) => v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : '') + (d === 2 ? f2(v) : d === 0 ? String(Math.round(v)) : f1(v));
const median = a => { a = a.filter(v => v != null); if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => { a = a.filter(v => v != null && !Number.isNaN(v)); return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; };
function table(head, rows) {
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i])).join(' | ');
  say(line(head)); say(w.map(x => '-'.repeat(x)).join('-|-')); rows.forEach(r => say(line(r))); say('');
}
const dbin = d => d == null ? 'no legal route' : d <= 10 ? '0-10 MP' : d <= 15 ? '11-15 MP' : d <= 20 ? '16-20 MP' : d <= 25 ? '21-25 MP' : '26+ MP';
const players = k => G[k].flatMap((g, gi) => g.error ? [] : g.players.map(p => Object.assign({ gi, g, won: g.winner === p.seat, pe: PE.has(p.startInst), dbin: dbin(p.citDist0),
  cls: p.startClass, inst: p.startInst, grp: `${p.startClass} · ${PE.has(p.startInst) ? 'Potential/Essence Stamp' : 'ordinary Stamp'}` }, p)));
const P = {}, PG = {}; for (const k of K) { P[k] = players(k); PG[k] = Array.from({ length: N }, () => []); for (const p of P[k]) PG[k][p.gi].push(p); }
const rng = CC.makeRng(20261215);
const BOOT = Array.from({ length: 1000 }, () => Array.from({ length: N }, () => Math.floor(rng() * N)));
const ALL = Array.from({ length: N }, (_, i) => i);
const qq = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
// fn(k, idx) → number; returns point values and CIs of B−A, C−A, C−B
function cmp(fn, nb) {
  const v = K.map(k => fn(k, ALL)); const d = [[], [], []];
  for (const idx of (nb ? BOOT.slice(0, nb) : BOOT)) { const a = fn('A', idx), b = fn('B', idx), c = fn('C', idx); if (a == null || b == null || c == null) continue; d[0].push(b - a); d[1].push(c - a); d[2].push(c - b); }
  return { v, ci: d.map(x => x.length ? [qq(x, .025), qq(x, .975)] : null) };
}
const cell = (pt, ci, dg) => pt == null || ci == null ? '—' : `${sgn(pt, dg)} [${sgn(ci[0], dg)}, ${sgn(ci[1], dg)}]${ci[0] > 0 || ci[1] < 0 ? ' *' : ''}`;
function row(label, n, fn, dg = 1, nb) {
  const r = cmp(fn, nb); const fm = dg === 2 ? f2 : f1; const [a, b, c] = r.v;
  return [label, n, fm(a), fm(b), fm(c), cell(b == null || a == null ? null : b - a, r.ci[0], dg), cell(c == null || a == null ? null : c - a, r.ci[1], dg), cell(c == null || b == null ? null : c - b, r.ci[2], dg)];
}
const HEAD = (first = 'Measurement', n = 'n') => [first, n, 'Cost 1', 'Cost 2', 'Cost 3', 'Cost 2 − 1 [95% CI]', 'Cost 3 − 1 [95% CI]', 'Cost 3 − 2 [95% CI]'];
const winRate = filter => (k, idx) => { let w = 0, n = 0; for (const i of idx) for (const p of PG[k][i]) if (filter(p)) { n++; if (p.won) w++; } return n ? 100 * w / n : null; };
const meanPer = (getter, filter) => (k, idx) => { let t = 0, n = 0; for (const i of idx) for (const p of PG[k][i]) if (!filter || filter(p)) { const v = getter(p); if (v != null && !Number.isNaN(v)) { t += v; n++; } } return n ? t / n : null; };
const meanGame = getter => (k, idx) => { let t = 0, n = 0; for (const i of idx) { const g = G[k][i]; if (g.error) continue; const v = getter(g); if (v == null) continue; t += v; n++; } return n ? t / n : null; };
const winRow = (label, filter) => row(label, P.A.filter(filter).length, winRate(filter));
const meanRow = (label, getter, filter, dg = 2) => row(label, P.A.filter(filter || (() => true)).length, meanPer(getter, filter), dg, 400);
const gameRow = (label, getter, dg = 2) => row(label, N, meanGame(getter), dg);
const S = (p, k) => p.stats[k] || 0;
const GS = (g, k) => (g.stats && g.stats[k]) || 0;
const sumS = (p, prefix) => RES.reduce((t, r) => t + S(p, prefix + r), 0);
const perGameSum = k => g => g.players.reduce((t, p) => t + (p.stats[k] || 0), 0);
const perGameFn = fn => g => g.players.reduce((t, p) => t + fn(p), 0);
const treas = p => RES.reduce((t, r) => t + p.treasury[r], 0);
function milestone(label, key, filter) {
  const r = k => { const ps = P[k].filter(filter); const hit = ps.filter(p => (typeof key === 'function' ? key(p) : p[key]) != null); return { n: ps.length, hit: hit.length, med: median(hit.map(p => typeof key === 'function' ? key(p) : p[key])), mn: mean(hit.map(p => typeof key === 'function' ? key(p) : p[key])) }; };
  const a = r('A'), b = r('B'), c = r('C');
  return [label, a.n, ...[a, b, c].map(x => `${x.hit} (${f1(100 * x.hit / x.n)}%)`), ...[a, b, c].map(x => f1(x.med)), ...[a, b, c].map(x => f1(x.mn))];
}
const MILE_HEAD = ['Group', 'Cestors', 'Reached C1', 'Reached C2', 'Reached C3', 'Median C1', 'Median C2', 'Median C3', 'Mean C1', 'Mean C2', 'Mean C3'];
const CLS = ['Face', 'Edge', 'Corner'], LEV = ['Miasak', 'Egi', 'Solu'];
const GROUPS = ['Face · ordinary Stamp', 'Face · Potential/Essence Stamp', 'Edge · ordinary Stamp', 'Edge · Potential/Essence Stamp', 'Corner · ordinary Stamp', 'Corner · Potential/Essence Stamp'];
const BINS = ['0-10 MP', '11-15 MP', '16-20 MP', '21-25 MP', '26+ MP', 'no legal route'];
const STAMPSEG = [['All ordinary Stamps', p => !p.pe], ['All Potential/Essence Stamps', p => p.pe]];
const SEGS = [['All Cestors', () => true], ...CLS.map(c => [c, p => p.cls === c]), ...GROUPS.map(g => [g, p => p.grp === g]), ...STAMPSEG];
const INSTN = CC.INSTS.map(i => i.name);
const archs = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
const firstCityG = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const winnerP = g => g.players.find(p => p.seat === g.winner);
const snow = g => g.winner == null ? null : g.rounds - winnerP(g).firstCity;
const fp = g => JSON.stringify([g.winner, g.rounds, g.players.map(p => [p.vp, p.firstCharter, p.firstCity, p.stats.produced])]);

// ------------------------------------------------------------------ integrity
say('== DATA INTEGRITY AND IMPLEMENTATION AUDIT ==');
const sigSame = (x, y) => G[x].filter((g, i) => g.setupSignature && g.setupSignature === G[y][i].setupSignature).length;
const sameAs = file => { try { const o = JSON.parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).games; return o.filter((g, i) => fp(g) === fp(G.A[i])).length; } catch (e) { return null; } };
const rr = k => K.map(c => RAW[c].config.rules[k] || 0);
table(['Check', 'Cost 1 (A)', 'Cost 2 (B)', 'Cost 3 (C)'], [
  ['Games run', ...K.map(k => G[k].length)],
  ['Engine errors', ...K.map(k => G[k].filter(g => g.error).length)],
  ['Unfinished games (400-round cap)', ...K.map(k => G[k].filter(g => g.capped || g.winner == null).length)],
  ['Simulator version', ...K.map(k => RAW[k].simVersion)],
  ['foundationCost (the independent variable)', ...rr('foundationCost')],
  ['initiateOrdinaryMin (PT002)', ...rr('initiateOrdinaryMin')], ['remoteCitadel (PT003)', ...rr('remoteCitadel')], ['magicInitiateReduce (PT004)', ...rr('magicInitiateReduce')], ['universalInitiate (PT005)', ...rr('universalInitiate')],
  ['Citadel rate (engine default)', ...K.map(() => CC.DEFAULT_RULES.citadelRate)],
  ['Setup signature identical to Cost 1', `${N} of ${N}`, `${sigSame('B', 'A')} of ${N}`, `${sigSame('C', 'A')} of ${N}`],
  ['Games identical to PT005 control (winner, length, every Cestor VP/Charter/City/production)', `${sameAs('playtest-005/raw-control.json')} of ${N}`, '', ''],
  ['Games identical to PT004 control', `${sameAs('playtest-004/raw-control.json')} of ${N}`, '', ''],
]);
say('-- Production Matrix read back from CC.lordProd under the run rules (Initiate/Practitioner/Exemplar) --');
{ const st = { rules: Object.assign({}, CC.DEFAULT_RULES, RAW.A.config.rules) }; const rows = {};
  for (const a of archs) for (const inst of Object.keys(a.wedges)) { const k = `${a.cls} · ${PE.has(inst) ? 'Potential/Essence' : 'ordinary'}`; (rows[k] = rows[k] || new Set()).add([1, 2, 3].map(lv => CC.lordProd(st, a, inst, lv)).join('/')); }
  table(['Class · resource', 'Values'], Object.entries(rows).sort().map(([k, v]) => [k, [...v].join(', ')])); }
say('Starting allocation (engine): ' + JSON.stringify(CC.DEFAULT_RULES.starterTreasury) + ' plus one free starting foundation of the starting Stamp\'s resource; bridge cost ' + JSON.stringify(CC.DEFAULT_RULES.bridgeCost) + '; Charter requirement ' + CC.DEFAULT_RULES.charterTypes + ' types incl. Governance; City = 8 types.');
say('');

// ------------------------------------------------------------------ A. balance
say('== A. COMPETITIVE BALANCE (win %, denominator = starting Cestors; fair share 25%) ==');
say('-- By class --'); table(HEAD('Category'), CLS.map(c => winRow(c, p => p.cls === c)));
const gapF = (fa, fb) => (k, idx) => { const x = winRate(fa)(k, idx), y = winRate(fb)(k, idx); return x == null || y == null ? null : x - y; };
const cl = c => p => p.cls === c;
say('-- Gaps (pp) --');
table(HEAD('Gap', ''), [['Face − Corner', cl('Face'), cl('Corner')], ['Face − Edge', cl('Face'), cl('Edge')], ['Edge − Corner', cl('Edge'), cl('Corner')], ['Magical − ordinary (all)', p => p.pe, p => !p.pe],
  ...CLS.map(c => [`Magical − ordinary within ${c}`, p => p.cls === c && p.pe, p => p.cls === c && !p.pe]), ['Monastery − Observatory', p => p.inst === 'Monastery', p => p.inst === 'Observatory']].map(([l, a, b]) => row(l, '', gapF(a, b))));
say('-- By start group --'); table(HEAD('Category'), GROUPS.map(g => winRow(g, p => p.grp === g)));
say('-- By starting Institution (Stamp) --'); table(HEAD('Category'), INSTN.map(i => winRow(i, p => p.inst === i)));
say('-- By class and starting Stamp --');
const combos = [...new Set(P.A.map(p => `${p.cls} · ${p.inst}`))].sort();
table(HEAD('Category'), combos.map(c => winRow(c, p => `${p.cls} · ${p.inst}` === c)));
say('-- By native level --'); table(HEAD('Category'), LEV.map(l => winRow(l, p => p.native === l)));
say('-- By distance to the Citadel --'); table(HEAD('Category'), BINS.filter(b => P.A.some(p => p.dbin === b)).map(b => winRow(b, p => p.dbin === b)));
say('-- Distance band × Stamp type --'); table(HEAD('Category'), BINS.flatMap(b => [[b, false], [b, true]]).filter(([b, m]) => P.A.filter(p => p.dbin === b && p.pe === m).length >= 20).map(([b, m]) => winRow(`${b} · ${m ? 'P/E' : 'ordinary'}`, p => p.dbin === b && p.pe === m)));
say('-- Distance band × class --'); table(HEAD('Category'), BINS.flatMap(b => CLS.map(c => [b, c])).filter(([b, c]) => P.A.filter(p => p.dbin === b && p.cls === c).length >= 20).map(([b, c]) => winRow(`${b} · ${c}`, p => p.dbin === b && p.cls === c)));
say('-- All 26 Archetypes --');
const archRows = archs.map(a => { const r = winRow(a.name, p => p.startArch === a.id); return [a.name, a.cls, [...new Set(P.A.filter(p => p.startArch === a.id).map(p => p.inst))].join('/'), ...r.slice(1)]; }).sort((x, y) => (+y[4]) - (+x[4]));
table(['Archetype', 'Class', 'Start Stamp(s)', ...HEAD().slice(1)], archRows);
{ const band = k => { const b = [0, 0, 0, 0, 0]; for (const a of archs) { const ps = P[k].filter(p => p.startArch === a.id); const w = 100 * ps.filter(p => p.won).length / ps.length; b[w < 10 ? 0 : w < 20 ? 1 : w <= 30 ? 2 : w <= 40 ? 3 : 4]++; } return b; };
  const bs = K.map(band);
  say('-- Archetypes by win-rate band --');
  table(['Band', 'Cost 1', 'Cost 2', 'Cost 3'], ['Below 10%', '10% to below 20%', '20% to 30% inclusive', 'Above 30% through 40%', 'Above 40%'].map((l, i) => [l, ...bs.map(b => b[i])]));
  for (const [j, k] of K.entries()) { const col = 4 + j; /* columns: name, class, Stamps, n, then one per condition */ say(`${LAB[k]}: strongest ` + archRows.slice().sort((x, y) => y[col] - x[col]).slice(0, 3).map(r => `${r[0]} ${r[col]}%`).join('; ') + '; weakest ' + archRows.slice().sort((x, y) => x[col] - y[col]).slice(0, 3).map(r => `${r[0]} ${r[col]}%`).join('; ')); }
  say(''); }
say('-- Spread of win rates (weighted SD, pp; lower = more even) --');
const wsd = key => (k, idx) => { const t = {}; for (const i of idx) for (const p of PG[k][i]) { const x = t[key(p)] = t[key(p)] || [0, 0]; x[0]++; if (p.won) x[1]++; }
  let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(Math.max(0, q / n - m * m)); };
table(HEAD('Measurement', ''), [['By Archetype (26)', p => p.startArch], ['By starting Stamp (8)', p => p.inst], ['By class (3)', p => p.cls], ['By native level (3)', p => p.native], ['By Stamp type (ordinary/magical)', p => p.pe]].map(([l, f]) => row(l, '', wsd(f))));
say('-- Logistic regression of victory (reference Face, ordinary Stamp, native Miasak; distance per 5 MP) --');
const FEAT = ['Intercept', 'Edge (vs Face)', 'Corner (vs Face)', 'Potential/Essence Stamp', 'Native Egi', 'Native Solu', 'Distance to Citadel (per 5 MP)'];
const xrow = p => [1, p.cls === 'Edge' ? 1 : 0, p.cls === 'Corner' ? 1 : 0, p.pe ? 1 : 0, p.native === 'Egi' ? 1 : 0, p.native === 'Solu' ? 1 : 0, (p.citDist0 == null ? 30 : p.citDist0) / 5];
function logit(rows) {
  const k = rows[0][0].length; let b = new Array(k).fill(0);
  for (let it = 0; it < 25; it++) {
    const H = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0);
    for (const [x, y] of rows) { let z = 0; for (let j = 0; j < k; j++) z += b[j] * x[j]; const pr = 1 / (1 + Math.exp(-z)), w = pr * (1 - pr);
      for (let j = 0; j < k; j++) { g[j] += (y - pr) * x[j]; for (let m = 0; m < k; m++) H[j][m] += w * x[j] * x[m]; } }
    for (let j = 0; j < k; j++) H[j][j] += 1e-6;
    const A = H.map((r, i) => [...r, g[i]]);
    for (let i = 0; i < k; i++) { let mx = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[mx][i])) mx = r; [A[i], A[mx]] = [A[mx], A[i]];
      for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let m = i; m <= k; m++) A[r][m] -= f * A[i][m]; } }
    const step = A.map((r, i) => r[k] / r[i]); b = b.map((v, i) => v + step[i]); if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return b;
}
{ const fit = (k, idx) => logit(idx.flatMap(i => PG[k][i].map(p => [xrow(p), p.won ? 1 : 0])));
  const pt = K.map(k => fit(k, ALL)); const bb = { A: [], B: [], C: [] };
  for (const idx of BOOT.slice(0, 300)) for (const k of K) bb[k].push(fit(k, idx));
  const r2 = v => (v >= 0 ? '+' : '') + (Math.round(v * 100) / 100).toFixed(2);
  table(['Term (log-odds)', 'Cost 1 [95% CI]', 'Cost 2 [95% CI]', 'Cost 3 [95% CI]', 'Cost 3 − 1 [95% CI]'], FEAT.map((f, j) => {
    const c = k => `${r2(pt[K.indexOf(k)][j])} [${r2(qq(bb[k].map(b => b[j]), .025))}, ${r2(qq(bb[k].map(b => b[j]), .975))}]`;
    const d = bb.C.map((b, i) => b[j] - bb.A[i][j]);
    return [f, c('A'), c('B'), c('C'), `${r2(pt[2][j] - pt[0][j])} [${r2(qq(d, .025))}, ${r2(qq(d, .975))}]`]; }));
  say('(300 paired bootstrap resamples; adjusted associations, not causes.)'); say(''); }

// ------------------------------------------------------------------ B. construction
say('== B. FOUNDATION CONSTRUCTION AND EXPENDITURE ==');
say('[Per game (four Cestors)]');
table(HEAD('Measurement'), [
  gameRow('Foundations installed, all (excluding the four free starting foundations)', g => GS(g, 'foundations')),
  gameRow('...paid foundations', perGameSum('paidFound')),
  gameRow('...free foundations from Situation Cards', perGameSum('freeFoundSit')),
  gameRow('...free foundations from abilities (Manifestation of the Unmade)', perGameSum('freeFoundAbility')),
  gameRow('Foundations installed per game-round', g => GS(g, 'foundations') / g.rounds),
  gameRow('Paid foundations at unchartered villages', perGameSum('paidFound_village')),
  gameRow('Paid foundations at chartered Towns (completing Cities)', perGameSum('paidFound_town')),
  gameRow('Tokens spent on construction', perGameSum('buildSpend'), 1),
  gameRow('Foundations destroyed (Situations)', g => GS(g, 'foundationsDestroyed')),
  gameRow('Destroyed foundation types later rebuilt at the same settlement', perGameSum('rebuilt')),
  gameRow('Tokens spent on rebuilding', perGameSum('rebuildSpend')),
]);
say('[Per starting Cestor]');
table(HEAD('Measurement'), [
  meanRow('Foundations installed (excl. starting foundation)', p => S(p, 'foundations')),
  meanRow('Paid foundations', p => S(p, 'paidFound')),
  meanRow('Free foundations (Situations + abilities)', p => S(p, 'freeFoundSit') + S(p, 'freeFoundAbility')),
  meanRow('Tokens spent on construction', p => S(p, 'buildSpend'), null, 1),
  meanRow('...before the Cestor\'s first Charter', p => S(p, 'buildSpendPre'), null, 1),
  meanRow('...between first Charter and first City', p => S(p, 'buildSpendMid'), null, 1),
  meanRow('...after first City', p => S(p, 'buildSpendPost'), null, 1),
  meanRow('Paid foundations before first Charter', p => S(p, 'paidFoundPre')),
  meanRow('Paid foundations between first Charter and first City', p => S(p, 'paidFoundMid')),
  meanRow('Paid foundations after first City', p => S(p, 'paidFoundPost')),
  meanRow('Rounds holding some but too few tokens of a missing type (construction prevented by quantity)', p => S(p, 'partialHoldRounds')),
  meanRow('...settlement × type opportunities prevented by quantity (summed over rounds)', p => S(p, 'partialHoldPairs')),
  meanRow('Rounds with enough tokens in total but not enough of any missing type ("mismatch")', p => S(p, 'mismatchRounds')),
  meanRow('Rounds in which no missing type was held at all (shortage)', p => S(p, 'shortageRounds')),
  meanRow('Share of rounds with a mismatch (%)', p => 100 * S(p, 'mismatchRounds') / Math.max(1, S(p, 'devRounds')), null, 1),
  meanRow('Share of rounds with a shortage (%)', p => 100 * S(p, 'shortageRounds') / Math.max(1, S(p, 'devRounds')), null, 1),
]);
say('-- Construction tokens by discipline (per starting Cestor) --');
table(HEAD('Discipline'), RES.map(r => meanRow(r, p => S(p, 'buildSpend_' + r))));
say('-- Partially developed settlements (all settlements ever founded, from the settlement log) --');
{ const sl = k => G[k].flatMap(g => (g.settlementsLog || []).map(s => Object.assign({ rounds: g.rounds }, s)));
  const L = K.map(sl);
  const m = (arr, f) => mean(arr.map(f));
  table(['Measurement', 'Cost 1', 'Cost 2', 'Cost 3'], [
    ['Settlements founded per game (incl. starting villages)', ...L.map(a => f2(a.length / N))],
    ['...reaching a Charter (%)', ...L.map(a => f1(100 * a.filter(s => s.charteredAt != null).length / a.length))],
    ['...reaching City (%)', ...L.map(a => f1(100 * a.filter(s => s.cityAt != null).length / a.length))],
    ['Rounds as an unchartered village before its Charter, mean (chartered settlements)', ...L.map(a => f2(m(a.filter(s => s.charteredAt != null), s => s.charteredAt - s.founded)))],
    ['...median', ...L.map(a => f1(median(a.filter(s => s.charteredAt != null).map(s => s.charteredAt - s.founded))))],
    ['Rounds as a Town before becoming a City, mean (Cities)', ...L.map(a => f2(m(a.filter(s => s.cityAt != null), s => s.cityAt - s.charteredAt)))],
    ['...median', ...L.map(a => f1(median(a.filter(s => s.cityAt != null).map(s => s.cityAt - s.charteredAt))))],
    ['Towns never completed at game end, per game', ...L.map(a => f2(a.filter(s => s.charteredAt != null && s.cityAt == null && s.removedAt == null).length / N))],
    ['Villages never chartered at game end, per game', ...L.map(a => f2(a.filter(s => s.charteredAt == null && s.removedAt == null && s.kind === 'village').length / N))],
    ['...of which age at game end, mean rounds', ...L.map(a => f2(m(a.filter(s => s.charteredAt == null && s.removedAt == null && s.kind === 'village'), s => s.rounds - s.founded)))],
  ]); }
say('-- Average settlements per Cestor at each stage (averaged over Development phases) --');
table(HEAD('Stage'), ['village', 'town', 'city'].map(s => meanRow(s === 'village' ? 'Unchartered villages' : s === 'town' ? 'Chartered Towns (not yet Cities)' : 'Cities', p => S(p, 'stage_' + s) / Math.max(1, S(p, 'devRounds')))));

// ------------------------------------------------------------------ C. early economy
say('== C. EARLY ECONOMIC DEVELOPMENT ==');
for (const [label, f] of [['All Cestors', () => true], ...CLS.map(c => [c, p => p.cls === c]), ['Corner · ordinary Stamp', p => p.grp === 'Corner · ordinary Stamp'], ...STAMPSEG]) {
  say(`[${label}]`);
  table(HEAD('Measurement'), [
    meanRow('Resources produced, rounds 1-5', p => S(p, 'prodR5'), f),
    meanRow('Resources produced, rounds 1-10', p => S(p, 'prodR10'), f),
    meanRow('Dormant starting-village rounds (Lord away)', p => S(p, 'dormantRounds'), f),
    meanRow('...education travel', p => S(p, 'dormantStudy'), f),
    meanRow('...Citadel travel/waiting', p => S(p, 'dormantCitadel'), f),
    meanRow('Production lost to Lord absence (tokens)', p => S(p, 'dormantLost'), f),
    meanRow('Rounds before first Charter (starting village unchartered)', p => S(p, 'preRounds'), f),
    meanRow('Share of rounds blocked by a shortage (%)', p => 100 * S(p, 'shortageRounds') / Math.max(1, S(p, 'devRounds')), f, 1),
  ]);
}
say('-- Milestones (reached counts; median and mean round among Cestors reaching it) --');
for (const [t, key] of [['Fourth distinct resource type held (installed + any treasury tokens; PT004 measure)', 'fourthType'], ['Quantity-aware Charter readiness (installed types + types whose full price is held reach 4 incl. Governance, with ring room; observed before construction)', 'charterReady'], ['First Municipal Charter (equivalently: four foundation types installed incl. Governance)', 'firstCharter'], ['First City', 'firstCity'], ['First marketplace exchange', 'firstExchange']]) {
  say('-- ' + t + ' --'); table(MILE_HEAD, SEGS.map(([l, f]) => milestone(l, key, f)));
}
say('-- Rounds from readiness to first Charter, and from fourth type to readiness (median; Cestors reaching both) --');
table(['Group', 'Ready→Charter C1', 'C2', 'C3', 'Fourth type→Ready C1', 'C2', 'C3'], SEGS.map(([l, f]) => [l, ...K.map(k => f1(median(P[k].filter(f).filter(p => p.charterReady != null && p.firstCharter != null).map(p => p.firstCharter - p.charterReady)))),
  ...K.map(k => f1(median(P[k].filter(f).filter(p => p.charterReady != null && p.fourthType != null).map(p => p.charterReady - p.fourthType))))]));
say('-- First Charter by distance band and Stamp type --');
table(MILE_HEAD, BINS.flatMap(b => [[b, false], [b, true]]).filter(([b, m]) => P.A.filter(p => p.dbin === b && p.pe === m).length >= 20).map(([b, m]) => milestone(`${b} · ${m ? 'P/E' : 'ordinary'}`, 'firstCharter', p => p.dbin === b && p.pe === m)));
table(MILE_HEAD, BINS.flatMap(b => CLS.map(c => [b, c])).filter(([b, c]) => P.A.filter(p => p.dbin === b && p.cls === c && !p.pe).length >= 20).map(([b, c]) => milestone(`${b} · ${c} · ordinary`, 'firstCharter', p => p.dbin === b && p.cls === c && !p.pe)));
say('-- Fate of the starting village at game end (Cestors) --');
table(['Outcome', 'Cost 1', 'Cost 2', 'Cost 3'], ['chartered', 'village', 'ghost', 'removed'].map(o => [o, ...K.map(k => P[k].filter(p => p.starterFate === o).length)]));
say('Starting treasury exhaustion (round the starting Materials/Governance tokens are first spent) is not separately instrumented: see the construction-spend and readiness rows instead.');
say('');

// ------------------------------------------------------------------ D. municipal economy
say('== D. MUNICIPAL ECONOMY AND LATE-GAME ACCELERATION ==');
table(HEAD('Measurement'), [
  gameRow('Municipal Charters per game', g => GS(g, 'charters')),
  gameRow('Cities per game', g => GS(g, 'cities')),
  gameRow('Charters per game-round', g => GS(g, 'charters') / g.rounds, 2),
  gameRow('Cities per game-round', g => GS(g, 'cities') / g.rounds, 2),
  gameRow('Lords conjured per game', g => GS(g, 'conjured')),
  gameRow('...conjured after the Cestor\'s first Charter', perGameSum('conjuredPostCharter')),
  gameRow('Foundations installed per round up to and including the game\'s first City round', g => { const fc = firstCityG(g) || g.rounds; let t = 0; for (const [r, v] of Object.entries(g.foundByRound || {})) if (+r <= fc) t += v; return t / fc; }),
  gameRow('Foundations installed per round after the game\'s first City', g => { const fc = firstCityG(g); if (fc == null || g.rounds <= fc) return null; let t = 0; for (const [r, v] of Object.entries(g.foundByRound || {})) if (+r > fc) t += v; return t / (g.rounds - fc); }),
]);
table(HEAD('Measurement (per starting Cestor)'), [
  meanRow('Municipal production, whole game', p => sumS(p, 'muni_'), null, 1),
  meanRow('...before the Cestor\'s first City', p => S(p, 'muniPreCity'), null, 1),
  meanRow('...after the Cestor\'s first City', p => S(p, 'muniPostCity'), null, 1),
  meanRow('Municipal production ÷ construction spending (Cestors who spent)', p => S(p, 'buildSpend') ? sumS(p, 'muni_') / S(p, 'buildSpend') : null),
  meanRow('Living Lords, averaged over rounds', p => S(p, 'lordRounds') / Math.max(1, p.g.rounds)),
  meanRow('Treasury at first Charter (tokens, Cestors chartering)', p => p.treasAtCharter, null, 1),
  meanRow('Treasury at first City (tokens, Cestors with a City)', p => p.treasAtCity, null, 1),
  meanRow('Treasury at game end (tokens)', p => treas(p), null, 1),
  meanRow('Average treasury after Development (tokens)', p => S(p, 'treasSum') / Math.max(1, S(p, 'devRounds')), null, 1),
]);
say('-- The winner\'s Cities: round of the k-th City (winners only; reached = winners who built at least k Cities) --');
{ const W = k => G[k].filter(g => g.winner != null).map(winnerP);
  const ws = K.map(W);
  table(['City milestone', 'Reached C1', 'Reached C2', 'Reached C3', 'Median C1', 'Median C2', 'Median C3', 'Mean C1', 'Mean C2', 'Mean C3'], Array.from({ length: 10 }, (_, j) => {
    const v = ws.map(w => w.map(p => p.cityRounds[j]).filter(x => x != null));
    return [['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth'][j] + ' City', ...v.map(x => x.length), ...v.map(x => f1(median(x))), ...v.map(x => f1(mean(x)))]; }));
  say('-- Intervals between the winner\'s consecutive Cities (rounds; winners reaching both) --');
  table(['Interval', 'n C1', 'n C2', 'n C3', 'Median C1', 'Median C2', 'Median C3', 'Mean C1', 'Mean C2', 'Mean C3'], [...Array.from({ length: 9 }, (_, j) => [`City ${j + 1} → ${j + 2}`, j, j + 1]), ['First → fifth City', 0, 4], ['Fifth → tenth City', 4, 9], ['First → tenth City', 0, 9]].map(([l, a, b]) => {
    const v = ws.map(w => w.filter(p => p.cityRounds[a] != null && p.cityRounds[b] != null).map(p => p.cityRounds[b] - p.cityRounds[a]));
    return [l, ...v.map(x => x.length), ...v.map(x => f1(median(x))), ...v.map(x => f2(mean(x)))]; }));
  const cityVP = K.map(k => G[k].filter(g => g.winner != null).map(winnerP).map(p => p.cityRounds.length));
  table(['Winner measurement', 'Cost 1', 'Cost 2', 'Cost 3'], [
    ['Winners (games won)', ...ws.map(w => w.length)],
    ['Cities built by the winner, mean', ...cityVP.map(x => f2(mean(x)))],
    ['Winners whose 10 VP were all Cities (%)', ...cityVP.map(x => f1(100 * x.filter(v => v >= 10).length / x.length))],
    ['Winner: own first City → victory, median rounds', ...K.map(k => f1(median(G[k].map(snow))))],
    ['Winner: own first City → victory, mean rounds', ...K.map(k => f2(mean(G[k].map(snow))))],
    ['Winner: Cities per round after own first City, mean', ...K.map(k => f2(mean(G[k].filter(g => g.winner != null).map(g => { const p = winnerP(g); const d = g.rounds - p.firstCity; return d > 0 ? (p.cityRounds.length - 1) / d : null; }))))],
    ['Most Cities completed by one Cestor in a single round (max over all games)', ...K.map(k => Math.max(...P[k].map(p => { const c = {}; let m = 0; for (const r of p.cityRounds) { c[r] = (c[r] || 0) + 1; m = Math.max(m, c[r]); } return m; })))],
    ['Mean of each game\'s largest single-round City count by one Cestor', ...K.map(k => f2(mean(G[k].map(g => Math.max(...g.players.map(p => { const c = {}; let m = 0; for (const r of p.cityRounds) { c[r] = (c[r] || 0) + 1; m = Math.max(m, c[r]); } return m; }))))))],
  ]);
  table(HEAD('Winner interval (paired bootstrap; winner of each game)'), [
    gameRow('Winner: own first City → victory, mean', g => snow(g)),
    gameRow('Winner: first → fifth City, mean (games where the winner built 5)', g => { const p = winnerP(g); return p && p.cityRounds[4] != null ? p.cityRounds[4] - p.cityRounds[0] : null; }),
    gameRow('Winner: first → tenth City, mean (games where the winner built 10)', g => { const p = winnerP(g); return p && p.cityRounds[9] != null ? p.cityRounds[9] - p.cityRounds[0] : null; }),
  ]); }

// ------------------------------------------------------------------ E. resources
say('== E. RESOURCE ACCUMULATION AND SCARCITY (per starting Cestor, whole game) ==');
table(HEAD('Measurement'), [
  meanRow('Total resources produced', p => S(p, 'produced'), null, 1),
  meanRow('Spent constructing foundations', p => S(p, 'buildSpend'), null, 1),
  meanRow('Spent on bridges (4 Materials + 2 Technology each)', p => S(p, 'bridges') * 6, null, 2),
  meanRow('Paid for abilities (Potential + Essence)', p => sumS(p, 'abilityPay_'), null, 2),
  meanRow('Surrendered at the Citadel', p => sumS(p, 'citGive_'), null, 1),
  meanRow('Acquired at the Citadel', p => sumS(p, 'citGet_'), null, 1),
  meanRow('Given in private trades', p => sumS(p, 'tradeGive_'), null, 2),
  meanRow('Lost directly to Situations', p => S(p, 'sitLoss'), null, 2),
  meanRow('Gained directly from Situations', p => S(p, 'sitGain'), null, 2),
  meanRow('Unspent at game end', p => treas(p), null, 1),
  meanRow('Unspent at game end as % of produced', p => S(p, 'produced') ? 100 * treas(p) / S(p, 'produced') : null, null, 1),
  meanRow('Average treasury after Development', p => S(p, 'treasSum') / Math.max(1, S(p, 'devRounds')), null, 1),
  meanRow('Rounds with a specific shortage (no missing type held)', p => S(p, 'shortageRounds'), null, 2),
  meanRow('Rounds holding enough tokens overall but not enough of any missing type', p => S(p, 'mismatchRounds'), null, 2),
]);
say('-- By discipline (per starting Cestor): produced / spent on construction / unspent at end --');
table(['Discipline', 'Produced C1', 'C2', 'C3', 'Construction C1', 'C2', 'C3', 'Unspent C1', 'C2', 'C3'], RES.map(r => [r, ...[p => S(p, 'produced_' + r), p => S(p, 'buildSpend_' + r), p => p.treasury[r]].flatMap(fn => K.map(k => f1(mean(P[k].map(fn)))))]));

// ------------------------------------------------------------------ F. education
say('== F. EDUCATION AND INSTITUTIONAL PARTICIPATION ==');
for (const [label, f] of SEGS) {
  say(`[${label}]`);
  table(HEAD('Measurement'), [
    meanRow('Cestors advancing beyond Initiate (%)', p => S(p, 'stampL2') + S(p, 'stampL3') > 0 ? 100 : 0, f, 1),
    meanRow('Practitioner levels', p => S(p, 'stampL2'), f),
    meanRow('Exemplar levels', p => S(p, 'stampL3'), f),
    meanRow('Additional Initiate Stamps (new Institutions)', p => S(p, 'stampL1'), f),
    meanRow('Levels beyond Initiate before first Charter', p => S(p, 'eduPreCharter'), f),
    meanRow('Levels beyond Initiate after first Charter', p => S(p, 'stampPostCharter_L2') + S(p, 'stampPostCharter_L3'), f),
    meanRow('Production lost to study travel/attendance (tokens)', p => S(p, 'dormantLostStudy'), f),
    meanRow('Production from Practitioner/Exemplar Lords (tokens)', p => RES.reduce((t, r) => t + S(p, 'base_L2_' + r) + S(p, 'base_L3_' + r), 0), f),
  ]);
}
table(HEAD('Measurement'), [gameRow('Education levels per game', g => GS(g, 'stamps')), gameRow('Education levels per game-round', g => GS(g, 'stamps') / g.rounds, 2)]);
say('-- Levels completed at each Institution (per game) --');
table(HEAD('Institution'), INSTN.map(i => gameRow(i + ' (Practitioner + Exemplar)', g => g.players.reduce((t, p) => t + (p.stats['stampL2_' + i] || 0) + (p.stats['stampL3_' + i] || 0), 0))));
say('-- Time to first Practitioner --'); table(MILE_HEAD, SEGS.map(([l, f]) => milestone(l, 'firstL2', f)));
say('-- Did advancing pay? (association only) --');
table(['Condition', 'Advanced', 'Win %', 'Did not', 'Win %'], K.map(k => { const a = P[k].filter(p => S(p, 'stampL2') + S(p, 'stampL3') > 0), n = P[k].filter(p => !(S(p, 'stampL2') + S(p, 'stampL3') > 0)); return [LAB[k], a.length, f1(100 * a.filter(p => p.won).length / a.length), n.length, f1(100 * n.filter(p => p.won).length / n.length)]; }));

// ------------------------------------------------------------------ G. geography
say('== G. GEOGRAPHICAL ACCESSIBILITY AND DORMANCY (per starting Cestor) ==');
for (const [label, f] of [['All Cestors', () => true], ['Corner · ordinary Stamp', p => p.grp === 'Corner · ordinary Stamp'], ['Face', p => p.cls === 'Face']]) {
  say(`[${label}]`);
  table(HEAD('Measurement'), [
    meanRow('Movement points on Citadel-bound moves (pre-Charter)', p => S(p, 'citTravelMP'), f, 1),
    meanRow('Rounds with a Citadel-bound move (pre-Charter)', p => S(p, 'citTravelRounds'), f, 1),
    meanRow('Physical Citadel arrivals before first Charter', p => S(p, 'citVisitsPre'), f),
    meanRow('Exchanges before first Charter', p => S(p, 'exPreCharter'), f),
    meanRow('Exchanges after first Charter', p => S(p, 'exPostCharter'), f),
    meanRow('Starting-village departures', p => S(p, 'starterDepartures'), f),
    meanRow('Dormancy from marketplace travel', p => S(p, 'dormantCitadel'), f),
    meanRow('Dormancy from education travel', p => S(p, 'dormantStudy'), f),
  ]);
}

// ------------------------------------------------------------------ H. interaction
say('== H. COMMERCE, DIPLOMACY AND STRATEGIC INTERACTION ==');
const inter = [['Trade proposals (non-binding negotiations)', 'negotiations'], ['Completed private trades', 'trades'], ['Attacks', 'attacks'], ['Mutual attacks', 'mutualAttacks'], ['Lord deaths', 'deaths'], ['Betrayals', 'betrayals'], ['Bridges constructed', 'bridges'], ['Ghost Villages created', 'ghostVillages'], ['Ghost Villages reclaimed', 'ghostReclaims'], ['Citadel exchanges', 'exPhysical']];
say('[Per game]'); table(HEAD('Measurement'), [...inter.map(([l, k]) => gameRow(l, g => GS(g, k))), gameRow('Trades that failed at resolution (matching commitments absent)', perGameSum('tradesFailed')),
  gameRow('Tokens given in private trades', perGameFn(p => sumS(p, 'tradeGive_'))), gameRow('Tokens surrendered at the Citadel', perGameFn(p => sumS(p, 'citGive_')), 1)]);
say('[Per 10 game-rounds]'); table(HEAD('Measurement'), inter.map(([l, k]) => gameRow(l, g => 10 * GS(g, k) / g.rounds)));

// ------------------------------------------------------------------ I. abilities
say('== I. SPECIAL ABILITIES AND GUARDIANS ==');
const guardKey = k => k.startsWith('Guardian · ');
const magicAbility = new Set(); for (const a of archs) for (const [inst, w] of Object.entries(a.wedges)) if (PE.has(inst)) magicAbility.add(a.name + ' — ' + w.ability);
table(HEAD('Measurement (per game)'), [
  gameRow('Institutional ability activations', g => Object.entries(g.abilityUse).filter(([k]) => !guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('...Monastery/Observatory (magical)', g => Object.entries(g.abilityUse).filter(([k]) => magicAbility.has(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('...ordinary-Institution', g => Object.entries(g.abilityUse).filter(([k]) => !guardKey(k) && !magicAbility.has(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Guardian ability activations', g => Object.entries(g.abilityUse).filter(([k]) => guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Distinct abilities activated in a game', g => Object.keys(g.abilityUse).length),
  gameRow('Activations per game-round', g => Object.values(g.abilityUse).reduce((t, v) => t + v, 0) / g.rounds),
  gameRow('Paid (Potential + Essence) activations', perGameSum('spellCasts')),
  gameRow('Activations prevented by unaffordable P/E cost', g => GS(g, 'abilityUnaffordable')),
]);
const allAb = []; for (const a of archs) { for (const w of Object.values(a.wedges)) allAb.push(a.name + ' — ' + w.ability); allAb.push('Guardian · ' + a.guardianName); }
const cover = k => { const used = new Set(), held = new Set(); for (const g of G[k]) { Object.keys(g.abilityUse).forEach(x => used.add(x)); (g.held || []).forEach(x => held.add(x)); } return { used, neverHeld: allAb.filter(x => !held.has(x) && !used.has(x)).length, heldNot: allAb.filter(x => held.has(x) && !used.has(x)).length }; };
const CV = K.map(cover);
table(['Ability coverage across 400 games (82 abilities)', 'Cost 1', 'Cost 2', 'Cost 3'], [
  ['Distinct abilities activated at least once', ...CV.map(c => c.used.size)], ['...institutional (of 56)', ...CV.map(c => [...c.used].filter(x => !guardKey(x)).length)], ['...Monastery/Observatory (of 14)', ...CV.map(c => [...c.used].filter(x => magicAbility.has(x)).length)],
  ['...Guardian (of 26)', ...CV.map(c => [...c.used].filter(guardKey).length)], ['Never held', ...CV.map(c => c.neverHeld)], ['Held but never activated', ...CV.map(c => c.heldNot)]]);
const abUse = k => { const t = {}; for (const g of G[k]) for (const [x, v] of Object.entries(g.abilityUse)) t[x] = (t[x] || 0) + v; return t; };
const unaff = k => { const t = {}; for (const g of G[k]) for (const [x, v] of Object.entries(g.unaffordable || {})) t[x] = (t[x] || 0) + v; return t; };
const AU = K.map(abUse), UA = K.map(unaff);
table(['Ability (totals over 400 games)', 'Activations C1', 'C2', 'C3', 'Prevented by cost C1', 'C2', 'C3'], [...new Set(AU.flatMap(Object.keys).concat(UA.flatMap(Object.keys)))].sort((a, b) => AU.reduce((t, u) => t + (u[b] || 0), 0) - AU.reduce((t, u) => t + (u[a] || 0), 0)).map(x => [x, ...AU.map(u => u[x] || 0), ...UA.map(u => u[x] || 0)]));
say('-- Abyss Eater: Manifestation of the Unmade (free Materials foundations) --');
{ const ae = CC.ARCHETYPES.find(a => a.name === 'Abyss Eater');
  table(HEAD('Measurement'), [
    gameRow('Free foundations from the ability, per game', perGameSum('freeFoundAbility')),
    gameRow('Equivalent ordinary construction cost of those foundations (tokens), per game', perGameSum('freeFoundAbilityValue')),
    meanRow('Abyss Eater starting Cestors: free foundations from the ability', p => S(p, 'freeFoundAbility'), p => p.startArch === ae.id),
    meanRow('Abyss Eater starting Cestors: equivalent tokens saved', p => S(p, 'freeFoundAbilityValue'), p => p.startArch === ae.id),
    meanRow('Abyss Eater starting Cestors: tokens spent on construction', p => S(p, 'buildSpend'), p => p.startArch === ae.id, 1),
  ]);
  say('(The ability also fires for other Cestors that conjure an Abyss Eater Lord with a Weavery Stamp; per-game rows include them.)'); say(''); }
say('-- Resource-generating, converting and movement abilities: activations (totals over 400 games) --');
table(['Ability', 'Cost 1', 'Cost 2', 'Cost 3', 'Cost 3 − 1'], ['Living Archive — Memory Returned to the Void', 'Chronicler of Dreams — The Stories That Might Have Been', 'Sovereign of the Sump — Return to Potential', 'Hollow Saint — The Empty Vessel', 'Living Fracture — Through the Cracks', 'Sovereign Falsehood — Else Made Form', 'Blind Oracle — Prepared Storehouses', 'Abyss Eater — Manifestation of the Unmade', 'Architect of Mirages — The Possible Made Practical', 'Dreaming Zealot — The Roads Yet Unmade', 'Absolute Realist — The Transparent Bargain'].map(x => [x, ...AU.map(u => u[x] || 0), sgn((AU[2][x] || 0) - (AU[0][x] || 0), 0)]));

// ------------------------------------------------------------------ J. situations
say('== J. SITUATION CARD PERFORMANCE ==');
const sitTot = k => { const t = {}; for (const g of G[k]) for (const [n, v] of Object.entries(g.sitStats || {})) { const x = t[n] = t[n] || { r: 0, none: 0, high: 0, hw: 0, low: 0, lw: 0 }; x.r += v.reveals; x.none += v.noEligible; for (const i of v.highs || []) { x.high++; if (g.winner === i) x.hw++; } for (const i of v.lows || []) { x.low++; if (g.winner === i) x.lw++; } } return t; };
const ST = K.map(sitTot); const sumk = (t, k) => Object.values(t).reduce((a, x) => a + x[k], 0);
table(['Measurement', 'Cost 1', 'Cost 2', 'Cost 3'], [['Cards in the deck', ...K.map(() => CC.SITUATION_DECK.length)], ['Cards revealed (400 games)', ...ST.map(t => sumk(t, 'r'))], ['Revealed per game', ...ST.map(t => f2(sumk(t, 'r') / N))], ['Reveals with no eligible Cestor (%)', ...ST.map(t => f1(100 * sumk(t, 'none') / sumk(t, 'r')))]]);
table(HEAD('Measurement (per game)'), [
  gameRow('Tokens gained directly from cards', perGameSum('sitGain')), gameRow('Tokens lost directly to cards', perGameSum('sitLoss')),
  gameRow('Production added by cards', perGameSum('sitProdGain')), gameRow('Production removed by cards', perGameSum('sitProdLoss')),
  gameRow('Free foundations granted by cards', perGameSum('freeFoundSit')), gameRow('...their equivalent construction cost (tokens)', perGameSum('freeFoundSitValue')),
  gameRow('Foundations destroyed', g => GS(g, 'foundationsDestroyed')), gameRow('Equivalent construction cost of destroyed foundations (tokens)', g => GS(g, 'foundationsDestroyed') * g.rules.foundationCost),
  gameRow('Settlements removed', g => GS(g, 'settlementsRemoved')), gameRow('Tokens spent rebuilding destroyed types', perGameSum('rebuildSpend')),
]);
const cardRows = ns => ns.map(n => { const card = CC.SITUATION_DECK.find(c => c.n === n); const dice = !!(card.fx && card.fx.roll); const v = ST.map(t => t[n] || { r: 0, none: 0, high: 0, hw: 0 });
  return [`#${String(n).padStart(3, '0')} ${card.title}`, dice ? 'yes' : '', ...v.map(x => x.r), ...v.map(x => dice ? f1(100 * x.none / Math.max(1, x.r)) : ''), ...v.map(x => x.high ? f1(100 * x.hw / x.high) : '')]; });
const CARD_HEAD = ['Card', 'Dice?', 'Reveals C1', 'C2', 'C3', 'No effect % C1', 'C2', 'C3', 'High-roll Cestor won % C1', 'C2', 'C3'];
say('-- Cards granting free foundations (021, 037, 065, 067, 107) --'); table(CARD_HEAD, cardRows([21, 37, 65, 67, 107]));
say('-- Cards destroying foundations or settlements (071, 072, 110, 112, 120) and the construction ban (111) --'); table(CARD_HEAD, cardRows([71, 72, 110, 111, 112, 120]));
say('-- Marketplace cards (097-104) --'); table(CARD_HEAD, cardRows([97, 98, 99, 100, 101, 102, 103, 104]));
const hookCards = h => CC.SITUATION_DECK.filter(c => c.fx && c.fx[h]).map(c => c.n);
say('-- Education cards --'); table(CARD_HEAD, cardRows(hookCards('edu')));
say('-- Production cards --'); table(CARD_HEAD, cardRows([...new Set([...hookCards('prod'), ...hookCards('prodLate'), ...hookCards('noProd')])].sort((a, b) => a - b)));
say('-- Every card --'); table(CARD_HEAD, cardRows(CC.SITUATION_DECK.map(c => c.n)));

// ------------------------------------------------------------------ K. progression
say('== K. GAME PROGRESSION AND COMPLETION ==');
const won = k => G[k].filter(g => g.winner != null);
table(['Measurement', 'Cost 1', 'Cost 2', 'Cost 3'], [
  ['Games reaching 10 VP', ...K.map(k => `${won(k).length} of ${N}`)], ['Unfinished games (round cap)', ...K.map(k => G[k].filter(g => g.winner == null).length)], ['Engine errors', ...K.map(k => G[k].filter(g => g.error).length)],
  ['Game length, median', ...K.map(k => median(won(k).map(g => g.rounds)))], ['Game length, mean', ...K.map(k => f2(mean(won(k).map(g => g.rounds))))],
  ['Game length, minimum', ...K.map(k => Math.min(...won(k).map(g => g.rounds)))], ['Game length, maximum', ...K.map(k => Math.max(...won(k).map(g => g.rounds)))],
  ['First City in the game, median round', ...K.map(k => median(G[k].map(firstCityG)))],
  ['First Charter (Cestors reaching one), median round', ...K.map(k => median(P[k].map(p => p.firstCharter)))],
]);
const lenB = r => r <= 15 ? '≤15' : r <= 20 ? '16-20' : r <= 25 ? '21-25' : r <= 30 ? '26-30' : r <= 40 ? '31-40' : r <= 50 ? '41-50' : '51+';
table(['Game length (rounds)', 'Cost 1', 'Cost 2', 'Cost 3'], ['≤15', '16-20', '21-25', '26-30', '31-40', '41-50', '51+'].map(b => [b, ...K.map(k => G[k].filter(g => lenB(g.rounds) === b).length)]));
const longestIdle = g => { let best = 0, run = 0; for (let r = 1; r < g.rounds; r++) { if (!(g.foundByRound || {})[r]) { run++; best = Math.max(best, run); } else run = 0; } return best; };
table(HEAD('Measurement'), [
  gameRow('Game length, mean rounds', g => g.rounds),
  gameRow('First City in the game, mean round', g => firstCityG(g)),
  gameRow('Cities per game', g => GS(g, 'cities')),
  gameRow('Games with ≥5 consecutive completed rounds without any foundation installed (%)', g => longestIdle(g) >= 5 ? 100 : 0, 1),
  gameRow('Longest run of completed rounds without a foundation, mean', g => longestIdle(g)),
  gameRow('Share of completed rounds without any foundation (%)', g => { let z = 0; for (let r = 1; r < g.rounds; r++) if (!(g.foundByRound || {})[r]) z++; return 100 * z / Math.max(1, g.rounds - 1); }, 1),
]);
table(HEAD('Measurement'), [meanRow('Mean final VP, all Cestors', p => p.vp), meanRow('Non-winners finishing with 0 VP (%)', p => p.vp === 0 ? 100 : 0, p => !p.won, 1), meanRow('Living Lords, averaged over rounds', p => S(p, 'lordRounds') / p.g.rounds)]);
table(['Final VP', 'Cost 1', 'Cost 2', 'Cost 3'], Array.from({ length: 11 }, (_, v) => [v, ...K.map(k => `${P[k].filter(p => p.vp === v).length} (${f1(100 * P[k].filter(p => p.vp === v).length / P[k].length)}%)`)]));

// ------------------------------------------------------------------ L. secondary
say('== L. SECONDARY BALANCE ==');
table(HEAD('Category'), ['Builder', 'Balanced', 'Warlord', 'Merchant'].map(x => winRow(x, p => p.personality === x)));
table(HEAD('Category'), [0, 1, 2, 3].map(s => winRow('Seat ' + (s + 1), p => p.seat === s)).concat([winRow('First Cestor', p => p.pos === 0)]));
for (const [x, y] of [['A', 'B'], ['A', 'C'], ['B', 'C']]) say(`Paired games won by the same Cestor, ${LAB[x]} vs ${LAB[y]}: ${G[x].filter((g, i) => g.winner === G[y][i].winner).length} of ${N}.`);
say('');

// ------------------------------------------------------------------ M. comparative summary
say('== M. COMPARATIVE SUMMARY: CONTROL AND PLAYTESTS 002–006 (each against the same control; not cumulative) ==');
const loadG = f => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).games; } catch (e) { return null; } };
const SETS = [['Control', G.A], ['PT002', loadG('playtest-002/raw-experimental.json')], ['PT003', loadG('playtest-003/raw-experimental.json')], ['PT004', loadG('playtest-004/raw-experimental.json')], ['PT005', loadG('playtest-005/raw-experimental.json')], ['PT006 Cost 2', G.B], ['PT006 Cost 3', G.C]];
const has = (games, k) => games.some(g => g.players.some(p => p.stats[k] != null));
const metrics = games => {
  const ps = games.flatMap(g => g.players.map(p => ({ won: g.winner === p.seat, cls: p.startClass, pe: PE.has(p.startInst), inst: p.startInst, arch: p.startArch, p, g })));
  const wr = f => { const s = ps.filter(f); return 100 * s.filter(x => x.won).length / s.length; };
  const ws = key => { const t = {}; for (const x of ps) { const y = t[key(x)] = t[key(x)] || [0, 0]; y[0]++; if (x.won) y[1]++; } let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(q / n - m * m); };
  const w = games.filter(g => g.winner != null); const used = new Set(); games.forEach(g => Object.keys(g.abilityUse || {}).forEach(k => used.add(k)));
  let r = 0, none = 0; for (const g of games) for (const v of Object.values(g.sitStats || {})) { r += v.reveals; none += v.noEligible; }
  return [wr(x => x.cls === 'Face'), wr(x => x.cls === 'Edge'), wr(x => x.cls === 'Corner'), wr(x => x.cls === 'Face') - wr(x => x.cls === 'Corner'), ws(x => x.cls), ws(x => x.arch), ws(x => x.inst), wr(x => x.pe) - wr(x => !x.pe),
    median(ps.map(x => x.p.firstCharter)), median(games.map(firstCityG)), median(w.map(g => g.rounds)), mean(games.map(g => g.rounds)), mean(w.map(snow)),
    100 * ps.filter(x => (x.p.stats.stampL2 || 0) + (x.p.stats.stampL3 || 0) > 0).length / ps.length, mean(ps.map(x => x.p.stats.prodR10 || 0)),
    has(games, 'dormantRounds') ? mean(ps.map(x => x.p.stats.dormantRounds || 0)) : null, mean(ps.map(x => RES.reduce((t, k) => t + x.p.treasury[k], 0))), used.size,
    mean(games.map(g => GS(g, 'attacks'))), mean(games.map(g => GS(g, 'trades'))), mean(games.map(g => GS(g, 'exPhysical'))), 100 * none / r,
    100 * ps.filter(x => !x.won && x.p.vp === 0).length / ps.filter(x => !x.won).length];
};
const ML = ['Face win %', 'Edge win %', 'Corner win %', 'Face − Corner gap (pp)', 'Class inequality (wSD)', 'Archetype inequality (wSD)', 'Stamp inequality (wSD)', 'Magical − ordinary advantage (pp)', 'Median first Charter (Cestors reaching one)', 'Median first City in the game', 'Median game length', 'Mean game length', 'Winner first City → victory, mean',
  'Education beyond Initiate (%)', 'Resources produced rounds 1-10 per Cestor', 'Dormant starting-village rounds per Cestor', 'Unspent tokens at game end per Cestor', 'Distinct abilities activated (of 82)', 'Attacks per game', 'Private trades per game', 'Citadel exchanges per game', 'Situation reveals with no eligible Cestor (%)', 'Non-winners finishing with 0 VP (%)'];
const MV = SETS.map(([, g]) => g ? metrics(g) : null);
table(['Measurement', ...SETS.map(s => s[0])], ML.map((l, i) => [l, ...MV.map(m => m && m[i] != null ? f1(m[i]) : 'unavailable')]));
say('-- Individual Archetype win rates across all conditions (n identical) --');
table(['Archetype', 'Class', 'n', ...SETS.map(s => s[0])], archs.map(a => { const v = SETS.map(([, g]) => { const ps = g.flatMap(x => x.players.filter(p => p.startArch === a.id).map(p => x.winner === p.seat)); return [ps.length, 100 * ps.filter(Boolean).length / ps.length]; });
  return [a.name, a.cls, v[0][0], ...v.map(x => f1(x[1]))]; }).sort((x, y) => (+y[3]) - (+x[3])));

fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n'));
console.log(out.length + ' lines written to analysis.txt');
