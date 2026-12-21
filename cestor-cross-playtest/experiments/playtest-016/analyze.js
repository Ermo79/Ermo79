#!/usr/bin/env node
/* AI Playtest 016 — Conjured Lords and Institutional Qualification: analysis → analysis.txt.
   R = archived Playtest 014 condition B (= Playtest 015 R). Per-Lord records come from the instrumented replay traceR.json,
   verified identical in play to the archive for all 150 games (traceR-verify.txt).
   A = R + rules.conjureStamp (each newly conjured Lord materializes with one Initiate Stamp). 150 games each, seeds
   5000–5149, paired by seed. Paired whole-seed bootstrap (seed 20261221, 2,000 resamples), 95% percentile intervals, A − R.
   Predeclared primary family (6): earned institutional Stamps per Cestor, new villages per Cestor, first City in game,
   ability activations per game, scoreless non-winners, weighted class inequality. "†" = Holm-adjusted significance within
   the primary family (p from the bootstrap normal approximation). All other rows are exploratory: "*" = nominal 95%.
   Earned Stamps = completed institutional courses (engine counters stampL1–L3, set at completion); granted Stamps never
   enter them. Terminal-round Developments are excluded from per-Development denominators. Stages: S1 before own first
   Charter; S2 Charter → first City; S3 Cities 1–4; S4 Cities 5–9 (stage at construction). */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['R', 'A'], LAB = { R: 'R (PT014 B)', A: 'A initial Stamp' };
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
const G = { R: LD('traceR.json').games, A: LD('raw-A.json').games };
const N = 150; G.A.forEach((g, i) => { if (g.seed !== G.R[i].seed) throw new Error('seed mismatch'); });
const out = []; const say = (...a) => out.push(a.join(' '));
const PE = new Set(['Monastery', 'Observatory']), RES = CC.RES, CLS = ['Face', 'Edge', 'Corner'];
const f0 = v => v == null || Number.isNaN(v) ? '—' : String(Math.round(v));
const f1 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1);
const f2 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 100) / 100).toFixed(2);
const f3 = v => v == null || Number.isNaN(v) ? '—' : v.toFixed(3);
const FM = { 0: f0, 1: f1, 2: f2, 3: f3 };
const sgn = (v, d = 1) => v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + FM[d](Math.abs(v));
const median = a => { a = a.filter(v => v != null); if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => { a = a.filter(v => v != null && !Number.isNaN(v)); return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; };
const tsum = a => a.reduce((t, x) => t + x, 0);
const pc = (a, b) => b ? f1(100 * a / b) : '—';
function table(head, rows) {
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i])).join(' | ');
  say(line(head)); say(w.map(x => '-'.repeat(x)).join('-|-')); rows.forEach(r => say(line(r))); say('');
}
const S = (p, k) => (p.stats && p.stats[k]) || 0;
const P = {}, PG = {};
for (const k of K) { P[k] = []; PG[k] = Array.from({ length: N }, () => []);
  G[k].forEach((g, gi) => { if (g.error) return;
    for (const p of g.players) { const L = (g.lordsLog || []).filter(l => l.owner === p.seat).map(l => Object.assign({ startInst: p.startInst }, l)), bornAt = {};
      for (const l of L) if (l.born > 0) bornAt[l.born] = (bornAt[l.born] || 0) + 1;
      const rows = p.devLog.filter(e => e[0] < g.rounds).map(e => ({ e, liv: tsum(e[12]), born: bornAt[e[0]] || 0 }));
      const x = Object.assign({ gi, g, won: g.winner === p.seat, pe: PE.has(p.startInst), cls: p.startClass, L, rows }, p); P[k].push(x); PG[k][gi].push(x); } }); }
