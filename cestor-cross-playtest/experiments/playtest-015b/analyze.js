#!/usr/bin/env node
/* AI Playtest 015B — Conjuration Scheduling and Manpower Availability: analysis → analysis.txt.
   R = archived Playtest 014 condition B (= Playtest 015 R; reproduced with the setting off, repro.txt).
   A = R + rules.charterConjure (capacity created by a Charter usable for conjuration initiation in the same Development).
   150 games each, seeds 5000–5149, paired by seed. Paired whole-seed bootstrap (seed 20261221, 2,000 resamples), 95%
   percentile intervals for A − R. "*" = nominal 95% interval excludes zero. "†" = significant after Holm–Bonferroni
   adjustment across every bootstrapped measurement in this file (family-wise 5%; p from the bootstrap normal approximation).
   Development rows of the terminal round are excluded (the final Development is cut short when a Cestor wins).
   Stages: S1 before own first Charter; S2 Charter → first City; S3 Cities 1–4; S4 Cities 5–9 (stage at construction).
   Stamp counts use the Lord records (lordsLog eduAcq: engine-time completion). */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['R', 'A'], LAB = { R: 'R (PT014 B)', A: 'A same-Dev conjure' };
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
const G = { R: LD('../playtest-014/raw-B.json').games, A: LD('raw-A.json').games };
const TR = { R: LD('../playtest-015a/trace-20.json').games, A: LD('trace-A-20.json').games };
const N = 150; G.A.forEach((g, i) => { if (g.seed !== G.R[i].seed) throw new Error('seed mismatch'); });
const out = []; const say = (...a) => out.push(a.join(' '));
const PE = new Set(['Monastery', 'Observatory']), RES = CC.RES, DUR = { Corner: 1, Edge: 2, Face: 3 };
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
    const byR = {}; for (const p of g.players) for (const e of p.devLog) (byR[e[0]] = byR[e[0]] || []).push(e[5]);
    for (const p of g.players) { const L = (g.lordsLog || []).filter(l => l.owner === p.seat), bornAt = {};
      for (const l of L) if (l.born > 0) bornAt[l.born] = (bornAt[l.born] || 0) + 1;
      const rows = p.devLog.filter(e => e[0] < g.rounds).map(e => ({ e, lead: (byR[e[0]] || []).every(v => e[5] >= v), liv: tsum(e[12]), born: bornAt[e[0]] || 0 }));
      const x = Object.assign({ gi, g, won: g.winner === p.seat, pe: PE.has(p.startInst), cls: p.startClass, L, rows }, p); P[k].push(x); PG[k][gi].push(x); } }); }
const done = g => g.winner != null, winnerP = g => g.players.find(p => p.seat === g.winner);
const firstCityG = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const firstCharterG = g => { const v = g.players.map(p => p.firstCharter).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const places = g => g.players.map(p => p.vp).sort((a, b) => b - a);
const treas = p => RES.reduce((t, r) => t + p.treasury[r], 0);
const maxTreas = p => Math.max(treas(p), ...p.devLog.map(e => Math.max(tsum(e[4]), e[6] || 0)));
const chartered = p => p.firstCharter != null;
const runAfter = (p, from) => { let best = 0, r = 0; for (const e of p.devLog) { if (e[0] <= from) continue; if (!e[2] && !e[3]) { r++; best = Math.max(best, r); } else r = 0; } return best; };
// conjuration starts: Lords conjured in play (born > 0), start = born − duration (A records conjStart; agreement reported)
const conjL = p => p.L.filter(l => l.born > 0).map(l => ({ l, start: l.conjStart != null ? l.conjStart : l.born - DUR[l.cls] }));
const firstInit = p => { const e = p.devLog.find(e => e[11] > 0); return e ? e[0] : null; };
const gameEarliest = g => { const v = g.players.map(p => { const e = p.devLog.find(e => e[11] > 0); return e ? e[0] : null; }).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const postCh = p => { if (!chartered(p)) return null; const c = conjL(p).filter(x => x.start >= p.firstCharter).sort((a, b) => a.start - b.start)[0]; return c || null; };
const iInit = p => { const c = postCh(p); return c ? c.start - p.firstCharter : null; };
const iMat = p => { const c = postCh(p); return c ? c.l.born - p.firstCharter : null; };
const iAct = p => { const c = postCh(p); return c ? c.l.born + 1 - p.firstCharter : null; };
// Lord records
const objSt = l => Object.keys(l.eduAcq || {}).length;
const isFirst = l => objSt(l) && Object.entries(l.stamps).every(([i, v]) => !v || i in l.eduAcq);
const firstSt = p => p.L.filter(isFirst).length, allSt = p => tsum(p.L.map(objSt)), addSt = p => allSt(p) - firstSt(p);
const stBeforeCity = p => tsum(p.L.map(l => Object.values(l.eduAcq || {}).filter(r => p.firstCity == null || r < p.firstCity).length));
const stAfterCity = p => p.firstCity == null ? 0 : tsum(p.L.map(l => Object.values(l.eduAcq || {}).filter(r => r >= p.firstCity).length));
const abil = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? 0 : v), 0), guard = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? v : 0), 0);
const iv = (a, b) => g => { const p = winnerP(g); return p && p.cityRounds[b] != null ? p.cityRounds[b] - p.cityRounds[a] : null; };
const fcWin = g => { const v = firstCityG(g); if (v == null || !done(g)) return null; return g.players.filter(p => p.firstCity === v).some(p => p.seat === g.winner) ? 100 : 0; };
const SL = p => (p.g.settlementsLog || []).filter(s => s.owner === p.seat);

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
// per-Development rows (terminal round excluded): num(row, p) summed over rows passing filter, divided by den (default count)
const dRatio = (num, filter, den) => ({ parts: { a: (k, i) => tsum(PG[k][i].map(p => tsum(p.rows.filter(r => !filter || filter(r, p)).map(r => num(r, p))))),
  b: (k, i) => tsum(PG[k][i].map(p => tsum(p.rows.filter(r => !filter || filter(r, p)).map(r => den ? den(r, p) : 1)))) }, val: s => s.b ? s.a / s.b : null });
