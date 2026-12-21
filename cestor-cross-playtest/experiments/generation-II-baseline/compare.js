#!/usr/bin/env node
/* Generation II baseline validation: Generation II (raw-G1..G6) versus the matching Generation I conditions (Playtest 007).
   Same seeds (5000–5399) in both generations: differences are paired by seed. 95% intervals: paired bootstrap of whole
   seeds (1,000 resamples, seed 20261216); "*" = interval excludes zero. Every statistic is a ratio of seed-level sums. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js']) require(path.join(__dirname, '..', '..', 'js', f));
const PAIRS = [['G1', 'A1', '1·3:1 original control'], ['G2', 'A3', '1·6:1 moderate'], ['G3', 'A4', '1·8:1 preferred'], ['G4', 'A5', '1·10:1 high'], ['G5', 'B1', '2·3:1 cost comparison'], ['G6', 'B3', '2·6:1 combined']];
const load = f => JSON.parse(fs.readFileSync(f, 'utf8')).games;
const D = {}; for (const [g2, g1] of PAIRS) { D[g2] = load(path.join(__dirname, `raw-${g2}.json`)); D[g1] = load(path.join(__dirname, '..', 'playtest-007', `raw-${g1}.json`)); }
const N = 400; const out = []; const say = (...a) => out.push(a.join(' '));
const arch = id => CC.ARCHETYPES.find(a => a.id === id);
const S = (p, k) => (p.stats && p.stats[k]) || 0, GS = (g, k) => (g.stats && g.stats[k]) || 0;
const W = g => g.winner != null ? g.players.find(p => p.seat === g.winner) : null;
const losers = g => g.players.filter(p => p.seat !== g.winner);
const sum = a => a.reduce((t, x) => t + x, 0);
// metric = per-game [num, den]
const M = {
  rounds: g => [g.rounds, 1],
  long30: g => [g.rounds > 30 ? 1 : 0, 1],
  long40: g => [g.rounds > 40 ? 1 : 0, 1],
  capped: g => [g.capped ? 1 : 0, 1],
  firstCharter: g => { const v = g.players.map(p => p.firstCharter).filter(x => x != null); return v.length ? [Math.min(...v), 1] : [0, 0]; },
  winFirstCharter: g => { const w = W(g); return w && w.firstCharter != null ? [w.firstCharter, 1] : [0, 0]; },
  firstCity: g => { const v = g.players.map(p => p.firstCity).filter(x => x != null); return v.length ? [Math.min(...v), 1] : [0, 0]; },
  winFirstCity: g => { const w = W(g); return w && w.firstCity != null ? [w.firstCity, 1] : [0, 0]; },
  w110: g => { const w = W(g), c = w && w.cityRounds; return c && c.length >= 10 ? [c[9] - c[0], 1] : [0, 0]; },
  w510: g => { const w = W(g), c = w && w.cityRounds; return c && c.length >= 10 ? [c[9] - c[4], 1] : [0, 0]; },
  cities: g => [GS(g, 'cities'), 1], charters: g => [GS(g, 'charters'), 1], villages: g => [GS(g, 'villages'), 1],
  zeroVP: g => g.winner == null ? [0, 0] : [losers(g).filter(p => !p.vp).length, 3],
  runnerUp: g => g.winner == null ? [0, 0] : [Math.max(...losers(g).map(p => p.vp)), 1],
  loserVP: g => g.winner == null ? [0, 0] : [sum(losers(g).map(p => p.vp)), 3],
  produced: g => [sum(g.players.map(p => S(p, 'produced'))), 4],
  producedPerRound: g => [sum(g.players.map(p => S(p, 'produced'))), 4 * g.rounds],
  treasuryEnd: g => [sum(g.players.map(p => Object.values(p.treasury).reduce((a, b) => a + b, 0))), 4],
  conjured: g => [GS(g, 'conjured'), 1],
  conjCorner: g => [GS(g, 'conjured_Corner'), GS(g, 'conjured')], conjEdge: g => [GS(g, 'conjured_Edge'), GS(g, 'conjured')], conjFace: g => [GS(g, 'conjured_Face'), GS(g, 'conjured')],
  stamps: g => [GS(g, 'stamps'), 1], stampL1: g => [sum(g.players.map(p => S(p, 'stampL1'))), 1], stampL2: g => [GS(g, 'stampL2'), 1], stampL3: g => [GS(g, 'stampL3'), 1],
  eduPart: g => [g.players.filter(p => S(p, 'stamps') > 0).length, 4],
  firstL2: g => { const v = g.players.map(p => p.firstL2).filter(x => x != null); return v.length ? [Math.min(...v), 1] : [0, 0]; },
  enrolled: g => [sum(g.players.map(p => S(p, 'eduEnrolled_L1') + S(p, 'eduEnrolled_L2') + S(p, 'eduEnrolled_L3'))), 1],
  enrolledConj: g => [sum(g.players.map(p => S(p, 'eduEnrolledConjured'))), 1],
  abandoned: g => [sum(g.players.map(p => S(p, 'eduAbandoned'))), 1],
  citadelEx: g => [GS(g, 'citadelExchanges'), 1], trades: g => [sum(g.players.map(p => S(p, 'trades'))) / 2, 1], negotiations: g => [GS(g, 'negotiations'), 1],
  citVisits: g => [sum(g.players.map(p => S(p, 'citVisits'))), 4], stuck: g => [sum(g.players.map(p => S(p, 'stuck'))), 1],
  abilities: g => [sum(Object.entries(g.abilityUse || {}).filter(([k]) => !k.startsWith('Guardian')).map(([, v]) => v)), 1],
  guardian: g => [sum(Object.entries(g.abilityUse || {}).filter(([k]) => k.startsWith('Guardian')).map(([, v]) => v)), 1],
  attacks: g => [GS(g, 'attacks'), 1], deaths: g => [GS(g, 'deaths'), 1],
  declVoided: g => [GS(g, 'declarationsVoided'), 1], agreeVoided: g => [GS(g, 'agreementsVoided'), 1],
  winCorner: g => [g.players.filter(p => p.startClass === 'Corner' && p.seat === g.winner).length, g.players.filter(p => p.startClass === 'Corner').length],
  winEdge: g => [g.players.filter(p => p.startClass === 'Edge' && p.seat === g.winner).length, g.players.filter(p => p.startClass === 'Edge').length],
  winFace: g => [g.players.filter(p => p.startClass === 'Face' && p.seat === g.winner).length, g.players.filter(p => p.startClass === 'Face').length],
  winFirstSeat: g => [g.players.filter(p => p.first && p.seat === g.winner).length, 1],
};
// composite stats on resampled seed index lists
function val(games, idx, key) { let a = 0, b = 0; for (const i of idx) { const [x, y] = M[key](games[i]); a += x; b += y; } return b ? a / b : null; }
const gapFC = (games, idx) => { const f = val(games, idx, 'winFace'), c = val(games, idx, 'winCorner'); return f == null || c == null ? null : 100 * (f - c); };
function classWSD(games, idx) { let tot = 0, ws = 0; const r = []; for (const k of ['winCorner', 'winEdge', 'winFace']) { let a = 0, b = 0; for (const i of idx) { const [x, y] = M[k](games[i]); a += x; b += y; } r.push([a / b, b]); tot += b; ws += a; }
  const mean = ws / tot; return 100 * Math.sqrt(r.reduce((t, [v, n]) => t + n * (v - mean) ** 2, 0) / tot); }
function archSpread(games, idx) { const w = {}, n = {}; for (const i of idx) for (const p of games[i].players) { n[p.startArch] = (n[p.startArch] || 0) + 1; if (p.seat === games[i].winner) w[p.startArch] = (w[p.startArch] || 0) + 1; }
  const r = Object.keys(n).map(k => 100 * (w[k] || 0) / n[k]); const m = r.reduce((a, b) => a + b, 0) / r.length; return Math.sqrt(r.reduce((t, x) => t + (x - m) ** 2, 0) / (r.length - 1)); }
const STATS = {};
for (const k of Object.keys(M)) STATS[k] = (g, idx) => { const v = val(g, idx, k); return v; };
STATS.gapFC = gapFC; STATS.classWSD = classWSD; STATS.archSD = archSpread;
// bootstrap
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const R = rng(20261216); const B = 1000; const BS = Array.from({ length: B }, () => Array.from({ length: N }, () => Math.floor(R() * N)));
const ALL = Array.from({ length: N }, (_, i) => i);
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(p * (s.length - 1))]; };
const fmt = (v, d = 2) => v == null || Number.isNaN(v) ? '—' : v.toFixed(d);
const sg = (v, d = 2) => v == null || Number.isNaN(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
// counters introduced in Generation II (not recorded by the Generation I engine)
const GEN2_ONLY = new Set(['conjCorner', 'conjEdge', 'conjFace', 'enrolled', 'enrolledConj', 'abandoned', 'declVoided', 'agreeVoided']);
function cmp(key, g2, g1, d = 2, scale = 1) {
  const f = STATS[key]; const a = f(D[g2], ALL), b = f(D[g1], ALL);
  if (GEN2_ONLY.has(key)) return ['n/a', fmt(a == null ? null : a * scale, d), '—'];
  if (a == null || b == null) return [fmt(b == null ? null : b * scale, d), fmt(a == null ? null : a * scale, d), '—'];
  const diffs = BS.map(ix => { const x = f(D[g2], ix), y = f(D[g1], ix); return x == null || y == null ? null : (x - y) * scale; }).filter(v => v != null);
  const lo = q(diffs, .025), hi = q(diffs, .975);
  return [fmt(b * scale, d), fmt(a * scale, d), `${sg((a - b) * scale, d)} [${sg(lo, d)}, ${sg(hi, d)}]${lo > 0 || hi < 0 ? '*' : ''}`];
}
function table(head, rows) {
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i])).join(' | ');
  say(line(head)); say(w.map(x => '-'.repeat(x)).join('-|-')); rows.forEach(r => say(line(r))); say('');
}
const SECTIONS = [
  ['GAME LENGTH AND STAGNATION', [['Mean game length (rounds)', 'rounds'], ['Games longer than 30 rounds (%)', 'long30', 1, 100], ['Games longer than 40 rounds (%)', 'long40', 1, 100], ['Capped games (%)', 'capped', 1, 100], ['Stuck-Lord rounds per game', 'stuck']]],
  ['MUNICIPAL DEVELOPMENT', [['First Charter, any Cestor (round)', 'firstCharter'], ["Winner's first Charter (round)", 'winFirstCharter'], ['First City, any Cestor (round)', 'firstCity'], ["Winner's first City (round)", 'winFirstCity'],
    ["Winner's 1st→10th City (rounds)", 'w110'], ["Winner's 5th→10th City (rounds)", 'w510'], ['Cities per game', 'cities'], ['Charters per game', 'charters'], ['Villages founded per game', 'villages']]],
  ['VICTORY POINT DISTRIBUTION', [['Scoreless losing Cestors (%)', 'zeroVP', 1, 100], ['Runner-up VP', 'runnerUp'], ['Mean losing-Cestor VP', 'loserVP']]],
  ['COMPETITIVE BALANCE', [['Win % — Corner start', 'winCorner', 1, 100], ['Win % — Edge start', 'winEdge', 1, 100], ['Win % — Face start', 'winFace', 1, 100], ['Face − Corner gap (pp)', 'gapFC', 1], ['Class win-rate wSD (pp)', 'classWSD', 1],
    ['Starting-Archetype win-rate SD (pp)', 'archSD', 1], ['First-seat win %', 'winFirstSeat', 1, 100]]],
  ['RESOURCE MANAGEMENT', [['Resources produced per Cestor', 'produced', 1], ['Produced per Cestor per round', 'producedPerRound'], ['Treasury at game end per Cestor', 'treasuryEnd', 1]]],
  ['CONJURATION', [['Lords conjured per game', 'conjured'], ['Corner share of conjured (%)', 'conjCorner', 1, 100], ['Edge share (%)', 'conjEdge', 1, 100], ['Face share (%)', 'conjFace', 1, 100]]],
  ['EDUCATION', [['Cestors earning ≥1 additional Stamp (%)', 'eduPart', 1, 100], ['Additional Stamps per game', 'stamps'], ['  Initiate', 'stampL1'], ['  Practitioner', 'stampL2'], ['  Exemplar', 'stampL3'], ['First Practitioner, any Cestor (round)', 'firstL2'],
    ['Enrollments per game', 'enrolled'], ['  by conjured Lords', 'enrolledConj'], ['Studies abandoned per game', 'abandoned']]],
  ['COMMERCE AND GEOGRAPHY', [['Citadel exchanges per game', 'citadelEx'], ['Private trades per game', 'trades'], ['Negotiated agreements per game', 'negotiations'], ['Citadel visits per Cestor', 'citVisits']]],
  ['ABILITIES AND COMBAT', [['Institutional ability uses per game', 'abilities'], ['Guardian uses per game', 'guardian'], ['Attacks per game', 'attacks'], ['Lord deaths per game', 'deaths'],
    ['Declarations voided by engine eligibility', 'declVoided'], ['Agreements voided by engine eligibility', 'agreeVoided']]],
];
say('GENERATION II BASELINE VALIDATION — Generation II vs Generation I (paired by seed, 400 games each)');
say(`Generation II: ${JSON.parse(fs.readFileSync(path.join(__dirname, 'raw-G1.json'))).simVersion}   Generation I: playtest-lab 2026-12-15 / experiment-007`);
say('Each cell group: Gen I | Gen II | Δ (Gen II − Gen I) [95% CI]; * = excludes zero. n/a = counter not recorded by the Generation I engine.');
say('Generation I conjured-class mix measured by the conjuration audit (observe arm = PT007 A1/B1 exactly): A1 Corner 62.7% / Edge 25.4% / Face 11.9%; B1 61.4% / 26.3% / 12.2%.'); say('');
for (const [g2, g1, lab] of PAIRS) {
  const e1 = D[g1].filter(g => g.error).length, e2 = D[g2].filter(g => g.error).length;
  say(`=== ${g2} (${lab}) vs Generation I ${g1} — errors ${e1}/${e2}, capped ${D[g1].filter(g => g.capped).length}/${D[g2].filter(g => g.capped).length}, no winner ${D[g1].filter(g => g.winner == null).length}/${D[g2].filter(g => g.winner == null).length}`);
  for (const [title, rows] of SECTIONS) { say('-- ' + title); table(['Measurement', 'Gen I', 'Gen II', 'Δ [95% CI]'], rows.map(([l, k, d = 2, sc = 1]) => [l, ...cmp(k, g2, g1, d, sc)])); }
}
// compact cross-condition summary
say('=== SUMMARY ACROSS CONDITIONS (Gen I → Gen II)');
const keyRows = [['Mean rounds', 'rounds', 1, 1], ['First Charter', 'firstCharter', 1, 1], ['First City', 'firstCity', 1, 1], ['Winner 1→10 City', 'w110', 2, 1], ['Winner 5→10 City', 'w510', 2, 1], ['Scoreless losers %', 'zeroVP', 1, 100], ['Face−Corner gap', 'gapFC', 1, 1], ['Class wSD', 'classWSD', 1, 1], ['Conjured/game', 'conjured', 1, 1], ['Add. Stamps/game', 'stamps', 2, 1]];
table(['Measurement', ...PAIRS.map(p => p[0] + ' ' + p[2].split(' ')[0])], keyRows.map(([l, k, d, sc]) => [l, ...PAIRS.map(([g2, g1]) => { const a = STATS[k](D[g2], ALL), b = STATS[k](D[g1], ALL); return `${fmt(b * sc, d)}→${fmt(a * sc, d)}`; })]));
// candidate ordering within Generation II (vs its own control) to revalidate PT007 conclusions
say('=== WITHIN-GENERATION CANDIDATE EFFECTS (candidate − control, same generation)');
const within = (gen, ctrl, cands) => cands.map(c => [c, ...['rounds', 'w510', 'zeroVP', 'gapFC', 'classWSD', 'citadelEx'].map(k => { const sc = k === 'zeroVP' ? 100 : 1; const f = STATS[k];
  const a = f(D[c], ALL), b = f(D[ctrl], ALL); const diffs = BS.map(ix => (f(D[c], ix) - f(D[ctrl], ix)) * sc); const lo = q(diffs, .025), hi = q(diffs, .975); return `${sg((a - b) * sc, 1)} [${sg(lo, 1)}, ${sg(hi, 1)}]${lo > 0 || hi < 0 ? '*' : ''}`; })]);
const WH = ['Candidate − control', 'Δ rounds', 'Δ win 5→10', 'Δ scoreless %', 'Δ Face−Corner', 'Δ class wSD', 'Δ Citadel ex.'];
say('Generation I (control A1 / B1):'); table(WH, [...within('I', 'A1', ['A3', 'A4', 'A5']), ...within('I', 'B1', ['B3']), ...within('I', 'A1', ['B1'])].map(r => [{ A3: '1·6', A4: '1·8', A5: '1·10', B3: '2·6 vs 2·3', B1: '2·3 vs 1·3' }[r[0]], ...r.slice(1)]));
say('Generation II (control G1 / G5):'); table(WH, [...within('II', 'G1', ['G2', 'G3', 'G4']), ...within('II', 'G5', ['G6']), ...within('II', 'G1', ['G5'])].map(r => [{ G2: '1·6', G3: '1·8', G4: '1·10', G6: '2·6 vs 2·3', G5: '2·3 vs 1·3' }[r[0]], ...r.slice(1)]));
// individual Archetype win rates (control)
say('=== STARTING-ARCHETYPE WIN RATES, original control (Gen I A1 → Gen II G1; n = starts)');
const archRows = CC.ARCHETYPES.filter(a => a.cls !== 'Crux').map(a => { const r = k => { const ps = D[k].flatMap(g => g.players.filter(p => p.startArch === a.id).map(p => [p, g])); return [ps.length, ps.filter(([p, g]) => p.seat === g.winner).length]; };
  const [n1, w1] = r('A1'), [n2, w2] = r('G1'); return [`${a.id}. ${a.name} (${a.cls})`, n1, fmt(100 * w1 / n1, 1), n2, fmt(100 * w2 / n2, 1), sg(100 * (w2 / n2 - w1 / n1), 1)]; });
table(['Archetype', 'n I', 'win% I', 'n II', 'win% II', 'Δ pp'], archRows);
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n');
console.log(out.join('\n'));
