#!/usr/bin/env node
/* AI Playtest 013 — Institutional Education and Diversification: analysis → analysis.txt.
   C = approved baseline with the original AI (Playtest 011 condition B, archived, seeds 5000–5149); S = specialization strategy;
   D = diversification strategy (raw-S / raw-D, with diagnostic trace). Lord-level control values come from the 20-game
   instrumented diagnostic re-run (raw-C, seeds 5000–5019, verified identical in play to the archive).
   Paired whole-seed bootstrap (seed 20261221, 2,000 resamples); comparisons S−C, D−C, D−S; "*" = 95% interval excludes zero;
   "†" = Bonferroni-adjusted interval over the three comparisons also excludes zero. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['C', 'S', 'D'];
const LAB = k => ({ C: 'Control', S: 'Specialize', D: 'Diversify' })[k];
const G = {};
const LD = (f, n) => { const g = JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')).games; return n ? g.slice(0, n) : g; };
G.C = LD('../playtest-011/raw-B.json'); G.S = LD('raw-S.json'); G.D = LD('raw-D.json'); const DIAG = LD('raw-C.json');
const N = 150; for (const k of K) G[k].forEach((g, i) => { if (g.seed !== G.C[i].seed) throw new Error('seed mismatch'); });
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
const BONF = 0.05 / 3;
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
const CMP = [[1, 0], [2, 0], [2, 1]];
const HEAD = first => [first, ...K.map(LAB), 'S − C [95% CI]', 'D − C [95% CI]', 'D − S [95% CI]'];
const block = (title, rows) => { say(`-- ${title} --`); table(HEAD('Measurement'), rows.map(([l, st, dg]) => st.point ? [l, ...K.map(k => FM[dg](st.point(k))), '', '', ''] : (E => [l, ...E.pt.map(FM[dg]), ...CMP.map(j => ciTxt(ci(E, j), dg))])(evalStat(st)))); };

say('AI Playtest 013 — Institutional Education and Diversification: analysis output'); say(`Games per condition: ${N} (seeds 5000–5149); bootstrap ${NB} whole-seed resamples.`);
for (const k of K) say(`${LAB(k)}: errors ${G[k].filter(g => g.error).length}, unfinished/capped ${G[k].filter(g => g.capped || !done(g)).length}`); say('');
const mean = a => { a = a.filter(v => v != null && !Number.isNaN(v)); return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; };
const devs = p => DL(p).length, up = p => S(p, 'upkeepPaid'), INS = CC.INSTS.map(i => i.name);
const lv = st => Object.values(st).reduce((t, v) => t + v, 0), nd = st => Object.values(st).filter(v => v > 0).length;
const earned = l => lv(l.stamps) - (l.born === 0 ? 1 : 0);   // starting Lords begin with one Initiate Stamp; conjured Lords with none
const LORDHEAD = ['Lords by class', 'Lords', 'Educated %', 'Disciplines/Lord', 'Conjured Lords with any Stamp %', 'Holding ≥ Practitioner %', 'Holding Exemplar %', 'Holding >1 discipline %'];
const lordRow = (L, c) => { const r = L.filter(l => c === 'All' || l.cls === c), cj = r.filter(l => l.born > 0); return [c, r.length, f1(100 * r.filter(l => earned(l) > 0).length / r.length), f2(mean(r.map(l => nd(l.stamps)))),
  f1(100 * cj.filter(l => nd(l.stamps) > 0).length / Math.max(1, cj.length)), f1(100 * r.filter(l => Object.values(l.stamps).some(v => v >= 2)).length / r.length), f1(100 * r.filter(l => Object.values(l.stamps).some(v => v >= 3)).length / r.length), f1(100 * r.filter(l => nd(l.stamps) > 1).length / r.length)]; };
const sumKey = (p, re) => Object.entries(p.stats || {}).reduce((t, [k, v]) => t + (re.test(k) ? v : 0), 0);
// ---------------------------------------------------------------- diagnostic (control, 20 instrumented games)
say('== DIAGNOSTIC: original AI under the approved baseline ==');
{ const ps = DIAG.flatMap(g => g.players), C = G.C.flatMap(g => g.players);
  const tot = (arr, k) => tsum(arr.map(p => S(p, k)));
  say(`Archived control, 150 games / 600 Cestors: Stamp completions ${tot(C, 'stamps')} (Initiate ${tot(C, 'stampL1')}, Practitioner ${tot(C, 'stampL2')}, Exemplar ${tot(C, 'stampL3')}); ` +
    `before the first Charter ${tot(C, 'eduPreCharter') + C.filter(p => 0).length} of the advanced levels; after the first Charter: L1 ${tot(C, 'stampPostCharter_L1')}, L2 ${tot(C, 'stampPostCharter_L2')}, L3 ${tot(C, 'stampPostCharter_L3')}.`);
  say(`Enrollments ${tot(C, 'eduEnrolled_L1') + tot(C, 'eduEnrolled_L2') + tot(C, 'eduEnrolled_L3')}; abandoned ${tot(C, 'eduAbandoned')}. Cestors with any education: ${f1(100 * C.filter(p => S(p, 'stamps') > 0).length / C.length)}%.`);
  say(`Diagnostic sample, 20 games: abandonment reasons ${JSON.stringify(Object.fromEntries(Object.entries(ps.reduce((o, p) => { for (const [k, v] of Object.entries(p.stats)) if (/^eduAbandon_/.test(k)) o[k] = (o[k] || 0) + v; return o; }, {}))))}; completions by stage ${JSON.stringify(ps.reduce((o, p) => { for (const [k, v] of Object.entries(p.stats)) if (/^eduDone_/.test(k)) o[k] = (o[k] || 0) + v; return o; }, {}))}.`);
  const snap = ps.flatMap(p => (p.eduSnap || []).map(r => Object.assign({ pl: p }, r)));
  say(`Opportunity snapshot at each Cestor's first post-Charter movement (${snap.length} Lords of ${ps.filter(p => p.eduSnap).length} chartered Cestors):`);
  const rows = ['Face', 'Edge', 'Corner', 'All'].map(c => { const r = snap.filter(x => c === 'All' || x.cls === c);
    const m = mode => [f1(100 * r.filter(x => x[mode].n > 0).length / r.length), f1(100 * r.filter(x => x[mode].dmin != null).length / r.length), f1(mean(r.filter(x => x[mode].dmin != null).map(x => x[mode].dmin)))];
    return [c, r.length, f1(100 * r.filter(x => x.sponsor).length / r.length), f1(100 * r.filter(x => x.study).length / r.length), ...m('specialize'), ...m('diversify')]; });
  table(['Class', 'Lords', 'Sponsoring %', 'Enrolled %', 'Spec option %', 'Spec reachable free slot %', 'Spec MP to slot', 'Div option %', 'Div reachable free slot %', 'Div MP to slot'], rows);
  const L = DIAG.flatMap(g => g.lordsLog || []);
  say(`Lords (20 games): ${L.length} (${L.filter(l => l.born === 0).length} starting, ${L.filter(l => l.born > 0).length} conjured); conjured Lords holding any Stamp: ${L.filter(l => l.born > 0 && nd(l.stamps) > 0).length}; Lords with any educated level: ${f1(100 * L.filter(l => earned(l) > 0).length / L.length)}%; with more than one discipline: ${f1(100 * L.filter(l => nd(l.stamps) > 1).length / L.length)}%.`); say(''); }
// ---------------------------------------------------------------- education
say('== EDUCATION ==');
block('Education (per Cestor)', [
  ['Cestors receiving any education (%)', pMean(p => S(p, 'stamps') > 0 ? 100 : 0), 1],
  ['Cestors educated after their first Charter (%)', pMean(p => S(p, 'stampPostCharter_L1') + S(p, 'stampPostCharter_L2') + S(p, 'stampPostCharter_L3') > 0 ? 100 : 0), 1],
  ['Stamp levels earned', pMean(p => S(p, 'stamps')), 2], ['Additional Initiate Stamps', pMean(p => S(p, 'stampL1')), 2],
  ['Practitioner levels', pMean(p => S(p, 'stampL2')), 2], ['Exemplar levels', pMean(p => S(p, 'stampL3')), 2],
  ['Levels earned before first Charter', pMean(p => S(p, 'stamps') - S(p, 'stampPostCharter_L1') - S(p, 'stampPostCharter_L2') - S(p, 'stampPostCharter_L3')), 2],
  ['Levels earned after first Charter', pMean(p => S(p, 'stampPostCharter_L1') + S(p, 'stampPostCharter_L2') + S(p, 'stampPostCharter_L3')), 2],
  ['Enrollments', pMean(p => S(p, 'eduEnrolled_L1') + S(p, 'eduEnrolled_L2') + S(p, 'eduEnrolled_L3')), 2], ['Abandoned studies', pMean(p => S(p, 'eduAbandoned')), 3],
  ['Production from Practitioner/Exemplar Stamps (tokens)', pMean(p => sumKey(p, /^base_L[23]_/)), 2],
  ['Village and Lord production per round', pRatio(p => S(p, 'produced') - sumS(p, 'muni_'), devs), 3]]);
for (const k of ['S', 'D']) {
  const ps = P[k], t = key => tsum(ps.map(p => S(p, key)));
  const ends = {}; for (const p of ps) for (const [kk, v] of Object.entries(p.stats)) if (/^eduObjEnd_|^eduNoObj_/.test(kk)) ends[kk] = (ends[kk] || 0) + v;
  const open = ps.filter(p => p.eduObj).length, openEnr = ps.filter(p => p.eduObj && p.eduObj.enrolled != null).length;
  say(`-- Funnel, ${LAB(k)} (150 games, 600 Cestors) --`);
  say(`Objectives selected ${t('eduObjSelected')} (Charter→City ${t('eduObjSelected_S2')}, Cities 1–4 ${t('eduObjSelected_S3')}, 5–9 ${t('eduObjSelected_S4')}; L1 ${t('eduObjSelected_L1')}, L2 ${t('eduObjSelected_L2')}, L3 ${t('eduObjSelected_L3')}) → enrolled ${t('eduObjEnrolled')} → completed ${t('eduObjCompleted')} (${f1(100 * t('eduObjCompleted') / t('eduObjSelected'))}%); open at game end ${open} (${openEnr} enrolled, ${open - openEnr} travelling).`);
  say(`Ended: ${JSON.stringify(ends)}. Sponsor Lords reassigned: ${t('eduReassignSponsor')}.`);
  say(`Mean travel rounds to enrollment ${f2(t('eduTravelRounds') / t('eduObjEnrolled'))}; mean MP to slot at selection ${f1(t('eduObjSelMP') / t('eduObjSelected'))}; mean rounds enrolled to completion ${f2(t('eduEnrolledRounds') / t('eduObjCompleted'))}.`);
  say(`Completions by stage: Charter→City ${t('eduObjCompleted_S2')}, Cities 1–4 ${t('eduObjCompleted_S3')}, Cities 5–9 ${t('eduObjCompleted_S4')}. By institution: ${INS.map(i => `${i} ${t('eduObjCompleted_' + i)}`).join(', ')}.`);
  const L = G[k].flatMap(g => g.lordsLog || []);
  table(LORDHEAD, ['Face', 'Edge', 'Corner', 'All'].map(c => lordRow(L, c)));
  say(`Educational Lord-rounds ${t('eduLordRounds')}; of which the Cestor's only Lord ${t('eduOnlyLordRounds')} (${f1(100 * t('eduOnlyLordRounds') / t('eduLordRounds'))}%); rounds the educational Lord displaced the only available Citadel exchanger ${t('eduDisplacedCitadel')} (${f2(t('eduDisplacedCitadel') / ps.filter(p => p.firstCharter != null).length)} per chartered Cestor).`);
  say('');
}
{ const L = DIAG.flatMap(g => g.lordsLog || []); say('-- Lords by class, control (20 diagnostic games) --'); table(LORDHEAD, ['Face', 'Edge', 'Corner', 'All'].map(c => lordRow(L, c))); }
say('-- Institution utilization: levels earned per institution (all Cestors, 150 games) --');
table(['Institution', ...K.map(LAB)], INS.map(i => [i, ...K.map(k => tsum(P[k].map(p => S(p, 'stampL1_' + i) + S(p, 'stampL2_' + i) + S(p, 'stampL3_' + i))))]));
// ---------------------------------------------------------------- gameplay
const iv = (a, b) => g => { const p = winnerP(g); return p && p.cityRounds[b] != null ? p.cityRounds[b] - p.cityRounds[a] : null; };
const abil = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? 0 : v), 0), guard = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? v : 0), 0);
block('Gameplay and economy', [
  ['Duration, mean rounds', gMean(g => g.rounds), 1], ['Duration, median rounds', pt(k => median(G[k].map(g => g.rounds))), 1],
  ['First Charter in game (round)', gMean(firstCharterG), 1], ['First City in game (round)', gMean(firstCityG), 1],
  ['Cestors reaching a Charter (%)', pMean(p => p.firstCharter != null ? 100 : 0), 1], ['Cestors reaching a City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1],
  ['Winner, City 5 → 10 (rounds)', gMean(iv(4, 9)), 2],
  ['Non-winners on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1], ['Runner-up VP', gMean(g => done(g) ? places(g)[1] : null), 2],
  ['Face win (%)', winRate(p => p.cls === 'Face'), 1], ['Edge win (%)', winRate(p => p.cls === 'Edge'), 1], ['Corner win (%)', winRate(p => p.cls === 'Corner'), 1],
  ['Class inequality (wSD, pp)', wsdStat(p => p.cls, ['Face', 'Edge', 'Corner']), 2], ['Archetype inequality (wSD, 26, pp)', wsdStat(p => p.startArch, archs.map(a => a.id)), 2],
  ['Municipal production per round', pRatio(p => sumS(p, 'muni_'), devs), 2], ['Upkeep paid per round', pRatio(up, devs), 2],
  ['Unspent at game end, mean', pMean(treas), 1], ['Maximum treasury, mean of Cestors', pMean(maxTreas), 1],
  ['Construction expenditure (tokens)', pMean(p => S(p, 'buildSpend')), 1],
  ['Ability activations per game', gMean(abil), 1], ['Guardian activations per game', gMean(guard), 2],
  ['Private trades per game', gMean(g => GS(g, 'trades')), 2], ['Citadel exchanges per game', gMean(g => GS(g, 'exPhysical')), 2],
  ['Conjurations per Cestor', pMean(p => S(p, 'conjured')), 2], ['Living Lords at game end per Cestor', pMean(p => p.lords), 2],
  ['Villages founded per Cestor', pMean(p => S(p, 'villages')), 2],
  ['Post-Charter run ≥5 Developments without placement (% of chartered)', pMean(p => runAfter(p, p.firstCharter) >= 5 ? 100 : 0, p => p.firstCharter != null), 1]]);
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