const done = g => g.winner != null, winnerP = g => g.players.find(p => p.seat === g.winner);
const firstCityG = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const firstCharterG = g => { const v = g.players.map(p => p.firstCharter).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const places = g => g.players.map(p => p.vp).sort((a, b) => b - a);
const treas = p => RES.reduce((t, r) => t + p.treasury[r], 0);
const chartered = p => p.firstCharter != null;
const runAfter = (p, from) => { let best = 0, r = 0; for (const e of p.devLog) { if (e[0] <= from) continue; if (!e[2] && !e[3]) { r++; best = Math.max(best, r); } else r = 0; } return best; };
const abil = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? 0 : v), 0), guard = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? v : 0), 0);
const iv = (a, b) => g => { const p = winnerP(g); return p && p.cityRounds[b] != null ? p.cityRounds[b] - p.cityRounds[a] : null; };
const fcWin = g => { const v = firstCityG(g); if (v == null || !done(g)) return null; return g.players.filter(p => p.firstCity === v).some(p => p.seat === g.winner) ? 100 : 0; };
const SL = p => (p.g.settlementsLog || []).filter(s => s.owner === p.seat);
// ---- Lord records: free Stamp (starting Initiate or granted Initiate) vs earned levels
const freeInst = l => l.grantInst || (l.born === 0 ? l.startInst : null);
const lvls = l => tsum(Object.values(l.stamps));
const earnedLv = l => lvls(l) - (freeInst(l) && l.stamps[freeInst(l)] ? 1 : 0);
const earnedIni = l => Object.entries(l.stamps).filter(([i, v]) => v > 0 && i !== freeInst(l)).length;
const advLv = l => tsum(Object.values(l.stamps).map(v => Math.max(0, v - 1)));
const nDisc = l => Object.values(l.stamps).filter(v => v > 0).length;
const conj = p => p.L.filter(l => l.born > 0);
const prodAt = l => { const a = CC.archById(l.arch); return Object.entries(l.stamps).some(([i, v]) => v > 0 && a.wedges[i] && a.wedges[i].prod[v - 1] > 0); };
const ftU = l => { const t = [l.tSponsor, l.tAbility].filter(v => v != null); return t.length ? Math.min(...t) - (l.born + 1) : null; };
const conjMean = (fn, filt) => ({ parts: { n: (k, i) => tsum(PG[k][i].map(p => conj(p).filter(l => (!filt || filt(l)) && fn(l) != null).length)), s: (k, i) => tsum(PG[k][i].map(p => tsum(conj(p).filter(l => (!filt || filt(l)) && fn(l) != null).map(fn)))) }, val: s => s.n ? s.s / s.n : null });
const conjRatio = (num, den, filt) => ({ parts: { a: (k, i) => tsum(PG[k][i].map(p => tsum(conj(p).filter(l => !filt || filt(l)).map(num)))), b: (k, i) => tsum(PG[k][i].map(p => tsum(conj(p).filter(l => !filt || filt(l)).map(den)))) }, val: s => s.b ? s.a / s.b : null });

// ------------------------------------------------------------------ bootstrap
const rng = CC.makeRng(20261221), NB = 2000;
const CNT = Array.from({ length: NB }, () => { const c = new Float64Array(N); for (let i = 0; i < N; i++) c[Math.floor(rng() * N)]++; return c; });
const ONE = new Float64Array(N).fill(1);
const qq = (arr, p) => { const s = Float64Array.from(arr).sort(); return s[Math.floor(p * (s.length - 1))]; };
function evalStat(st) {
  const names = Object.keys(st.parts); const arr = {};
  for (const k of K) { arr[k] = {}; for (const nm of names) { const a = new Float64Array(N); for (let i = 0; i < N; i++) a[i] = st.parts[nm](k, i) || 0; arr[k][nm] = a; } }
  const sums = (k, c) => { const s = {}; for (const nm of names) { const a = arr[k][nm]; let t = 0; for (let i = 0; i < N; i++) t += a[i] * c[i]; s[nm] = t; } return s; };
  return { pt: K.map(k => st.val(sums(k, ONE))), bs: CNT.map(c => K.map(k => st.val(sums(k, c)))) };
}
const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)); const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
function diff(E) { const f = v => v[1] == null || v[0] == null ? null : v[1] - v[0]; const d = E.bs.map(f).filter(x => x != null && !Number.isNaN(x)); const v = f(E.pt);
  if (v == null || !d.length) return { v: null };
  const m = mean(d), sd = Math.sqrt(mean(d.map(x => (x - m) ** 2))); const z = sd > 0 ? Math.abs(v) / sd : (v === 0 ? 0 : Infinity);
  return { v, lo: qq(d, .025), hi: qq(d, .975), p: z === Infinity ? 0 : 2 * (1 - 0.5 * (1 + erf(z / Math.SQRT2))), sd, base: E.pt[0] }; }
