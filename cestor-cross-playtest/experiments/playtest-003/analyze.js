#!/usr/bin/env node
/* AI Playtest 003 — analysis of raw-control.json vs raw-experimental.json → analysis.txt (plain text).
   Win rates use the number of starting Cestors in a category as the denominator.
   Uncertainty: 95% intervals from a paired bootstrap that resamples whole games (seeds), 2,000 resamples,
   so the four Cestors of a game stay together and both conditions use the same resampled seeds. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const load = c => JSON.parse(fs.readFileSync(path.join(__dirname, `raw-${c}.json`), 'utf8'));
const RAW = { C: load('control'), E: load('experimental') };
const G = { C: RAW.C.games, E: RAW.E.games };
const N = G.C.length;
const out = [];
const say = (...a) => out.push(a.join(' '));
const PE = new Set(['Monastery', 'Observatory']);
const RES = CC.RES;

// ------------------------------------------------------------------ helpers
const f1 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1);
const f2 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 100) / 100).toFixed(2);
const sgn = (v, d = 1) => v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : '') + (d === 2 ? f2(v) : f1(v));
const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => a.length ? a.reduce((t, x) => t + x, 0) / a.length : null;
const rel = (c, e) => c ? sgn(100 * (e - c) / c) + '%' : '—';
function table(head, rows) {
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i])).join(' | ');
  say(line(head)); say(w.map(x => '-'.repeat(x)).join('-|-')); rows.forEach(r => say(line(r))); say('');
}
const dbin = d => d == null ? 'no legal route' : d <= 10 ? '0-10 MP' : d <= 15 ? '11-15 MP' : d <= 20 ? '16-20 MP' : d <= 25 ? '21-25 MP' : '26+ MP';
const players = c => G[c].flatMap((g, gi) => g.error ? [] : g.players.map(p => Object.assign({ gi, g, won: g.winner === p.seat, arch: CC.archById(p.startArch).name, dbin: dbin(p.citDist0), pe: PE.has(p.startInst),
  cls: p.startClass, inst: p.startInst, grp: `${p.startClass} · ${PE.has(p.startInst) ? 'Potential/Essence Stamp' : 'ordinary Stamp'}` }, p)));
const P = { C: players('C'), E: players('E') };

// paired bootstrap over game indices
const rng = CC.makeRng(20261215);
const BOOT = Array.from({ length: 2000 }, () => Array.from({ length: N }, () => Math.floor(rng() * N)));
const byGame = c => { const m = Array.from({ length: N }, () => []); for (const p of P[c]) m[p.gi].push(p); return m; };
const PG = { C: byGame('C'), E: byGame('E') };
// stat(c, idxList) → number ; returns CI of stat(E) - stat(C) and of each
function ci(fn) {
  const d = [], cc = [], ee = [];
  for (const idx of BOOT) { const a = fn('C', idx), b = fn('E', idx); if (a == null || b == null) continue; cc.push(a); ee.push(b); d.push(b - a); }
  const q = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
  return { d: [q(d, 0.025), q(d, 0.975)], c: [q(cc, 0.025), q(cc, 0.975)], e: [q(ee, 0.025), q(ee, 0.975)] };
}
const ALL = Array.from({ length: N }, (_, i) => i);
const winRate = filter => (c, idx) => { let w = 0, n = 0; for (const i of idx) for (const p of PG[c][i]) if (filter(p)) { n++; if (p.won) w++; } return n ? 100 * w / n : null; };
const meanPer = (getter, filter) => (c, idx) => { let t = 0, n = 0; for (const i of idx) for (const p of PG[c][i]) if (!filter || filter(p)) { const v = getter(p); if (v != null) { t += v; n++; } } return n ? t / n : null; };
const meanGame = getter => (c, idx) => { let t = 0, n = 0; for (const i of idx) { const g = G[c][i]; if (g.error) continue; t += getter(g); n++; } return n ? t / n : null; };
const fmtCI = r => `[${sgn(r[0])}, ${sgn(r[1])}]`;
const verdict = r => (r[0] > 0 || r[1] < 0) ? 'yes' : 'no';
function winRow(label, filter) {
  const n = P.C.filter(filter).length;
  const c = winRate(filter)('C', ALL), e = winRate(filter)('E', ALL);
  const k = ci(winRate(filter));
  return [label, n, f1(c), f1(e), sgn(e - c), fmtCI(k.d), verdict(k.d)];
}
const WIN_HEAD = ['Category', 'Starting Cestors (each condition)', 'Control win %', 'Experimental win %', 'Difference (pp)', '95% CI of difference', 'Beyond sampling noise?'];
function meanRow(label, getter, filter, digits) {
  const c = meanPer(getter, filter)('C', ALL), e = meanPer(getter, filter)('E', ALL);
  const k = ci(meanPer(getter, filter));
  const fm = digits === 2 ? f2 : f1;
  return [label, fm(c), fm(e), sgn(e - c, digits), rel(c, e), fmtCI(k.d), verdict(k.d)];
}
const MEAN_HEAD = ['Measurement', 'Control', 'Experimental', 'Difference', 'Relative change', '95% CI of difference', 'Beyond sampling noise?'];
function milestone(label, key, filter) {
  const r = c => { const ps = P[c].filter(filter); const hit = ps.filter(p => p[key] != null); return { n: ps.length, hit: hit.length, med: median(hit.map(p => p[key])) }; };
  const a = r('C'), b = r('E');
  return [label, a.n, `${a.hit} (${f1(100 * a.hit / a.n)}%)`, `${b.hit} (${f1(100 * b.hit / b.n)}%)`, f1(a.med), f1(b.med), sgn(b.med - a.med)];
}
const MILE_HEAD = ['Group', 'Cestors', 'Reached: control', 'Reached: experimental', 'Median round: control', 'Median round: experimental', 'Difference (rounds)'];
const S = (p, k) => p.stats[k] || 0;
const GS = (g, k) => (g.stats && g.stats[k]) || 0;
const gameRow = (label, getter) => { const c = meanGame(getter)('C', ALL), e = meanGame(getter)('E', ALL); const k = ci(meanGame(getter)); return [label, f2(c), f2(e), sgn(e - c, 2), rel(c, e), fmtCI(k.d), verdict(k.d)]; };

const CLS = ['Face', 'Edge', 'Corner'], LEV = ['Miasak', 'Egi', 'Solu'];
const GROUPS = ['Face · ordinary Stamp', 'Face · Potential/Essence Stamp', 'Edge · ordinary Stamp', 'Edge · Potential/Essence Stamp', 'Corner · ordinary Stamp', 'Corner · Potential/Essence Stamp'];
const BINS = ['0-10 MP', '11-15 MP', '16-20 MP', '21-25 MP', '26+ MP', 'no legal route'];
const segs = (withGroups) => [['All Cestors', () => true], ...CLS.map(k => [k, p => p.cls === k]), ...LEV.map(k => ['Native ' + k, p => p.native === k]), ...(withGroups ? GROUPS.map(k => [k, p => p.grp === k]) : [])];
const preEx = p => S(p, 'exPreCharter');

// ------------------------------------------------------------------ 0. integrity
say('== DATA INTEGRITY ==');
const sigSame = G.C.filter((g, i) => g.setupSignature && g.setupSignature === G.E[i].setupSignature).length;
let same002 = null;
try { const o = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'playtest-002', 'raw-control.json'), 'utf8')).games;
  same002 = o.filter((g, i) => g.winner === G.C[i].winner && g.rounds === G.C[i].rounds && JSON.stringify(g.players.map(p => [p.vp, p.firstCharter, p.firstCity, p.stats.produced])) === JSON.stringify(G.C[i].players.map(p => [p.vp, p.firstCharter, p.firstCity, p.stats.produced]))).length; } catch (e) { }
table(['Check', 'Control', 'Experimental'], [
  ['Games run', G.C.length, G.E.length],
  ['Engine errors', G.C.filter(g => g.error).length, G.E.filter(g => g.error).length],
  ['Simulator version', RAW.C.simVersion, RAW.E.simVersion],
  ['remoteCitadel (Early Remote Citadel Access)', RAW.C.config.rules.remoteCitadel, RAW.E.config.rules.remoteCitadel],
  ['initiateOrdinaryMin (Playtest 002 modification)', RAW.C.config.rules.initiateOrdinaryMin, RAW.E.config.rules.initiateOrdinaryMin],
  ['Paired games with identical setup signature', `${sigSame} of ${N}`, ''],
  ['Control games identical to Playtest 002 control (winner, length, every Cestor VP/charter/City/production)', same002 == null ? 'unavailable' : `${same002} of ${N}`, ''],
]);

// ------------------------------------------------------------------ A. balance
say('== A. STARTING ARCHETYPE BALANCE ==');
say('-- Win rate by Archetype class (fair share 25%) --');
table(WIN_HEAD, CLS.map(k => winRow(k, p => p.cls === k)));
say('-- Win-rate gaps between classes (pp) --');
const gap = (a, b) => (c, idx) => { const x = winRate(p => p.cls === a)(c, idx), y = winRate(p => p.cls === b)(c, idx); return x == null || y == null ? null : x - y; };
table(['Gap', 'Control', 'Experimental', 'Difference', '95% CI of difference', 'Beyond sampling noise?'], [['Face − Corner', 'Face', 'Corner'], ['Face − Edge', 'Face', 'Edge'], ['Edge − Corner', 'Edge', 'Corner']].map(([l, a, b]) => {
  const c = gap(a, b)('C', ALL), e = gap(a, b)('E', ALL), k = ci(gap(a, b)); return [l, f1(c), f1(e), sgn(e - c), fmtCI(k.d), verdict(k.d)]; }));
say('-- Win rate by native cosmological level --');
table(WIN_HEAD, LEV.map(k => winRow(k, p => p.native === k)));
say('-- Win rate by class and native level --');
table(WIN_HEAD, CLS.flatMap(c => LEV.map(l => [c, l])).filter(([c, l]) => P.C.some(p => p.cls === c && p.native === l)).map(([c, l]) => winRow(`${c} · ${l}`, p => p.cls === c && p.native === l)));
say('-- Win rate by initial shortest legal travel distance to a Citadel marketplace position (movement points) --');
table(WIN_HEAD, BINS.filter(b => P.C.some(p => p.dbin === b)).map(b => winRow(b, p => p.dbin === b)));
say('-- Class within distance band (does class still predict victory at equal distance?) --');
table(WIN_HEAD, BINS.flatMap(b => CLS.map(c => [b, c])).filter(([b, c]) => P.C.filter(p => p.dbin === b && p.cls === c).length >= 20).map(([b, c]) => winRow(`${b} · ${c}`, p => p.dbin === b && p.cls === c)));
say('-- Win rate by start group --');
table(WIN_HEAD, GROUPS.map(k => winRow(k, p => p.grp === k)));
say('-- Win rate by starting Institution (Stamp) --');
table(WIN_HEAD, CC.INSTS.map(i => i.name).map(k => winRow(k, p => p.inst === k)).sort((a, b) => b[2] - a[2]));
say('-- Win rate by class and starting Stamp --');
const combos = [...new Set(P.C.map(p => `${p.cls} · ${p.inst}`))].sort();
table(WIN_HEAD, combos.map(k => winRow(k, p => `${p.cls} · ${p.inst}` === k)).sort((a, b) => b[2] - a[2]));
say('-- Win rate by Archetype (all 26) --');
const archs = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
table(['Archetype', 'Class', 'Native', 'Start Stamp(s) seen', 'Median distance', ...WIN_HEAD.slice(1)], archs.map(a => {
  const r = winRow(a.name, p => p.startArch === a.id);
  const ps = P.C.filter(p => p.startArch === a.id);
  return [a.name, a.cls, a.custodians[2], [...new Set(ps.map(p => p.inst))].join('/'), median(ps.map(p => p.citDist0).filter(v => v != null)), ...r.slice(1)];
}).sort((x, y) => (+y[6]) - (+x[6])));
say('-- Spread of win rates (weighted standard deviation, pp; lower = more even) --');
const wsd = key => (c, idx) => { const t = {}; for (const i of idx) for (const p of PG[c][i]) { const k = key(p); const x = t[k] = t[k] || [0, 0]; x[0]++; if (p.won) x[1]++; }
  let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(Math.max(0, q / n - m * m)); };
table(['Measurement', 'Control', 'Experimental', 'Difference', '95% CI of difference', 'Beyond sampling noise?'], [['By Archetype (26)', p => p.startArch], ['By starting Stamp (8)', p => p.inst], ['By class (3)', p => p.cls], ['By native level (3)', p => p.native]].map(([l, k]) => {
  const c = wsd(k)('C', ALL), e = wsd(k)('E', ALL), r = ci(wsd(k)); return [l, f1(c), f1(e), sgn(e - c), fmtCI(r.d), verdict(r.d)]; }));

// logistic regression: win ~ class + P/E Stamp + native level + distance
say('-- Logistic regression of victory (each starting Cestor one observation; reference: Face, ordinary Stamp, native Miasak) --');
const FEAT = ['Intercept', 'Edge (vs Face)', 'Corner (vs Face)', 'Potential/Essence Stamp', 'Native Egi (vs Miasak)', 'Native Solu (vs Miasak)', 'Distance to Citadel (per 5 MP)'];
const xrow = p => [1, p.cls === 'Edge' ? 1 : 0, p.cls === 'Corner' ? 1 : 0, p.pe ? 1 : 0, p.native === 'Egi' ? 1 : 0, p.native === 'Solu' ? 1 : 0, (p.citDist0 == null ? 30 : p.citDist0) / 5];
function logit(rows) {
  const k = FEAT.length; let b = new Array(k).fill(0);
  for (let it = 0; it < 25; it++) {
    const H = Array.from({ length: k }, () => new Array(k).fill(0)), g = new Array(k).fill(0);
    for (const [x, y] of rows) { let z = 0; for (let j = 0; j < k; j++) z += b[j] * x[j]; const pr = 1 / (1 + Math.exp(-z)), w = pr * (1 - pr);
      for (let j = 0; j < k; j++) { g[j] += (y - pr) * x[j]; for (let m = 0; m < k; m++) H[j][m] += w * x[j] * x[m]; } }
    for (let j = 0; j < k; j++) H[j][j] += 1e-6;
    const A = H.map((r, i) => [...r, g[i]]);
    for (let i = 0; i < k; i++) { let mx = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[mx][i])) mx = r; [A[i], A[mx]] = [A[mx], A[i]];
      for (let r = 0; r < k; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let m = i; m <= k; m++) A[r][m] -= f * A[i][m]; } }
    const step = A.map((r, i) => r[k] / r[i]); b = b.map((v, i) => v + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return b;
}
const fitC = (c, idx) => logit(idx.flatMap(i => PG[c][i].map(p => [xrow(p), p.won ? 1 : 0])));
const bC = fitC('C', ALL), bE = fitC('E', ALL);
const bootB = { C: [], E: [] };
for (const idx of BOOT.slice(0, 500)) { bootB.C.push(fitC('C', idx)); bootB.E.push(fitC('E', idx)); }
const qq = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
table(['Term (log-odds)', 'Control', 'Control 95% CI', 'Experimental', 'Experimental 95% CI', 'Difference', '95% CI of difference'], FEAT.map((f, j) => {
  const cc = bootB.C.map(b => b[j]), ee = bootB.E.map(b => b[j]), dd = ee.map((v, i) => v - cc[i]);
  const r2 = v => (Math.round(v * 100) / 100).toFixed(2);
  return [f, r2(bC[j]), `[${r2(qq(cc, .025))}, ${r2(qq(cc, .975))}]`, r2(bE[j]), `[${r2(qq(ee, .025))}, ${r2(qq(ee, .975))}]`, r2(bE[j] - bC[j]), `[${r2(qq(dd, .025))}, ${r2(qq(dd, .975))}]`]; }));
say('(500 paired game-level bootstrap resamples. Positive = more likely to win. Corners are never native to Miasak and most Faces are, so class, level and distance overlap; read terms as adjusted associations, not causes.)');
say('');

// ------------------------------------------------------------------ B. geography
say('== B. GEOGRAPHICAL ACCESSIBILITY AND TRAVEL (per starting Cestor, before its first Municipal Charter unless stated) ==');
const distTab = c => { const out = {}; for (const [l, f] of segs(false)) { const v = P[c].filter(f).map(p => p.citDist0).filter(v => v != null); out[l] = [mean(v), median(v), Math.min(...v), Math.max(...v)]; } return out; };
const dC = distTab('C');
table(['Group', 'Cestors', 'Mean MP', 'Median MP', 'Min', 'Max', 'No legal route'], segs(false).map(([l, f]) => [l, P.C.filter(f).length, f1(dC[l][0]), dC[l][1], dC[l][2], dC[l][3], P.C.filter(f).filter(p => p.citDist0 == null).length]));
say('(Shortest legal route over the board at setup, counting vertical passage and desert costs; identical in both conditions. Actual travel also depends on movement rolls, occupied spaces and Situations.)');
say('');
for (const [label, filter] of segs(false)) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Movement points spent on Citadel-bound moves', p => S(p, 'citTravelMP'), filter),
    meanRow('Rounds with a Citadel-bound move', p => S(p, 'citTravelRounds'), filter),
    meanRow('Physical Citadel arrivals (visits)', p => S(p, 'citVisitsPre'), filter, 2),
    meanRow('Rounds waiting at the marketplace for eligibility', p => S(p, 'marketWaitPre'), filter, 2),
    meanRow('Physical exchanges before first Charter', p => preEx(p) - S(p, 'exRemote'), filter, 2),
    meanRow('Remote exchanges before first Charter', p => S(p, 'exRemote'), filter, 2),
    meanRow('Exchanges after first Charter (all physical)', p => S(p, 'exPostCharter'), filter, 2),
    meanRow('Lord returns to the starting village after an absence', p => S(p, 'starterReturns'), filter, 2),
    meanRow('Starting-village departures (Lord leaves, village goes dormant)', p => S(p, 'starterDepartures'), filter, 2),
  ]);
}
say('-- First marketplace exchange (any kind) --');
table(MILE_HEAD, segs(true).map(([l, f]) => milestone(l, 'firstExchange', f)));
table(MEAN_HEAD, [
  gameRow('Citadel-bound Lords finding every marketplace position occupied (per game)', g => g.players.reduce((t, p) => t + (p.stats.marketFull || 0), 0)),
  gameRow('Rounds waiting at the marketplace, whole game (per game)', g => g.players.reduce((t, p) => t + (p.stats.marketWaitRounds || 0), 0)),
  gameRow('Physical Citadel visits, whole game (per game)', g => g.players.reduce((t, p) => t + (p.stats.citVisits || 0), 0)),
]);

// ------------------------------------------------------------------ C. dormancy
say('== C. VILLAGE DORMANCY AND STARTING ECONOMY (starting village, before the Cestor\'s first Charter) ==');
for (const [label, filter] of segs(true)) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Rounds observed (before first Charter, starting village unchartered)', p => S(p, 'preRounds'), filter),
    meanRow('Dormant rounds: sponsoring Lord alive but away', p => S(p, 'dormantRounds'), filter),
    meanRow('...of which in rounds 1-10', p => S(p, 'dormantR10'), filter),
    meanRow('Production lost to Lord absence (tokens)', p => S(p, 'dormantLost'), filter),
    meanRow('...of which in rounds 1-10', p => S(p, 'dormantLostR10'), filter),
    meanRow('Zero rounds with Lord present: Initiate/ordinary values give 0', p => S(p, 'zeroInitiate'), filter),
    meanRow('Zero rounds with Lord present: Situations removed all output', p => S(p, 'zeroSituation'), filter),
    meanRow('Rounds with no sponsoring Lord (dead or unassigned)', p => S(p, 'unsponsoredRounds'), filter),
    meanRow('Resources produced, rounds 1-5', p => S(p, 'prodR5'), filter),
    meanRow('Resources produced, rounds 1-10', p => S(p, 'prodR10'), filter),
    meanRow('Resources produced, whole game', p => S(p, 'produced'), filter),
    meanRow('Share of rounds blocked by a resource shortage (%)', p => 100 * S(p, 'shortageRounds') / Math.max(1, p.g.rounds), filter),
  ]);
}
say('-- Charter readiness (proxy for acquiring the fourth distinct type: installed + treasury types reach 4 incl. Governance) --');
table(MILE_HEAD, segs(true).map(([l, f]) => milestone(l, 'charterReady', f)));
say('-- First Municipal Charter --');
table(MILE_HEAD, segs(true).map(([l, f]) => milestone(l, 'firstCharter', f)));
table(MILE_HEAD, combos.map(k => milestone(k, 'firstCharter', p => `${p.cls} · ${p.inst}` === k)));
say('-- First City --');
table(MILE_HEAD, segs(true).map(([l, f]) => milestone(l, 'firstCity', f)));
say('-- Fate of the starting village at game end --');
const fate = (c, f, k) => P[c].filter(f).filter(p => p.starterFate === k).length;
table(['Group', 'Cestors', 'Chartered C', 'Chartered E', 'Still a village C', 'Still a village E', 'Ghost Village C', 'Ghost Village E', 'Removed C', 'Removed E'], segs(false).map(([l, f]) => [l, P.C.filter(f).length, ...['chartered', 'village', 'ghost', 'removed'].flatMap(k => [fate('C', f, k), fate('E', f, k)])]));
table(MEAN_HEAD, [
  gameRow('#071 removals (per game)', g => g.players.reduce((t, p) => t + (p.stats.sit071Removed || 0), 0)),
  gameRow('#071 removals of a starting village (per game)', g => g.players.reduce((t, p) => t + (p.stats.sit071Starter || 0), 0)),
]);

// ------------------------------------------------------------------ D. remote use
say('== D. REMOTE MARKETPLACE UTILISATION (experimental condition only) ==');
const PEx = P.E;
const remRow = (l, f) => { const ps = PEx.filter(f); const used = ps.filter(p => S(p, 'exRemote') > 0); const elig = mean(ps.map(p => S(p, 'remoteEligRounds')));
  return [l, ps.length, `${used.length} (${f1(100 * used.length / ps.length)}%)`, f2(mean(ps.map(p => S(p, 'exRemote')))), f2(mean(used.map(p => S(p, 'exRemote')))), f1(median(used.map(p => p.firstRemote))), f1(elig), f2(mean(ps.map(p => S(p, 'remoteSuspendedRounds')))), `${ps.length - used.length} (${f1(100 * (ps.length - used.length) / ps.length)}%)`]; };
const REM_HEAD = ['Group', 'Cestors', 'Used remote access', 'Remote exchanges per Cestor', '...per user', 'Median round of first remote exchange', 'Eligible rounds per Cestor', 'Rounds suspended by #104 per Cestor', 'No remote exchange (no practical benefit)'];
table(REM_HEAD, [...segs(true).map(([l, f]) => remRow(l, f)), ...CC.INSTS.map(i => i.name).map(k => remRow('Stamp: ' + k, p => p.inst === k))]);
table(REM_HEAD, archs.map(a => remRow(a.name, p => p.startArch === a.id)));
say('-- Resources surrendered and acquired remotely, per starting Cestor (experimental) --');
table(['Discipline', 'Surrendered remotely', 'Acquired remotely', 'Surrendered at the Citadel (all, E)', 'Acquired at the Citadel (all, E)', 'Surrendered at the Citadel (all, C)', 'Acquired at the Citadel (all, C)'], RES.map(r => [r,
  f2(mean(PEx.map(p => S(p, 'remGive_' + r)))), f2(mean(PEx.map(p => S(p, 'remGet_' + r)))), f2(mean(PEx.map(p => S(p, 'citGive_' + r)))), f2(mean(PEx.map(p => S(p, 'citGet_' + r)))), f2(mean(P.C.map(p => S(p, 'citGive_' + r)))), f2(mean(P.C.map(p => S(p, 'citGet_' + r))))]));
say('-- Did users of remote access win more? (experimental; association only) --');
table(['Group', 'Users', 'Users win %', 'Non-users', 'Non-users win %'], segs(false).map(([l, f]) => { const ps = PEx.filter(f), u = ps.filter(p => S(p, 'exRemote') > 0), n = ps.filter(p => !S(p, 'exRemote'));
  return [l, u.length, f1(100 * u.filter(p => p.won).length / Math.max(1, u.length)), n.length, f1(100 * n.filter(p => p.won).length / Math.max(1, n.length))]; }));

// ------------------------------------------------------------------ E. education
say('== E. EDUCATION AND SPECIAL ABILITIES ==');
for (const [label, filter] of segs(true)) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Levels beyond Initiate completed before first Charter', p => S(p, 'eduPreCharter'), filter, 2),
    meanRow('Education levels completed, whole game', p => S(p, 'stamps'), filter, 2),
    meanRow('New Initiate Stamps', p => S(p, 'stampL1'), filter, 2),
    meanRow('Practitioner levels', p => S(p, 'stampL2'), filter, 2),
    meanRow('Exemplar levels', p => S(p, 'stampL3'), filter, 2),
    meanRow('Cestors completing any level beyond Initiate (%)', p => (S(p, 'stampL2') + S(p, 'stampL3')) > 0 ? 100 : 0, filter),
  ]);
}
const guardKey = k => k.startsWith('Guardian · ');
table(MEAN_HEAD, [
  gameRow('Institutional ability activations (per game)', g => Object.entries(g.abilityUse).filter(([k]) => !guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Guardian ability activations (per game)', g => Object.entries(g.abilityUse).filter(([k]) => guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Distinct abilities activated in a game', g => Object.keys(g.abilityUse).length),
  gameRow('Ability activations per game-round', g => Object.values(g.abilityUse).reduce((t, v) => t + v, 0) / g.rounds),
]);
const allAb = []; for (const a of archs) { for (const w of Object.values(a.wedges)) allAb.push(a.name + ' — ' + w.ability); allAb.push('Guardian · ' + a.guardianName); }
const cover = c => { const used = new Set(), held = new Set(); for (const g of G[c]) { if (g.error) continue; Object.keys(g.abilityUse).forEach(k => used.add(k)); (g.held || []).forEach(k => held.add(k)); }
  return { used, held, neverHeld: allAb.filter(k => !held.has(k) && !used.has(k)), heldNotUsed: allAb.filter(k => held.has(k) && !used.has(k)) }; };
const cvC = cover('C'), cvE = cover('E');
table(['Ability coverage across all 400 games (82 abilities)', 'Control', 'Experimental', 'Difference'], [
  ['Distinct abilities activated at least once', cvC.used.size, cvE.used.size, cvE.used.size - cvC.used.size],
  ['...institutional (of 56)', [...cvC.used].filter(k => !guardKey(k)).length, [...cvE.used].filter(k => !guardKey(k)).length, [...cvE.used].filter(k => !guardKey(k)).length - [...cvC.used].filter(k => !guardKey(k)).length],
  ['...Guardian (of 26)', [...cvC.used].filter(guardKey).length, [...cvE.used].filter(guardKey).length, [...cvE.used].filter(guardKey).length - [...cvC.used].filter(guardKey).length],
  ['Never held by any Lord or Guardian', cvC.neverHeld.length, cvE.neverHeld.length, cvE.neverHeld.length - cvC.neverHeld.length],
  ['Held but never activated', cvC.heldNotUsed.length, cvE.heldNotUsed.length, cvE.heldNotUsed.length - cvC.heldNotUsed.length],
]);
say('Activated in experimental only: ' + ([...cvE.used].filter(k => !cvC.used.has(k)).join('; ') || 'none'));
say('Activated in control only: ' + ([...cvC.used].filter(k => !cvE.used.has(k)).join('; ') || 'none'));
say('');
const abUse = c => { const t = {}; for (const g of G[c]) if (!g.error) for (const [k, v] of Object.entries(g.abilityUse)) t[k] = (t[k] || 0) + v; return t; };
const auC = abUse('C'), auE = abUse('E');
table(['Ability (totals over 400 games)', 'Control', 'Experimental', 'Difference'], [...new Set([...Object.keys(auC), ...Object.keys(auE)])].sort((a, b) => ((auE[b] || 0) + (auC[b] || 0)) - ((auE[a] || 0) + (auC[a] || 0))).map(k => [k, auC[k] || 0, auE[k] || 0, sgn((auE[k] || 0) - (auC[k] || 0))]));

// ------------------------------------------------------------------ F. progression
say('== F. GAME PROGRESSION ==');
const prog = c => { const ok = G[c].filter(g => !g.error); const won = ok.filter(g => g.winner != null); return { ok, won, unfinished: ok.filter(g => g.winner == null).length }; };
const pc = prog('C'), pe = prog('E');
const rounds = x => x.won.map(g => g.rounds);
const firstCity = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const snow = g => g.rounds - g.players.find(p => p.seat === g.winner).firstCity;
table(['Measurement', 'Control', 'Experimental', 'Difference'], [
  ['Games reaching 10 VP', `${pc.won.length} of ${N}`, `${pe.won.length} of ${N}`, pe.won.length - pc.won.length],
  ['Unfinished games (round cap 400)', pc.unfinished, pe.unfinished, pe.unfinished - pc.unfinished],
  ['Game length, median rounds', median(rounds(pc)), median(rounds(pe)), sgn(median(rounds(pe)) - median(rounds(pc)))],
  ['Game length, mean rounds', f2(mean(rounds(pc))), f2(mean(rounds(pe))), sgn(mean(rounds(pe)) - mean(rounds(pc)), 2)],
  ['Game length, minimum', Math.min(...rounds(pc)), Math.min(...rounds(pe)), Math.min(...rounds(pe)) - Math.min(...rounds(pc))],
  ['Game length, maximum', Math.max(...rounds(pc)), Math.max(...rounds(pe)), Math.max(...rounds(pe)) - Math.max(...rounds(pc))],
  ['First City in the game, median round', median(pc.ok.map(firstCity).filter(v => v != null)), median(pe.ok.map(firstCity).filter(v => v != null)), sgn(median(pe.ok.map(firstCity).filter(v => v != null)) - median(pc.ok.map(firstCity).filter(v => v != null)))],
  ['Winner: rounds from own first City to victory, median', median(pc.won.map(snow)), median(pe.won.map(snow)), sgn(median(pe.won.map(snow)) - median(pc.won.map(snow)))],
]);
const lenHist = c => { const h = {}; for (const g of G[c]) { const b = g.rounds <= 12 ? '≤12' : g.rounds <= 15 ? '13-15' : g.rounds <= 18 ? '16-18' : g.rounds <= 22 ? '19-22' : g.rounds <= 28 ? '23-28' : '29+'; h[b] = (h[b] || 0) + 1; } return h; };
const lhC = lenHist('C'), lhE = lenHist('E');
table(['Game length (rounds)', 'Control games', 'Experimental games', 'Difference'], ['≤12', '13-15', '16-18', '19-22', '23-28', '29+'].map(b => [b, lhC[b] || 0, lhE[b] || 0, sgn((lhE[b] || 0) - (lhC[b] || 0))]));
table(MEAN_HEAD, [
  gameRow('Game length, mean rounds', g => g.rounds),
  gameRow('Winner first City → victory, mean rounds', g => g.winner == null ? 0 : snow(g)),
  gameRow('First City in the game, mean round', g => firstCity(g) || g.rounds),
  gameRow('Municipal Charters granted per game', g => GS(g, 'charters')),
  gameRow('Towns standing at game end', g => g.players.reduce((t, p) => t + p.towns, 0) - GS(g, 'cities')),
  gameRow('Cities established per game', g => GS(g, 'cities')),
  gameRow('Villages founded per game (excluding starting villages)', g => GS(g, 'villages')),
  gameRow('Foundations installed per game', g => GS(g, 'foundations')),
  gameRow('Lords conjured per game', g => GS(g, 'conjured')),
  gameRow('Charters per game-round (pace)', g => GS(g, 'charters') / g.rounds),
  gameRow('Cities per game-round (pace)', g => GS(g, 'cities') / g.rounds),
]);
table(MEAN_HEAD, [
  meanRow('Living Lords per Cestor, averaged over rounds', p => S(p, 'lordRounds') / Math.max(1, p.g.rounds), null, 2),
  meanRow('Living Lords per Cestor at game end', p => p.lords, null, 2),
  meanRow('Resources produced per Cestor, whole game', p => S(p, 'produced')),
  meanRow('Resources produced per Cestor per round', p => S(p, 'produced') / p.g.rounds, null, 2),
  meanRow('Foundations installed per Cestor', p => S(p, 'foundations')),
  meanRow('Unspent tokens at game end per Cestor', p => RES.reduce((t, r) => t + p.treasury[r], 0)),
  meanRow('Mean final VP, all Cestors', p => p.vp),
  meanRow('Non-winners finishing with 0 VP (share, %)', p => p.vp === 0 ? 100 : 0, p => !p.won),
]);
const vpHist = c => { const h = {}; for (const p of P[c]) h[p.vp] = (h[p.vp] || 0) + 1; return h; };
const hc = vpHist('C'), he = vpHist('E');
table(['Final VP', 'Control: Cestors', 'Control %', 'Experimental: Cestors', 'Experimental %', 'Difference (pp)'],
  Array.from({ length: 11 }, (_, v) => [v, hc[v] || 0, f1(100 * (hc[v] || 0) / P.C.length), he[v] || 0, f1(100 * (he[v] || 0) / P.E.length), sgn(100 * ((he[v] || 0) - (hc[v] || 0)) / P.C.length)]));
say('-- Resources by discipline, per starting Cestor --');
table(['Discipline', 'Produced C', 'Produced E', 'Foundations C', 'Foundations E', 'Unspent at end C', 'Unspent at end E'], RES.map(r => [r, ...[p => S(p, 'produced_' + r), p => S(p, 'found_' + r), p => p.treasury[r]].flatMap(fn => [f2(mean(P.C.map(fn))), f2(mean(P.E.map(fn)))])]));

// ------------------------------------------------------------------ G. interaction
say('== G. STRATEGIC INTERACTION (per game, and per 10 game-rounds) ==');
const inter = [['Attacks', 'attacks'], ['Mutual attacks', 'mutualAttacks'], ['Lord deaths', 'deaths'], ['Negotiations (Diplomacy responses)', 'negotiations'], ['Completed private trades', 'trades'], ['Betrayals', 'betrayals'], ['Bridges constructed', 'bridges'], ['Ghost Villages created', 'ghostVillages'], ['Ghost Villages reclaimed', 'ghostReclaims'], ['Physical Citadel exchanges', 'exPhysical'], ['Remote Citadel exchanges', 'exRemote']];
table(MEAN_HEAD, inter.map(([l, k]) => gameRow(l, g => GS(g, k))));
table(MEAN_HEAD, inter.slice(0, 6).map(([l, k]) => gameRow(l + ' per 10 rounds', g => 10 * GS(g, k) / g.rounds)));

// ------------------------------------------------------------------ H. situations
say('== H. SITUATION CARD PERFORMANCE ==');
const sitTot = c => { const t = {}; for (const g of G[c]) if (!g.error) for (const [n, v] of Object.entries(g.sitStats || {})) { const x = t[n] = t[n] || { r: 0, none: 0, high: 0, hw: 0, low: 0, lw: 0 }; x.r += v.reveals; x.none += v.noEligible; for (const i of v.highs || []) { x.high++; if (g.winner === i) x.hw++; } for (const i of v.lows || []) { x.low++; if (g.winner === i) x.lw++; } } return t; };
const stC = sitTot('C'), stE = sitTot('E');
const sumk = (t, k) => Object.values(t).reduce((a, x) => a + x[k], 0);
table(['Measurement', 'Control', 'Experimental', 'Difference'], [
  ['Situation Cards revealed (400 games)', sumk(stC, 'r'), sumk(stE, 'r'), sumk(stE, 'r') - sumk(stC, 'r')],
  ['Revealed per game', f2(sumk(stC, 'r') / N), f2(sumk(stE, 'r') / N), sgn((sumk(stE, 'r') - sumk(stC, 'r')) / N, 2)],
  ['Share of reveals with no eligible Cestor (%)', f1(100 * sumk(stC, 'none') / sumk(stC, 'r')), f1(100 * sumk(stE, 'none') / sumk(stE, 'r')), sgn(100 * sumk(stE, 'none') / sumk(stE, 'r') - 100 * sumk(stC, 'none') / sumk(stC, 'r'))],
]);
table(MEAN_HEAD, [
  gameRow('Tokens gained directly from cards', g => g.players.reduce((t, p) => t + (p.stats.sitGain || 0), 0)),
  gameRow('Tokens lost directly to cards', g => g.players.reduce((t, p) => t + (p.stats.sitLoss || 0), 0)),
  gameRow('Extra production caused by cards', g => g.players.reduce((t, p) => t + (p.stats.sitProdGain || 0), 0)),
  gameRow('Production removed by cards', g => g.players.reduce((t, p) => t + (p.stats.sitProdLoss || 0), 0)),
  gameRow('Foundations destroyed by cards', g => GS(g, 'foundationsDestroyed')),
  gameRow('Settlements removed by cards', g => GS(g, 'settlementsRemoved')),
  gameRow('Rounds with 2+ extended Situations compounding', g => GS(g, 'sitExtendedCompoundRounds')),
]);
say('-- Marketplace-related cards and #071 --');
const mk = (t, n) => t[n] || { r: 0, none: 0 };
const exTot = (c, k) => G[c].reduce((t, g) => t + GS(g, k), 0);
table(['Card', 'Reveals C', 'Reveals E', 'No eligible % C', 'No eligible % E', 'Exchanges while active C', 'Exchanges while active E', '...of which remote (E)'], [71, 97, 98, 99, 100, 101, 102, 103, 104].map(n => {
  const card = CC.SITUATION_DECK.find(c => c.n === n), a = mk(stC, n), b = mk(stE, n), dice = !!(card.fx && card.fx.roll);
  return [`#${String(n).padStart(3, '0')} ${card.title}`, a.r, b.r, dice ? f1(100 * a.none / a.r) : '(no roll)', dice ? f1(100 * b.none / b.r) : '(no roll)', n === 71 ? '' : exTot('C', 'mktEx_' + n), n === 71 ? '' : exTot('E', 'mktEx_' + n), n === 71 ? '' : exTot('E', 'mktExRemote_' + n)];
}));
table(['Exchanges at a non-standard rate (400 games)', 'Control', 'Experimental', 'Difference'], [1, 2, 4].map(r => [`Rate ${r} for 1`, exTot('C', 'mktRate_' + r), exTot('E', 'mktRate_' + r), exTot('E', 'mktRate_' + r) - exTot('C', 'mktRate_' + r)]));
say('-- Every card: reveals and no-eligible share (dice cards) --');
table(['Card', 'Dice?', 'Reveals C', 'Reveals E', 'No effect % C', 'No effect % E', 'Difference (pp)'], CC.SITUATION_DECK.map(card => {
  const a = stC[card.n] || { r: 0, none: 0 }, b = stE[card.n] || { r: 0, none: 0 }; const dice = !!(card.fx && card.fx.roll);
  const na = a.r ? 100 * a.none / a.r : null, nb = b.r ? 100 * b.none / b.r : null;
  return [`#${String(card.n).padStart(3, '0')} ${card.title}`, dice ? 'yes' : '', a.r, b.r, dice ? f1(na) : '', dice ? f1(nb) : '', dice ? sgn(nb - na) : ''];
}));

// ------------------------------------------------------------------ I. secondary
say('== I. SECONDARY BALANCE ==');
table(WIN_HEAD, ['Builder', 'Balanced', 'Warlord', 'Merchant'].map(k => winRow(k, p => p.personality === k)));
table(WIN_HEAD, [0, 1, 2, 3].map(k => winRow('Seat ' + (k + 1), p => p.seat === k)).concat([0, 1, 2, 3].map(k => winRow(k === 0 ? 'Position 1 (First Cestor)' : 'Position ' + (k + 1), p => p.pos === k))));
const sameWinnerSeat = G.C.filter((g, i) => g.winner === G.E[i].winner).length;
say(`Paired games won by the same Cestor (same seat, same Archetype) in both conditions: ${sameWinnerSeat} of ${N} (${f1(100 * sameWinnerSeat / N)}%). Chance level about 25%.`);
say('');
// ------------------------------------------------------------------ paired archetype check
say('== PAIRED STARTS: SAME SEED, SAME SEAT, SAME ARCHETYPE ==');
let both = 0, onlyC = 0, onlyE = 0, neither = 0;
const flips = {};
for (let i = 0; i < N; i++) for (let s = 0; s < 4; s++) {
  const a = PG.C[i][s], b = PG.E[i][s]; if (!a || !b) continue;
  if (a.won && b.won) both++; else if (a.won) onlyC++; else if (b.won) onlyE++; else neither++;
  const k = a.cls + ' · ' + a.native; const f = flips[k] = flips[k] || { n: 0, gain: 0, loss: 0 }; f.n++; if (b.won && !a.won) f.gain++; if (a.won && !b.won) f.loss++;
}
table(['Outcome for the same Cestor in the paired game', 'Count'], [['Won in both', both], ['Won in control only', onlyC], ['Won in experimental only', onlyE], ['Won in neither', neither]]);
table(['Start group', 'Paired Cestors', 'Lost→won', 'Won→lost', 'Net'], Object.entries(flips).sort().map(([k, f]) => [k, f.n, f.gain, f.loss, sgn(f.gain - f.loss)]));

fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n'));
console.log(out.join('\n'));
