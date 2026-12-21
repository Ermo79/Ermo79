#!/usr/bin/env node
/* AI Playtest 018 — Early Lord Availability and Civilization-Wide Educational Milestones: analysis → analysis.txt.
   R = archived Playtest 017 M; its records come from traceR.json, the 150-game instrumented replay verified identical in
   play (traceR-verify.txt). A = Lord capacity 2 + Charters; B = first City requires one Exemplar (milestone AI); C = A + B.
   150 games each, seeds 5000–5149, paired by seed. Paired whole-seed bootstrap (seed 20261221, 2,000 resamples), 95%
   percentile intervals. Contrasts A−R, B−R, C−A, C−B and the factorial interaction (C−B)−(A−R) = C − B − A + R.
   Primary family (predeclared): 8 outcomes × 4 principal contrasts = 32 tests, Holm-adjusted ("†"; p from the bootstrap
   normal approximation). The interaction, an exploratory C − R column and all other rows: "*" = nominal 95%.
   Capped and unfinished games are kept. Timing outcomes are per-Cestor (or per-game) with right-censoring: an unattained
   event is set to the game's final round (a restricted-mean lower bound) and attainment rates are reported alongside.
   Terminal-round Developments are excluded from per-Development denominators. Stages S1–S4 by the Cestor's own milestones. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['R', 'A', 'B', 'C'], LAB = { R: 'R cap1', A: 'A cap2', B: 'B mile', C: 'C both' };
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
const CMP = [[-1, 1, 0, 0], [-1, 0, 1, 0], [0, -1, 0, 1], [0, 0, -1, 1], [1, -1, -1, 1], [-1, 0, 0, 1]], CL = ['A − R', 'B − R', 'C − A', 'C − B', '(C−B)−(A−R)', 'C − R (expl.)'];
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
const stg = s => r => r.e[1] === s;
const earnedAdv = p => S(p, 'stampL2') + S(p, 'stampL3');

const conj1 = p => p.L.filter(l => l.born > 0).sort((a, b) => a.born - b.born)[0];
const lv = (p, f) => p.L.filter(f);
const vpJump = p => { let prev = 0, m = 0; for (const e of p.devLog) { m = Math.max(m, e[5] - prev); prev = e[5]; } return m; };
const cityDevs = p => { const c = {}; for (const r of p.cityRounds || []) c[r] = (c[r] || 0) + 1; return c; };
const multiCity = p => Object.values(cityDevs(p)).filter(v => v >= 2).length;
const maxTreas = p => Math.max(0, ...p.devLog.map(e => tsum(e[4])));
// state at a common elapsed round t (row of Development t; if the game ended earlier, its final row)
const at = (p, t) => { let r = null; for (const e of p.devLog) { if (e[0] > t) break; r = e; } return r; };
const atRow = (p, t, f) => { const r = at(p, t); return r ? f(r) : null; };
const atEvent = (p, ev, f) => ev == null ? null : atRow(p, ev, f);

block('PRIMARY OUTCOMES (predeclared; Holm across 8 outcomes × 4 principal contrasts; interaction exploratory)', [
  ['1. Second fully active Lord, per Cestor (round; censored)', pMean(p => cens(firstActive2(p), p.g)), 2],
  ['2. First Charter, per Cestor (round; censored at end)', pMean(p => cens(p.firstCharter, p.g)), 2],
  ['3. Pre-Charter inactive Developments per Cestor', pMean(p => S(p, 'opC_idle')), 2],
  ['4. First City in game (round; censored)', gMean(g => cens(firstCityG(g), g)), 2],
  ['5. Earned Practitioner + Exemplar per Cestor', pMean(earnedAdv), 2],
  ['6. Non-winners on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1],
  ['7. Game duration (mean rounds, capped included)', gMean(g => g.rounds), 2],
  ['8. Completion rate (% games with a winner)', gMean(g => done(g) ? 100 : 0), 1]], true);
block('Timing: attainment and uncensored means', [
  ['Cestors with a 2nd fully active Lord (%)', pMean(p => firstActive2(p) != null ? 100 : 0), 1], ['2nd fully active Lord among attainers (round)', pMean(firstActive2), 2],
  ['Cestors chartering (%)', pMean(p => chartered(p) ? 100 : 0), 1], ['First Charter among attainers (round)', pMean(p => p.firstCharter), 2],
  ['Games with a City (%)', gMean(g => firstCityG(g) != null ? 100 : 0), 1], ['First City among games with one (round)', gMean(firstCityG), 2],
  ['Cestors reaching a City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1], ['Own first City among attainers (round)', pMean(p => p.firstCity), 2],
  ['Cestors earning an Exemplar (%)', pMean(p => p.firstL3 != null ? 100 : 0), 1], ['First Exemplar among attainers (round)', pMean(p => p.firstL3), 2],
  ['First Exemplar (round; censored)', pMean(p => cens(p.firstL3, p.g)), 2],
  ['Duration, median rounds', pt(k => median(G[k].map(g => g.rounds))), 1], ['Capped games', pt(k => G[k].filter(g => g.capped).length), 0]]);
block('1. Opening experience before the first Charter (per Cestor; all Developments, any number of Lords)', [
  ['Second conjuration initiated (round, among Cestors)', pMean(p => { const c = conj1(p); return c ? c.conjStart : null; }), 2],
  ['  initiated in round 1 (%)', pMean(p => { const c = conj1(p); return c && c.conjStart === 1 ? 100 : 0; }), 1],
  ['Pre-Charter Developments', pMean(p => S(p, 'opC_devs')), 2], ['  with a single living Lord', pMean(p => S(p, 'opC_solo')), 2],
  ['  Lord-Developments', pMean(p => S(p, 'opC_LR')), 2], ['    resting (summoning sickness)', pMean(p => S(p, 'opC_LR_rest')), 2],
  ['    travelling to an Institution', pMean(p => S(p, 'opC_LR_eduTravel')), 2], ['    enrolled', pMean(p => S(p, 'opC_LR_enrolled')), 2],
  ['    sponsoring a Village', pMean(p => S(p, 'opC_LR_sponsor')), 2], ['    to / at the Citadel', pMean(p => S(p, 'opC_LR_citadel')), 2],
  ['    founding / other', pMean(p => S(p, 'opC_LR_founding') + S(p, 'opC_LR_other')), 2],
  ['Productive action realized (Devs)', pMean(p => S(p, 'opC_prod')), 2], ['Education progressing (Devs)', pMean(p => S(p, 'opC_edu')), 2],
  ['Concurrent education and productive action (Devs)', pMean(p => S(p, 'opC_conc')), 2],
  ['Neither (inactive Devs; primary 3)', pMean(p => S(p, 'opC_idle')), 2], ['  of which no productive action legally available', pMean(p => S(p, 'opC_noLegal')), 2],
  ['Single-Lord inactive Devs (PT017 definition)', pMean(p => S(p, 'in_idle')), 2],
  ['Lord (non-municipal) production, tokens', pMean(p => S(p, 'opC_lprod')), 2], ['Citadel exchanges', pMean(p => S(p, 'opC_ex')), 2], ['Paid foundations', pMean(p => S(p, 'opC_built')), 2],
  ['Starting Village dormant rounds (pre-Charter)', pMean(p => S(p, 'dormantRounds')), 2], ['New villages before the first Charter', pRatio(p => SL(p).filter(s => !s.starter && s.founded != null && s.founded <= cens(p.firstCharter, p.g)).length, p => 1), 2]]);
block('1b. Charter to first City (per Cestor)', [
  ['Developments', pMean(p => S(p, 'opT_devs')), 2], ['Living Lords per Development', pRatio(p => S(p, 'opT_lords'), p => S(p, 'opT_devs')), 2],
  ['Education progressing (Devs)', pMean(p => S(p, 'opT_edu')), 2], ['Concurrent education and productive action (Devs)', pMean(p => S(p, 'opT_conc')), 2],
  ['Neither (Devs)', pMean(p => S(p, 'opT_idle')), 2], ['Lord-Developments enrolled', pMean(p => S(p, 'opT_LR_enrolled')), 2], ['Lord-Developments travelling to study', pMean(p => S(p, 'opT_LR_eduTravel')), 2],
  ['Paid foundations', pMean(p => S(p, 'opT_built')), 2]]);
block('2. Educational development (per Cestor)', [
  ['Earned Initiate', pMean(p => S(p, 'stampL1')), 2], ['Earned Practitioner', pMean(p => S(p, 'stampL2')), 2], ['Earned Exemplar', pMean(p => S(p, 'stampL3')), 2],
  ['Earned courses per round', pRatio(p => S(p, 'stamps'), p => p.g.rounds), 3],
  ['Starting Lord mastery at end (level)', pMean(p => { const l = p.L.find(x => x.born === 0); return l ? mast(l) : null; }), 2],
  ['Conjured Lords reaching Practitioner+ (%)', pRatio(p => 100 * lv(p, l => l.born > 0 && mast(l) >= 2).length, p => lv(p, l => l.born > 0).length), 1],
  ['Conjured Lords reaching Exemplar (%)', pRatio(p => 100 * lv(p, l => l.born > 0 && mast(l) >= 3).length, p => lv(p, l => l.born > 0).length), 1],
  ...CLS.map(c => [`  ${c} conjured Lords Practitioner+ (%)`, pRatio(p => 100 * lv(p, l => l.born > 0 && l.cls === c && mast(l) >= 2).length, p => lv(p, l => l.born > 0 && l.cls === c).length), 1]),
  ...CLS.map(c => [`  ${c} starting Lords: Exemplar by game end (%)`, pMean(p => { const l = p.L.find(x => x.born === 0); return l ? (mast(l) >= 3 ? 100 : 0) : null; }, p => p.cls === c), 1]),
  ['Courses earned after the Cestor\'s first Exemplar', pMean(p => S(p, 'stampPostL3_L1') + S(p, 'stampPostL3_L2') + S(p, 'stampPostL3_L3')), 2],
  ['  of which Exemplar', pMean(p => S(p, 'stampPostL3_L3')), 2],
  ['  per round after the first Exemplar', pRatio(p => S(p, 'stampPostL3_L1') + S(p, 'stampPostL3_L2') + S(p, 'stampPostL3_L3'), p => p.firstL3 == null ? 0 : p.g.rounds - p.firstL3), 3],
  ['Voluntary objectives completed', pMean(p => S(p, 'eduObjCompleted')), 2], ['Voluntary educational travel rounds', pMean(p => S(p, 'eduTravelRounds')), 2],
  ['Enrolments', pMean(p => S(p, 'eduEnrolled_L1') + S(p, 'eduEnrolled_L2') + S(p, 'eduEnrolled_L3')), 2], ['Studies abandoned', pMean(p => S(p, 'eduAbandoned')), 2],
  ['Milestone objectives selected', pMean(p => S(p, 'msObjSelected')), 2], ['  candidate a conjured Lord (%)', pRatio(p => 100 * S(p, 'msSel_conj'), p => S(p, 'msObjSelected')), 1],
  ['  candidate already qualified (L1+) in the discipline (%)', pRatio(p => 100 * (S(p, 'msSel_L1') + S(p, 'msSel_L2')), p => S(p, 'msObjSelected')), 1],
  ['  selected before the first Charter (%)', pRatio(p => 100 * S(p, 'msSelPreCharter'), p => S(p, 'msObjSelected')), 1],
  ['  protected duty overridden (%)', pRatio(p => 100 * S(p, 'msSelOverride'), p => S(p, 'msObjSelected')), 1], ['  sole-Lord exception (%)', pRatio(p => 100 * S(p, 'msSelSolo'), p => S(p, 'msObjSelected')), 1],
  ['  objective Lord-rounds', pMean(p => S(p, 'msLordRounds')), 2], ['    of which travelling', pMean(p => S(p, 'msTravelRounds')), 2],
  ['  selection → milestone (rounds, completed)', pRatio(p => S(p, 'msObjRounds'), p => S(p, 'msObjCompleted')), 2], ['  candidate lost (death)', pMean(p => S(p, 'msObjLordLost')), 3],
  ['Milestone achieved before the first Charter (%)', pMean(p => S(p, 'msAchievedPreCharter') ? 100 : 0, p => p.exMilestone !== undefined), 1],
  ['Ability activations per game', gMean(abil), 1], ['Ability activations per game-round', gMean(g => abil(g) / g.rounds), 3],
  ['Abilities unaffordable per Cestor', pMean(p => S(p, 'abilityUnaffordable')), 2], ['Ability Potential gain per Cestor', pMean(p => S(p, 'abilityGain_Potential') + S(p, 'abilityProd_Potential')), 2],
  ['Ability Essence gain per Cestor', pMean(p => S(p, 'abilityGain_Essence')), 2], ['Free foundations from abilities per Cestor', pMean(p => S(p, 'freeFoundAbility')), 2],
  ['Guardian activations per game', gMean(guard), 3]]);
block('3. Municipal development (per Cestor)', [
  ['New villages', pMean(p => S(p, 'villages')), 2], ['Charters', pMean(p => SL(p).filter(s => s.charteredAt != null).length), 2], ['Cities', pMean(p => (p.cityRounds || []).length), 2],
  ['Founding → Charter (rounds, per settlement)', pRatio(p => tsum(SL(p).filter(s => s.charteredAt != null && s.founded != null).map(s => s.charteredAt - s.founded)), p => SL(p).filter(s => s.charteredAt != null && s.founded != null).length), 2],
  ['Charter → City (rounds, per settlement)', pRatio(p => tsum(SL(p).filter(s => s.cityAt != null).map(s => s.cityAt - s.charteredAt)), p => SL(p).filter(s => s.cityAt != null).length), 2],
  ['Built Town-Developments awaiting the milestone', pMean(p => S(p, 'msWaitCity')), 2],
  ['Towns delayed by the milestone (built before it)', pMean(p => SL(p).filter(s => s.cityReadyAt != null && (s.cityAt == null || s.cityAt > s.cityReadyAt)).length), 2],
  ['  delay, built → City (rounds, per delayed City)', pRatio(p => tsum(SL(p).filter(s => s.cityReadyAt != null && s.cityAt != null && s.cityAt > s.cityReadyAt).map(s => s.cityAt - s.cityReadyAt)), p => SL(p).filter(s => s.cityReadyAt != null && s.cityAt != null && s.cityAt > s.cityReadyAt).length), 2],
  ['  built Towns never recognized (censored)', pMean(p => SL(p).filter(s => s.cityReadyAt != null && s.cityAt == null).length), 3],
  ['Developments with ≥2 Cities recognized', pMean(multiCity), 3], ['Largest single-Development VP increase', pMean(vpJump), 2],
  ['Paid foundations (whole game)', pMean(p => S(p, 'paidFound')), 1], ['  per round', pRatio(p => S(p, 'paidFound'), p => p.g.rounds), 3],
  ['Post-Charter drought ≥5 Devs (% of chartered)', pMean(p => runAfter(p, p.firstCharter) >= 5 ? 100 : 0, chartered), 1]]);
block('3b. State at common elapsed rounds (per Cestor; final state if the game ended earlier)', [10, 15, 20, 25].flatMap(t => [
  [`Round ${t}: VP`, pMean(p => atRow(p, t, e => e[5])), 2], [`Round ${t}: Charters held`, pMean(p => atRow(p, t, e => e[8])), 2],
  [`Round ${t}: earned courses`, pMean(p => atRow(p, t, e => e[14])), 2], [`Round ${t}: living Lords`, pMean(p => atRow(p, t, e => tsum(e[12]))), 2]]));
block('3c. State at progression milestones (per Cestor reaching them)', [
  ['At first Charter: earned courses', pMean(p => atEvent(p, p.firstCharter, e => e[14])), 2], ['At first Charter: living Lords', pMean(p => atEvent(p, p.firstCharter, e => tsum(e[12]))), 2],
  ['At first City: earned courses', pMean(p => atEvent(p, p.firstCity, e => e[14])), 2], ['At first City: living Lords', pMean(p => atEvent(p, p.firstCity, e => tsum(e[12]))), 2],
  ['At first City: Charters held', pMean(p => atEvent(p, p.firstCity, e => e[8])), 2]]);
block('4. Economy (per Cestor)', [
  ['Gross production per Dev', pRatio(p => S(p, 'produced'), p => S(p, 'upkeepDevs')), 2], ['Upkeep paid per Dev', pRatio(p => S(p, 'upkeepPaid'), p => S(p, 'upkeepDevs')), 2],
  ['Disposable income per Dev', pRatio(p => S(p, 'produced') - S(p, 'upkeepPaid'), p => S(p, 'upkeepDevs')), 2], ['Lifetime production', pMean(p => S(p, 'produced')), 1],
  ['Final treasury', pMean(treas), 1], ['Maximum treasury', pMean(maxTreas), 1],
  ['Citadel exchanges per Cestor', pMean(p => S(p, 'citadelExchanges')), 2], ['  per round', pRatio(p => S(p, 'citadelExchanges'), p => p.g.rounds), 3], ['Private trades per game', gMean(g => (g.stats && g.stats.trades) || 0), 2],
  ['Conjurations per Cestor', pMean(p => S(p, 'conjured')), 2], ...CLS.map(c => [`  ${c} share of conjurations (%)`, pRatio(p => 100 * S(p, 'conjured_' + c), p => S(p, 'conjured')), 1]),
  ['Living Lords per Dev (post-Charter)', dRatio(r => r.liv, r => r.e[1] >= 2), 2]]);
block('5. Competition', [
  ['Runner-up VP', gMean(g => done(g) ? places(g)[1] : null), 2], ['First City founder wins (%)', gMean(fcWin), 1], ['Winner, City 5 → 10 (rounds)', gMean(iv(4, 9)), 2],
  ['Face win (%)', winRate(p => p.cls === 'Face'), 1], ['Edge win (%)', winRate(p => p.cls === 'Edge'), 1], ['Corner win (%)', winRate(p => p.cls === 'Corner'), 1],
  ['Class inequality (wSD, pp)', wsdStat(p => p.cls, CLS), 2], ['Magical − ordinary starting Stamp win gap (pp)', gapStat(p => p.pe, p => !p.pe), 1]]);

// ---- Holm within the primary family (8 outcomes × 4 principal contrasts; the interaction is excluded)
const prim = BL.filter(b => b.primary).flatMap(b => b.rows).flatMap(r => (r.c || []).slice(0, 4)).filter(c => c.v != null);
const ord = prim.slice().sort((a, b) => a.p - b.p); let stop = false;
ord.forEach((c, i) => { if (!stop && c.p <= 0.05 / (ord.length - i)) c.holm = true; else { stop = true; c.holm = false; } });
const mark = c => (c.lo > 0 || c.hi < 0 ? '*' : '') + (c.holm ? '†' : '');
const ciTxt = (c, dg) => c.v == null ? '—' : `${sgn(c.v, dg)} [${sgn(c.lo, dg)}, ${sgn(c.hi, dg)}]${mark(c)}`;

say('AI Playtest 018 — Early Lord Availability and Civilization-Wide Educational Milestones: analysis output');
say(`Games per condition: ${N} (seeds 5000–5149), paired. Bootstrap ${NB} whole-seed resamples. Primary family: ${ord.length} tests Holm-adjusted ("†"); ${ord.filter(c => c.holm).length} survive. Interaction and other rows exploratory ("*").`);
for (const k of K) say(`${LAB[k]}: errors ${G[k].filter(g => g.error).length}, capped ${G[k].filter(g => g.capped).length}, unfinished ${G[k].filter(g => !done(g)).length}, max rounds ${Math.max(...G[k].map(g => g.rounds))}`);
say('');
for (const b of BL) { say(`-- ${b.title} --`);
  table(['Measurement', ...K.map(k => LAB[k]), ...CL], b.rows.map(r => r.point ? [r.l, ...r.point.map(FM[r.dg]), '', '', '', '', '', ''] : [r.l, ...r.E.pt.map(FM[r.dg]), ...r.c.map(c => ciTxt(c, r.dg))])); }

say('== DISTRIBUTIONS AND DETAILS ==');
const dist = (vals, cuts) => cuts.map((c, i) => { const lo = i ? cuts[i - 1] : -Infinity; return `${i ? (cuts[i - 1] + 1) + '–' + c : '≤' + c}: ${pc(vals.filter(v => v > lo && v <= c).length, vals.length)}%`; }).join(', ') + `, >${cuts[cuts.length - 1]}: ${pc(vals.filter(v => v > cuts[cuts.length - 1]).length, vals.length)}%`;
for (const k of K) { const ps = P[k], fc = ps.map(p => p.firstCharter).filter(v => v != null);
  say(`${LAB[k]}: first Charter per Cestor — attained ${pc(fc.length, ps.length)}% (censored ${ps.length - fc.length}); median ${f1(median(fc))}, mean ${f2(mean(fc))}; ${dist(fc, [5, 10, 15, 20, 30])}.`);
  const a2 = ps.map(firstActive2).filter(v => v != null); say(`   second fully active Lord — attained ${pc(a2.length, ps.length)}% (censored ${ps.length - a2.length}); median ${f1(median(a2))}, mean ${f2(mean(a2))}; ${dist(a2, [3, 4, 5, 10, 15])}.`);
  const fcg = G[k].map(firstCityG).filter(v => v != null); say(`   first City per game — attained ${pc(fcg.length, N)}%; median ${f1(median(fcg))}, mean ${f2(mean(fcg))}. Duration median ${f1(median(G[k].map(g => g.rounds)))}, mean ${f2(mean(G[k].map(g => g.rounds)))}, ${dist(G[k].map(g => g.rounds), [20, 25, 30, 40, 60])}.`);
  const idle = ps.map(p => S(p, 'opC_idle')); say(`   pre-Charter inactive Developments per Cestor — median ${f1(median(idle))}, ${dist(idle, [0, 2, 5, 10, 15])}.`);
  const l3 = ps.map(p => p.firstL3).filter(v => v != null); say(`   first Exemplar — attained ${pc(l3.length, ps.length)}%; median ${f1(median(l3))}; before first Charter ${pc(ps.filter(p => p.firstL3 != null && (p.firstCharter == null || p.firstL3 <= p.firstCharter)).length, ps.length)}% of Cestors.`);
  const cd = ps.flatMap(p => Object.values(cityDevs(p))); say(`   Cities per recognizing Development: 1 ${pc(cd.filter(v => v === 1).length, cd.length)}%, 2 ${pc(cd.filter(v => v === 2).length, cd.length)}%, 3+ ${pc(cd.filter(v => v >= 3).length, cd.length)}%; max VP jump ${Math.max(...ps.map(vpJump))}.`);
  const cs = ps.map(conj1).filter(Boolean); say(`   second Lord: initiated median round ${f1(median(cs.map(c => c.conjStart)))}; class ${CLS.map(c => c + ' ' + pc(cs.filter(x => x.cls === c).length, cs.length) + '%').join(', ')}; placement waits ${tsum(ps.map(p => S(p, 'conjNoSite')))}.`); }
for (const k of ['B', 'C']) { const ps = P[k];
  const ms = ps.map(p => p.exMilestone).filter(v => v != null); say(`${LAB[k]}: milestone attained ${pc(ms.length, ps.length)}% of Cestors, median round ${f1(median(ms))}; winners all with milestone: ${G[k].filter(done).every(g => winnerP(g).exMilestone != null)}.`);
  const sel = ps.reduce((t, p) => t + S(p, 'msObjSelected'), 0); say(`   milestone candidates ${sel}: start ${pc(tsum(ps.map(p => S(p, 'msSel_start'))), sel)}%, conjured ${pc(tsum(ps.map(p => S(p, 'msSel_conj'))), sel)}%; ${CLS.map(c => c + ' ' + pc(tsum(ps.map(p => S(p, 'msSel_' + c))), sel) + '%').join(', ')}; level L0/L1/L2 ${[0, 1, 2].map(v => pc(tsum(ps.map(p => S(p, 'msSel_L' + v))), sel) + '%').join(' / ')}; magical ${pc(tsum(ps.map(p => S(p, 'msSelMagic'))), sel)}%; overrides ${['sponsor', 'exchanger', 'claim'].map(d => d + ' ' + tsum(ps.map(p => S(p, 'msSelOverride_' + d)))).join(', ')}; sole-Lord ${tsum(ps.map(p => S(p, 'msSelSolo')))}; unreachable rounds ${tsum(ps.map(p => S(p, 'msUnreachable')))}; candidate deaths ${tsum(ps.map(p => S(p, 'msObjLordLost')))}.`);
  const ss = ps.flatMap(p => SL(p)).filter(s => s.cityReadyAt != null && s.cityAt != null), w = ss.map(s => s.cityAt - s.cityReadyAt); say(`   built → City waits: n ${w.length}, zero ${pc(w.filter(v => !v).length, w.length)}%, median of delayed ${f1(median(w.filter(v => v > 0)))}, max ${Math.max(0, ...w)}.`); }
say('');
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
