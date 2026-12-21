#!/usr/bin/env node
/* AI Playtest 012 — Municipal Economy Confirmation: analysis → analysis-<subset>.txt.
   G = G1 control (Playtest 008 A), L = allowance 8 (Playtest 008 C), A = upkeep 2/5 unlimited, B = upkeep 2/5 + allowance 8
   (Playtest 011 seeds 5000–5149 + Playtest 012 extension 5150–5399). Usage: node analyze.js all|orig|new
   (orig = seeds 5000–5149, new = 5150–5399; subsets print the principal outcomes only).
   Paired whole-seed bootstrap (seed 20261221, 2,000 resamples); comparisons B−G, B−L, B−A, A−G; "*" = 95% interval excludes zero;
   "†" = Bonferroni-adjusted interval over the four comparisons also excludes zero. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['G', 'L', 'A', 'B'];
const LAB = k => ({ G: 'G1', L: 'L8', A: 'Up 2/5', B: '2/5+L8' })[k];
const SUB = process.argv[2] || 'all', [LO, HI] = { all: [0, 400], orig: [0, 150], new: [150, 400] }[SUB];
const G = {};
const LD = (f, n) => { const g = JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')).games; return n ? g.slice(0, n) : g; };
G.G = LD('../playtest-008/raw-A.json'); G.L = LD('../playtest-008/raw-C.json');
for (const k of ['A', 'B']) G[k] = [...LD(`../playtest-011/raw-${k}.json`), ...LD(`raw-${k}-ext.json`)];
for (const k of K) G[k] = G[k].slice(LO, HI);
const N = HI - LO; for (const k of K) G[k].forEach((g, i) => { if (g.seed !== G.G[i].seed) throw new Error('seed mismatch'); });
const out = []; const say = (...a) => out.push(a.join(' '));
const PE = new Set(['Monastery', 'Observatory']); const RES = CC.RES;
const f0 = v => v == null || Number.isNaN(v) ? '—' : String(Math.round(v));
const f1 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1);
const f2 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 100) / 100).toFixed(2);
const f3 = v => v == null || Number.isNaN(v) ? '—' : v.toFixed(3);
const FM = { 0: f0, 1: f1, 2: f2, 3: f3 };
const sgn = (v, d = 1) => v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + FM[d](Math.abs(v));
const median = a => { a = a.filter(v => v != null); if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
function table(head, rows) {
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i])).join(' | ');
  say(line(head)); say(w.map(x => '-'.repeat(x)).join('-|-')); rows.forEach(r => say(line(r))); say('');
}
const P = {}, PG = {};
for (const k of K) { P[k] = []; PG[k] = Array.from({ length: N }, () => []);
  G[k].forEach((g, gi) => { if (g.error) return; for (const p of g.players) { const x = Object.assign({ gi, g, won: g.winner === p.seat, pe: PE.has(p.startInst), cls: p.startClass, inst: p.startInst }, p); P[k].push(x); PG[k][gi].push(x); } }); }
const S = (p, k) => (p.stats && p.stats[k]) || 0;
const GS = (g, k) => (g.stats && g.stats[k]) || 0;
const sumS = (p, prefix) => RES.reduce((t, r) => t + S(p, prefix + r), 0);
const treas = p => RES.reduce((t, r) => t + p.treasury[r], 0);
const done = g => g.winner != null;
const winnerP = g => g.players.find(p => p.seat === g.winner);
const firstCityG = g => { const v = g.players.map(p => p.firstCity).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const firstCharterG = g => { const v = g.players.map(p => p.firstCharter).filter(v => v != null); return v.length ? Math.min(...v) : null; };
const advanced = p => S(p, 'stampL2') + S(p, 'stampL3') > 0;
const maxRound = p => { const c = {}; let m = 0; for (const r of p.cityRounds || []) { c[r] = (c[r] || 0) + 1; m = Math.max(m, c[r]); } return m; };
const DL = p => p.devLog || [];
const tsum = a => a.reduce((t, x) => t + x, 0);
const places = g => g.players.map(p => p.vp).sort((a, b) => b - a);
const archs = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
const maxTreas = p => Math.max(treas(p), ...DL(p).map(e => Math.max(tsum(e[4]), e[6] || 0)));
const runAfter = (p, from) => { let best = 0, r = 0; for (const e of DL(p)) { if (e[0] <= from) continue; if (!e[2] && !e[3]) { r++; best = Math.max(best, r); } else r = 0; } return best; };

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
const BONF = 0.05 / 4;
const ci = (E, [j, b]) => { const f = v => v[j] == null || v[b] == null ? null : v[j] - v[b]; const d = E.bs.map(f).filter(x => x != null && !Number.isNaN(x));
  return { v: f(E.pt), lo: qq(d, .025), hi: qq(d, .975), blo: qq(d, BONF / 2), bhi: qq(d, 1 - BONF / 2) }; };
const mark = c => (c.lo > 0 || c.hi < 0 ? '*' : '') + (c.blo > 0 || c.bhi < 0 ? '†' : '');
const ciTxt = (c, dg) => c.v == null ? '—' : `${sgn(c.v, dg)} [${sgn(c.lo, dg)}, ${sgn(c.hi, dg)}]${mark(c)}`;
const pMean = (getter, filter) => ({ parts: { n: (k, i) => PG[k][i].filter(p => (!filter || filter(p)) && getter(p) != null).length, s: (k, i) => PG[k][i].reduce((t, p) => t + ((!filter || filter(p)) && getter(p) != null ? getter(p) : 0), 0) }, val: s => s.n ? s.s / s.n : null });
const gMean = getter => ({ parts: { n: (k, i) => getter(G[k][i]) != null ? 1 : 0, s: (k, i) => getter(G[k][i]) || 0 }, val: s => s.n ? s.s / s.n : null });
const pRatio = (num, den, filter) => ({ parts: { a: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? num(p) : 0), 0), b: (k, i) => PG[k][i].reduce((t, p) => t + (!filter || filter(p) ? den(p) : 0), 0) }, val: s => s.b ? s.a / s.b : null });
const winRate = filter => ({ parts: { n: (k, i) => PG[k][i].filter(filter).length, w: (k, i) => PG[k][i].filter(p => filter(p) && p.won).length }, val: s => s.n ? 100 * s.w / s.n : null });
const gapStat = (fa, fb) => ({ parts: { na: (k, i) => PG[k][i].filter(fa).length, wa: (k, i) => PG[k][i].filter(p => fa(p) && p.won).length, nb: (k, i) => PG[k][i].filter(fb).length, wb: (k, i) => PG[k][i].filter(p => fb(p) && p.won).length }, val: s => s.na && s.nb ? 100 * (s.wa / s.na - s.wb / s.nb) : null });
const wsdStat = (keyFn, keys) => { const parts = {}; keys.forEach((key, j) => { parts['n' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key).length; parts['w' + j] = (k, i) => PG[k][i].filter(p => keyFn(p) === key && p.won).length; });
  return { parts, val: s => { let n = 0, a = 0, q = 0; keys.forEach((_, j) => { const nn = s['n' + j]; if (!nn) return; const r = 100 * s['w' + j] / nn; n += nn; a += nn * r; q += nn * r * r; }); const m = a / n; return Math.sqrt(Math.max(0, q / n - m * m)); } }; };
const pt = v => ({ point: v });   // descriptive-only row (no interval)
const CMP = [[3, 0], [3, 1], [3, 2], [2, 0]];
const HEAD = first => [first, ...K.map(LAB), 'B − G1 [95% CI]', 'B − L8 [95% CI]', 'B − A [95% CI]', 'A − G1 [95% CI]'];
const block = (title, rows) => { say(`-- ${title} --`); table(HEAD('Measurement'), rows.map(([l, st, dg]) => st.point ? [l, ...K.map(k => FM[dg](st.point(k))), '', '', '', ''] : (E => [l, ...E.pt.map(FM[dg]), ...CMP.map(j => ciTxt(ci(E, j), dg))])(evalStat(st)))); };

const devs = p => DL(p).length, up = p => S(p, 'upkeepPaid');
const iv = (a, b) => g => { const p = winnerP(g); return p && p.cityRounds[b] != null ? p.cityRounds[b] - p.cityRounds[a] : null; };
const SL = (k, i) => G[k][i].settlementsLog || [];
const slMean = (num, filt) => ({ parts: { n: (k, i) => SL(k, i).filter(filt).length, s: (k, i) => tsum(SL(k, i).filter(filt).map(num)) }, val: s => s.n ? s.s / s.n : null });
const live = s => s.removedAt == null && (s.kind === 'town' || s.kind === 'city');
const PRINCIPAL = [
  ['Unspent at game end, mean', pMean(treas), 1], ['Maximum treasury, mean of Cestors', pMean(maxTreas), 1],
  ['Unspent as % of gross production', pRatio(p => 100 * treas(p), p => S(p, 'produced')), 1],
  ['Winner, City 5 → 10 (rounds)', gMean(iv(4, 9)), 2], ['Winner, most Cities in one round', gMean(g => { const p = winnerP(g); return p ? maxRound(p) : null; }), 2],
  ['Cestors reaching a City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1], ['Non-winners on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1],
  ['Runner-up VP', gMean(g => done(g) ? places(g)[1] : null), 2],
  ['First Charter in game (round)', gMean(firstCharterG), 1], ['First City in game (round)', gMean(firstCityG), 1],
  ['Upkeep shortfall Developments (% of owing)', pRatio(p => 100 * S(p, 'upkeepShortDevs'), p => (p.upLog || []).filter(x => x[4] > 0).length), 2],
  ['Duration, mean rounds', gMean(g => g.rounds), 1],
  ['Post-Charter run ≥5 Developments without placement (% of chartered)', pMean(p => runAfter(p, p.firstCharter) >= 5 ? 100 : 0, p => p.firstCharter != null), 1]];
say(`AI Playtest 012 — Municipal Economy Confirmation: analysis output (${SUB}: seeds ${5000 + LO}–${5000 + HI - 1}, ${N} games per condition)`);
say(`Bootstrap ${NB} whole-seed resamples.`); for (const k of K) say(`${LAB(k)}: errors ${G[k].filter(g => g.error).length}, unfinished/capped ${G[k].filter(g => g.capped || !done(g)).length}`); say('');
block('Principal outcomes', PRINCIPAL);
if (SUB === 'all') {
  const pctl = (a, q) => { a = a.filter(v => v != null).sort((x, y) => x - y); return a.length ? a[Math.floor(q * (a.length - 1))] : null; };
  const pc = (k, f, q) => pctl(P[k].map(f), q);
  const stageMean = s => pRatio(p => tsum(DL(p).filter(e => e[1] === s).map(e => tsum(e[4]))), p => DL(p).filter(e => e[1] === s).length);
  block('Economy (per Cestor)', [
    ['Gross production per round', pRatio(p => S(p, 'produced'), devs), 2], ['Upkeep required per round', pRatio(p => S(p, 'upkeepOwed'), devs), 2],
    ['Upkeep paid per round', pRatio(up, devs), 2], ['Net disposable income per round', pRatio(p => S(p, 'produced') - up(p), devs), 2],
    ['Upkeep paid as % of gross', pRatio(p => 100 * up(p), p => S(p, 'produced')), 1],
    ['Lifetime gross production', pMean(p => S(p, 'produced')), 1], ['Lifetime upkeep paid', pMean(up), 1], ['Lifetime net income', pMean(p => S(p, 'produced') - up(p)), 1],
    ['Construction expenditure (tokens)', pMean(p => S(p, 'buildSpend')), 1], ['Citadel net loss (tokens)', pMean(p => sumS(p, 'citGive_') - sumS(p, 'citGet_')), 1],
    ['Mean treasury after Development (all rounds)', pRatio(p => tsum(DL(p).map(e => tsum(e[4]))), devs), 1],
    ['Maximum treasury, median', { point: k => pc(k, maxTreas, .5) }, 0], ['Maximum treasury, 90th percentile', { point: k => pc(k, maxTreas, .9) }, 0], ['Maximum treasury, largest', { point: k => Math.max(...P[k].map(maxTreas)) }, 0],
    ['Unspent at end, median', { point: k => pc(k, treas, .5) }, 0], ['Unspent at end, 90th percentile', { point: k => pc(k, treas, .9) }, 0],
    ['Avg treasury — before own first Charter', stageMean(1), 1], ['Avg treasury — Charter → first City', stageMean(2), 1],
    ['Avg treasury — Cities 1–4', stageMean(3), 1], ['Avg treasury — Cities 5–9', stageMean(4), 1]]);
  for (const k of ['A', 'B']) {
    say(`-- Upkeep by stage, ${LAB(k)} (per Cestor). Per round = per Development in the stage; cumulative = per Cestor reaching the stage --`);
    const ps = P[k], rows = [];
    for (const s of [1, 2, 3, 4]) {
      const e = ps.flatMap(p => (p.upLog || []).filter(x => x[1] === s)), who = ps.filter(p => (p.upLog || []).some(x => x[1] === s)).length, nd = e.length;
      const g = tsum(e.map(x => x[2])), o = tsum(e.map(x => x[4])), pd = tsum(e.map(x => x[5])), sh = e.filter(x => x[5] < x[4]).length;
      const bs = tsum(ps.map(p => tsum(DL(p).filter(x => x[1] === s).map(x => x[2]))));
      rows.push([['Before first Charter', 'Charter → first City', 'Cities 1–4', 'Cities 5–9'][s - 1], who, nd, f2(g / nd), f2(o / nd), f2(pd / nd), f2((g - pd) / nd), f1(100 * pd / g), f2(100 * sh / nd), f1(g / who), f1(pd / who), f1((g - pd) / who), f1(bs / who)]);
    }
    table(['Stage', 'Cestors', 'Devs', 'Gross/rd', 'Owed/rd', 'Paid/rd', 'Net/rd', 'Paid % gross', 'Short devs %', 'Cum gross', 'Cum paid', 'Cum net', 'Cum paid foundations'], rows);
    const devsT = tsum(ps.map(p => (p.upLog || []).filter(x => x[4] > 0).length)), short = tsum(ps.map(p => S(p, 'upkeepShortDevs'))), sh = tsum(ps.map(p => S(p, 'upkeepShort'))), ow = tsum(ps.map(p => S(p, 'upkeepOwed')));
    say(`Shortfalls: ${short} of ${devsT} owing Developments (${f2(100 * short / devsT)}%); Cestors ever short ${ps.filter(p => S(p, 'upkeepShortDevs')).length}/${ps.length}; unpaid ${sh} of ${ow} tokens (${f2(100 * sh / ow)}%).`);
    const tot = tsum(RES.map(r => tsum(ps.map(p => S(p, 'upkeepPaid_' + r)))));
    say('Surrendered by discipline (%): ' + RES.map(r => `${r} ${f1(100 * tsum(ps.map(p => S(p, 'upkeepPaid_' + r))) / tot)}`).join(', ')); say('');
  }
  block('Gameplay', [
    ['Duration, median rounds', pt(k => median(G[k].map(g => g.rounds))), 1],
    ['Cestors reaching a Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0), 1],
    ['Winner, City 1 → 5 (rounds)', gMean(iv(0, 4)), 2], ['Most Cities in one round, any Cestor', pt(k => Math.max(...P[k].map(maxRound))), 0],
    ['First City founder wins (%)', gMean(g => { const fc = firstCityG(g); if (fc == null || !done(g)) return null; const w = g.players.filter(p => p.firstCity === fc); return 100 * w.filter(p => p.seat === g.winner).length / w.length; }), 1],
    ['Charter → City per Town (rounds)', slMean(s => s.cityAt - s.charteredAt, s => s.cityAt != null && s.charteredAt != null), 2],
    ['Unfinished Towns at game end per game', gMean(g => (g.settlementsLog || []).filter(s => s.kind === 'town' && s.removedAt == null).length), 2],
    ['Seven-foundation Towns at game end per game', gMean(g => (g.settlementsLog || []).filter(s => s.kind === 'town' && s.removedAt == null && s.n === 7).length), 2],
    ['Seven-foundation Towns (% of unfinished Towns)', { parts: { n: (k, i) => SL(k, i).filter(s => s.kind === 'town' && s.removedAt == null).length, s: (k, i) => SL(k, i).filter(s => s.kind === 'town' && s.removedAt == null && s.n === 7).length }, val: s => s.n ? 100 * s.s / s.n : null }, 1],
    ['Seven-foundation Towns, share of end-of-game municipal production (%)', { parts: { n: (k, i) => tsum(SL(k, i).filter(live).map(s => s.n)), s: (k, i) => tsum(SL(k, i).filter(s => live(s) && s.kind === 'town' && s.n === 7).map(s => s.n)) }, val: s => s.n ? 100 * s.s / s.n : null }, 1],
    ['Cestors ending with ≥1 seven-foundation Town (%)', pMean(p => (p.g.settlementsLog || []).some(s => s.owner === p.seat && s.kind === 'town' && s.removedAt == null && s.n === 7) ? 100 : 0), 1]]);
  block('Secondary', [
    ['Face win (%)', winRate(p => p.cls === 'Face'), 1], ['Edge win (%)', winRate(p => p.cls === 'Edge'), 1], ['Corner win (%)', winRate(p => p.cls === 'Corner'), 1],
    ['Class inequality (wSD, pp)', wsdStat(p => p.cls, ['Face', 'Edge', 'Corner']), 2], ['Archetype inequality (wSD, 26, pp)', wsdStat(p => p.startArch, archs.map(a => a.id)), 2],
    ['Magical − ordinary Stamp win gap (pp)', gapStat(p => p.pe, p => !p.pe), 1],
    ['Advancing beyond Initiate (%)', pMean(p => advanced(p) ? 100 : 0), 1], ['Additional Initiate Stamps', pMean(p => S(p, 'stampL1')), 2],
    ['Private trades per game', gMean(g => GS(g, 'trades')), 2], ['Citadel exchanges per game', gMean(g => GS(g, 'exPhysical')), 2],
    ['Allowance binding: Developments with ≥8 paid foundations (% of building Developments)', pRatio(p => 100 * DL(p).filter(e => e[2] >= 8).length, p => DL(p).filter(e => e[2] > 0).length), 1],
    ['Paid foundations per building Development', pRatio(p => tsum(DL(p).map(e => e[2])), p => DL(p).filter(e => e[2] > 0).length), 2]]);
}
fs.writeFileSync(path.join(__dirname, `analysis-${SUB}.txt`), out.join('\n') + '\n');
console.log(out.join('\n'));
