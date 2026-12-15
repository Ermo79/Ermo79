#!/usr/bin/env node
/* AI Playtest 002 — analysis of raw-control.json vs raw-experimental.json → analysis.txt (plain text).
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
const players = c => G[c].flatMap((g, gi) => g.error ? [] : g.players.map(p => Object.assign({ gi, g, won: g.winner === p.seat, arch: CC.archById(p.startArch).name,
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

// ------------------------------------------------------------------ 0. integrity
say('== DATA INTEGRITY ==');
const sigSame = G.C.filter((g, i) => g.setupSignature && g.setupSignature === G.E[i].setupSignature).length;
table(['Check', 'Control', 'Experimental'], [
  ['Games run', G.C.length, G.E.length],
  ['Engine errors', G.C.filter(g => g.error).length, G.E.filter(g => g.error).length],
  ['Simulator version', RAW.C.simVersion, RAW.E.simVersion],
  ['initiateOrdinaryMin', RAW.C.config.rules.initiateOrdinaryMin, RAW.E.config.rules.initiateOrdinaryMin],
  ['Paired games with identical setup (board, First Cestor, personalities, Archetypes, Stamps, first 10 Situation Cards)', `${sigSame} of ${N}`, ''],
]);

// ------------------------------------------------------------------ A. starting balance
say('== A. STARTING BALANCE ==');
say('-- Win rate by Archetype class (fair share 25%) --');
table(WIN_HEAD, ['Face', 'Edge', 'Corner'].map(k => winRow(k, p => p.cls === k)));
say('-- Win rate by start group (the experiment changes only the ordinary-Stamp Edge and Face starts) --');
table(WIN_HEAD, ['Face · ordinary Stamp', 'Face · Potential/Essence Stamp', 'Edge · ordinary Stamp', 'Edge · Potential/Essence Stamp', 'Corner · ordinary Stamp', 'Corner · Potential/Essence Stamp'].map(k => winRow(k, p => p.grp === k)));
say('-- Win rate by starting Institution (Stamp) --');
table(WIN_HEAD, CC.INSTS.map(i => i.name).map(k => winRow(k, p => p.inst === k)).sort((a, b) => b[2] - a[2]));
say('-- Win rate by class and starting Stamp --');
const combos = [...new Set(P.C.map(p => `${p.cls} · ${p.inst}`))].sort();
table(WIN_HEAD, combos.map(k => winRow(k, p => `${p.cls} · ${p.inst}` === k)).sort((a, b) => b[2] - a[2]));
say('-- Win rate by Archetype (all 26) --');
const archs = CC.ARCHETYPES.filter(a => a.cls !== 'Crux');
table(['Archetype', 'Class', 'Start Stamp(s) seen', ...WIN_HEAD.slice(1)], archs.map(a => {
  const r = winRow(a.name, p => p.startArch === a.id);
  const insts = [...new Set(P.C.filter(p => p.startArch === a.id).map(p => p.inst))].join('/');
  return [a.name, a.cls, insts, ...r.slice(1)];
}).sort((x, y) => (+y[4]) - (+x[4])));

say('-- Median round of first Municipal Charter (reached counts include every starting Cestor) --');
const groupsMS = ['Face · ordinary Stamp', 'Face · Potential/Essence Stamp', 'Edge · ordinary Stamp', 'Edge · Potential/Essence Stamp', 'Corner · ordinary Stamp', 'Corner · Potential/Essence Stamp'];
table(MILE_HEAD, [...['Face', 'Edge', 'Corner'].map(k => milestone(k, 'firstCharter', p => p.cls === k)), ...groupsMS.map(k => milestone(k, 'firstCharter', p => p.grp === k))]);
table(MILE_HEAD, combos.map(k => milestone(k, 'firstCharter', p => `${p.cls} · ${p.inst}` === k)));
say('-- Median round of first City --');
table(MILE_HEAD, [...['Face', 'Edge', 'Corner'].map(k => milestone(k, 'firstCity', p => p.cls === k)), ...groupsMS.map(k => milestone(k, 'firstCity', p => p.grp === k))]);
table(MILE_HEAD, combos.map(k => milestone(k, 'firstCity', p => `${p.cls} · ${p.inst}` === k)));
say('-- Charter readiness: first round a village\'s installed types plus treasury types (1+ token) reached 4 incl. Governance --');
table(MILE_HEAD, [...['Face', 'Edge', 'Corner'].map(k => milestone(k, 'charterReady', p => p.cls === k)), ...groupsMS.map(k => milestone(k, 'charterReady', p => p.grp === k))]);

say('-- Early economy per starting Cestor --');
for (const [label, filter] of [['All Cestors', () => true], ...['Face', 'Edge', 'Corner'].map(k => [k, p => p.cls === k]), ...groupsMS.map(k => [k, p => p.grp === k])]) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Rounds the starting village produced nothing (whole game, while unchartered)', p => S(p, 'starterZeroRounds'), filter),
    meanRow('...of which in rounds 1-10', p => S(p, 'starterZeroR10'), filter),
    meanRow('Rounds the starting village existed unchartered', p => S(p, 'starterRounds'), filter),
    meanRow('Resources produced, rounds 1-5', p => S(p, 'prodR5'), filter),
    meanRow('Resources produced, rounds 1-10', p => S(p, 'prodR10'), filter),
    meanRow('Resources produced, whole game', p => S(p, 'produced'), filter),
  ]);
}

// ------------------------------------------------------------------ B. progression
say('== B. GAME PROGRESSION ==');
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
  ['Winner: rounds from own first City to victory, mean', f2(mean(pc.won.map(snow))), f2(mean(pe.won.map(snow))), sgn(mean(pe.won.map(snow)) - mean(pc.won.map(snow)), 2)],
]);
table(MEAN_HEAD, [
  gameRow('Game length, mean rounds (paired bootstrap)', g => g.rounds),
  gameRow('Winner first City → victory, mean rounds', g => g.winner == null ? 0 : snow(g)),
  gameRow('First City in the game, mean round', g => firstCity(g) || g.rounds),
  gameRow('Municipal Charters granted per game', g => GS(g, 'charters')),
  gameRow('Towns standing at game end (chartered, not Cities)', g => g.players.reduce((t, p) => t + p.towns, 0) - GS(g, 'cities')),
  gameRow('Cities established per game', g => GS(g, 'cities')),
  gameRow('Villages founded per game (excluding starting villages)', g => GS(g, 'villages')),
  gameRow('Foundations installed per game', g => GS(g, 'foundations')),
]);
const sameWinnerSeat = G.C.filter((g, i) => !g.error && !G.E[i].error && g.winner === G.E[i].winner).length;
const sameWinnerArch = G.C.filter((g, i) => !g.error && !G.E[i].error && g.winner != null && G.E[i].winner != null && g.players[g.winner].startArch === G.E[i].players[G.E[i].winner].startArch).length;
say(`Paired games won by the same seat in both conditions: ${sameWinnerSeat} of ${N} (${f1(100 * sameWinnerSeat / N)}%). Chance level with four seats would be about 25%.`);
say('');
say('-- Final Victory Point distribution, all Cestors (share of Cestors) --');
const vpHist = c => { const h = {}; for (const p of P[c]) h[p.vp] = (h[p.vp] || 0) + 1; return h; };
const hc = vpHist('C'), he = vpHist('E');
table(['Final VP', 'Control: Cestors', 'Control %', 'Experimental: Cestors', 'Experimental %', 'Difference (pp)'],
  Array.from({ length: 11 }, (_, v) => [v, hc[v] || 0, f1(100 * (hc[v] || 0) / P.C.length), he[v] || 0, f1(100 * (he[v] || 0) / P.E.length), sgn(100 * ((he[v] || 0) - (hc[v] || 0)) / P.C.length)]));
table(MEAN_HEAD, [
  meanRow('Mean final VP, all Cestors', p => p.vp),
  meanRow('Mean final VP, non-winners', p => p.vp, p => !p.won),
  meanRow('Non-winners finishing with 0 VP (share, %)', p => p.vp === 0 ? 100 : 0, p => !p.won),
]);

// ------------------------------------------------------------------ C. interaction
say('== C. STRATEGIC INTERACTION, EDUCATION AND ABILITIES (per game) ==');
const guardKey = k => k.startsWith('Guardian · ');
table(MEAN_HEAD, [
  gameRow('Attacks', g => GS(g, 'attacks')),
  gameRow('Mutual attacks', g => GS(g, 'mutualAttacks')),
  gameRow('Lord deaths', g => GS(g, 'deaths')),
  gameRow('Completed private trades', g => GS(g, 'trades')),
  gameRow('Negotiations (Diplomacy responses)', g => GS(g, 'negotiations')),
  gameRow('Betrayals', g => GS(g, 'betrayals')),
  gameRow('Bridges constructed', g => GS(g, 'bridges')),
  gameRow('Ghost Villages created', g => GS(g, 'ghostVillages')),
  gameRow('Ghost Villages reclaimed', g => GS(g, 'ghostReclaims')),
  gameRow('Citadel marketplace exchanges', g => GS(g, 'citadelExchanges')),
  gameRow('Lords conjured', g => GS(g, 'conjured')),
  gameRow('Education levels completed (all)', g => GS(g, 'stamps')),
  gameRow('...new Initiate Stamps', g => GS(g, 'stampL1')),
  gameRow('...Practitioner levels', g => GS(g, 'stampL2')),
  gameRow('...Exemplar levels', g => GS(g, 'stampL3')),
  gameRow('Institutional ability activations', g => Object.entries(g.abilityUse).filter(([k]) => !guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Guardian ability activations', g => Object.entries(g.abilityUse).filter(([k]) => guardKey(k)).reduce((t, [, v]) => t + v, 0)),
  gameRow('Distinct abilities activated in the game', g => Object.keys(g.abilityUse).length),
]);
const allAb = []; for (const a of archs) { for (const w of Object.values(a.wedges)) allAb.push(a.name + ' — ' + w.ability); allAb.push('Guardian · ' + a.guardianName); }
const cover = c => { const used = new Set(), held = new Set(); for (const g of G[c]) { if (g.error) continue; Object.keys(g.abilityUse).forEach(k => used.add(k)); (g.held || []).forEach(k => held.add(k)); }
  return { used, held, neverHeld: allAb.filter(k => !held.has(k) && !used.has(k)), heldNotUsed: allAb.filter(k => held.has(k) && !used.has(k)) }; };
const cvC = cover('C'), cvE = cover('E');
table(['Ability coverage across all 400 games (82 abilities)', 'Control', 'Experimental', 'Difference'], [
  ['Distinct abilities activated at least once', cvC.used.size, cvE.used.size, cvE.used.size - cvC.used.size],
  ['...institutional (of 56)', [...cvC.used].filter(k => !guardKey(k)).length, [...cvE.used].filter(k => !guardKey(k)).length, [...cvE.used].filter(k => !guardKey(k)).length - [...cvC.used].filter(k => !guardKey(k)).length],
  ['...Guardian (of 26)', [...cvC.used].filter(guardKey).length, [...cvE.used].filter(guardKey).length, [...cvE.used].filter(guardKey).length - [...cvC.used].filter(guardKey).length],
  ['Never activated: never held by any Lord or Guardian (no opportunity)', cvC.neverHeld.length, cvE.neverHeld.length, cvE.neverHeld.length - cvC.neverHeld.length],
  ['Never activated although held (conditions never met, or AI never chose it)', cvC.heldNotUsed.length, cvE.heldNotUsed.length, cvE.heldNotUsed.length - cvC.heldNotUsed.length],
]);
say('Abilities activated in one condition only:');
say('  Experimental only: ' + ([...cvE.used].filter(k => !cvC.used.has(k)).join('; ') || 'none'));
say('  Control only: ' + ([...cvC.used].filter(k => !cvE.used.has(k)).join('; ') || 'none'));
say('Held but never activated (experimental): ' + cvE.heldNotUsed.join('; '));
say('Never held (experimental): ' + cvE.neverHeld.join('; '));
say('');
const abUse = c => { const t = {}; for (const g of G[c]) if (!g.error) for (const [k, v] of Object.entries(g.abilityUse)) t[k] = (t[k] || 0) + v; return t; };
const auC = abUse('C'), auE = abUse('E');
const abKeys = [...new Set([...Object.keys(auC), ...Object.keys(auE)])].sort((a, b) => ((auE[b] || 0) + (auC[b] || 0)) - ((auE[a] || 0) + (auC[a] || 0)));
say('-- Activations per ability (totals over 400 games) --');
table(['Ability', 'Control', 'Experimental', 'Difference'], abKeys.map(k => [k, auC[k] || 0, auE[k] || 0, sgn((auE[k] || 0) - (auC[k] || 0))]));

say('-- Education beyond Initiate, per starting Cestor (Q7) --');
for (const [label, filter] of [['All Cestors', () => true], ...['Face', 'Edge', 'Corner'].map(k => [k, p => p.cls === k]), ...groupsMS.map(k => [k, p => p.grp === k])]) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Education levels completed', p => S(p, 'stamps'), filter, 2),
    meanRow('Practitioner levels completed', p => S(p, 'stampL2'), filter, 2),
    meanRow('Exemplar levels completed', p => S(p, 'stampL3'), filter, 2),
    meanRow('Cestors completing any level beyond Initiate (%)', p => (S(p, 'stampL2') + S(p, 'stampL3')) > 0 ? 100 : 0, filter),
    meanRow('New Initiate Stamps earned', p => S(p, 'stampL1'), filter, 2),
  ]);
}

// ------------------------------------------------------------------ D. situations
say('== D. SITUATION CARD PERFORMANCE ==');
const sitTot = c => { const t = {}; for (const g of G[c]) if (!g.error) for (const [n, v] of Object.entries(g.sitStats || {})) { const x = t[n] = t[n] || { r: 0, none: 0, high: 0, hw: 0, low: 0, lw: 0 }; x.r += v.reveals; x.none += v.noEligible; for (const i of v.highs || []) { x.high++; if (g.winner === i) x.hw++; } for (const i of v.lows || []) { x.low++; if (g.winner === i) x.lw++; } } return t; };
const stC = sitTot('C'), stE = sitTot('E');
const sumk = (t, k) => Object.values(t).reduce((a, x) => a + x[k], 0);
table(['Measurement', 'Control', 'Experimental', 'Difference'], [
  ['Situation Cards revealed (400 games)', sumk(stC, 'r'), sumk(stE, 'r'), sumk(stE, 'r') - sumk(stC, 'r')],
  ['Revealed per game', f2(sumk(stC, 'r') / N), f2(sumk(stE, 'r') / N), sgn((sumk(stE, 'r') - sumk(stC, 'r')) / N, 2)],
  ['Reveals finding no eligible Cestor', sumk(stC, 'none'), sumk(stE, 'none'), sumk(stE, 'none') - sumk(stC, 'none')],
  ['Share of reveals with no eligible Cestor (%)', f1(100 * sumk(stC, 'none') / sumk(stC, 'r')), f1(100 * sumk(stE, 'none') / sumk(stE, 'r')), sgn(100 * sumk(stE, 'none') / sumk(stE, 'r') - 100 * sumk(stC, 'none') / sumk(stC, 'r'))],
  ['Favoured Cestor went on to win (%)', f1(100 * sumk(stC, 'hw') / sumk(stC, 'high')), f1(100 * sumk(stE, 'hw') / sumk(stE, 'high')), sgn(100 * sumk(stE, 'hw') / sumk(stE, 'high') - 100 * sumk(stC, 'hw') / sumk(stC, 'high'))],
  ['Penalised Cestor went on to win (%)', f1(100 * sumk(stC, 'lw') / sumk(stC, 'low')), f1(100 * sumk(stE, 'lw') / sumk(stE, 'low')), sgn(100 * sumk(stE, 'lw') / sumk(stE, 'low') - 100 * sumk(stC, 'lw') / sumk(stC, 'low'))],
]);
table(MEAN_HEAD, [
  gameRow('Tokens gained directly from cards (grants, choices, forfeit swaps)', g => g.players.reduce((t, p) => t + (p.stats.sitGain || 0), 0)),
  gameRow('Tokens lost directly to cards (returns, levies)', g => g.players.reduce((t, p) => t + (p.stats.sitLoss || 0), 0)),
  gameRow('Extra production caused by cards', g => g.players.reduce((t, p) => t + (p.stats.sitProdGain || 0), 0)),
  gameRow('Production removed by cards (bans, reductions)', g => g.players.reduce((t, p) => t + (p.stats.sitProdLoss || 0), 0)),
  gameRow('Free foundations installed by cards', g => g.players.reduce((t, p) => t + (p.stats.sitFoundations || 0), 0)),
  gameRow('Card exchanges used (#020, #062, #068)', g => g.players.reduce((t, p) => t + (p.stats.situationOffers || 0), 0)),
  gameRow('Foundations destroyed by cards', g => GS(g, 'foundationsDestroyed')),
  gameRow('Settlements removed by cards', g => GS(g, 'settlementsRemoved')),
  gameRow('Rounds with 2+ Situations active at once', g => GS(g, 'sitMultiActiveRounds')),
  gameRow('Rounds with 2+ extended (2-3 round) Situations compounding', g => GS(g, 'sitExtendedCompoundRounds')),
]);
say('-- Every card: reveals and share of reveals with no eligible Cestor (dice cards only) --');
table(['Card', 'Dice?', 'Reveals C', 'Reveals E', 'No effect % C', 'No effect % E', 'Difference (pp)'], CC.SITUATION_DECK.map(card => {
  const a = stC[card.n] || { r: 0, none: 0 }, b = stE[card.n] || { r: 0, none: 0 }; const dice = !!(card.fx && card.fx.roll);
  const na = a.r ? 100 * a.none / a.r : null, nb = b.r ? 100 * b.none / b.r : null;
  return [`#${String(card.n).padStart(3, '0')} ${card.title}`, dice ? 'yes' : '', a.r, b.r, dice ? f1(na) : '', dice ? f1(nb) : '', dice ? sgn(nb - na) : ''];
}));

// ------------------------------------------------------------------ E. secondary
say('== E. SECONDARY BALANCE MEASUREMENTS ==');
say('-- Win rate by AI personality --');
table(WIN_HEAD, ['Builder', 'Balanced', 'Warlord', 'Merchant'].map(k => winRow(k, p => p.personality === k)));
say('-- Win rate by seat and by turn position (position 1 = First Cestor) --');
table(WIN_HEAD, [0, 1, 2, 3].map(k => winRow('Seat ' + (k + 1), p => p.seat === k)).concat([0, 1, 2, 3].map(k => winRow(k === 0 ? 'Position 1 (First Cestor)' : 'Position ' + (k + 1), p => p.pos === k))));
say('-- Resources by discipline, per starting Cestor per game --');
table(['Discipline', 'Produced C', 'Produced E', 'Diff', 'Foundations C', 'Foundations E', 'Diff', 'Given at Citadel C', 'Given at Citadel E', 'Diff', 'Unspent at end C', 'Unspent at end E', 'Diff'], RES.map(r => {
  const m = (c, fn) => mean(P[c].map(fn));
  const a = [m('C', p => S(p, 'produced_' + r)), m('E', p => S(p, 'produced_' + r)), m('C', p => S(p, 'found_' + r)), m('E', p => S(p, 'found_' + r)), m('C', p => S(p, 'citGive_' + r)), m('E', p => S(p, 'citGive_' + r)), m('C', p => p.treasury[r]), m('E', p => p.treasury[r])];
  return [r, f2(a[0]), f2(a[1]), sgn(a[1] - a[0], 2), f2(a[2]), f2(a[3]), sgn(a[3] - a[2], 2), f2(a[4]), f2(a[5]), sgn(a[5] - a[4], 2), f2(a[6]), f2(a[7]), sgn(a[7] - a[6], 2)];
}));
for (const [label, filter] of [['All Cestors', () => true], ...['Face', 'Edge', 'Corner'].map(k => [k, p => p.cls === k])]) {
  say(`[${label}]`);
  table(MEAN_HEAD, [
    meanRow('Living Lords per Cestor, averaged over rounds', p => S(p, 'lordRounds') / Math.max(1, p.g.rounds), filter, 2),
    meanRow('Living Lords per Cestor at game end', p => p.lords, filter, 2),
    meanRow('Rounds blocked by a resource shortage (a buildable settlement, none of its missing types in hand)', p => S(p, 'shortageRounds'), filter),
    meanRow('Share of rounds blocked by a shortage (%)', p => 100 * S(p, 'shortageRounds') / Math.max(1, p.g.rounds), filter),
    meanRow('Citadel exchanges per Cestor', p => S(p, 'citadelExchanges'), filter, 2),
  ]);
}

// ------------------------------------------------------------------ paired archetype check
say('== PAIRED STARTS: SAME SEED, SAME SEAT, SAME ARCHETYPE ==');
let both = 0, onlyC = 0, onlyE = 0, neither = 0;
const flips = {};
for (let i = 0; i < N; i++) for (let s = 0; s < 4; s++) {
  const a = PG.C[i][s], b = PG.E[i][s]; if (!a || !b) continue;
  if (a.won && b.won) both++; else if (a.won) onlyC++; else if (b.won) onlyE++; else neither++;
  const k = a.grp; const f = flips[k] = flips[k] || { n: 0, gain: 0, loss: 0 }; f.n++; if (b.won && !a.won) f.gain++; if (a.won && !b.won) f.loss++;
}
table(['Outcome for the same Cestor in the paired game', 'Count'], [['Won in both', both], ['Won in control only', onlyC], ['Won in experimental only', onlyE], ['Won in neither', neither]]);
table(['Start group', 'Paired Cestors', 'Lost→won', 'Won→lost', 'Net'], Object.entries(flips).sort().map(([k, f]) => [k, f.n, f.gain, f.loss, sgn(f.gain - f.loss)]));

fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n'));
console.log(out.join('\n'));