const winRate = filter => ({ parts: { n: (k, i) => PG[k][i].filter(filter).length, w: (k, i) => PG[k][i].filter(p => filter(p) && p.won).length }, val: s => s.n ? 100 * s.w / s.n : null });
const gapStat = (fa, fb) => ({ parts: { na: (k, i) => PG[k][i].filter(fa).length, wa: (k, i) => PG[k][i].filter(p => fa(p) && p.won).length, nb: (k, i) => PG[k][i].filter(fb).length, wb: (k, i) => PG[k][i].filter(p => fb(p) && p.won).length }, val: s => s.na && s.nb ? 100 * (s.wa / s.na - s.wb / s.nb) : null });
const wsdStat = (keyFn, keys) => { const parts = {}; keys.forEach((key, j) => { parts['n' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key).length; parts['w' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key && p.won).length; });
  return { parts, val: s => { let n = 0, a = 0, q = 0; keys.forEach((_, j) => { const nn = s['n' + j]; if (!nn) return; const r = 100 * s['w' + j] / nn; n += nn; a += nn * r; q += nn * r * r; }); const m = a / n; return Math.sqrt(Math.max(0, q / n - m * m)); } }; };
const pt = v => ({ point: v });
// every bootstrapped row is collected, Holm-adjusted together, then rendered
const BL = [];
const block = (title, rows) => BL.push({ title, rows: rows.map(([l, st, dg]) => st.point ? { l, dg, point: K.map(st.point) } : (E => ({ l, dg, E, c: diff(E) }))(evalStat(st))) });
const stg = s => r => r.e[1] === s, post = r => r.e[1] >= 2;
const unused = r => Math.max(0, r.e[10] - r.liv - r.e[11]);

