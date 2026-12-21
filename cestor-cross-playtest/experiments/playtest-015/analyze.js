#!/usr/bin/env node
/* AI Playtest 015 — Educational Rewards: Municipal Service: analysis → analysis.txt.
   R = archived Playtest 014 condition B (protected educational diversification; verified reproducible with service
   disabled); M = Municipal Service AI, no reward; A = production reward; B = upkeep reward. 150 games each, seeds 5000–5149.
   Paired whole-seed bootstrap (seed 20261221, 2,000 resamples), 95% intervals; comparisons M−R, A−M, B−M, A−R, B−R, A−B;
   "*" = nominal 95% interval excludes zero; "†" = Bonferroni-adjusted interval over the six comparisons also excludes zero.
   Educational Stamp counts use the Lord records (lordsLog eduAcq), which the engine sets at completion (see audit-pt014.txt). */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const K = ['R', 'M', 'A', 'B'];
const LAB = k => ({ R: 'R (PT014 B)', M: 'M service', A: 'A +1 token', B: 'B −1 upkeep' })[k];
const G = {};
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')).games;
G.R = LD('../playtest-014/raw-B.json'); G.M = LD('raw-M.json'); G.A = LD('raw-A.json'); G.B = LD('raw-B.json');
const N = 150; for (const k of K) G[k].forEach((g, i) => { if (g.seed !== G.R[i].seed) throw new Error('seed mismatch'); });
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
const BONF = 0.05 / 6;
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
const CMP = [[1, 0], [2, 1], [3, 1], [2, 0], [3, 0], [2, 3]];
const HEAD = first => [first, ...K.map(LAB), 'M − R', 'A − M', 'B − M', 'A − R', 'B − R', 'A − B'];
const block = (title, rows) => { say(`-- ${title} --`); table(HEAD('Measurement'), rows.map(([l, st, dg]) => st.point ? [l, ...K.map(k => FM[dg](st.point(k))), '', '', '', '', '', ''] : (E => [l, ...E.pt.map(FM[dg]), ...CMP.map(j => ciTxt(ci(E, j), dg))])(evalStat(st)))); };



say('AI Playtest 015 — Educational Rewards: Municipal Service: analysis output'); say(`Games per condition: ${N} (seeds 5000–5149); bootstrap ${NB} whole-seed resamples; Bonferroni over 6 comparisons.`);
for (const k of K) say(`${LAB(k)}: errors ${G[k].filter(g => g.error).length}, capped ${G[k].filter(g => g.capped).length}, unfinished ${G[k].filter(g => !done(g)).length}`); say('');
const mean = a => { a = a.filter(v => v != null && !Number.isNaN(v)); return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; };
const devs = p => DL(p).length, up = p => S(p, 'upkeepPaid'), INS = CC.INSTS.map(i => i.name);
const nd = st => Object.values(st).filter(v => v > 0).length;
const chartered = p => p.firstCharter != null;
const firstConj = p => { const e = DL(p).find(e => e[11] > 0); return e ? e[0] : null; };
const abil = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? 0 : v), 0), guard = g => Object.entries(g.abilityUse || {}).reduce((t, [k, v]) => t + (k.startsWith('Guardian') ? v : 0), 0);
const iv = (a, b) => g => { const p = winnerP(g); return p && p.cityRounds[b] != null ? p.cityRounds[b] - p.cityRounds[a] : null; };
const fcWin = g => { const v = firstCityG(g); if (v == null || !done(g)) return null; return g.players.filter(p => p.firstCity === v).some(p => p.seat === g.winner) ? 100 : 0; };
// Lord records per Cestor (objective Stamps identified by eduAcq, set by the engine at completion)
const LP = p => (p.g.lordsLog || []).filter(l => l.owner === p.seat);
const objSt = l => Object.keys(l.eduAcq || {}).length;
const firstSt = p => LP(p).filter(l => objSt(l) && Object.entries(l.stamps).every(([i, v]) => !v || i in l.eduAcq)).length;
const addSt = p => LP(p).reduce((t, l) => t + objSt(l), 0) - firstSt(p);
const post = p => S(p, 'stampPostCharter_L1') + S(p, 'stampPostCharter_L2') + S(p, 'stampPostCharter_L3');
const cities = p => (p.cityRounds || []).length;
const SV = ['M', 'A', 'B'];
say('== EDUCATION ==');
block('Education (per Cestor)', [
  ['Levels earned after first Charter', pMean(post), 2], ['Objective Stamps completed', pMean(p => LP(p).reduce((t, l) => t + objSt(l), 0)), 2],
  ['  first Stamps (previously unstamped Lords)', pMean(firstSt), 2], ['  additional Stamps', pMean(addSt), 2],
  ['Practitioner + Exemplar levels', pMean(p => S(p, 'stampL2') + S(p, 'stampL3')), 2],
  ['Objectives unfinished at end (travelling)', pMean(p => S(p, 'eduObjSelected') - S(p, 'eduObjEnrolled')), 2],
  ['Educational Lord-rounds (per chartered Cestor)', pMean(p => S(p, 'eduLordRounds'), chartered), 2],
  ['Lords with >1 discipline (%)', pRatio(p => LP(p).filter(l => nd(l.stamps) > 1).length * 100, p => LP(p).length), 1],
  ['Face Lords educated (%)', pRatio(p => LP(p).filter(l => l.cls === 'Face' && objSt(l)).length * 100, p => LP(p).filter(l => l.cls === 'Face').length), 1],
  ['Edge Lords educated (%)', pRatio(p => LP(p).filter(l => l.cls === 'Edge' && objSt(l)).length * 100, p => LP(p).filter(l => l.cls === 'Edge').length), 1],
  ['Corner Lords educated (%)', pRatio(p => LP(p).filter(l => l.cls === 'Corner' && objSt(l)).length * 100, p => LP(p).filter(l => l.cls === 'Corner').length), 1],
  ['Ability activations per game', gMean(abil), 1], ['Abilities from objective Stamps per game', gMean(g => tsum(g.players.map(p => S(p, 'abilityNewStamp')))), 2],
  ['Guardian activations per game', gMean(guard), 2]]);
