#!/usr/bin/env node
/* AI Playtest 019 — The Dual Path to Victory: Development, Mastery and Defense.
   R = archived Playtest 018 C (../playtest-018/raw-C.json; Lord capacity 2 + Charters, first-Exemplar milestone, VP = Cities,
   threshold 10; not re-run as a condition). A = R + eduVP 1 (one VP per living Exemplar qualification, lost at the Lord's
   death), threshold 10. B = A with threshold 15. C = A with threshold 20. All with rules.scoreTrace = 1 (output-only score
   events and combat records). 150 games each, base seed 5000 (seeds 5000–5149), same batch call as the archive.
   AI unchanged (it holds no VP- or threshold-dependent decision). No artificial victory at the 400-round cap.
   Usage: node run.js repro | traceR | A | B | C [games] */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const ARCH = JSON.parse(fs.readFileSync(path.join(__dirname, '../playtest-018/raw-C.json')));
const mode = process.argv[2] || 'A', t0 = Date.now();
const batch = (rules, n) => CC.runBatch({ games: n, players: 4, seed: 5000, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; delete c.scoreLog;
  for (const p of c.players) for (const k of Object.keys(p.stats)) if (/^(atk_|dec_|expo_|acc_|defPre|death_)/.test(k)) delete p.stats[k];
  for (const l of c.lordsLog || []) { delete l.eduVP; delete l.eduVPMax; delete l.killedBy; delete l.deathEx; } return JSON.stringify(c); };
const verify = (res, label, file) => { const ok = res.map((g, i) => strip(g) === strip(ARCH.games[i]));
  const txt = `${label}: ${ok.filter(Boolean).length} of ${res.length} games identical to archived Playtest 018 C (seeds 5000–${4999 + res.length}) after removing simVersion/rules and output-only trace fields; ${((Date.now() - t0) / 1000).toFixed(1)}s. Not formal simulations.\nPer game: ${ok.map((v, i) => (5000 + i) + (v ? ' ok' : ' DIFF')).join(', ')}`;
  fs.writeFileSync(path.join(__dirname, file), txt + '\n'); console.log(txt.split('\n')[0]); return ok.every(Boolean); };
const BASE = Object.assign({}, ARCH.config.rules);
if (mode === 'repro') process.exit(verify(batch(BASE, 10), 'Reference reproduction (Playtest 019 settings off)', 'repro.txt') ? 0 : 1);
if (mode === 'traceR') { const rules = Object.assign({}, BASE, { scoreTrace: 1 }), res = batch(rules, 150);
  const ok = verify(res, 'Instrumented reference replay (scoreTrace only)', 'traceR-verify.txt');
  fs.writeFileSync(path.join(__dirname, 'traceR.json'), JSON.stringify({ config: { rules, games: 150, seeds: '5000–5149', base: 5000, condition: 'R (instrumented replay)' }, simVersion: CC.SIM_VERSION, games: res }));
  process.exit(ok ? 0 : 1); }
const COND = { A: { eduVP: 1, vpTarget: 10 }, B: { eduVP: 1, vpTarget: 15 }, C: { eduVP: 1, vpTarget: 20 } };
const N = +(process.argv[3] || 150);
const rules = Object.assign({}, BASE, COND[mode], { scoreTrace: 1 });
const res = batch(rules, N);
const out = N === 150 ? `raw-${mode}.json` : `smoke-${mode}.json`;
fs.writeFileSync(path.join(__dirname, out), JSON.stringify({ config: { rules, games: N, seeds: `5000–${4999 + N}`, base: 5000, condition: mode }, simVersion: CC.SIM_VERSION, games: res }));
const line = `${mode}: ${N} games, errors ${res.filter(g => g.error).length}, capped ${res.filter(g => g.capped).length}, unfinished ${res.filter(g => g.winner == null).length}, mean rounds ${(res.reduce((t, g) => t + g.rounds, 0) / N).toFixed(1)}, max ${Math.max(...res.map(g => g.rounds))}, ${((Date.now() - t0) / 1000).toFixed(0)}s`;
console.log(line); if (N === 150) fs.appendFileSync(path.join(__dirname, 'runlog.txt'), line + '\n');
