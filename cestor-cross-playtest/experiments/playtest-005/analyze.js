#!/usr/bin/env node
/* AI Playtest 005 — analysis of raw-control.json vs raw-experimental.json → analysis.txt (plain text).
   Win rates use the number of starting Cestors in a category as the denominator.
   Uncertainty: 95% intervals from a paired bootstrap that resamples whole games (seeds), 2,000 resamples for win rates, gaps, spreads and per-game rows; 400 for per-Cestor mean rows; 500 for regressions,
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
function ci(fn, nb) {
  const d = [], cc = [], ee = [];
  for (const idx of (nb ? BOOT.slice(0, nb) : BOOT)) { const a = fn('C', idx), b = fn('E', idx); if (a == null || b == null) continue; cc.push(a); ee.push(b); d.push(b - a); }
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
  const k = ci(meanPer(getter, filter), 400);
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
const STAMPSEG = [['All ordinary Stamps', p => !p.pe], ['All Potential/Essence Stamps', p => p.pe], ['Monastery Stamp (Potential)', p => p.inst === 'Monastery'], ['Observatory Stamp (Essence)', p => p.inst === 'Observatory']];
const segsM = () => [...segs(true), ...STAMPSEG];
const MAG = ['Potential', 'Essence'];
const INSTN = CC.INSTS.map(i => i.name);
const sumS = (p, prefix) => RES.reduce((t, r) => t + S(p, prefix + r), 0);
const perGameSum = k => g => g.players.reduce((t, p) => t + (p.stats[k] || 0), 0);

// ------------------------------------------------------------------ 0. integrity
say('== DATA INTEGRITY AND IMPLEMENTATION AUDIT ==');
const sigSame = G.C.filter((g, i) => g.setupSignature && g.setupSignature === G.E[i].setupSignature).length;
const fp = g => JSON.stringify([g.winner, g.rounds, g.players.map(p => [p.vp, p.firstCharter, p.firstCity, p.stats.produced])]);
const sameAs = (file, set) => { try { const o = JSON.parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).games; return o.filter((g, i) => fp(g) === fp((set || G.C)[i])).length; } catch (e) { return null; } };
const sig = file => { try { const o = JSON.parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).games; return o.filter((g, i) => g.setupSignature === G.E[i].setupSignature).length; } catch (e) { return null; } };
const same004 = sameAs('playtest-004/raw-control.json'), same003 = sameAs('playtest-003/raw-control.json'), same002 = sameAs('playtest-002/raw-control.json');
const rr = k => [RAW.C.config.rules[k] || 0, RAW.E.config.rules[k] || 0];
table(['Check', 'Control', 'Experimental'], [
  ['Games run', G.C.length, G.E.length],
  ['Engine errors', G.C.filter(g => g.error).length, G.E.filter(g => g.error).length],
  ['Simulator version', RAW.C.simVersion, RAW.E.simVersion],
  ['universalInitiate (Playtest 005 variable)', ...rr('universalInitiate')],
  ['initiateOrdinaryMin (Playtest 002 modification)', ...rr('initiateOrdinaryMin')],
  ['remoteCitadel (Playtest 003 modification)', ...rr('remoteCitadel')],
  ['magicInitiateReduce (Playtest 004 modification)', ...rr('magicInitiateReduce')],
  ['Paired games with identical setup signature', `${sigSame} of ${N}`, ''],
  ['Experimental setups identical to Playtest 002 / 003 / 004 experimental setups', `${sig('playtest-002/raw-experimental.json')} / ${sig('playtest-003/raw-experimental.json')} / ${sig('playtest-004/raw-experimental.json')} of ${N}`, ''],
  ['Control games identical to Playtest 004 control (winner, length, every Cestor VP/Charter/City/production)', same004 == null ? 'unavailable' : `${same004} of ${N}`, ''],
  ['Control games identical to Playtest 003 control', same003 == null ? 'unavailable' : `${same003} of ${N}`, ''],
  ['Control games identical to Playtest 002 control', same002 == null ? 'unavailable' : `${same002} of ${N}`, ''],
]);
say('-- Institutional affiliations (wedges) in the Archetype Master Matrix, counted once each --');
{ const t = {}; for (const a of CC.ARCHETYPES) { const ks = Object.keys(a.wedges); if (new Set(ks).size !== ks.length) say('DUPLICATE WEDGE in ' + a.name);
    for (const inst of ks) { const k = a.cls; t[k] = t[k] || { o: 0, m: 0, n: 0 }; PE.has(inst) ? t[k].m++ : t[k].o++; } t[a.cls] = t[a.cls] || { o: 0, m: 0, n: 0 }; t[a.cls].n++; }
  const rows = ['Corner', 'Edge', 'Face', 'Crux'].map(k => [k, (t[k] || {}).n || 0, (t[k] || {}).o || 0, (t[k] || {}).m || 0, ((t[k] || {}).o || 0) + ((t[k] || {}).m || 0)]);
  rows.push(['Total', rows.reduce((x, r) => x + r[1], 0), rows.reduce((x, r) => x + r[2], 0), rows.reduce((x, r) => x + r[3], 0), rows.reduce((x, r) => x + r[4], 0)]);
  table(['Class', 'Archetypes', 'Ordinary', 'Magical', 'Total'], rows); }
say('-- Effective Lord production read back from the engine (CC.lordProd), Initiate/Practitioner/Exemplar, by Archetype class --');
{ const cfgs = [['Control', {}], ['005 Universal Initiate', { universalInitiate: 1 }], ['(not run) 002+004 settings together', { initiateOrdinaryMin: 1, magicInitiateReduce: 1 }]];
  const rows = {}; for (const [lab, cfg] of cfgs) { const st = { rules: Object.assign({}, CC.DEFAULT_RULES, cfg) };
    for (const a of CC.ARCHETYPES) for (const inst of Object.keys(a.wedges)) { const k = `${a.cls} · ${PE.has(inst) ? 'Potential/Essence' : 'ordinary'}`; rows[k] = rows[k] || { n: 0 }; if (lab === 'Control') rows[k].n++;
      rows[k][lab] = rows[k][lab] || new Set(); rows[k][lab].add([1, 2, 3].map(lv => CC.lordProd(st, a, inst, lv)).join('/')); } }
  table(['Class · resource', 'Affiliations', ...cfgs.map(c => c[0])], Object.entries(rows).sort().map(([k, v]) => [k, v.n, ...cfgs.map(c => [...v[c[0]]].join(','))])); }
say('Raw Matrix values used for starting-Stamp selection (w.prod[0]) are not altered: the setting is applied only inside CC.lordProd.');
say('');

// ------------------------------------------------------------------ A. balance
say('== A. STARTING ARCHETYPE BALANCE ==');
say('-- Win rate by Archetype class (fair share 25%) --');
table(WIN_HEAD, CLS.map(k => winRow(k, p => p.cls === k)));
say('-- Win-rate gaps between classes (pp) --');
const gapF = (fa, fb) => (c, idx) => { const x = winRate(fa)(c, idx), y = winRate(fb)(c, idx); return x == null || y == null ? null : x - y; };
const gapRow = (l, fa, fb) => { const c = gapF(fa, fb)('C', ALL), e = gapF(fa, fb)('E', ALL), k = ci(gapF(fa, fb)); return [l, f1(c), f1(e), sgn(e - c), fmtCI(k.d), verdict(k.d)]; };
const GAP_HEAD = ['Gap', 'Control', 'Experimental', 'Difference', '95% CI of difference', 'Beyond sampling noise?'];
const cl = k => p => p.cls === k;
table(GAP_HEAD, [gapRow('Face − Corner', cl('Face'), cl('Corner')), gapRow('Face − Edge', cl('Face'), cl('Edge')), gapRow('Edge − Corner', cl('Edge'), cl('Corner'))]);
say('-- Ordinary versus magical (Potential/Essence) starting Stamps --');
table(WIN_HEAD, [winRow('All ordinary Stamps', p => !p.pe), winRow('All Potential/Essence Stamps', p => p.pe), winRow('Monastery (Potential)', p => p.inst === 'Monastery'), winRow('Observatory (Essence)', p => p.inst === 'Observatory'),
  ...CLS.flatMap(k => [winRow(`${k} · ordinary`, p => p.cls === k && !p.pe), winRow(`${k} · Potential/Essence`, p => p.cls === k && p.pe), winRow(`${k} · Monastery`, p => p.cls === k && p.inst === 'Monastery'), winRow(`${k} · Observatory`, p => p.cls === k && p.inst === 'Observatory')])]);
table(GAP_HEAD, [gapRow('Magical − ordinary (all classes)', p => p.pe, p => !p.pe), ...CLS.map(k => gapRow(`Magical − ordinary within ${k}`, p => p.cls === k && p.pe, p => p.cls === k && !p.pe)), gapRow('Monastery − Observatory', p => p.inst === 'Monastery', p => p.inst === 'Observatory')]);
say('-- Win rate by native cosmological level --');
table(WIN_HEAD, LEV.map(k => winRow(k, p => p.native === k)));
say('-- Win rate by class and native level --');
table(WIN_HEAD, CLS.flatMap(c => LEV.map(l => [c, l])).filter(([c, l]) => P.C.some(p => p.cls === c && p.native === l)).map(([c, l]) => winRow(`${c} · ${l}`, p => p.cls === c && p.native === l)));
say('-- Win rate by initial shortest legal travel distance to a Citadel marketplace position (movement points) --');
table(WIN_HEAD, BINS.filter(b => P.C.some(p => p.dbin === b)).map(b => winRow(b, p => p.dbin === b)));
say('-- Class within distance band --');
table(WIN_HEAD, BINS.flatMap(b => CLS.map(c => [b, c])).filter(([b, c]) => P.C.filter(p => p.dbin === b && p.cls === c).length >= 20).map(([b, c]) => winRow(`${b} · ${c}`, p => p.dbin === b && p.cls === c)));
say('-- Stamp type within distance band (ordinary vs magical at similar distances) --');
table(WIN_HEAD, BINS.flatMap(b => [[b, false], [b, true]]).filter(([b, m]) => P.C.filter(p => p.dbin === b && p.pe === m).length >= 20).map(([b, m]) => winRow(`${b} · ${m ? 'Potential/Essence' : 'ordinary'}`, p => p.dbin === b && p.pe === m)));
say('-- Win rate by start group --');
table(WIN_HEAD, GROUPS.map(k => winRow(k, p => p.grp === k)));
say('-- Win rate by starting Institution (Stamp) --');
table(WIN_HEAD, INSTN.map(k => winRow(k, p => p.inst === k)).sort((a, b) => b[2] - a[2]));
say('-- Win rate by class and starting Stamp --');
const combos = [...new Set(P.C.map(p => `${p.cls} · ${p.inst}`))].sort();
table(WIN_HEAD, combos.map(k => winRow(k, p => `${p.cls} · ${p.inst}` === k)).sort((a, b) => b[2] - a[2]));
say('-- Win rate by Archetype (all 26) --');
const archs = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
const archRows = archs.map(a => {
  const r = winRow(a.name, p => p.startArch === a.id);
  const ps = P.C.filter(p => p.startArch === a.id); const mag = Object.keys(a.wedges).filter(i => PE.has(i));
  return [a.name, a.cls, a.custodians[2], mag.join('/') || '—', [...new Set(ps.map(p => p.inst))].join('/'), ...r.slice(1)];
}).sort((x, y) => (+y[8]) - (+x[8]));
table(['Archetype', 'Class', 'Native', 'Magical wedge(s)', 'Start Stamp(s) seen', ...WIN_HEAD.slice(1)], archRows);
{ const band = c => { const b = [0, 0, 0, 0, 0]; for (const a of archs) { const ps = P[c].filter(p => p.startArch === a.id); const w = 100 * ps.filter(p => p.won).length / ps.length; b[w < 10 ? 0 : w < 20 ? 1 : w <= 30 ? 2 : w <= 40 ? 3 : 4]++; } return b; };
  const bc = band('C'), be = band('E');
  say('-- Archetypes by descriptive win-rate band (26 Archetypes) --');
  table(['Band', 'Control', 'Experimental', 'Difference'], ['Below 10%', '10% to below 20%', '20% to 30% inclusive', 'Above 30% through 40%', 'Above 40%'].map((l, i) => [l, bc[i], be[i], sgn(be[i] - bc[i], 0)]));
  say('Strongest (experimental): ' + archRows.slice().sort((x, y) => y[7] - x[7]).slice(0, 3).map(r => `${r[0]} ${r[7]}%`).join('; ') + '. Weakest: ' + archRows.slice().sort((x, y) => x[7] - y[7]).slice(0, 3).map(r => `${r[0]} ${r[7]}%`).join('; '));
  say('Strongest (control): ' + archRows.slice().sort((x, y) => y[6] - x[6]).slice(0, 3).map(r => `${r[0]} ${r[6]}%`).join('; ') + '. Weakest: ' + archRows.slice().sort((x, y) => x[6] - y[6]).slice(0, 3).map(r => `${r[0]} ${r[6]}%`).join('; ')); say(''); }
say('-- Archetypes by start Stamp type (magical start vs ordinary start of the same Archetype) --');
table(['Archetype · start type', ...WIN_HEAD.slice(1)], archs.filter(a => Object.keys(a.wedges).some(i => PE.has(i))).flatMap(a => [[`${a.name} · ordinary start`, p => p.startArch === a.id && !p.pe], [`${a.name} · magical start`, p => p.startArch === a.id && p.pe]]).filter(([, f]) => P.C.filter(f).length >= 10).map(([l, f]) => winRow(l, f)));
say('-- Spread of win rates (weighted standard deviation, pp; lower = more even) --');
const wsd = key => (c, idx) => { const t = {}; for (const i of idx) for (const p of PG[c][i]) { const k = key(p); const x = t[k] = t[k] || [0, 0]; x[0]++; if (p.won) x[1]++; }
  let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(Math.max(0, q / n - m * m)); };
table(GAP_HEAD.map((h, i) => i ? h : 'Measurement'), [['By Archetype (26)', p => p.startArch], ['By starting Stamp (8)', p => p.inst], ['By class (3)', p => p.cls], ['By native level (3)', p => p.native], ['By Stamp type (ordinary/magical)', p => p.pe]].map(([l, k]) => {
  const c = wsd(k)('C', ALL), e = wsd(k)('E', ALL), r = ci(wsd(k)); return [l, f1(c), f1(e), sgn(e - c), fmtCI(r.d), verdict(r.d)]; }));

say('-- Logistic regression of victory (each starting Cestor one observation; reference: Face, ordinary Stamp, native Miasak) --');
const FEAT = ['Intercept', 'Edge (vs Face)', 'Corner (vs Face)', 'Potential/Essence Stamp', 'Native Egi (vs Miasak)', 'Native Solu (vs Miasak)', 'Distance to Citadel (per 5 MP)'];
const xrowFull = p => [1, p.cls === 'Edge' ? 1 : 0, p.cls === 'Corner' ? 1 : 0, p.pe ? 1 : 0, p.native === 'Egi' ? 1 : 0, p.native === 'Solu' ? 1 : 0, (p.citDist0 == null ? 30 : p.citDist0) / 5];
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
    const step = A.map((r, i) => r[k] / r[i]); b = b.map((v, i) => v + step[i]);
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return b;
}
const qq = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const r2 = v => (Math.round(v * 100) / 100).toFixed(2);
function regress(title, feats, xrow) {
  const fit = (c, idx) => logit(idx.flatMap(i => PG[c][i].map(p => [xrow(p), p.won ? 1 : 0])));
  const bC = fit('C', ALL), bE = fit('E', ALL); const bb = { C: [], E: [] };
  for (const idx of BOOT.slice(0, 500)) { bb.C.push(fit('C', idx)); bb.E.push(fit('E', idx)); }
  say(title);
  table(['Term (log-odds)', 'Control', 'Control 95% CI', 'Experimental', 'Experimental 95% CI', 'Difference', '95% CI of difference'], feats.map((f, j) => {
    const cc = bb.C.map(b => b[j]), ee = bb.E.map(b => b[j]), dd = ee.map((v, i) => v - cc[i]);
    return [f, r2(bC[j]), `[${r2(qq(cc, .025))}, ${r2(qq(cc, .975))}]`, r2(bE[j]), `[${r2(qq(ee, .025))}, ${r2(qq(ee, .975))}]`, r2(bE[j] - bC[j]), `[${r2(qq(dd, .025))}, ${r2(qq(dd, .975))}]`]; }));
}
regress('[Full model: class + Stamp type + native level + distance]', FEAT, xrowFull);
regress('[Magical advantage before adjusting for geography: class + Stamp type + native level, no distance]', FEAT.slice(0, 6), p => xrowFull(p).slice(0, 6));
regress('[Stamp type only (unadjusted magical advantage)]', ['Intercept', 'Potential/Essence Stamp'], p => [1, p.pe ? 1 : 0]);
say('(500 paired game-level bootstrap resamples. Positive = more likely to win. Class, level and distance overlap; read terms as adjusted associations, not causes.)');
say('');

// ------------------------------------------------------------------ B. magical economy
say('== B. MAGICAL ECONOMY (per starting Cestor unless stated) ==');
for (const [label, filter] of segsM()) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Potential produced, rounds 1-5', p => S(p, 'prodR5_Potential'), filter, 2),
    meanRow('Potential produced, rounds 1-10', p => S(p, 'prodR10_Potential'), filter, 2),
    meanRow('Potential produced, whole game', p => S(p, 'produced_Potential'), filter, 2),
    meanRow('Essence produced, rounds 1-5', p => S(p, 'prodR5_Essence'), filter, 2),
    meanRow('Essence produced, rounds 1-10', p => S(p, 'prodR10_Essence'), filter, 2),
    meanRow('Essence produced, whole game', p => S(p, 'produced_Essence'), filter, 2),
    meanRow('Ordinary resources produced, rounds 1-10', p => S(p, 'prodR10') - S(p, 'prodR10_Potential') - S(p, 'prodR10_Essence'), filter, 2),
    meanRow('Ordinary resources produced, whole game', p => S(p, 'produced') - S(p, 'produced_Potential') - S(p, 'produced_Essence'), filter, 2),
    meanRow('All resources produced, rounds 1-10', p => S(p, 'prodR10'), filter, 2),
    meanRow('All resources produced, whole game', p => S(p, 'produced'), filter, 2),
  ]);
}
say('-- Magical production by source and education level (per starting Cestor, Matrix/base value before Situations; whole game) --');
table(MEAN_HEAD, [
  ...MAG.flatMap(r => [1, 2, 3].map(lv => meanRow(`${r} from village Lords at ${['Initiate', 'Practitioner', 'Exemplar'][lv - 1]}`, p => S(p, `base_L${lv}_${r}`), null, 2))),
  ...MAG.flatMap(r => [1, 2, 3].map(lv => meanRow(`${r}: producing rounds at ${['Initiate', 'Practitioner', 'Exemplar'][lv - 1]}`, p => S(p, `baseRounds_L${lv}_${r}`), null, 2))),
  ...MAG.map(r => meanRow(`${r} from village Initiates, rounds 1-10`, p => S(p, `baseR10_L1_${r}`), null, 2)),
  ...MAG.map(r => meanRow(`${r} from municipal production (Towns/Cities)`, p => S(p, 'muni_' + r), null, 2)),
  meanRow('Potential from production abilities (Monastery 4, 13)', p => S(p, 'abilityProd_Potential'), null, 2),
  ...MAG.map(r => meanRow(`${r} from conversion/movement abilities`, p => S(p, 'abilityGain_' + r), null, 2)),
  ...MAG.map(r => meanRow(`${r} gained directly from Situation Cards`, p => S(p, 'sitGain_' + r), null, 2)),
  ...MAG.map(r => meanRow(`${r} production added by Situation Cards`, p => S(p, 'sitProdGain_' + r), null, 2)),
  ...MAG.map(r => meanRow(`${r} production removed by Situation Cards`, p => S(p, 'sitProdLoss_' + r), null, 2)),
  ...MAG.map(r => meanRow(`${r} lost directly to Situation Cards`, p => S(p, 'sitLoss_' + r), null, 2)),
]);
say('-- Ordinary production by source (per starting Cestor, whole game) --');
const ORD = RES.filter(r => !MAG.includes(r));
table(MEAN_HEAD, [
  ...[1, 2, 3].map(lv => meanRow(`Ordinary from village Lords at ${['Initiate', 'Practitioner', 'Exemplar'][lv - 1]}`, p => ORD.reduce((t, r) => t + S(p, `base_L${lv}_${r}`), 0), null, 2)),
  meanRow('Ordinary from municipal production', p => ORD.reduce((t, r) => t + S(p, 'muni_' + r), 0), null, 2),
  meanRow('Materials from production ability (Weavery 22)', p => S(p, 'abilityProd_Materials'), null, 2),
]);
say('-- Where Potential and Essence go (per starting Cestor, whole game) --');
for (const [label, filter] of [['All Cestors', () => true], ...STAMPSEG]) {
  say(`[${label}]`);
  table(MEAN_HEAD, MAG.flatMap(r => [
    meanRow(`${r} surrendered at the Citadel`, p => S(p, 'citGive_' + r), filter, 2),
    meanRow(`${r} acquired at the Citadel`, p => S(p, 'citGet_' + r), filter, 2),
    meanRow(`${r} given in private trades`, p => S(p, 'tradeGive_' + r), filter, 2),
    meanRow(`${r} received in private trades`, p => S(p, 'tradeGet_' + r), filter, 2),
    meanRow(`${r} paid for ability activation`, p => S(p, 'abilityPay_' + r), filter, 2),
    meanRow(`${r} installed as foundations`, p => S(p, 'found_' + r), filter, 2),
    meanRow(`${r} unspent at game end`, p => p.treasury[r], filter, 2),
    meanRow(`${r} held on average after Development`, p => S(p, r === 'Potential' ? 'heldP' : 'heldE') / Math.max(1, S(p, 'devRounds')), filter, 2),
  ]).concat([
    meanRow('Paid ability activations (spell casts)', p => S(p, 'spellCasts'), filter, 2),
    meanRow('Ability activations prevented by an unaffordable P/E cost', p => S(p, 'abilityUnaffordable'), filter, 2),
    meanRow('Rounds with a magical shortage (Potential/Essence foundation wanted, none held)', p => S(p, 'magicShortRounds'), filter, 2),
    meanRow('...of which in rounds 1-10', p => S(p, 'magicShortR10'), filter, 2),
    meanRow('Share of rounds with a magical shortage (%)', p => 100 * S(p, 'magicShortRounds') / Math.max(1, p.g.rounds), filter),
    meanRow('Share of rounds with any resource shortage (%)', p => 100 * S(p, 'shortageRounds') / Math.max(1, p.g.rounds), filter),
  ]));
}
say('-- Value of Potential and Essence: per-token association with victory (association only) --');
table(['Group', 'Cestors C', 'Win % with P+E produced ≥ median (C)', 'Win % below median (C)', 'Win % ≥ median (E)', 'Win % below median (E)'], [['All Cestors', () => true], ...STAMPSEG].map(([l, f]) => {
  const w = c => { const ps = P[c].filter(f); const v = ps.map(p => S(p, 'produced_Potential') + S(p, 'produced_Essence')); const m = median(v); const hi = ps.filter(p => S(p, 'produced_Potential') + S(p, 'produced_Essence') >= m && m > 0), lo = ps.filter(p => !hi.includes(p));
    return [f1(100 * hi.filter(p => p.won).length / Math.max(1, hi.length)), f1(100 * lo.filter(p => p.won).length / Math.max(1, lo.length))]; };
  return [l, P.C.filter(f).length, ...w('C'), ...w('E')]; }));

// ------------------------------------------------------------------ C. early economy
say('== C. EARLY ECONOMY AND DORMANCY (starting village, before the Cestor\'s first Charter, unless stated) ==');
for (const [label, filter] of segsM()) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Rounds observed (before first Charter, starting village unchartered)', p => S(p, 'preRounds'), filter),
    meanRow('Rounds with zero total production (whole Cestor), rounds 1-10', p => S(p, 'zeroProdR10'), filter, 2),
    meanRow('Zero rounds with Lord present: Initiate/Matrix values give 0', p => S(p, 'zeroInitiate'), filter, 2),
    meanRow('Zero rounds with Lord present: Situations removed all output', p => S(p, 'zeroSituation'), filter, 2),
    meanRow('Dormant rounds: sponsoring Lord alive but away', p => S(p, 'dormantRounds'), filter, 2),
    meanRow('...Lord travelling to or studying at an Institution', p => S(p, 'dormantStudy'), filter, 2),
    meanRow('...Lord travelling to or waiting at the Citadel marketplace', p => S(p, 'dormantCitadel'), filter, 2),
    meanRow('...Lord away for other reasons (claims, hunting, home)', p => S(p, 'dormantOther'), filter, 2),
    meanRow('Dormant rounds in rounds 1-10', p => S(p, 'dormantR10'), filter, 2),
    meanRow('Production lost to Lord absence (tokens)', p => S(p, 'dormantLost'), filter, 2),
    meanRow('...lost while studying (education travel)', p => S(p, 'dormantLostStudy'), filter, 2),
    meanRow('...lost while at/travelling to the Citadel', p => S(p, 'dormantLostCitadel'), filter, 2),
    meanRow('Rounds with no sponsoring Lord (dead or unassigned)', p => S(p, 'unsponsoredRounds'), filter, 2),
    meanRow('BASE village production (Matrix value), rounds 1-5', p => [1, 2, 3].reduce((t, lv) => t + RES.reduce((u, r) => u + S(p, `baseR5_L${lv}_${r}`), 0), 0), filter, 2),
    meanRow('BASE village production, rounds 1-10', p => [1, 2, 3].reduce((t, lv) => t + RES.reduce((u, r) => u + S(p, `baseR10_L${lv}_${r}`), 0), 0), filter, 2),
    meanRow('...from Initiate Lords, rounds 1-10', p => RES.reduce((u, r) => u + S(p, `baseR10_L1_${r}`), 0), filter, 2),
    meanRow('...from Practitioner/Exemplar Lords, rounds 1-10', p => RES.reduce((u, r) => u + S(p, `baseR10_L2_${r}`) + S(p, `baseR10_L3_${r}`), 0), filter, 2),
    meanRow('Resources produced, rounds 1-5', p => S(p, 'prodR5'), filter),
    meanRow('Resources produced, rounds 1-10', p => S(p, 'prodR10'), filter),
    meanRow('Share of rounds blocked by a resource shortage (%)', p => 100 * S(p, 'shortageRounds') / Math.max(1, p.g.rounds), filter),
  ]);
}
say('-- Fourth distinct resource type (installed + treasury types reach 4 incl. Governance in an unchartered village), recorded when it occurs --');
table(MILE_HEAD, segsM().map(([l, f]) => milestone(l, 'fourthType', f)));
say('-- First Municipal Charter --');
table(MILE_HEAD, segsM().map(([l, f]) => milestone(l, 'firstCharter', f)));
table(MILE_HEAD, combos.map(k => milestone(k, 'firstCharter', p => `${p.cls} · ${p.inst}` === k)));
say('-- Rounds from fourth type to first Charter (median, Cestors reaching both) --');
table(['Group', 'Control', 'Experimental'], segsM().map(([l, f]) => [l, ...['C', 'E'].map(c => f1(median(P[c].filter(f).filter(p => p.fourthType != null && p.firstCharter != null).map(p => p.firstCharter - p.fourthType))))]));
say('-- First City --');
table(MILE_HEAD, segsM().map(([l, f]) => milestone(l, 'firstCity', f)));
say('-- Fate of the starting village at game end --');
const fate = (c, f, k) => P[c].filter(f).filter(p => p.starterFate === k).length;
table(['Group', 'Cestors', 'Chartered C', 'Chartered E', 'Still a village C', 'Still a village E', 'Ghost Village C', 'Ghost Village E', 'Removed C', 'Removed E'], [...segs(false), ...STAMPSEG].map(([l, f]) => [l, P.C.filter(f).length, ...['chartered', 'village', 'ghost', 'removed'].flatMap(k => [fate('C', f, k), fate('E', f, k)])]));

// ------------------------------------------------------------------ D. education
say('== D. EDUCATION ==');
for (const [label, filter] of segsM()) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Cestors completing any level beyond Initiate (%)', p => (S(p, 'stampL2') + S(p, 'stampL3')) > 0 ? 100 : 0, filter),
    meanRow('Cestors advancing beyond Initiate before first Charter (%)', p => S(p, 'eduPreCharter') > 0 ? 100 : 0, filter),
    meanRow('Levels beyond Initiate completed before first Charter', p => S(p, 'eduPreCharter'), filter, 2),
    meanRow('Education levels completed, whole game', p => S(p, 'stamps'), filter, 2),
    meanRow('New Initiate Stamps (additional Institutions)', p => S(p, 'stampL1'), filter, 2),
    meanRow('Practitioner levels', p => S(p, 'stampL2'), filter, 2),
    meanRow('Exemplar levels', p => S(p, 'stampL3'), filter, 2),
    meanRow('Levels completed per 10 game-rounds', p => 10 * S(p, 'stamps') / p.g.rounds, filter, 2),
    meanRow('Practitioner levels at Monastery or Observatory', p => S(p, 'stampL2_Monastery') + S(p, 'stampL2_Observatory'), filter, 2),
    meanRow('Exemplar levels at Monastery or Observatory', p => S(p, 'stampL3_Monastery') + S(p, 'stampL3_Observatory'), filter, 2),
    meanRow('Production lost while the starting Lord studied (tokens)', p => S(p, 'dormantLostStudy'), filter, 2),
    meanRow('Production from Practitioner/Exemplar Lords at villages (tokens)', p => RES.reduce((t, r) => t + S(p, 'base_L2_' + r) + S(p, 'base_L3_' + r), 0), filter, 2),
  ]);
}
say('-- Time to first Practitioner and first Exemplar (any Lord of the Cestor) --');
table(MILE_HEAD, segsM().map(([l, f]) => milestone(l, 'firstL2', f)));
table(MILE_HEAD, segsM().map(([l, f]) => milestone(l, 'firstL3', f)));
say('-- Levels completed at each Institution (per game, all Cestors) --');
table(MEAN_HEAD, INSTN.flatMap(i => [gameRow(`${i}: Practitioner`, perGameSum('stampL2_' + i)), gameRow(`${i}: Exemplar`, perGameSum('stampL3_' + i)), gameRow(`${i}: new Initiate`, perGameSum('stampL1_' + i))]));
table(MEAN_HEAD, [gameRow('Education levels per game', g => GS(g, 'stamps')), gameRow('Education levels per game-round', g => GS(g, 'stamps') / g.rounds), gameRow('Practitioner + Exemplar per game', g => GS(g, 'stampL2') + GS(g, 'stampL3'))]);
say('-- Did advancing pay? Win rate of Cestors who advanced beyond Initiate vs those who did not (association only) --');
table(['Group', 'Advanced C', 'Win % (C)', 'Did not C', 'Win % (C)', 'Advanced E', 'Win % (E)', 'Did not E', 'Win % (E)'], [['All Cestors', () => true], ...STAMPSEG].map(([l, f]) => [l, ...['C', 'E'].flatMap(c => { const ps = P[c].filter(f), a = ps.filter(p => S(p, 'stampL2') + S(p, 'stampL3') > 0), n = ps.filter(p => !(S(p, 'stampL2') + S(p, 'stampL3') > 0));
  return [a.length, f1(100 * a.filter(p => p.won).length / Math.max(1, a.length)), n.length, f1(100 * n.filter(p => p.won).length / Math.max(1, n.length))]; })]));

// ------------------------------------------------------------------ E. geography
say('== E. GEOGRAPHY AND TRAVEL ==');
const distTab = c => { const o = {}; for (const [l, f] of [...segs(false), ...STAMPSEG]) { const v = P[c].filter(f).map(p => p.citDist0).filter(v => v != null); o[l] = [mean(v), median(v), Math.min(...v), Math.max(...v)]; } return o; };
const dC = distTab('C');
table(['Group', 'Cestors', 'Mean MP', 'Median MP', 'Min', 'Max', 'No legal route'], [...segs(false), ...STAMPSEG].map(([l, f]) => [l, P.C.filter(f).length, f1(dC[l][0]), dC[l][1], dC[l][2], dC[l][3], P.C.filter(f).filter(p => p.citDist0 == null).length]));
for (const [label, filter] of [...segs(false), ...STAMPSEG]) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Movement points spent on Citadel-bound moves (pre-Charter)', p => S(p, 'citTravelMP'), filter),
    meanRow('Rounds with a Citadel-bound move (pre-Charter)', p => S(p, 'citTravelRounds'), filter),
    meanRow('Physical Citadel arrivals before first Charter', p => S(p, 'citVisitsPre'), filter, 2),
    meanRow('Exchanges before first Charter', p => preEx(p), filter, 2),
    meanRow('Exchanges after first Charter', p => S(p, 'exPostCharter'), filter, 2),
    meanRow('Starting-village departures', p => S(p, 'starterDepartures'), filter, 2),
    meanRow('Dormant rounds from education travel', p => S(p, 'dormantStudy'), filter, 2),
    meanRow('Dormant rounds from marketplace travel', p => S(p, 'dormantCitadel'), filter, 2),
  ]);
}
say('-- First marketplace exchange --');
table(MILE_HEAD, segsM().map(([l, f]) => milestone(l, 'firstExchange', f)));
say('-- First Charter by distance band and Stamp type --');
table(MILE_HEAD, BINS.flatMap(b => [[b, false], [b, true]]).filter(([b, m]) => P.C.filter(p => p.dbin === b && p.pe === m).length >= 20).map(([b, m]) => milestone(`${b} · ${m ? 'Potential/Essence' : 'ordinary'}`, 'firstCharter', p => p.dbin === b && p.pe === m)));

// ------------------------------------------------------------------ E2. focus archetypes
say('== E2. INDIVIDUAL ARCHETYPE DEVELOPMENT (per starting Cestor of each Archetype) ==');
{ const sumB = (p, k) => [1, 2, 3].reduce((t, lv) => t + RES.reduce((u, r) => u + S(p, `${k}_L${lv}_${r}`), 0), 0);
  const fx = c => a => { const ps = P[c].filter(p => p.startArch === a.id); const m = f => mean(ps.map(f));
    return { w: 100 * ps.filter(p => p.won).length / ps.length, fc: median(ps.map(p => p.firstCharter).filter(v => v != null)), fcn: ps.filter(p => p.firstCharter != null).length, ft: median(ps.map(p => p.fourthType).filter(v => v != null)),
      adv: 100 * ps.filter(p => S(p, 'stampL2') + S(p, 'stampL3') > 0).length / ps.length, b10: m(p => sumB(p, 'baseR10')), p10: m(p => S(p, 'prodR10')), dor: m(p => S(p, 'dormantRounds')), dst: m(p => S(p, 'dormantStudy')), ab: m(p => S(p, 'abilityProd_Potential') + S(p, 'abilityGain_Potential') + S(p, 'abilityGain_Essence')), n: ps.length }; };
  table(['Archetype', 'n', 'Win% C', 'Win% E', '1st Charter C', '1st Charter E', 'Chartered C/E', '4th type C', '4th type E', 'Advanced% C', 'Advanced% E', 'Base prod r1-10 C', 'Base prod r1-10 E', 'All prod r1-10 C', 'All prod r1-10 E', 'Dormant rds C', 'Dormant rds E', 'Study-dormant C', 'Study-dormant E', 'P/E from abilities C', 'P/E from abilities E'],
    archs.map(a => { const c = fx('C')(a), e = fx('E')(a); return [a.name, c.n, f1(c.w), f1(e.w), c.fc, e.fc, `${c.fcn}/${e.fcn}`, c.ft, e.ft, f1(c.adv), f1(e.adv), f2(c.b10), f2(e.b10), f2(c.p10), f2(e.p10), f2(c.dor), f2(e.dor), f2(c.dst), f2(e.dst), f2(c.ab), f2(e.ab)]; }).sort((x, y) => (+y[3]) - (+x[3])));
  say('-- Focus abilities (activations totalled over 400 games) --');
  const tot = (c, k) => G[c].reduce((t, g) => t + ((g.abilityUse || {})[k] || 0), 0);
  table(['Ability', 'Control', 'Experimental', 'Difference'], ['Hollow Saint — The Empty Vessel', 'Living Fracture — Through the Cracks', 'Dreaming Zealot — The Roads Yet Unmade', 'Tyrant Flame — The Flame of the Self'].map(k => [k, tot('C', k), tot('E', k), sgn(tot('E', k) - tot('C', k), 0)]));
  const lf = c => { const ps = P[c].filter(p => CC.archById(p.startArch).name === 'Living Fracture'); return [mean(ps.map(p => S(p, 'abilityProd_Potential'))), mean(ps.map(p => sumB(p, 'base'))), mean(ps.map(p => S(p, 'prodR10_Potential')))]; };
  const lc = lf('C'), le = lf('E');
  table(['Living Fracture (per starting Cestor)', 'Control', 'Experimental'], [['Potential from Through the Cracks, whole game', f2(lc[0]), f2(le[0])], ['Base village production (all levels), whole game', f2(lc[1]), f2(le[1])], ['Potential produced rounds 1-10', f2(lc[2]), f2(le[2])]]); }

// ------------------------------------------------------------------ F. abilities
say('== F. SPECIAL ABILITIES AND GUARDIANS ==');
const guardKey = k => k.startsWith('Guardian · ');
const magicAbility = new Set(); for (const a of archs) for (const [inst, w] of Object.entries(a.wedges)) if (PE.has(inst)) magicAbility.add(a.name + ' — ' + w.ability);
table(MEAN_HEAD, [
  gameRow('Institutional ability activations (per game)', g => Object.entries(g.abilityUse).filter(([k]) => !guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('...of which Monastery/Observatory abilities', g => Object.entries(g.abilityUse).filter(([k]) => magicAbility.has(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('...of which ordinary-Institution abilities', g => Object.entries(g.abilityUse).filter(([k]) => !guardKey(k) && !magicAbility.has(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Guardian ability activations (per game)', g => Object.entries(g.abilityUse).filter(([k]) => guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Distinct abilities activated in a game', g => Object.keys(g.abilityUse).length),
  gameRow('Ability activations per game-round', g => Object.values(g.abilityUse).reduce((t, v) => t + v, 0) / g.rounds),
  gameRow('Paid (Potential + Essence) activations per game', perGameSum('spellCasts')),
  gameRow('Activations prevented by unaffordable P/E cost (per game)', g => GS(g, 'abilityUnaffordable')),
  gameRow('Prevented activations per game-round', g => GS(g, 'abilityUnaffordable') / g.rounds),
]);
const allAb = []; for (const a of archs) { for (const w of Object.values(a.wedges)) allAb.push(a.name + ' — ' + w.ability); allAb.push('Guardian · ' + a.guardianName); }
const cover = c => { const used = new Set(), held = new Set(); for (const g of G[c]) { if (g.error) continue; Object.keys(g.abilityUse).forEach(k => used.add(k)); (g.held || []).forEach(k => held.add(k)); }
  return { used, held, neverHeld: allAb.filter(k => !held.has(k) && !used.has(k)), heldNotUsed: allAb.filter(k => held.has(k) && !used.has(k)) }; };
const cvC = cover('C'), cvE = cover('E');
const cnt = (s, f) => [...s].filter(f).length;
table(['Ability coverage across all 400 games (82 abilities)', 'Control', 'Experimental', 'Difference'], [
  ['Distinct abilities activated at least once', cvC.used.size, cvE.used.size, cvE.used.size - cvC.used.size],
  ['...institutional (of 56)', cnt(cvC.used, k => !guardKey(k)), cnt(cvE.used, k => !guardKey(k)), cnt(cvE.used, k => !guardKey(k)) - cnt(cvC.used, k => !guardKey(k))],
  ['...Monastery/Observatory (of 14)', cnt(cvC.used, k => magicAbility.has(k)), cnt(cvE.used, k => magicAbility.has(k)), cnt(cvE.used, k => magicAbility.has(k)) - cnt(cvC.used, k => magicAbility.has(k))],
  ['...Guardian (of 26)', cnt(cvC.used, guardKey), cnt(cvE.used, guardKey), cnt(cvE.used, guardKey) - cnt(cvC.used, guardKey)],
  ['Never held by any Lord or Guardian (unavailable through education)', cvC.neverHeld.length, cvE.neverHeld.length, cvE.neverHeld.length - cvC.neverHeld.length],
  ['Held but never activated', cvC.heldNotUsed.length, cvE.heldNotUsed.length, cvE.heldNotUsed.length - cvC.heldNotUsed.length],
]);
say('Magical abilities (Monastery/Observatory) held but never activated, experimental: ' + (cvE.heldNotUsed.filter(k => magicAbility.has(k)).join('; ') || 'none'));
say('Magical abilities never held, experimental: ' + (cvE.neverHeld.filter(k => magicAbility.has(k)).join('; ') || 'none'));
say('Activated in experimental only: ' + ([...cvE.used].filter(k => !cvC.used.has(k)).join('; ') || 'none'));
say('Activated in control only: ' + ([...cvC.used].filter(k => !cvE.used.has(k)).join('; ') || 'none'));
say('');
const abUse = c => { const t = {}; for (const g of G[c]) if (!g.error) for (const [k, v] of Object.entries(g.abilityUse)) t[k] = (t[k] || 0) + v; return t; };
const auC = abUse('C'), auE = abUse('E');
const unaff = c => { const t = {}; for (const g of G[c]) if (!g.error) for (const [k, v] of Object.entries(g.unaffordable || {})) t[k] = (t[k] || 0) + v; return t; };
const uaC = unaff('C'), uaE = unaff('E');
table(['Ability (totals over 400 games)', 'Activations C', 'Activations E', 'Difference', 'Prevented by cost C', 'Prevented by cost E'], [...new Set([...Object.keys(auC), ...Object.keys(auE), ...Object.keys(uaC), ...Object.keys(uaE)])].sort((a, b) => ((auE[b] || 0) + (auC[b] || 0)) - ((auE[a] || 0) + (auC[a] || 0))).map(k => [k, auC[k] || 0, auE[k] || 0, sgn((auE[k] || 0) - (auC[k] || 0)), uaC[k] || 0, uaE[k] || 0]));
say('-- Activations by the Archetype that owns the ability (totals over 400 games) --');
const byArch = t => { const o = {}; for (const [k, v] of Object.entries(t)) { const n = guardKey(k) ? null : k.split(' — ')[0]; if (n) o[n] = (o[n] || 0) + v; } return o; };
const baC = byArch(auC), baE = byArch(auE);
table(['Archetype', 'Class', 'Activations C', 'Activations E', 'Difference', 'Relative change'], archs.map(a => [a.name, a.cls, baC[a.name] || 0, baE[a.name] || 0, sgn((baE[a.name] || 0) - (baC[a.name] || 0)), rel(baC[a.name] || 0, baE[a.name] || 0)]).sort((x, y) => Math.abs(+y[4]) - Math.abs(+x[4])));

// ------------------------------------------------------------------ G. progression
say('== G. GAME PROGRESSION ==');
const prog = c => { const ok = G[c].filter(g => !g.error); const won = ok.filter(g => g.winner != null); return { ok, won, unfinished: ok.filter(g => g.winner == null) }; };
const pc = prog('C'), pe = prog('E');
const rounds = x => x.won.map(g => g.rounds);
const firstCity = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const snow = g => g.rounds - g.players.find(p => p.seat === g.winner).firstCity;
table(['Measurement', 'Control', 'Experimental', 'Difference'], [
  ['Games reaching 10 VP', `${pc.won.length} of ${N}`, `${pe.won.length} of ${N}`, pe.won.length - pc.won.length],
  ['Unfinished games (round cap 400)', pc.unfinished.length, pe.unfinished.length, pe.unfinished.length - pc.unfinished.length],
  ['Game length, median rounds (finished games)', median(rounds(pc)), median(rounds(pe)), sgn(median(rounds(pe)) - median(rounds(pc)))],
  ['Game length, mean rounds (finished games)', f2(mean(rounds(pc))), f2(mean(rounds(pe))), sgn(mean(rounds(pe)) - mean(rounds(pc)), 2)],
  ['Game length, minimum', Math.min(...rounds(pc)), Math.min(...rounds(pe)), Math.min(...rounds(pe)) - Math.min(...rounds(pc))],
  ['Game length, maximum', Math.max(...rounds(pc)), Math.max(...rounds(pe)), Math.max(...rounds(pe)) - Math.max(...rounds(pc))],
  ['First City in the game, median round', median(pc.ok.map(firstCity).filter(v => v != null)), median(pe.ok.map(firstCity).filter(v => v != null)), sgn(median(pe.ok.map(firstCity).filter(v => v != null)) - median(pc.ok.map(firstCity).filter(v => v != null)))],
  ['Winner: rounds from own first City to victory, median', median(pc.won.map(snow)), median(pe.won.map(snow)), sgn(median(pe.won.map(snow)) - median(pc.won.map(snow)))],
  ['Winner: rounds from own first City to victory, mean', f2(mean(pc.won.map(snow))), f2(mean(pe.won.map(snow))), sgn(mean(pe.won.map(snow)) - mean(pc.won.map(snow)), 2)],
]);
if (pc.unfinished.length || pe.unfinished.length) say('Unfinished games (seed index): control ' + pc.unfinished.map(g => g.seed).join(', ') + '; experimental ' + pe.unfinished.map(g => g.seed).join(', '));
const lenHist = c => { const h = {}; for (const g of G[c]) { const b = g.rounds <= 12 ? '≤12' : g.rounds <= 15 ? '13-15' : g.rounds <= 18 ? '16-18' : g.rounds <= 22 ? '19-22' : g.rounds <= 28 ? '23-28' : '29+'; h[b] = (h[b] || 0) + 1; } return h; };
const lhC = lenHist('C'), lhE = lenHist('E');
table(['Game length (rounds)', 'Control games', 'Experimental games', 'Difference'], ['≤12', '13-15', '16-18', '19-22', '23-28', '29+'].map(b => [b, lhC[b] || 0, lhE[b] || 0, sgn((lhE[b] || 0) - (lhC[b] || 0))]));
table(MEAN_HEAD, [
  gameRow('Game length, mean rounds', g => g.rounds),
  gameRow('Winner first City → victory, mean rounds', g => g.winner == null ? 0 : snow(g)),
  gameRow('First City in the game, mean round', g => firstCity(g) || g.rounds),
  gameRow('Municipal Charters granted per game', g => GS(g, 'charters')),
  gameRow('Cities established per game', g => GS(g, 'cities')),
  gameRow('Villages founded per game (excluding starting villages)', g => GS(g, 'villages')),
  gameRow('Foundations installed per game', g => GS(g, 'foundations')),
  gameRow('Lords conjured per game', g => GS(g, 'conjured')),
  gameRow('Charters per game-round (pace)', g => GS(g, 'charters') / g.rounds),
  gameRow('Cities per game-round (pace)', g => GS(g, 'cities') / g.rounds),
]);
table(MEAN_HEAD, [
  meanRow('Living Lords per Cestor, averaged over rounds', p => S(p, 'lordRounds') / Math.max(1, p.g.rounds), null, 2),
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

// ------------------------------------------------------------------ H. interaction
say('== H. STRATEGIC INTERACTION (per game, and per 10 game-rounds) ==');
const inter = [['Attacks', 'attacks'], ['Mutual attacks', 'mutualAttacks'], ['Lord deaths', 'deaths'], ['Negotiations (Diplomacy responses)', 'negotiations'], ['Completed private trades', 'trades'], ['Betrayals', 'betrayals'], ['Bridges constructed', 'bridges'], ['Ghost Villages created', 'ghostVillages'], ['Ghost Villages reclaimed', 'ghostReclaims'], ['Citadel exchanges', 'exPhysical']];
table(MEAN_HEAD, inter.map(([l, k]) => gameRow(l, g => GS(g, k))));
table(MEAN_HEAD, inter.slice(0, 6).concat([['Citadel exchanges', 'exPhysical']]).map(([l, k]) => gameRow(l + ' per 10 rounds', g => 10 * GS(g, k) / g.rounds)));
table(MEAN_HEAD, [gameRow('Potential + Essence moved in private trades per game', g => g.players.reduce((t, p) => t + (p.stats.tradeGive_Potential || 0) + (p.stats.tradeGive_Essence || 0), 0)),
  gameRow('Potential + Essence acquired at the Citadel per game', g => g.players.reduce((t, p) => t + (p.stats.citGet_Potential || 0) + (p.stats.citGet_Essence || 0), 0)),
  gameRow('Potential + Essence surrendered at the Citadel per game', g => g.players.reduce((t, p) => t + (p.stats.citGive_Potential || 0) + (p.stats.citGive_Essence || 0), 0))]);

// ------------------------------------------------------------------ I. situations
say('== I. SITUATION CARD PERFORMANCE ==');
const sitTot = c => { const t = {}; for (const g of G[c]) if (!g.error) for (const [n, v] of Object.entries(g.sitStats || {})) { const x = t[n] = t[n] || { r: 0, none: 0, high: 0, hw: 0, low: 0, lw: 0 }; x.r += v.reveals; x.none += v.noEligible; for (const i of v.highs || []) { x.high++; if (g.winner === i) x.hw++; } for (const i of v.lows || []) { x.low++; if (g.winner === i) x.lw++; } } return t; };
const stC = sitTot('C'), stE = sitTot('E');
const sumk = (t, k) => Object.values(t).reduce((a, x) => a + x[k], 0);
table(['Measurement', 'Control', 'Experimental', 'Difference'], [
  ['Situation Cards in the deck (both conditions)', CC.SITUATION_DECK.length, CC.SITUATION_DECK.length, 0],
  ['Situation Cards revealed (400 games)', sumk(stC, 'r'), sumk(stE, 'r'), sumk(stE, 'r') - sumk(stC, 'r')],
  ['Revealed per game', f2(sumk(stC, 'r') / N), f2(sumk(stE, 'r') / N), sgn((sumk(stE, 'r') - sumk(stC, 'r')) / N, 2)],
  ['Share of reveals with no eligible Cestor (%)', f1(100 * sumk(stC, 'none') / sumk(stC, 'r')), f1(100 * sumk(stE, 'none') / sumk(stE, 'r')), sgn(100 * sumk(stE, 'none') / sumk(stE, 'r') - 100 * sumk(stC, 'none') / sumk(stC, 'r'))],
]);
table(MEAN_HEAD, [
  gameRow('Tokens gained directly from cards', perGameSum('sitGain')),
  gameRow('...Potential + Essence', g => g.players.reduce((t, p) => t + (p.stats.sitGain_Potential || 0) + (p.stats.sitGain_Essence || 0), 0)),
  gameRow('Tokens lost directly to cards', perGameSum('sitLoss')),
  gameRow('Extra production caused by cards', perGameSum('sitProdGain')),
  gameRow('...Potential + Essence', g => g.players.reduce((t, p) => t + (p.stats.sitProdGain_Potential || 0) + (p.stats.sitProdGain_Essence || 0), 0)),
  gameRow('Production removed by cards', perGameSum('sitProdLoss')),
  gameRow('...Potential + Essence', g => g.players.reduce((t, p) => t + (p.stats.sitProdLoss_Potential || 0) + (p.stats.sitProdLoss_Essence || 0), 0)),
  gameRow('Foundations destroyed by cards', g => GS(g, 'foundationsDestroyed')),
  gameRow('Settlements removed by cards', g => GS(g, 'settlementsRemoved')),
]);
const cardRows = ns => ns.map(n => { const card = CC.SITUATION_DECK.find(c => c.n === n); const a = stC[n] || { r: 0, none: 0, high: 0, hw: 0, low: 0, lw: 0 }, b = stE[n] || { r: 0, none: 0, high: 0, hw: 0, low: 0, lw: 0 }; const dice = !!(card.fx && card.fx.roll);
  return [`#${String(n).padStart(3, '0')} ${card.title}`, dice ? 'yes' : '', a.r, b.r, dice ? f1(100 * a.none / Math.max(1, a.r)) : '', dice ? f1(100 * b.none / Math.max(1, b.r)) : '', dice ? sgn(100 * b.none / Math.max(1, b.r) - 100 * a.none / Math.max(1, a.r)) : '', a.high ? f1(100 * a.hw / a.high) : '', b.high ? f1(100 * b.hw / b.high) : '']; });
const CARD_HEAD = ['Card', 'Dice?', 'Reveals C', 'Reveals E', 'No effect % C', 'No effect % E', 'Difference (pp)', 'High-roll winners % C', 'High-roll winners % E'];
say('-- Monastery cards 025-032 --'); table(CARD_HEAD, cardRows([25, 26, 27, 28, 29, 30, 31, 32]));
say('-- Observatory cards 049-056 --'); table(CARD_HEAD, cardRows([49, 50, 51, 52, 53, 54, 55, 56]));
say('-- Card 080 --'); table(CARD_HEAD, cardRows([80]));
say('-- Marketplace cards 097-104 and #071 --'); table(CARD_HEAD, cardRows([71, 97, 98, 99, 100, 101, 102, 103, 104]));
const hookCards = h => CC.SITUATION_DECK.filter(c => c.fx && c.fx[h]).map(c => c.n);
say('-- Education cards (engine hook "edu") --'); table(CARD_HEAD, cardRows(hookCards('edu')));
say('-- Production-bonus cards (engine hooks "prod"/"prodLate"/"noProd") --'); table(CARD_HEAD, cardRows([...new Set([...hookCards('prod'), ...hookCards('prodLate'), ...hookCards('noProd')])].sort((a, b) => a - b)));
say('-- Activation-cost cards (engine hook "free") --'); table(CARD_HEAD, cardRows(hookCards('free')));
say('-- Every card --'); table(CARD_HEAD, cardRows(CC.SITUATION_DECK.map(c => c.n)));

// ------------------------------------------------------------------ J. secondary
say('== J. SECONDARY BALANCE ==');
table(WIN_HEAD, ['Builder', 'Balanced', 'Warlord', 'Merchant'].map(k => winRow(k, p => p.personality === k)));
table(WIN_HEAD, [0, 1, 2, 3].map(k => winRow('Seat ' + (k + 1), p => p.seat === k)).concat([0, 1, 2, 3].map(k => winRow(k === 0 ? 'Position 1 (First Cestor)' : 'Position ' + (k + 1), p => p.pos === k))));
const sameWinnerSeat = G.C.filter((g, i) => g.winner === G.E[i].winner).length;
say(`Paired games won by the same Cestor (same seat, same Archetype) in both conditions: ${sameWinnerSeat} of ${N} (${f1(100 * sameWinnerSeat / N)}%).`);
const sameGame = G.C.filter((g, i) => fp(g) === fp(G.E[i])).length;
say(`Paired games completely unchanged by the setting (winner, length, every Cestor VP/Charter/City/production): ${sameGame} of ${N}.`);
const touched = G.E.filter((g, i) => g.players.some(p => PE.has(p.startInst)));
say(`Games containing at least one magical starting Stamp: ${touched.length} of ${N}.`);
say('');
say('== PAIRED STARTS: SAME SEED, SAME SEAT, SAME ARCHETYPE ==');
let both = 0, onlyC = 0, onlyE = 0, neither = 0;
const flips = {};
for (let i = 0; i < N; i++) for (let s = 0; s < 4; s++) {
  const a = PG.C[i][s], b = PG.E[i][s]; if (!a || !b) continue;
  if (a.won && b.won) both++; else if (a.won) onlyC++; else if (b.won) onlyE++; else neither++;
  for (const k of [a.grp, 'Stamp ' + a.inst]) { const f = flips[k] = flips[k] || { n: 0, gain: 0, loss: 0 }; f.n++; if (b.won && !a.won) f.gain++; if (a.won && !b.won) f.loss++; }
}
table(['Outcome for the same Cestor in the paired game', 'Count'], [['Won in both', both], ['Won in control only', onlyC], ['Won in experimental only', onlyE], ['Won in neither', neither]]);
table(['Start group', 'Paired Cestors', 'Lost→won', 'Won→lost', 'Net'], Object.entries(flips).sort().map(([k, f]) => [k, f.n, f.gain, f.loss, sgn(f.gain - f.loss)]));

// ------------------------------------------------------------------ K. comparative summary
say('== K. COMPARATIVE SUMMARY: ORIGINAL CONTROL vs EXPERIMENTS 002, 003, 004, 005 (each against the same control) ==');
const loadG = f => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).games; } catch (e) { return null; } };
const SETS = [['Control', G.C], ['PT002', loadG('playtest-002/raw-experimental.json')], ['PT003', loadG('playtest-003/raw-experimental.json')], ['PT004', loadG('playtest-004/raw-experimental.json')], ['PT005', G.E]];
const has = (games, k) => games.some(g => g.players.some(p => p.stats[k] != null));
const metrics = games => {
  const ps = games.filter(g => !g.error).flatMap(g => g.players.map(p => ({ won: g.winner === p.seat, cls: p.startClass, pe: PE.has(p.startInst), inst: p.startInst, arch: p.startArch, p, g })));
  const wr = f => { const s = ps.filter(f); return 100 * s.filter(x => x.won).length / s.length; };
  const ws = key => { const t = {}; for (const x of ps) { const k = key(x); const y = t[k] = t[k] || [0, 0]; y[0]++; if (x.won) y[1]++; } let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(q / n - m * m); };
  const won = games.filter(g => g.winner != null);
  const used = new Set(); games.forEach(g => Object.keys(g.abilityUse || {}).forEach(k => used.add(k)));
  let r = 0, none = 0; for (const g of games) for (const v of Object.values(g.sitStats || {})) { r += v.reveals; none += v.noEligible; }
  const fc = ps.map(x => x.p.firstCharter).filter(v => v != null), fcity = games.map(firstCity).filter(v => v != null);
  return [wr(x => x.cls === 'Face'), wr(x => x.cls === 'Edge'), wr(x => x.cls === 'Corner'), wr(x => x.cls === 'Face') - wr(x => x.cls === 'Corner'), ws(x => x.cls), ws(x => x.arch), ws(x => x.inst), wr(x => x.pe) - wr(x => !x.pe),
    wr(x => x.cls === 'Corner' && x.pe) - wr(x => x.cls === 'Corner' && !x.pe), wr(x => x.inst === 'Monastery'), wr(x => x.inst === 'Observatory'),
    median(fc), median(fcity), median(won.map(g => g.rounds)), mean(games.map(g => g.rounds)), mean(won.map(snow)),
    100 * ps.filter(x => (x.p.stats.stampL2 || 0) + (x.p.stats.stampL3 || 0) > 0).length / ps.length, mean(ps.map(x => x.p.stats.prodR10 || 0)),
    has(games, 'dormantRounds') ? mean(ps.map(x => x.p.stats.dormantRounds || 0)) : null, used.size,
    mean(games.map(g => (g.stats && g.stats.attacks) || 0)), mean(games.map(g => (g.stats && g.stats.trades) || 0)), 100 * none / r,
    100 * ps.filter(x => !x.won && x.p.vp === 0).length / ps.filter(x => !x.won).length];
};
const ML = ['Face win %', 'Edge win %', 'Corner win %', 'Face − Corner gap (pp)', 'Class inequality (wSD, pp)', 'Archetype inequality (wSD, pp)', 'Stamp inequality (wSD, pp)', 'Magical − ordinary advantage (pp)', 'Corner magical − Corner ordinary (pp)', 'Monastery win %', 'Observatory win %',
  'Median first Charter (Cestors reaching one)', 'Median first City in the game', 'Median game length (rounds)', 'Mean game length (rounds)', 'Winner first City → victory, mean rounds',
  'Education beyond Initiate (% of Cestors)', 'Resources produced rounds 1-10 per Cestor', 'Dormant starting-village rounds per Cestor', 'Distinct abilities activated (of 82)', 'Attacks per game', 'Private trades per game', 'Situation reveals with no eligible Cestor (%)', 'Non-winners finishing with 0 VP (%)'];
const MV = SETS.map(([, g]) => g ? metrics(g) : null);
table(['Measurement', ...SETS.map(s => s[0]), '002−C', '003−C', '004−C', '005−C'], ML.map((l, i) => [l, ...MV.map(m => m && m[i] != null ? f1(m[i]) : 'unavailable'), ...[1, 2, 3, 4].map(j => MV[j] && MV[0] && MV[j][i] != null && MV[0][i] != null ? sgn(MV[j][i] - MV[0][i]) : '—')]));
say('(All sets use seeds 5000–5399 with identical setups; each experiment changes one rule from the same control. They are not cumulative. "unavailable" = not instrumented in that batch.)');
say('-- Individual Archetype win rates across all five conditions (n = starting Cestors, identical in every condition) --');
table(['Archetype', 'Class', 'n', ...SETS.map(s => s[0]), '005−C', '005−004'], archs.map(a => { const v = SETS.map(([, g]) => { const ps = g.flatMap(x => x.players.filter(p => p.startArch === a.id).map(p => x.winner === p.seat)); return [ps.length, 100 * ps.filter(Boolean).length / ps.length]; });
  return [a.name, a.cls, v[0][0], ...v.map(x => f1(x[1])), sgn(v[4][1] - v[0][1]), sgn(v[4][1] - v[3][1])]; }).sort((x, y) => (+y[7]) - (+x[7])));
say('-- Paired comparisons of PT005 with PT002 and PT004 (same seeds and setups; 2,000 game-level bootstrap resamples) --');
{ const SG = { A: null, B: G.E }; const others = [['PT002', SETS[1][1]], ['PT004', SETS[3][1]]];
  const PGx = gs => gs.map(g => g.players.map(p => ({ won: g.winner === p.seat, cls: p.startClass, pe: PE.has(p.startInst), arch: p.startArch, inst: p.startInst, rounds: g.rounds, fc: p.firstCharter })));
  const wrX = (pg, idx, f) => { let w = 0, n = 0; for (const i of idx) for (const p of pg[i]) if (f(p)) { n++; if (p.won) w++; } return 100 * w / n; };
  const wsX = (pg, idx, key) => { const t = {}; for (const i of idx) for (const p of pg[i]) { const k = key(p); const y = t[k] = t[k] || [0, 0]; y[0]++; if (p.won) y[1]++; } let n = 0, s = 0, q = 0; for (const [a, b] of Object.values(t)) { const r = 100 * b / a; n += a; s += a * r; q += a * r * r; } const m = s / n; return Math.sqrt(Math.max(0, q / n - m * m)); };
  const FN = [['Face − Corner gap', (pg, idx) => wrX(pg, idx, p => p.cls === 'Face') - wrX(pg, idx, p => p.cls === 'Corner')], ['Class inequality (wSD)', (pg, idx) => wsX(pg, idx, p => p.cls)], ['Archetype inequality (wSD)', (pg, idx) => wsX(pg, idx, p => p.arch)],
    ['Stamp inequality (wSD)', (pg, idx) => wsX(pg, idx, p => p.inst)], ['Magical − ordinary gap', (pg, idx) => wrX(pg, idx, p => p.pe) - wrX(pg, idx, p => !p.pe)], ['Mean game length', (pg, idx) => mean(idx.map(i => pg[i][0].rounds))]];
  const pB = PGx(G.E);
  for (const [lab, gs] of others) { if (!gs) { say(lab + ': unavailable'); continue; } const pA = PGx(gs);
    table(['Measurement', lab, 'PT005', 'PT005 − ' + lab, '95% CI', 'Beyond noise?'], FN.map(([l, fn]) => { const a = fn(pA, ALL), b = fn(pB, ALL); const d = BOOT.map(idx => fn(pB, idx) - fn(pA, idx)).sort((x, y) => x - y); const ci2 = [d[Math.floor(.025 * (d.length - 1))], d[Math.floor(.975 * (d.length - 1))]];
      return [l, f1(a), f1(b), sgn(b - a), fmtCI(ci2), verdict(ci2)]; })); } }

fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n'));
console.log(out.length + ' lines written to analysis.txt');