say('== MUNICIPAL SERVICE ==');
block('Municipal Service (per Cestor; R has no service measurement)', [
  ['Eligible service Developments (all)', pMean(p => S(p, 'svcOpp')), 2], ['  by the assigned service Lord', pMean(p => S(p, 'svcOpp_asg')), 2], ['  incidental residency', pMean(p => S(p, 'svcOpp_inc')), 2],
  ['  through education acquired in play', pMean(p => S(p, 'svcOpp_play')), 2], ['  through a starting Initiate Stamp only', pMean(p => S(p, 'svcOpp_start')), 2],
  ['  at Cities', pMean(p => S(p, 'svcOpp_city')), 2],
  ['Eligible share of chartered-municipality Developments (%)', pRatio(p => 100 * S(p, 'svcOpp'), p => DL(p).reduce((t, e) => t + (e[8] || 0), 0)), 1],
  ['Service assignments', pMean(p => S(p, 'svcSelected')), 2], ['Service Lord-rounds (per chartered)', pMean(p => S(p, 'svcLordRounds'), chartered), 2],
  ['Completed service periods', pMean(p => S(p, 'svcCompleted')), 2],
  ['Realized bonus tokens (A)', pMean(p => S(p, 'svcBonus')), 2], ['Realized upkeep relief tokens (B)', pMean(p => S(p, 'svcRelief')), 2]]);