// ================================================================== measurements
block('1. Conjuration and manpower (per Cestor unless stated)', [
  ['Supplemental initiations (A only)', pMean(p => S(p, 'scInitiated')), 2], ['  Charter-created slots (A only)', pMean(p => S(p, 'scCreated')), 2],
  ['  Charter Devs with a slot left unused (A only)', pMean(p => S(p, 'scUnusedAfter')), 3],
  ['Conjurations completed', pMean(p => S(p, 'conjured')), 2], ['  Corner', pMean(p => S(p, 'conjured_Corner')), 2], ['  Edge', pMean(p => S(p, 'conjured_Edge')), 2], ['  Face', pMean(p => S(p, 'conjured_Face')), 2],
  ['Pending conjurations at last Development', pMean(p => p.devLog.length ? p.devLog[p.devLog.length - 1][11] : 0), 2],
  ['Capacity per Dev (post-Charter)', dRatio(r => r.e[10], post), 2], ['Living Lords per Dev (post-Charter)', dRatio(r => r.liv, post), 2],
  ['  resting (materialized this Dev)', dRatio(r => r.born, post), 3], ['  fully active', dRatio(r => r.liv - r.born, post), 2],
  ['Pending per Dev (post-Charter)', dRatio(r => r.e[11], post), 2], ['Unused capacity per Dev (post-Charter)', dRatio(unused, post), 3],
  ['Devs with unused capacity (%, post-Charter)', dRatio(r => unused(r) > 0 ? 100 : 0, post), 1],
  ['Living Lord-Developments per Cestor', pMean(p => tsum(p.rows.map(r => r.liv))), 1], ['Fully active Lord-Developments per Cestor', pMean(p => tsum(p.rows.map(r => r.liv - r.born))), 1],
  ['Fully active Lords per Dev (all stages)', dRatio(r => r.liv - r.born), 3],
  ['First Charter → first initiation (rounds)', pMean(iInit), 2], ['First Charter → materialization', pMean(iMat), 2], ['First Charter → full activity', pMean(iAct), 2],
  ['First post-Charter initiation in Charter Dev (%)', pMean(p => iInit(p) == null ? null : iInit(p) === 0 ? 100 : 0), 1],
  ['Earliest initiation per game (round)', gMean(gameEarliest), 2], ['First initiation, conjuring Cestors (round)', pMean(firstInit), 2],
  ['Cestors that ever conjure (%)', pMean(p => firstInit(p) != null ? 100 : 0), 1], ['First materialization per Cestor (round)', pMean(p => { const b = p.L.filter(l => l.born > 0).map(l => l.born); return b.length ? Math.min(...b) : null; }), 2]]);
for (const s of [1, 2, 3, 4]) block(`1${'abcd'[s - 1]}. Manpower, stage S${s}`, [
  ['Capacity per Dev', dRatio(r => r.e[10], stg(s)), 2], ['Living Lords per Dev', dRatio(r => r.liv, stg(s)), 2], ['Fully active Lords per Dev', dRatio(r => r.liv - r.born, stg(s)), 2],
  ['Pending per Dev', dRatio(r => r.e[11], stg(s)), 2], ['Unused capacity per Dev', dRatio(unused, stg(s)), 3], ['Devs with unused capacity (%)', dRatio(r => unused(r) > 0 ? 100 : 0, stg(s)), 1],
  ['Cestor-Developments in stage', pMean(p => p.rows.filter(stg(s)).length), 2]]);
block('2. Settlement development (per Cestor)', [
  ['New villages founded (excl. starter)', pMean(p => S(p, 'villages')), 2], ['Total settlements held at any time (incl. starter)', pMean(p => SL(p).length), 2],
  ['Charters', pMean(p => SL(p).filter(s => s.charteredAt != null).length), 2], ['Cities', pMean(p => (p.cityRounds || []).length), 2],
  ['Founding → Charter (rounds, per settlement)', pRatio(p => tsum(SL(p).filter(s => s.charteredAt != null && s.founded != null).map(s => s.charteredAt - s.founded)), p => SL(p).filter(s => s.charteredAt != null && s.founded != null).length), 2],
  ['Charter → City (rounds, per settlement)', pRatio(p => tsum(SL(p).filter(s => s.cityAt != null).map(s => s.cityAt - s.charteredAt)), p => SL(p).filter(s => s.cityAt != null).length), 2],
  ['Paid foundations per Cestor', pMean(p => S(p, 'paidFound')), 1], ['Paid foundations per Dev (post-Charter)', dRatio(r => r.e[2], post), 3],
  ['Allowance saturated (8) (% post-Charter Devs)', dRatio(r => r.e[2] >= 8 ? 100 : 0, post), 2], ['No placement (% post-Charter Devs)', dRatio(r => !r.e[2] && !r.e[3] ? 100 : 0, post), 1],
  ['Nothing missing anywhere (% of all Devs)', pRatio(p => 100 * S(p, 'cIdle_nothingMissing'), p => S(p, 'devRounds')), 1],
  ['Post-Charter drought ≥5 Devs (% of chartered)', pMean(p => runAfter(p, p.firstCharter) >= 5 ? 100 : 0, chartered), 1]]);