const pMean = (getter, filter) => ({ parts: { n: (k, i) => PG[k][i].filter(p => (!filter || filter(p)) && getter(p) != null).length, s: (k, i) => PG[k][i].reduce((t, p) => t + ((!filter || filter(p)) && getter(p) != null ? getter(p) : 0), 0) }, val: s => s.n ? s.s / s.n : null });
const gMean = getter => ({ parts: { n: (k, i) => getter(G[k][i]) != null ? 1 : 0, s: (k, i) => getter(G[k][i]) || 0 }, val: s => s.n ? s.s / s.n : null });
const pRatio = (num, den, filter) => ({ parts: { a: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? num(p) : 0), 0), b: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? den(p) : 0), 0) }, val: s => s.b ? s.a / s.b : null });
const dRatio = (num, filter, den) => ({ parts: { a: (k, i) => tsum(PG[k][i].map(p => tsum(p.rows.filter(r => !filter || filter(r, p)).map(r => num(r, p))))),
  b: (k, i) => tsum(PG[k][i].map(p => tsum(p.rows.filter(r => !filter || filter(r, p)).map(r => den ? den(r, p) : 1)))) }, val: s => s.b ? s.a / s.b : null });
const winRate = filter => ({ parts: { n: (k, i) => PG[k][i].filter(filter).length, w: (k, i) => PG[k][i].filter(p => filter(p) && p.won).length }, val: s => s.n ? 100 * s.w / s.n : null });
const gapStat = (fa, fb) => ({ parts: { na: (k, i) => PG[k][i].filter(fa).length, wa: (k, i) => PG[k][i].filter(p => fa(p) && p.won).length, nb: (k, i) => PG[k][i].filter(fb).length, wb: (k, i) => PG[k][i].filter(p => fb(p) && p.won).length }, val: s => s.na && s.nb ? 100 * (s.wa / s.na - s.wb / s.nb) : null });
const wsdStat = (keyFn, keys) => { const parts = {}; keys.forEach((key, j) => { parts['n' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key).length; parts['w' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key && p.won).length; });
  return { parts, val: s => { let n = 0, a = 0, q = 0; keys.forEach((_, j) => { const nn = s['n' + j]; if (!nn) return; const r = 100 * s['w' + j] / nn; n += nn; a += nn * r; q += nn * r * r; }); const m = a / n; return Math.sqrt(Math.max(0, q / n - m * m)); } }; };
const pt = v => ({ point: v });
const BL = [];
const block = (title, rows, primary) => BL.push({ title, primary, rows: rows.map(([l, st, dg]) => st.point ? { l, dg, point: K.map(st.point) } : (E => ({ l, dg, E, c: diff(E) }))(evalStat(st))) });
const stg = s => r => r.e[1] === s, post = r => r.e[1] >= 2;
const earned = p => S(p, 'stampL1') + S(p, 'stampL2') + S(p, 'stampL3');
const objSt = l => Object.keys(l.eduAcq || {}).length;
const stBeforeCity = p => tsum(p.L.map(l => Object.values(l.eduAcq || {}).filter(r => p.firstCity == null || r < p.firstCity).length));
const stAfterCity = p => p.firstCity == null ? 0 : tsum(p.L.map(l => Object.values(l.eduAcq || {}).filter(r => r >= p.firstCity).length));

