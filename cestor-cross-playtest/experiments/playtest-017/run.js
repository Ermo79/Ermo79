#!/usr/bin/env node
/* AI Playtest 017 — Educational Mastery and Municipal Advancement.
   R = archived reference (Playtest 015 R = Playtest 014 condition B, ../playtest-014/raw-B.json; not re-run as a condition).
   M = R + aiEduStrategy 'mastery' (voluntary mastery-oriented objectives, PT014 B gates kept).
   A = M + eduCharterReq 2 (Practitioner before Charter) + eduCityReq 3 (Exemplar before City); mandatory objectives.
   B = M + eduCityReq 3 only.  All three with rules.inactTrace = 1 (output-only single-Lord pre-Charter records).
   150 games each, base seed 5000 (seeds 5000–5149), same batch call as the archive. Municipal Service, charterConjure and
   conjureStamp off (defaults). No artificial victory at the 400-round cap.
   Usage: node run.js repro | traceR | M | A | B */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const ARCH = JSON.parse(fs.readFileSync(path.join(__dirname, '../playtest-014/raw-B.json')));
const mode = process.argv[2] || 'M', t0 = Date.now();
const batch = (rules, n) => CC.runBatch({ games: n, players: 4, seed: 5000, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null;
  for (const p of c.players) for (const k of Object.keys(p.stats)) if (/^in_/.test(k)) delete p.stats[k];
  for (const l of c.lordsLog || []) { delete l.id; delete l.qualCities; delete l.died; } return JSON.stringify(c); };
const verify = (res, label, file) => { const ok = res.map((g, i) => strip(g) === strip(ARCH.games[i]));
  const txt = `${label}: ${ok.filter(Boolean).length} of ${res.length} games identical to archived Playtest 014 B (seeds 5000–${4999 + res.length}) after removing simVersion/rules and output-only trace fields; ${((Date.now() - t0) / 1000).toFixed(1)}s. Not formal simulations.\nPer game: ${ok.map((v, i) => (5000 + i) + (v ? ' ok' : ' DIFF')).join(', ')}`;
  fs.writeFileSync(path.join(__dirname, file), txt + '\n'); console.log(txt.split('\n')[0]); return ok.every(Boolean); };
if (mode === 'repro') process.exit(verify(batch(ARCH.config.rules, 10), 'Reference reproduction (settings off)', 'repro.txt') ? 0 : 1);
if (mode === 'traceR') { const rules = Object.assign({}, ARCH.config.rules, { inactTrace: 1 }), res = batch(rules, 150);
  const ok = verify(res, 'Instrumented reference replay (inactTrace only)', 'traceR-verify.txt');
  fs.writeFileSync(path.join(__dirname, 'traceR.json'), JSON.stringify({ config: { rules, games: 150, seeds: '5000–5149', base: 5000, condition: 'R (instrumented replay)' }, simVersion: CC.SIM_VERSION, games: res }));
  process.exit(ok ? 0 : 1); }
const COND = { M: { aiEduStrategy: 'mastery' }, A: { aiEduStrategy: 'mastery', eduCharterReq: 2, eduCityReq: 3 }, B: { aiEduStrategy: 'mastery', eduCityReq: 3 } };
const rules = Object.assign({}, ARCH.config.rules, COND[mode], { inactTrace: 1 });
const res = batch(rules, 150);
fs.writeFileSync(path.join(__dirname, `raw-${mode}.json`), JSON.stringify({ config: { rules, games: 150, seeds: '5000–5149', base: 5000, condition: mode }, simVersion: CC.SIM_VERSION, games: res }));
console.log(`${mode}: 150 games, errors ${res.filter(g => g.error).length}, capped ${res.filter(g => g.capped).length}, unfinished ${res.filter(g => g.winner == null).length}, mean rounds ${(res.reduce((t, g) => t + g.rounds, 0) / 150).toFixed(1)}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