for (const s of [1, 2, 3, 4]) block(`2${'abcd'[s - 1]}. Construction, stage S${s}`, [
  ['Paid foundations per Dev', dRatio(r => r.e[2], stg(s)), 3], ['Allowance saturated (%)', dRatio(r => r.e[2] >= 8 ? 100 : 0, stg(s)), 2],
  ['No placement (%)', dRatio(r => !r.e[2] && !r.e[3] ? 100 : 0, stg(s)), 1], ['Nothing missing (% of stage Devs)', pRatio(p => 100 * S(p, 'cIdle_nothingMissing_S' + s), p => S(p, 'cDev_S' + s)), 1],
  ['Allowance-retained tokens per Dev', dRatio(r => r.e[7] || 0, stg(s)), 3]]);
const devs = p => S(p, 'upkeepDevs'), up = p => S(p, 'upkeepPaid');
block('3. Economy (per Cestor-Development unless stated)', [
  ['Gross production per Dev', pRatio(p => S(p, 'produced'), devs), 2], ['Upkeep owed per Dev', pRatio(p => S(p, 'upkeepOwed'), devs), 2], ['Upkeep paid per Dev', pRatio(up, devs), 2],
  ['Disposable income per Dev', pRatio(p => S(p, 'produced') - up(p), devs), 2], ['Unpaid upkeep (% of owed)', pRatio(p => 100 * S(p, 'upkeepShort'), p => S(p, 'upkeepOwed')), 2],
  ['Construction expenditure per Cestor', pMean(p => S(p, 'buildSpend')), 1], ['Citadel exchanges per Cestor', pMean(p => S(p, 'exPhysical') || S(p, 'citadelExchanges')), 2],
  ['  pre-Charter', pMean(p => S(p, 'exPreCharter')), 2], ['  post-Charter', pMean(p => S(p, 'exPostCharter')), 2], ['Private trades per Cestor', pMean(p => S(p, 'trades')), 2],
  ['Final treasury', pMean(treas), 1], ['Maximum treasury', pMean(maxTreas), 1],
  ['Unspent at end (% of gross production)', pRatio(p => 100 * treas(p), p => S(p, 'produced')), 1]]);
for (const s of [1, 2, 3, 4]) block(`3${'abcd'[s - 1]}. Economy, stage S${s}`, [
  ['Gross production per Dev', pRatio(p => S(p, 'upkeepGross_S' + s), p => S(p, 'upkeepDevs_S' + s)), 2], ['Upkeep owed per Dev', pRatio(p => S(p, 'upkeepOwed_S' + s), p => S(p, 'upkeepDevs_S' + s)), 2],
  ['Upkeep paid per Dev', pRatio(p => S(p, 'upkeepPaid_S' + s), p => S(p, 'upkeepDevs_S' + s)), 2],
  ['Disposable income per Dev', pRatio(p => S(p, 'upkeepGross_S' + s) - S(p, 'upkeepPaid_S' + s), p => S(p, 'upkeepDevs_S' + s)), 2],
  ['Construction spending per Dev (paid foundations)', dRatio(r => r.e[2], stg(s)), 2], ['Treasury after construction', dRatio(r => tsum(r.e[4]), stg(s)), 1]]);
block('4. Education (per Cestor; Lord records)', [
  ['Objective Stamps completed', pMean(allSt), 2], ['  first Stamps', pMean(firstSt), 2], ['  additional Stamps', pMean(addSt), 2],
  ['  completed before own first City', pMean(stBeforeCity), 2], ['  completed after own first City', pMean(stAfterCity), 2],
  ['Practitioner + Exemplar levels', pMean(p => S(p, 'stampL2') + S(p, 'stampL3')), 2],
  ['Objectives completed (AI record)', pMean(p => S(p, 'eduObjCompleted')), 2],
  ['Educational Lord-rounds', pMean(p => S(p, 'eduLordRounds')), 2], ['Educational travel rounds', pMean(p => S(p, 'eduTravelRounds')), 2],
  ['Educational deferral rounds (manpower)', pMean(p => S(p, 'eduDeferredRounds')), 2], ['  deferred: too few Lords', pMean(p => S(p, 'eduDeferred_fewLords')), 2], ['  deferred: protected duty', pMean(p => S(p, 'eduDeferred_protected')), 2],
  ['Conjured Lords enrolled', pMean(p => S(p, 'eduEnrolledConjured')), 2],
  ['Ability activations per game', gMean(abil), 1], ['Abilities from objective Stamps per game', gMean(g => tsum(g.players.map(p => S(p, 'abilityNewStamp')))), 2], ['Guardian activations per game', gMean(guard), 2]]);