// ================================================================== primary family
block('PRIMARY OUTCOMES (predeclared; Holm across these six)', [
  ['Earned institutional Stamps per Cestor', pMean(earned), 2], ['New villages founded per Cestor', pMean(p => S(p, 'villages')), 2],
  ['First City in game (round)', gMean(firstCityG), 2], ['Ability activations per game', gMean(abil), 2],
  ['Non-winners on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1], ['Class inequality (wSD, pp)', wsdStat(p => p.cls, CLS), 2]], true);
// ================================================================== secondary (exploratory)
block('1. Initial qualification (per Cestor unless stated)', [
  ['Granted Stamps', pMean(p => S(p, 'grantStamp')), 2], ['  to Corner Lords', pMean(p => S(p, 'grant_Corner')), 2], ['  to Edge Lords', pMean(p => S(p, 'grant_Edge')), 2], ['  to Face Lords', pMean(p => S(p, 'grant_Face')), 2],
  ['  magical (Monastery/Observatory) %', pRatio(p => 100 * S(p, 'grantMagic'), p => S(p, 'grantStamp')), 1], ['  decided by a tie %', pRatio(p => 100 * S(p, 'grantTie'), p => S(p, 'grantStamp')), 1],
  ['  zero printed Initiate production %', pRatio(p => 100 * S(p, 'grantZeroProd'), p => S(p, 'grantStamp')), 1],
  ['Conjured Lords per Cestor', pMean(p => conj(p).length), 2], ['Conjured Lords with 0 disciplines at end (%)', conjMean(l => nDisc(l) === 0 ? 100 : 0), 1],
  ['  with 1 discipline (%)', conjMean(l => nDisc(l) === 1 ? 100 : 0), 1], ['  with 2+ disciplines (%)', conjMean(l => nDisc(l) >= 2 ? 100 : 0), 1],
  ['Conjured Lords whose production stays zero (%)', conjMean(l => prodAt(l) ? 0 : 100), 1],
  ['Fully active conjured Lord-Devs with a productive Stamp (%)', conjRatio(l => 100 * (l.prodRounds || 0), l => l.activeRounds || 0), 1],
  ['Fully active conjured Lord-Devs with any Stamp (legal ability access, %)', conjRatio(l => 100 * (l.accRounds || 0), l => l.activeRounds || 0), 1],
  ['Fully active Lord-Devs with a productive Stamp (all Lords, %)', pRatio(p => 100 * tsum(p.L.map(l => l.prodRounds || 0)), p => tsum(p.L.map(l => l.activeRounds || 0))), 1],
  ['Conjured Lords: full activity → first useful action (sponsor or ability), rounds', conjMean(ftU), 2],
  ['Conjured Lords with any useful action (%)', conjMean(l => ftU(l) != null ? 100 : 0), 1]]);
block('2. Institutional education (earned only; per Cestor)', [
  ['Earned Initiate Stamps (courses, L1)', pMean(p => S(p, 'stampL1')), 2], ['Earned Practitioner (L2)', pMean(p => S(p, 'stampL2')), 3], ['Earned Exemplar (L3)', pMean(p => S(p, 'stampL3')), 3],
  ['Earned levels (Lord records, cross-check)', pMean(p => tsum(p.L.map(earnedLv))), 2], ['  earned Initiates on Lords without any Stamp (first)', pMean(p => p.L.filter(l => !freeInst(l) && earnedIni(l) > 0).length), 2],
  ['  earned Initiates on qualified Lords (additional)', pMean(p => tsum(p.L.map(l => earnedIni(l))) - p.L.filter(l => !freeInst(l) && earnedIni(l) > 0).length), 2],
  ['  earned advancement levels (L2/L3)', pMean(p => tsum(p.L.map(advLv))), 3],
  ['Completed educational objectives', pMean(p => S(p, 'eduObjCompleted')), 2], ['Objectives selected', pMean(p => S(p, 'eduObjSelected')), 2],
  ['Institutional attendance (enrolled rounds, objectives)', pMean(p => S(p, 'eduEnrolledRounds')), 2], ['Enrollments (all)', pMean(p => S(p, 'eduEnrolled_L1') + S(p, 'eduEnrolled_L2') + S(p, 'eduEnrolled_L3')), 2],
  ['  of conjured Lords', pMean(p => S(p, 'eduEnrolledConjured')), 2],
  ['Educational Lord-rounds', pMean(p => S(p, 'eduLordRounds')), 2], ['Educational travel rounds', pMean(p => S(p, 'eduTravelRounds')), 2],
  ['Enrolled Lord-Devs (Lord records)', pMean(p => tsum(p.L.map(l => l.eduRounds || 0))), 2],
  ['Educational deferral rounds', pMean(p => S(p, 'eduDeferredRounds')), 2], ['  too few Lords', pMean(p => S(p, 'eduDeferred_fewLords')), 2], ['  protected duty', pMean(p => S(p, 'eduDeferred_protected')), 2],
  ['No eligible objective (rounds)', pMean(p => S(p, 'eduNoObj_noEligibleObjective')), 2],
  ['Cestors with Practitioner+ (%)', pMean(p => S(p, 'stampL2') + S(p, 'stampL3') > 0 ? 100 : 0), 1],
  ['Objective Stamps before own first City', pMean(stBeforeCity), 2], ['Objective Stamps after own first City', pMean(stAfterCity), 2]]);
block('3. Lord usefulness', [
  ['Conjured Lords that found a village (%)', conjMean(l => l.nFound > 0 ? 100 : 0), 1], ['Villages founded per conjured Lord', conjMean(l => l.nFound || 0), 2],
  ['Conjured: full activity → first founding (rounds)', conjMean(l => l.tFound == null ? null : l.tFound - (l.born + 1)), 2],
  ['Conjured Lords that sponsor (%)', conjMean(l => l.tSponsor != null ? 100 : 0), 1],
  ['Village production per Cestor (Lord-sponsored)', pMean(p => RES.reduce((t, r) => t + S(p, 'base_L1_' + r) + S(p, 'base_L2_' + r) + S(p, 'base_L3_' + r), 0)), 2],
  ['  Corner Lords', pMean(p => S(p, 'vprod_Corner_L1') + S(p, 'vprod_Corner_L2') + S(p, 'vprod_Corner_L3')), 2],
  ['  Edge Lords', pMean(p => S(p, 'vprod_Edge_L1') + S(p, 'vprod_Edge_L2') + S(p, 'vprod_Edge_L3')), 2],
  ['  Face Lords', pMean(p => S(p, 'vprod_Face_L1') + S(p, 'vprod_Face_L2') + S(p, 'vprod_Face_L3')), 2],
  ['  at Initiate level', pMean(p => tsum(CLS.map(c => S(p, 'vprod_' + c + '_L1')))), 2], ['  at Practitioner/Exemplar', pMean(p => tsum(CLS.map(c => S(p, 'vprod_' + c + '_L2') + S(p, 'vprod_' + c + '_L3')))), 2],
  ['  from granted Stamps', pMean(p => S(p, 'vprodSrc_grant')), 2], ['  from starting Stamps', pMean(p => S(p, 'vprodSrc_start')), 2], ['  from earned Stamps', pMean(p => S(p, 'vprodSrc_earned')), 2],
  ['Ability activations per Cestor', pMean(p => S(p, 'abilSrc_grant') + S(p, 'abilSrc_grantAdv') + S(p, 'abilSrc_start') + S(p, 'abilSrc_earned')), 2],
  ['  from granted Stamps', pMean(p => S(p, 'abilSrc_grant')), 2], ['  from granted disciplines later advanced', pMean(p => S(p, 'abilSrc_grantAdv')), 3],
  ['  from starting Stamps', pMean(p => S(p, 'abilSrc_start')), 2], ['  from earned Stamps', pMean(p => S(p, 'abilSrc_earned')), 2],
  ['  from objective Stamps (PT014 measure)', pMean(p => S(p, 'abilityNewStamp')), 2],
  ['Abilities unaffordable (opportunities not taken)', pMean(p => S(p, 'abilityUnaffordable')), 2],
  ['Ability resource gain: Potential', pMean(p => S(p, 'abilityGain_Potential') + S(p, 'abilityProd_Potential')), 2], ['Ability resource gain: Essence', pMean(p => S(p, 'abilityGain_Essence')), 2],
  ['Ability resource gain: Materials', pMean(p => S(p, 'abilityProd_Materials')), 2], ['Free foundations from abilities', pMean(p => S(p, 'freeFoundAbility')), 2],
  ['Guardian activations per game', gMean(guard), 3]]);
block('4. Civilization development (per Cestor)', [
  ['Charters', pMean(p => SL(p).filter(s => s.charteredAt != null).length), 2], ['Cities', pMean(p => (p.cityRounds || []).length), 2],
  ['Founding → Charter (rounds, per settlement)', pRatio(p => tsum(SL(p).filter(s => s.charteredAt != null && s.founded != null).map(s => s.charteredAt - s.founded)), p => SL(p).filter(s => s.charteredAt != null && s.founded != null).length), 2],
  ['First Charter in game (round)', gMean(firstCharterG), 2], ['Own first Charter (round)', pMean(p => p.firstCharter), 2],
  ['Paid foundations per Cestor (whole game)', pMean(p => S(p, 'paidFound')), 1], ['Paid foundations per post-Charter Dev', dRatio(r => r.e[2], post), 3],
  ['Post-Charter drought ≥5 Devs (% of chartered)', pMean(p => runAfter(p, p.firstCharter) >= 5 ? 100 : 0, chartered), 1],
  ['Gross production per Dev', pRatio(p => S(p, 'produced'), p => S(p, 'upkeepDevs')), 2], ['Upkeep paid per Dev', pRatio(p => S(p, 'upkeepPaid'), p => S(p, 'upkeepDevs')), 2],
  ['Disposable income per Dev', pRatio(p => S(p, 'produced') - S(p, 'upkeepPaid'), p => S(p, 'upkeepDevs')), 2],
  ['Final treasury', pMean(treas), 1], ['  largest discipline share (%)', pRatio(p => 100 * Math.max(...RES.map(r => p.treasury[r])), treas), 1],
  ['  Potential + Essence share (%)', pRatio(p => 100 * (p.treasury.Potential + p.treasury.Essence), treas), 1],
  ['Citadel exchanges per Cestor', pMean(p => S(p, 'citadelExchanges')), 2], ['Private trades per game (each once)', gMean(g => (g.stats && g.stats.trades) || 0), 2]]);
for (const s of [1, 2, 3, 4]) block(`4${'abcd'[s - 1]}. Stage S${s} (per Cestor-Development)`, [
  ['Living Lords', dRatio(r => r.liv, stg(s)), 2], ['Paid foundations', dRatio(r => r.e[2], stg(s)), 3], ['Gross production', pRatio(p => S(p, 'upkeepGross_S' + s), p => S(p, 'upkeepDevs_S' + s)), 2],
  ['Treasury after construction', dRatio(r => tsum(r.e[4]), stg(s)), 1], ['Courses completed (per Cestor, stage)', pMean(p => S(p, 'eduDone_S' + s + '_L1') + S(p, 'eduDone_S' + s + '_L2') + S(p, 'eduDone_S' + s + '_L3')), 3],
  ['Cestor-Developments in stage', pMean(p => p.rows.filter(stg(s)).length), 2]]);
block('5. Competitive balance', [
  ['Duration, mean rounds', gMean(g => g.rounds), 2], ['Duration, median rounds', pt(k => median(G[k].map(g => g.rounds))), 1],
  ['Cestors reaching a City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1], ['Runner-up VP', gMean(g => done(g) ? places(g)[1] : null), 2],
  ['Winner, City 5 → 10 (rounds)', gMean(iv(4, 9)), 2], ['First City founder wins (%)', gMean(fcWin), 1],
  ['Face win (%) [starting Archetype]', winRate(p => p.cls === 'Face'), 1], ['Edge win (%)', winRate(p => p.cls === 'Edge'), 1], ['Corner win (%)', winRate(p => p.cls === 'Corner'), 1],
  ['Magical − ordinary starting Stamp win gap (pp)', gapStat(p => p.pe, p => !p.pe), 1],
  ['Conjured Lords: Corner share (%)', pRatio(p => 100 * S(p, 'conjured_Corner'), p => S(p, 'conjured')), 1], ['Conjured Lords: Edge share (%)', pRatio(p => 100 * S(p, 'conjured_Edge'), p => S(p, 'conjured')), 1],
  ['Conjured Lords: Face share (%)', pRatio(p => 100 * S(p, 'conjured_Face'), p => S(p, 'conjured')), 1], ['Conjurations per Cestor', pMean(p => S(p, 'conjured')), 2],
  ['Winners: conjurations', pMean(p => S(p, 'conjured'), p => p.won), 2], ['Non-winners: villages', pMean(p => S(p, 'villages'), p => !p.won), 2]]);

// ---- Holm within the primary family
const prim = BL.filter(b => b.primary).flatMap(b => b.rows).filter(r => r.c && r.c.v != null);
const ord = prim.slice().sort((a, b) => a.c.p - b.c.p); let stop = false;
ord.forEach((r, i) => { if (!stop && r.c.p <= 0.05 / (ord.length - i)) r.c.holm = true; else { stop = true; r.c.holm = false; } });
const mark = c => (c.lo > 0 || c.hi < 0 ? '*' : '') + (c.holm ? '†' : '');
const rel = c => c.base ? sgn(100 * c.v / Math.abs(c.base), 1) + '%' : '—';

say('AI Playtest 016 — Conjured Lords and Institutional Qualification: analysis output');
say(`Games per condition: ${N} (seeds 5000–5149), paired. Bootstrap ${NB} whole-seed resamples. A − R. Primary family Holm-adjusted ("†"); all other rows exploratory ("*" nominal).`);
for (const k of K) say(`${LAB[k]}: errors ${G[k].filter(g => g.error).length}, capped ${G[k].filter(g => g.capped).length}, unfinished ${G[k].filter(g => !done(g)).length}`);
say(`Same winning seat in ${G.A.filter((g, i) => g.winner === G.R[i].winner).length} of ${N} games.`); say('');
for (const b of BL) { say(`-- ${b.title} --`);
  table(['Measurement', LAB.R, LAB.A, 'A − R [95% CI]', 'rel.', ...(b.primary ? ['p (normal)'] : [])], b.rows.map(r => r.point ? [r.l, ...r.point.map(FM[r.dg]), '', '', ...(b.primary ? [''] : [])] :
    [r.l, ...r.E.pt.map(FM[r.dg]), r.c.v == null ? '—' : `${sgn(r.c.v, r.dg)} [${sgn(r.c.lo, r.dg)}, ${sgn(r.c.hi, r.dg)}]${mark(r.c)}`, r.c.v == null ? '' : rel(r.c), ...(b.primary ? [r.c.p == null ? '—' : r.c.p.toFixed(4)] : [])])); }

// ---- descriptive details
say('== DESCRIPTIVE DETAILS ==');
{ const ps = P.A, t = k => tsum(ps.map(p => S(p, k)));
  say(`A granted Stamps ${t('grantStamp')}: by discipline ${CC.INSTS.map(i => i.name + ' ' + t('grant_' + i.name)).join(', ')}.`);
  say(`  magical ${t('grantMagic')} (${pc(t('grantMagic'), t('grantStamp'))}%); ties ${t('grantTie')} (${pc(t('grantTie'), t('grantStamp'))}%); zero printed Initiate production ${t('grantZeroProd')} (${pc(t('grantZeroProd'), t('grantStamp'))}%).`);
  for (const c of CLS) { const L = G.A.flatMap(g => g.lordsLog.filter(l => l.born > 0 && l.cls === c)), m = L.filter(l => PE.has(l.grantInst)).length;
    say(`  ${c}: ${L.length} conjured, granted magical ${pc(m, L.length)}%, granted discipline production > 0 ${pc(L.filter(l => CC.archById(l.arch).wedges[l.grantInst].prod[0] > 0).length, L.length)}%.`); } }
say('Policy by Archetype (highest printed Initiate production; ties → earlier resource in RES order):');
say('  ' + CC.ARCHETYPES.filter(a => a.cls !== 'Crux').map(a => { const g = CC.grantInst(a); return `${a.id} ${a.cls[0]} ${g.inst}${g.tie ? '(tie)' : ''}${g.prod ? '' : '(0)'}`; }).join('; '));
for (const k of K) { const L = G[k].flatMap(g => g.lordsLog.filter(l => l.born > 0)); say(`${LAB[k]} conjured Lords by class at materialization: ${['Corner', 'Edge', 'Face'].map(c => c + ' ' + pc(L.filter(l => l.cls === c).length, L.length) + '%').join(', ')} of ${L.length}; starting Lords ${G[k].length * 4} (setup identical in both conditions).`); }
for (const k of K) { const L = G[k].flatMap(g => g.lordsLog.filter(l => l.born > 0)), by = c => L.filter(l => l.cls === c);
  say(`${LAB[k]} conjured Lords — earned levels per Lord by class: ${CLS.map(c => c + ' ' + f2(mean(by(c).map(l => lvls(l) - (l.grantInst && l.stamps[l.grantInst] ? 1 : 0))))).join(', ')}; ` +
    `with Practitioner+: ${CLS.map(c => c + ' ' + pc(by(c).filter(l => Object.values(l.stamps).some(v => v >= 2)).length, by(c).length) + '%').join(', ')}.`); }
{ const t = (k, key) => tsum(P[k].map(p => S(p, key)));
  say(`Cross-check, earned courses (stampL1+L2+L3) vs Lord-record earned levels: R ${t('R', 'stampL1') + t('R', 'stampL2') + t('R', 'stampL3')} vs ${tsum(P.R.map(p => tsum(p.L.map(earnedLv))))}; A ${t('A', 'stampL1') + t('A', 'stampL2') + t('A', 'stampL3')} vs ${tsum(P.A.map(p => tsum(p.L.map(earnedLv))))}.`);
  say(`Granted Stamps never enter earned counters: A grantStamp ${t('A', 'grantStamp')}; eduAcq on a granted discipline ${G.A.flatMap(g => g.lordsLog).filter(l => l.grantInst && l.eduAcq && l.eduAcq[l.grantInst] != null).length}; enrollments toward a repeat Initiate in a granted discipline: impossible by construction (target = level + 1).`); }
say('');
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