for (const k of SV) { const ps = P[k], t = key => tsum(ps.map(p => S(p, key)));
  const coll = re => { const o = {}; for (const p of ps) for (const [kk, v] of Object.entries(p.stats)) if (re.test(kk)) o[kk.replace(re, '')] = (o[kk.replace(re, '')] || 0) + v; return o; };
  say(`-- ${LAB(k)}: assignments ${t('svcSelected')} (already resident ${t('svcSelected_resident')}, travelling ${t('svcSelected_travel')}; mean MP ${f1(t('svcSelMP') / t('svcSelected'))}); arrived ${t('svcArrived') + t('svcSelected_resident')}; mean travel rounds ${f2(t('svcTravelRounds') / Math.max(1, t('svcArrived')))}; ended ${JSON.stringify(coll(/^svcEnd_/))}; open at end ${ps.filter(p => p.svcObj).length}.`);
  say(`   Selected by stamp origin: play ${t('svcSelected_play')}, starting only ${t('svcSelected_start')}; by level ${JSON.stringify(coll(/^svcSelected_L/))}; by class ${['Face', 'Edge', 'Corner'].map(c => c + ' ' + t('svcSelected_' + c)).join(', ')}. No selection: ${JSON.stringify(coll(/^svcNoCandidate_|^svcDeferred_/))}.`);
  say(`   Eligible Developments ${t('svcOpp')}: assigned ${t('svcOpp_asg')}, incidental ${t('svcOpp_inc')}; level ${JSON.stringify(coll(/^svcOpp_L/))}; play ${t('svcOpp_play')} / starting ${t('svcOpp_start')}; Town ${t('svcOpp_town')} / City ${t('svcOpp_city')}. ` +
    (k === 'A' ? `Bonus ${t('svcBonus')} (assigned ${t('svcBonus_asg')}, incidental ${t('svcBonus_inc')}; L1/L2/L3 ${t('svcBonus_L1')}/${t('svcBonus_L2')}/${t('svcBonus_L3')}; play ${t('svcBonus_play')}, starting ${t('svcBonus_start')}; choice among several ${t('svcBonusChoice')}).` : k === 'B' ? `Relief ${t('svcRelief')} (Town ${t('svcRelief_town')}, City ${t('svcRelief_city')}); eligible but nothing owed ${t('svcOpp') - t('svcRelief')}.` : 'No reward.'));
  say(''); }
say('== ECONOMY, EXPANSION AND COMPETITION ==');
block('Economy', [
  ['Gross production per round', pRatio(p => S(p, 'produced'), devs), 2], ['Upkeep owed per round', pRatio(p => S(p, 'upkeepOwed'), devs), 2], ['Upkeep paid per round', pRatio(up, devs), 2],
  ['Disposable income per round (gross − paid)', pRatio(p => S(p, 'produced') - up(p), devs), 2], ['Upkeep shortfall (% of owed)', pRatio(p => 100 * S(p, 'upkeepShort'), p => S(p, 'upkeepOwed')), 2],
  ['Construction expenditure (tokens)', pMean(p => S(p, 'buildSpend')), 1], ['Citadel exchanges per game', gMean(g => GS(g, 'exPhysical')), 2], ['Private trades per game', gMean(g => GS(g, 'trades')), 2],
  ['Unspent at game end', pMean(treas), 1], ['Maximum treasury', pMean(maxTreas), 1]]);
block('Expansion', [
  ['Villages founded per Cestor', pMean(p => S(p, 'villages')), 2], ['Towns chartered at end per Cestor', pMean(p => p.towns), 2], ['Cities per Cestor', pMean(cities), 2],
  ['First City in game (round)', gMean(firstCityG), 1], ['Post-Charter drought ≥5 Devs (% of chartered)', pMean(p => runAfter(p, p.firstCharter) >= 5 ? 100 : 0, chartered), 1],
  ['Duration, mean rounds', gMean(g => g.rounds), 2], ['Duration, median rounds', pt(k => median(G[k].map(g => g.rounds))), 1],
  ['Winner, City 5 → 10 (rounds)', gMean(iv(4, 9)), 2], ['Conjurations per Cestor', pMean(p => S(p, 'conjured')), 2], ['Mean living Lords per Development', pRatio(p => S(p, 'lordRounds'), devs), 2],
  ['First conjuration per Cestor (round)', pMean(firstConj), 1]]);
block('Competition', [
  ['Cestors reaching a City (%)', pMean(p => p.firstCity != null ? 100 : 0), 1], ['Non-winners on 0 VP (%)', pMean(p => p.vp === 0 ? 100 : 0, p => !p.won), 1],
  ['Runner-up VP', gMean(g => done(g) ? places(g)[1] : null), 2], ['First City founder wins (%)', gMean(fcWin), 1],
  ['Face win (%)', winRate(p => p.cls === 'Face'), 1], ['Edge win (%)', winRate(p => p.cls === 'Edge'), 1], ['Corner win (%)', winRate(p => p.cls === 'Corner'), 1],
  ['Class inequality (wSD, pp)', wsdStat(p => p.cls, ['Face', 'Edge', 'Corner']), 2]]);
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