block('5. Competition', [
  ['Duration, mean rounds', gMean(g => g.rounds), 2], ['Duration, median rounds', pt(k => median(G[k].map(g => g.rounds))), 1],
  ['First Charter in game (round)', gMean(firstCharterG), 2], ['First City in game (round)', gMean(firstCityG), 2], ['Own first City (round, attainers)', pMean(p => p.firstCity), 2],
  ['Cestors reaching a City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1], ['Non-winners on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1],
  ['Runner-up VP', gMean(g => done(g) ? places(g)[1] : null), 2], ['Winner, City 5 → 10 (rounds)', gMean(iv(4, 9)), 2], ['First City founder wins (%)', gMean(fcWin), 1],
  ['Face win (%)', winRate(p => p.cls === 'Face'), 1], ['Edge win (%)', winRate(p => p.cls === 'Edge'), 1], ['Corner win (%)', winRate(p => p.cls === 'Corner'), 1],
  ['Class inequality (wSD, pp)', wsdStat(p => p.cls, ['Face', 'Edge', 'Corner']), 2], ['Magical − ordinary starting Stamp win gap (pp)', gapStat(p => p.pe, p => !p.pe), 1]]);
block('5a. Leaders vs trailing Cestors (post-Charter Developments; leader = VP ≥ all others that Development)', [
  ['Leader: living Lords per Dev', dRatio(r => r.liv, r => post(r) && r.lead), 2], ['Trailing: living Lords per Dev', dRatio(r => r.liv, r => post(r) && !r.lead), 2],
  ['Leader: pending per Dev', dRatio(r => r.e[11], r => post(r) && r.lead), 3], ['Trailing: pending per Dev', dRatio(r => r.e[11], r => post(r) && !r.lead), 3],
  ['Leader: paid foundations per Dev', dRatio(r => r.e[2], r => post(r) && r.lead), 2], ['Trailing: paid foundations per Dev', dRatio(r => r.e[2], r => post(r) && !r.lead), 2],
  ['Winners: supplemental initiations (A)', pMean(p => S(p, 'scInitiated'), p => p.won), 2], ['Non-winners: supplemental initiations (A)', pMean(p => S(p, 'scInitiated'), p => !p.won), 2],
  ['Winners: conjurations', pMean(p => S(p, 'conjured'), p => p.won), 2], ['Non-winners: conjurations', pMean(p => S(p, 'conjured'), p => !p.won), 2],
  ['Non-winners: villages', pMean(p => S(p, 'villages'), p => !p.won), 2], ['Winners: villages', pMean(p => S(p, 'villages'), p => p.won), 2]]);

// ---- Holm adjustment across all bootstrapped rows
const all = BL.flatMap(b => b.rows).filter(r => r.c && r.c.v != null && r.c.sd > 0);
const sorted = all.slice().sort((a, b) => a.c.p - b.c.p); let stop = false;
sorted.forEach((r, i) => { const thr = 0.05 / (sorted.length - i); if (!stop && r.c.p <= thr) r.c.holm = true; else { stop = true; r.c.holm = false; } });
const M = sorted.length;
const mark = c => (c.lo > 0 || c.hi < 0 ? '*' : '') + (c.holm ? '†' : '');
const rel = c => c.base ? sgn(100 * c.v / Math.abs(c.base), 1) + '%' : '—';

say('AI Playtest 015B — Conjuration Scheduling and Manpower Availability: analysis output');
say(`Games per condition: ${N} (seeds 5000–5149), paired. Bootstrap ${NB} whole-seed resamples. Single comparison A − R; Holm–Bonferroni across ${M} bootstrapped measurements ("†").`);
for (const k of K) say(`${LAB[k]}: errors ${G[k].filter(g => g.error).length}, capped ${G[k].filter(g => g.capped).length}, unfinished ${G[k].filter(g => !done(g)).length}`);
say(`Identical games (winner, rounds, VP and final treasuries): ${G.A.filter((g, i) => g.winner === G.R[i].winner && g.rounds === G.R[i].rounds && JSON.stringify(g.players.map(p => [p.vp, p.treasury])) === JSON.stringify(G.R[i].players.map(p => [p.vp, p.treasury]))).length} of ${N}; same winner seat ${G.A.filter((g, i) => g.winner === G.R[i].winner).length}.`);
say('');
for (const b of BL) { say(`-- ${b.title} --`);
  table(['Measurement', LAB.R, LAB.A, 'A − R [95% CI]', 'rel.'], b.rows.map(r => r.point ? [r.l, ...r.point.map(FM[r.dg]), '', ''] :
    [r.l, ...r.E.pt.map(FM[r.dg]), r.c.v == null ? '—' : `${sgn(r.c.v, r.dg)} [${sgn(r.c.lo, r.dg)}, ${sgn(r.c.hi, r.dg)}]${mark(r.c)}`, r.c.v == null ? '' : rel(r.c)])); }

