#!/usr/bin/env node
/* AI Playtest 019 — The Dual Path to Victory: analysis → analysis.txt.
   R = archived Playtest 018 C (VP = Cities, threshold 10); its records come from traceR.json, the 150-game instrumented
   replay verified identical in play (traceR-verify.txt). A = educational VP (one per living Exemplar qualification),
   threshold 10; B = threshold 15; C = threshold 20. 150 games each, seeds 5000–5149, paired by seed.
   Paired whole-seed bootstrap (seed 20261221, 2,000 resamples), 95% percentile intervals. Primary contrasts A−R, B−A, C−B;
   primary family 8 outcomes × 3 contrasts = 24 tests, Holm-adjusted ("†"; p from the bootstrap normal approximation).
   Exploratory column C−R and all other rows: "*" = nominal 95%. Capped and unfinished games are kept. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['R', 'A', 'B', 'C'], LAB = { R: 'R city10', A: 'A dual10', B: 'B dual15', C: 'C dual20' };
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8'));
const G = { R: LD('traceR.json').games, A: LD('raw-A.json').games, B: LD('raw-B.json').games, C: LD('raw-C.json').games };
const N = 150; for (const k of K) G[k].forEach((g, i) => { if (g.seed !== G.R[i].seed) throw new Error('seed mismatch'); });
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
    for (const p of g.players) { const L = (g.lordsLog || []).filter(l => l.owner === p.seat), bornAt = {};
      for (const l of L) if (l.born > 0) bornAt[l.born] = (bornAt[l.born] || 0) + 1;
      const rows = p.devLog.filter(e => e[0] < g.rounds).map(e => ({ e, liv: tsum(e[12]), born: bornAt[e[0]] || 0 }));
      const x = Object.assign({ gi, g, won: g.winner === p.seat, pe: PE.has(p.startInst), cls: p.startClass, L, rows }, p); P[k].push(x); PG[k][gi].push(x); } }); }
const done = g => g.winner != null, winnerP = g => g.players.find(p => p.seat === g.winner);
const firstCityG = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const places = g => g.players.map(p => p.vp).sort((a, b) => b - a);
const treas = p => RES.reduce((t, r) => t + p.treasury[r], 0);
const chartered = p => p.firstCharter != null;
const runAfter = (p, from) => { let best = 0, r = 0; for (const e of p.devLog) { if (e[0] <= from) continue; if (!e[2] && !e[3]) { r++; best = Math.max(best, r); } else r = 0; } return best; };
const abil = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? 0 : v), 0), guard = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? v : 0), 0);
const iv = (a, b) => g => { const p = winnerP(g); return p && p.cityRounds[b] != null ? p.cityRounds[b] - p.cityRounds[a] : null; };
const fcWin = g => { const v = firstCityG(g); if (v == null || !done(g)) return null; return g.players.filter(p => p.firstCity === v).some(p => p.seat === g.winner) ? 100 : 0; };
const SL = p => (p.g.settlementsLog || []).filter(s => s.owner === p.seat);
const mast = l => Math.max(0, ...Object.values(l.stamps || {}));
// timing with right-censoring at the game's final round
const cens = (v, g) => v == null ? g.rounds : v;
const firstActive2 = p => { const b = p.L.filter(l => l.born > 0).map(l => l.born); return b.length ? Math.min(...b) + 1 : null; };   // first conjured Lord fully active (rests in its materialization round)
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
// contrast weights over K = R, A, B, C; the fifth is the interaction (exploratory, not in the Holm family)
const CMP = [[-1, 1, 0, 0], [0, -1, 1, 0], [0, 0, -1, 1], [-1, 0, 0, 1]], CL = ['A − R', 'B − A', 'C − B', 'C − R (expl.)'];
function diff(E, w) { const f = v => v.some((x, i) => w[i] && x == null) ? null : v.reduce((t, x, i) => t + (w[i] ? w[i] * x : 0), 0); const d = E.bs.map(f).filter(x => x != null && !Number.isNaN(x)); const v = f(E.pt);
  if (v == null || !d.length) return { v: null };
  const m = mean(d), sd = Math.sqrt(mean(d.map(x => (x - m) ** 2))); const z = sd > 0 ? Math.abs(v) / sd : (v === 0 ? 0 : Infinity);
  return { v, lo: qq(d, .025), hi: qq(d, .975), p: z === Infinity ? 0 : 2 * (1 - 0.5 * (1 + erf(z / Math.SQRT2))), sd }; }
const pMean = (getter, filter) => ({ parts: { n: (k, i) => PG[k][i].filter(p => (!filter || filter(p)) && getter(p) != null).length, s: (k, i) => PG[k][i].reduce((t, p) => t + ((!filter || filter(p)) && getter(p) != null ? getter(p) : 0), 0) }, val: s => s.n ? s.s / s.n : null });
const gMean = getter => ({ parts: { n: (k, i) => getter(G[k][i]) != null ? 1 : 0, s: (k, i) => getter(G[k][i]) || 0 }, val: s => s.n ? s.s / s.n : null });
const pRatio = (num, den, filter) => ({ parts: { a: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? num(p) : 0), 0), b: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? den(p) : 0), 0) }, val: s => s.b ? s.a / s.b : null });
const dRatio = (num, filter) => ({ parts: { a: (k, i) => tsum(PG[k][i].map(p => tsum(p.rows.filter(r => !filter || filter(r, p)).map(r => num(r, p))))),
  b: (k, i) => tsum(PG[k][i].map(p => p.rows.filter(r => !filter || filter(r, p)).length)) }, val: s => s.b ? s.a / s.b : null });
const winRate = filter => ({ parts: { n: (k, i) => PG[k][i].filter(filter).length, w: (k, i) => PG[k][i].filter(p => filter(p) && p.won).length }, val: s => s.n ? 100 * s.w / s.n : null });
const gapStat = (fa, fb) => ({ parts: { na: (k, i) => PG[k][i].filter(fa).length, wa: (k, i) => PG[k][i].filter(p => fa(p) && p.won).length, nb: (k, i) => PG[k][i].filter(fb).length, wb: (k, i) => PG[k][i].filter(p => fb(p) && p.won).length }, val: s => s.na && s.nb ? 100 * (s.wa / s.na - s.wb / s.nb) : null });
const wsdStat = (keyFn, keys) => { const parts = {}; keys.forEach((key, j) => { parts['n' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key).length; parts['w' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key && p.won).length; });
  return { parts, val: s => { let n = 0, a = 0, q = 0; keys.forEach((_, j) => { const nn = s['n' + j]; if (!nn) return; const r = 100 * s['w' + j] / nn; n += nn; a += nn * r; q += nn * r * r; }); const m = a / n; return Math.sqrt(Math.max(0, q / n - m * m)); } }; };
const pt = v => ({ point: v });
const BL = [];
const block = (title, rows, primary) => BL.push({ title, primary, rows: rows.map(([l, st, dg]) => st.point ? { l, dg, point: K.map(st.point) } : (E => ({ l, dg, E, c: CMP.map(j => diff(E, j)) }))(evalStat(st))) });
const T = g => g.rules ? g.rules.vpTarget : 10;
const muni = p => p.muniVP != null ? p.muniVP : (p.cityRounds || []).length, edv = p => p.eduVP || 0;
const scoreless = p => p.vp === 0;
const livingL = p => p.L.filter(l => l.alive);
const exQuals = l => Object.values(l.stamps).filter(v => v >= 3).length;
const DECK = CC.ARCHETYPES.filter(a => a.cls !== 'Crux').length - 4;
const SLg = g => g.scoreLog || [];
// first round a game (any Cestor) reaches a fraction q of its threshold (scoreLog vps after each event)
const reachQ = (g, q) => { const need = Math.ceil(q * T(g)); const e = SLg(g).find(x => Math.max(...x.vps) >= need); return e ? e.r : null; };
const leaderAt = (g, q) => { const need = Math.ceil(q * T(g)); const e = SLg(g).find(x => Math.max(...x.vps) >= need); if (!e) return null; const m = Math.max(...e.vps); return e.vps.map((v, i) => v === m ? i : -1).filter(i => i >= 0); };
const leadChanges = g => { let prev = null, n = 0; for (const e of SLg(g)) { const m = Math.max(...e.vps); const s = e.vps.filter(v => v === m).length === 1 ? e.vps.indexOf(m) : null; if (s != null && prev != null && s !== prev) n++; if (s != null) prev = s; } return n; };
const losses = g => SLg(g).filter(e => e.t === 'loss');
const lossLeaderChange = e => { const pre = e.vps.slice(); pre[e.o] -= e.d; const m0 = Math.max(...pre), m1 = Math.max(...e.vps); const L0 = pre.map((v, i) => v === m0 ? i : -1).filter(i => i >= 0), L1 = e.vps.map((v, i) => v === m1 ? i : -1).filter(i => i >= 0);
  return L0.includes(e.o) && !L1.includes(e.o); };
const recovery = (g, e) => { const pre = e.vps[e.o] - e.d; const later = SLg(g).filter(x => x.r >= e.r && SLg(g).indexOf(x) > SLg(g).indexOf(e) && x.vps[e.o] >= pre)[0]; return later ? later.r - e.r : null; };
const thirds = (p, f) => { const R = p.g.rounds, rows = p.devLog; const at = t => { let r = null; for (const e of rows) { if (e[0] > t) break; r = e; } return r ? f(r) : 0; };
  return [at(Math.floor(R / 3)), at(Math.floor(2 * R / 3)) - at(Math.floor(R / 3)), at(R) - at(Math.floor(2 * R / 3))]; };
const winnerFirst = (g, firstFn) => { if (!done(g)) return null; const v = g.players.map(firstFn).filter(x => x != null); if (!v.length) return null; const m = Math.min(...v); return g.players.filter(p => firstFn(p) === m).some(p => p.seat === g.winner) ? 100 : 0; };

block('PRIMARY OUTCOMES (predeclared; Holm across 8 outcomes × 3 principal contrasts; C − R exploratory)', [
  ['1. Game duration (mean rounds, capped included)', gMean(g => g.rounds), 2],
  ['2. Non-winners on 0 VP (%)', pMean(p => scoreless(p) ? 100 : 0, p => !p.won), 1],
  ['3. Runner-up total VP / threshold', gMean(g => done(g) ? places(g)[1] / T(g) : null), 3],
  ['4. Exemplar qualifications earned per Cestor-round', pRatio(p => S(p, 'stampL3'), p => p.g.rounds), 4],
  ['5. Cities established per Cestor-round', pRatio(p => (p.cityRounds || []).length, p => p.g.rounds), 4],
  ['6. Cestors earning an Exemplar (%)', pMean(p => p.firstL3 != null ? 100 : 0), 1],
  ['7. Attack declarations per game-round', gMean(g => tsum(g.players.map(p => S(p, 'dec_attack') + S(p, 'betrayals'))) / g.rounds), 3],
  ['8. Completion rate (% games with a winner)', gMean(g => done(g) ? 100 : 0), 1]], true);
block('Duration, completion and threshold progress', [
  ['Duration, median rounds', pt(k => median(G[k].map(g => g.rounds))), 1], ['Duration, maximum', pt(k => Math.max(...G[k].map(g => g.rounds))), 0],
  ['Capped / unfinished / error games', pt(k => G[k].filter(g => g.capped || !done(g) || g.error).length), 0],
  ['First Cestor reaches 25% of threshold (round)', gMean(g => reachQ(g, .25)), 2], ['… 50% (round)', gMean(g => reachQ(g, .5)), 2], ['… 75% (round)', gMean(g => reachQ(g, .75)), 2],
  ['… 100% (round)', gMean(g => reachQ(g, 1)), 2], ['First City in game (round)', gMean(firstCityG), 2], ['Attacks resolved per game-round', gMean(g => ((g.stats && g.stats.attacks) || 0) / g.rounds), 3],
  ['Attack declarations per game', gMean(g => tsum(g.players.map(p => S(p, 'dec_attack') + S(p, 'betrayals')))), 2]]);
block('1. Educational development (per Cestor)', [
  ['Earned Initiate', pMean(p => S(p, 'stampL1')), 2], ['Earned Practitioner', pMean(p => S(p, 'stampL2')), 2], ['Earned Exemplar (cumulative educational VP earned)', pMean(p => S(p, 'stampL3')), 2],
  ['Earned courses per round', pRatio(p => S(p, 'stamps'), p => p.g.rounds), 3],
  ['Current living educational VP at end', pMean(edv), 2], ['Cumulative educational VP lost', pMean(p => p.eduVPLost || 0), 3],
  ['Courses after the first Exemplar', pMean(p => S(p, 'stampPostL3_L1') + S(p, 'stampPostL3_L2') + S(p, 'stampPostL3_L3')), 2],
  ['  per round after the first Exemplar', pRatio(p => S(p, 'stampPostL3_L1') + S(p, 'stampPostL3_L2') + S(p, 'stampPostL3_L3'), p => p.firstL3 == null ? 0 : p.g.rounds - p.firstL3), 3],
  ['Courses in first / middle / last third of the game: first', pMean(p => thirds(p, e => e[14])[0]), 2], ['  middle third', pMean(p => thirds(p, e => e[14])[1]), 2], ['  last third', pMean(p => thirds(p, e => e[14])[2]), 2],
  ['Lords holding 1 Exemplar qualification (end, all Lords)', pMean(p => p.L.filter(l => exQuals(l) === 1).length), 2], ['Lords holding 2+ (multidiscipline Exemplars)', pMean(p => p.L.filter(l => exQuals(l) >= 2).length), 3],
  ...CLS.map(c => [`  Exemplar qualifications per ${c} Lord`, pRatio(p => tsum(p.L.filter(l => l.cls === c).map(exQuals)), p => p.L.filter(l => l.cls === c).length), 3]),
  ['Starting Lord mastery at end (level)', pMean(p => { const l = p.L.find(x => x.born === 0); return l ? mast(l) : null; }), 2],
  ['Conjured Lords reaching Exemplar (%)', pRatio(p => 100 * p.L.filter(l => l.born > 0 && mast(l) >= 3).length, p => p.L.filter(l => l.born > 0).length), 1],
  ['Enrolments', pMean(p => S(p, 'eduEnrolled_L1') + S(p, 'eduEnrolled_L2') + S(p, 'eduEnrolled_L3')), 2], ['Voluntary objectives completed', pMean(p => S(p, 'eduObjCompleted')), 2],
  ['Ability activations per game', gMean(abil), 1], ['  per game-round', gMean(g => abil(g) / g.rounds), 3], ['Ability Potential gain per Cestor', pMean(p => S(p, 'abilityGain_Potential') + S(p, 'abilityProd_Potential')), 2],
  ['Ability Essence gain per Cestor', pMean(p => S(p, 'abilityGain_Essence')), 2], ['Guardian activations per game', gMean(guard), 3]]);
const W = k => G[k].filter(done).map(winnerP);
block('2. Victory composition (winners)', [
  ['Winner municipal VP', gMean(g => done(g) ? muni(winnerP(g)) : null), 2], ['Winner living educational VP', gMean(g => done(g) ? edv(winnerP(g)) : null), 2],
  ['Winner educational share of score (%)', gMean(g => done(g) ? 100 * edv(winnerP(g)) / Math.max(1, winnerP(g).vp) : null), 1],
  ['Winner living Exemplar Lords', gMean(g => { if (!done(g)) return null; const w = winnerP(g); return g.lordsLog.filter(l => l.owner === w.seat && l.alive && exQuals(l) > 0).length; }), 2],
  ['Winner living multidiscipline Exemplars', gMean(g => { if (!done(g)) return null; const w = winnerP(g); return g.lordsLog.filter(l => l.owner === w.seat && l.alive && exQuals(l) >= 2).length; }), 3],
  ['Winner Cities', gMean(g => done(g) ? (winnerP(g).cityRounds || []).length : null), 2], ['Winner Towns (chartered, not City)', gMean(g => done(g) ? winnerP(g).towns - (winnerP(g).cityRounds || []).length : null), 2],
  ['Winner living Lords', gMean(g => done(g) ? winnerP(g).lords : null), 2],
  ['All Cestors: educational share of final score (%)', pRatio(p => 100 * edv(p), p => p.vp), 1]]);
block('3. Combat and defense (per game unless stated)', [
  ['Lord deaths', gMean(g => tsum(g.players.map(p => S(p, 'deaths')))), 3], ['  in combat', gMean(g => tsum(g.players.map(p => S(p, 'death_combat')))), 3], ['  other causes', gMean(g => tsum(g.players.map(p => S(p, 'death_other')))), 3],
  ['  Exemplar Lords killed', gMean(g => g.lordsLog.filter(l => !l.alive && l.deathEx > 0).length), 3], ...CLS.map(c => [`  ${c} Lords killed`, gMean(g => tsum(g.players.map(p => S(p, 'death_' + c)))), 3]),
  ['Attacks on an Exemplar Lord (% of attacks)', pRatio(p => 100 * S(p, 'atk_L3'), p => S(p, 'atk_L0') + S(p, 'atk_L1') + S(p, 'atk_L2') + S(p, 'atk_L3')), 1],
  ['Attacks on a Lord holding educational VP (% of attacks)', pRatio(p => 100 * S(p, 'atk_edVP'), p => S(p, 'atk_L0') + S(p, 'atk_L1') + S(p, 'atk_L2') + S(p, 'atk_L3')), 1],
  ['Declarations with an adjacent foe: attack chosen (%)', pRatio(p => 100 * S(p, 'dec_attack'), p => S(p, 'dec_withFoe')), 1],
  ['  when a scoring (educational VP) foe is adjacent (%)', pRatio(p => 100 * S(p, 'dec_attackWithEdFoe'), p => S(p, 'dec_withEdFoe')), 1],
  ['  attacks that target the scoring foe, given one adjacent (%)', pRatio(p => 100 * S(p, 'dec_attackEd'), p => S(p, 'dec_attackWithEdFoe')), 1],
  ['Own scoring Lords adjacent to an enemy at declaration (% Lord-rounds)', pRatio(p => 100 * S(p, 'expo_edAdjacent'), p => S(p, 'expo_edLordRounds')), 1],
  ['Enemy scoring Lords reachable under Law Zero (%)', pRatio(p => 100 * S(p, 'acc_edReach'), p => S(p, 'acc_edTargets')), 1], ['  within 30 MP (%)', pRatio(p => 100 * S(p, 'acc_edNear'), p => S(p, 'acc_edTargets')), 1],
  ['Educational VP lost in combat', gMean(g => tsum(g.players.map(p => S(p, 'eduVPLost_combat')))), 3], ['Educational VP lost otherwise', gMean(g => tsum(g.players.map(p => S(p, 'eduVPLost_other')))), 3],
  ['Educational VP lost per fatal loss event', pRatio(p => S(p, 'eduVPLost'), p => S(p, 'eduVPLossEvents')), 2], ['Largest single-event loss (per game)', gMean(g => Math.max(0, ...g.players.map(p => S(p, 'eduVPLossMax')))), 2],
  ['Damage prevented by defensive effects', gMean(g => tsum(g.players.map(p => S(p, 'defPrevented')))), 2], ['Defense / Diplomacy holds', gMean(g => tsum(g.players.map(p => S(p, 'defenseWins') + S(p, 'diplomacyWins')))), 2],
  ['Damage dealt per resolved attack', pRatio(p => S(p, 'damageDealt'), p => S(p, 'attacks')), 2], ['Kills per resolved attack (%)', pRatio(p => 100 * S(p, 'kills'), p => S(p, 'attacks')), 1],
  ['Attacks by the current leader (%)', pRatio(p => 100 * S(p, 'atk_byLeader'), p => S(p, 'attacks')), 1], ['Attacks on a lower-scoring Cestor (%)', pRatio(p => 100 * S(p, 'atk_onLower'), p => S(p, 'attacks')), 1],
  ['Repeat attacks on the same Cestor (%)', pRatio(p => 100 * S(p, 'atk_repeatTarget'), p => S(p, 'attacks')), 1]]);
block('4. Score losses and recovery (per game)', [
  ['Educational loss events', gMean(g => losses(g).length), 3], ['  that removed the victim from the lead', gMean(g => losses(g).filter(lossLeaderChange).length), 3],
  ['  victim later restored educational VP (%)', pRatio(p => 100 * losses(p.g).filter(e => e.o === p.seat && SLg(p.g).some(x => x.t === 'ex' && x.o === p.seat && SLg(p.g).indexOf(x) > SLg(p.g).indexOf(e))).length, p => losses(p.g).filter(e => e.o === p.seat).length), 1],
  ['  victim regained its pre-loss score (%)', pRatio(p => 100 * losses(p.g).filter(e => e.o === p.seat && recovery(p.g, e) != null).length, p => losses(p.g).filter(e => e.o === p.seat).length), 1],
  ['  rounds to regain the pre-loss score', pRatio(p => tsum(losses(p.g).filter(e => e.o === p.seat).map(e => recovery(p.g, e) || 0)), p => losses(p.g).filter(e => e.o === p.seat && recovery(p.g, e) != null).length), 2],
  ['  victim went on to win (%)', pRatio(p => 100 * losses(p.g).filter(e => e.o === p.seat && p.won).length, p => losses(p.g).filter(e => e.o === p.seat).length), 1],
  ['Sole-leader changes per game', gMean(leadChanges), 2], ['Winner not leading at 50% of threshold (%)', gMean(g => { if (!done(g)) return null; const L = leaderAt(g, .5); return L ? (L.includes(g.winner) ? 0 : 100) : null; }), 1],
  ['Winner not leading at 75% of threshold (%)', gMean(g => { if (!done(g)) return null; const L = leaderAt(g, .75); return L ? (L.includes(g.winner) ? 0 : 100) : null; }), 1],
  ['Winner suffered an educational loss (%)', gMean(g => done(g) ? (losses(g).some(e => e.o === g.winner) ? 100 : 0) : null), 1]]);
block('5. Economy and game development (per Cestor)', [
  ['New villages', pMean(p => S(p, 'villages')), 2], ['Charters', pMean(p => SL(p).filter(s => s.charteredAt != null).length), 2], ['Cities', pMean(p => (p.cityRounds || []).length), 2],
  ['Paid foundations', pMean(p => S(p, 'paidFound')), 1], ['  per round', pRatio(p => S(p, 'paidFound'), p => p.g.rounds), 3],
  ['Paid foundations: first / middle / last third: first', pMean(p => p.devLog.filter(e => e[0] <= Math.floor(p.g.rounds / 3)).reduce((t, e) => t + e[2], 0)), 2],
  ['  last third', pMean(p => p.devLog.filter(e => e[0] > Math.floor(2 * p.g.rounds / 3)).reduce((t, e) => t + e[2], 0)), 2],
  ['Post-Charter drought ≥5 Devs (% of chartered)', pMean(p => runAfter(p, p.firstCharter) >= 5 ? 100 : 0, chartered), 1],
  ['Gross production per Dev', pRatio(p => S(p, 'produced'), p => S(p, 'upkeepDevs')), 2], ['Upkeep paid per Dev', pRatio(p => S(p, 'upkeepPaid'), p => S(p, 'upkeepDevs')), 2],
  ['Disposable income per Dev', pRatio(p => S(p, 'produced') - S(p, 'upkeepPaid'), p => S(p, 'upkeepDevs')), 2], ['Final treasury', pMean(treas), 1], ['Maximum treasury', pMean(p => Math.max(0, ...p.devLog.map(e => tsum(e[4])))), 1],
  ['Citadel exchanges', pMean(p => S(p, 'citadelExchanges')), 2], ['Private trades per game', gMean(g => (g.stats && g.stats.trades) || 0), 2],
  ['Conjurations', pMean(p => S(p, 'conjured')), 2], ['Living Lords at end', pMean(p => p.lords), 2], ['Living Lords per Dev (post-Charter)', dRatio(r => r.liv, r => r.e[1] >= 2), 2],
  ['Games exhausting the Archetype pile (%)', gMean(g => tsum(g.players.map(p => (p.cityRounds || []).length)) > DECK ? 100 : 0), 1], ['City cards not drawn (pile empty) per game', gMean(g => Math.max(0, tsum(g.players.map(p => (p.cityRounds || []).length)) - DECK)), 2],
  ['Conjuration placement waits per game', gMean(g => tsum(g.players.map(p => S(p, 'conjNoSite')))), 2], ['Citadel marketplace full (Lord-rounds) per game', gMean(g => tsum(g.players.map(p => S(p, 'marketFull')))), 2]]);
block('6. Competitive balance', [
  ['Runner-up total VP', gMean(g => done(g) ? places(g)[1] : null), 2], ['Mean final VP, non-winners', pMean(p => p.vp, p => !p.won), 2], ['Last place VP', gMean(g => done(g) ? places(g)[3] : null), 2],
  ['First City founder wins (%)', gMean(fcWin), 1], ['First Exemplar achiever wins (%)', gMean(g => winnerFirst(g, p => p.firstL3)), 1],
  ['First scorer wins (%)', gMean(g => { if (!done(g)) return null; const e = SLg(g).find(x => x.d > 0); return e ? (e.o === g.winner ? 100 : 0) : null; }), 1],
  ['Winner City 5 → 10 (rounds; winners with 10 Cities)', gMean(iv(4, 9)), 2],
  ['Face win (%)', winRate(p => p.cls === 'Face'), 1], ['Edge win (%)', winRate(p => p.cls === 'Edge'), 1], ['Corner win (%)', winRate(p => p.cls === 'Corner'), 1],
  ['Class inequality (wSD, pp)', wsdStat(p => p.cls, CLS), 2], ['Magical − ordinary starting Stamp win gap (pp)', gapStat(p => p.pe, p => !p.pe), 1]]);
block('7. Engagement proxies by game third (per Cestor)', [
  ['VP gained: first third', pMean(p => thirds(p, e => e[5])[0]), 2], ['  middle third', pMean(p => thirds(p, e => e[5])[1]), 2], ['  last third', pMean(p => thirds(p, e => e[5])[2]), 2],
  ['Developments without a paid foundation: last third (%)', pMean(p => { const R = p.g.rounds, rows = p.devLog.filter(e => e[0] > Math.floor(2 * R / 3)); return rows.length ? 100 * rows.filter(e => !e[2] && !e[3]).length / rows.length : null; }), 1],
  ['Pre-Charter inactive Developments', pMean(p => S(p, 'opC_idle')), 2], ['Charter → first City: Developments neither educating nor productive', pMean(p => S(p, 'opT_idle')), 2],
  ['Rank changes per Cestor (scoring events that changed its rank)', pMean(p => { let prev = null, n = 0; for (const e of SLg(p.g)) { const r = 1 + e.vps.filter(v => v > e.vps[p.seat]).length; if (prev != null && r !== prev) n++; prev = r; } return n; }), 2]]);

// ---- Holm within the primary family (8 outcomes × 3 principal contrasts)
const prim = BL.filter(b => b.primary).flatMap(b => b.rows).flatMap(r => (r.c || []).slice(0, 3)).filter(c => c.v != null);
const ord = prim.slice().sort((a, b) => a.p - b.p); let stop = false;
ord.forEach((c, i) => { if (!stop && c.p <= 0.05 / (ord.length - i)) c.holm = true; else { stop = true; c.holm = false; } });
const mark = c => (c.lo > 0 || c.hi < 0 ? '*' : '') + (c.holm ? '†' : '');
const ciTxt = (c, dg) => c.v == null ? '—' : `${sgn(c.v, dg)} [${sgn(c.lo, dg)}, ${sgn(c.hi, dg)}]${mark(c)}`;
FM[4] = v => v == null || Number.isNaN(v) ? '—' : v.toFixed(4);
say('AI Playtest 019 — The Dual Path to Victory: analysis output');
say(`Games per condition: ${N} (seeds 5000–5149), paired. Bootstrap ${NB} whole-seed resamples. Primary family: ${ord.length} tests Holm-adjusted ("†"); ${ord.filter(c => c.holm).length} survive. C − R and other rows exploratory ("*").`);
for (const k of K) say(`${LAB[k]}: errors ${G[k].filter(g => g.error).length}, capped ${G[k].filter(g => g.capped).length}, unfinished ${G[k].filter(g => !done(g)).length}, max rounds ${Math.max(...G[k].map(g => g.rounds))}`);
say('');
for (const b of BL) { say(`-- ${b.title} --`);
  table(['Measurement', ...K.map(k => LAB[k]), ...CL], b.rows.map(r => r.point ? [r.l, ...r.point.map(FM[r.dg]), '', '', '', ''] : [r.l, ...r.E.pt.map(FM[r.dg]), ...r.c.map(c => ciTxt(c, r.dg))])); }
say('== DISTRIBUTIONS AND DETAILS ==');
const BINS = [['0%', s => s === 0], ['>0 – <25%', s => s > 0 && s < 25], ['25 – <50%', s => s >= 25 && s < 50], ['50%', s => s === 50], ['>50 – <75%', s => s > 50 && s < 75], ['75 – <100%', s => s >= 75 && s < 100], ['100%', s => s === 100]];
for (const k of K) { const w = W(k), sh = w.map(p => 100 * edv(p) / Math.max(1, p.vp));
  say(`${LAB[k]}: winner educational share — ${BINS.map(([n, f]) => n + ' ' + pc(sh.filter(f).length, sh.length) + '%').join(', ')}.`);
  const comp = {}; for (const p of w) { const c = muni(p) + '+' + edv(p); comp[c] = (comp[c] || 0) + 1; }
  say(`   winner compositions (Cities + educational VP): ${Object.entries(comp).sort((a, b) => b[1] - a[1]).map(([c, n]) => c + ' ×' + n).join(', ')}.`);
  const dur = G[k].map(g => g.rounds); say(`   duration median ${f1(median(dur))}, ${['≤25', '26–30', '31–40', '41–60', '61–100', '>100'].map((n, i) => n + ' ' + pc(dur.filter(v => [v <= 25, v > 25 && v <= 30, v > 30 && v <= 40, v > 40 && v <= 60, v > 60 && v <= 100, v > 100][i]).length, dur.length) + '%').join(', ')}.`);
  const ls = G[k].flatMap(losses); say(`   educational loss events ${ls.length} (VP ${-tsum(ls.map(e => e.d))}; by class ${CLS.map(c => c + ' ' + ls.filter(e => e.cls === c).length).join(', ')}; combat ${ls.filter(e => e.k != null).length}); removed victim from lead ${ls.filter(lossLeaderChange).length}; largest ${Math.max(0, ...ls.map(e => -e.d))}.`);
  const fin = P[k].map(p => p.vp); say(`   final VP all Cestors: mean ${f2(mean(fin))}, median ${f1(median(fin))}; non-winners 0 VP ${pc(P[k].filter(p => !p.won && p.vp === 0).length, P[k].filter(p => !p.won).length)}%.`); }
say('');
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