// ---- descriptive details
say('== DESCRIPTIVE DETAILS ==');
{ const ps = P.A, t = k => tsum(ps.map(p => S(p, k)));
  say(`A supplemental step: Charter-created slots ${t('scCreated')}; initiations ${t('scInitiated')} (Corner ${t('scInitiated_Corner')}, Edge ${t('scInitiated_Edge')}, Face ${t('scInitiated_Face')}); by stage after construction S2 ${t('scInitiated_S2')}, S3 ${t('scInitiated_S3')}, S4 ${t('scInitiated_S4')}; Developments leaving a slot free ${t('scUnusedAfter')}.`);
  const L = G.A.flatMap(g => g.lordsLog.filter(l => l.born > 0)), sup = L.filter(l => l.conjSupp), agree = L.filter(l => l.conjStart === l.born - DUR[l.cls]).length;
  say(`A conjured Lords ${L.length}: from supplemental initiation ${sup.length} (${pc(sup.length, L.length)}%); start = born − duration for ${pc(agree, L.length)}% (the rest waited for a legal placement).`);
  const lat = c => L.filter(l => l.conjSupp && l.cls === c).map(l => [l.born - l.conjStart, l.born + 1 - l.conjStart]);
  say(`Supplemental initiations, initiation → materialization / → full activity (mean rounds): ${['Corner', 'Edge', 'Face'].map(c => { const v = lat(c); return `${c} ${f2(mean(v.map(x => x[0])))} / ${f2(mean(v.map(x => x[1])))} (n ${v.length})`; }).join('; ')} — required R+1/R+2, R+2/R+3, R+3/R+4.`); }
for (const k of K) { const L = G[k].flatMap(g => g.lordsLog.filter(l => l.born > 0)); say(`${LAB[k]} conjured Lords by class: ${['Corner', 'Edge', 'Face'].map(c => c + ' ' + pc(L.filter(l => l.cls === c).length, L.length) + '%').join(', ')} of ${L.length}.`); }
for (const k of K) { const ps = P[k].filter(p => iInit(p) != null), h = {}; for (const p of ps) { const v = Math.min(iInit(p), 6); h[v] = (h[v] || 0) + 1; }
  say(`${LAB[k]} first Charter → first initiation, distribution (rounds; 6 = 6+): ${Object.keys(h).sort((a, b) => a - b).map(v => v + ': ' + pc(h[v], ps.length) + '%').join(', ')} (n ${ps.length}).`); }
say('');
// Lord activity distribution (instrumented replays of seeds 5000–5019 in both conditions; descriptive)
const CAT = ['sponsorHome', 'sponsorCitadel', 'sponsorStudyTravel', 'enrolled', 'eduTravel', 'founding', 'citadel', 'combat', 'idleNoSite', 'other'];
say('Lord activity distribution, Lord-rounds by primary activity (instrumented replays, seeds 5000–5019, both conditions verified identical in play to their archives; resting Lords not planned):');
for (const k of K) { const TP = TR[k].flatMap(g => g.players);
  table([`${LAB[k]} stage`, 'Lord-rounds', ...CAT.map(c => c + ' %')], [1, 2, 3, 4].map(s => { const t = tsum(TP.map(p => S(p, 'ct_lordRounds_S' + s))); return ['S' + s, t, ...CAT.map(c => pc(tsum(TP.map(p => S(p, `ct_lord_${c}_S${s}`))), t))]; })); }
for (const k of K) { const TP = TR[k].flatMap(g => g.players.map(p => Object.assign({ g }, p))), rows = TP.flatMap(p => (p.ctDev || []).filter(e => e[0] < p.g.rounds));
  say(`${LAB[k]} trace: post-construction Developments with unused Lord capacity ${rows.filter(e => e[10] > 0).length} of ${rows.length}; reasons ${JSON.stringify(rows.filter(e => e[10] > 0).reduce((o, e) => (o[e[11]] = (o[e[11]] || 0) + 1, o), {}))}; no open construction pair ${pc(rows.filter(e => !e[5].open).length, rows.length)}%.`); }
say('');
say(`Holm: ${M} measurements; ${sorted.filter(r => r.c.holm).length} survive adjustment; ${all.filter(r => r.c.lo > 0 || r.c.hi < 0).length} nominal.`);
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
