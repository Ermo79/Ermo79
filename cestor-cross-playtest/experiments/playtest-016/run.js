#!/usr/bin/env node
/* AI Playtest 016 — Conjured Lords and Institutional Qualification.
   R = archived reference (Playtest 015 R = Playtest 014 condition B, ../playtest-014/raw-B.json; not re-run as a condition).
   A = R's rules + rules.conjureStamp = 1 (each newly conjured Lord materializes with one Initiate Stamp) + rules.lordTrace = 1
   (output-only per-Lord records). 150 games, base seed 5000 (seeds 5000–5149), same batch call as the archive.
   Municipal Service off, charterConjure off (the archived rules do not contain them; defaults are 0).
   Usage: node run.js repro   → 10 reference games, setting off, compared with the archive (not formal)
          node run.js traceR  → 150 reference games with lordTrace only, verified identical to the archive in play
                                 (observational instrumentation of the archived games; not formal simulations)
          node run.js A       → 150 formal games of condition A (raw-A.json) */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const ARCH = JSON.parse(fs.readFileSync(path.join(__dirname, '../playtest-014/raw-B.json')));
const mode = process.argv[2] || 'A', t0 = Date.now();
const batch = (rules, n) => CC.runBatch({ games: n, players: 4, seed: 5000, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
const TK = ['grantInst', 'died', 'tFound', 'nFound', 'tSponsor', 'tAbility', 'nAbility', 'vprod', 'eduRounds', 'activeRounds', 'accRounds', 'prodRounds'];
const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null;
  for (const p of c.players) for (const k of Object.keys(p.stats)) if (/^(vprod|abilSrc_|abilCls_)/.test(k)) delete p.stats[k];
  for (const l of c.lordsLog || []) for (const k of TK) delete l[k]; return JSON.stringify(c); };
const verify = (res, label, file) => { const ok = res.map((g, i) => strip(g) === strip(ARCH.games[i]));
  const txt = `${label}: ${ok.filter(Boolean).length} of ${res.length} games identical to archived Playtest 014 B (seeds 5000–${4999 + res.length}) after removing simVersion/rules` +
    `${mode === 'traceR' ? ' and the output-only trace fields' : ''}; ${((Date.now() - t0) / 1000).toFixed(1)}s. Not formal simulations.\nPer game: ${ok.map((v, i) => (5000 + i) + (v ? ' ok' : ' DIFF')).join(', ')}`;
  fs.writeFileSync(path.join(__dirname, file), txt + '\n'); console.log(txt.split('\n')[0]); return ok.every(Boolean); };
if (mode === 'repro') process.exit(verify(batch(ARCH.config.rules, 10), 'Reference reproduction (setting off)', 'repro.txt') ? 0 : 1);
if (mode === 'traceR') { const rules = Object.assign({}, ARCH.config.rules, { lordTrace: 1 }), res = batch(rules, 150);
  const ok = verify(res, 'Instrumented reference replay (lordTrace only)', 'traceR-verify.txt');
  fs.writeFileSync(path.join(__dirname, 'traceR.json'), JSON.stringify({ config: { rules, games: 150, seeds: '5000–5149', base: 5000, condition: 'R (instrumented replay)' }, simVersion: CC.SIM_VERSION, games: res }));
  process.exit(ok ? 0 : 1); }
const rules = Object.assign({}, ARCH.config.rules, { conjureStamp: 1, lordTrace: 1 });
const res = batch(rules, 150);
fs.writeFileSync(path.join(__dirname, 'raw-A.json'), JSON.stringify({ config: { rules, games: 150, seeds: '5000–5149', base: 5000, condition: 'A' }, simVersion: CC.SIM_VERSION, games: res }));
console.log(`A: 150 games, errors ${res.filter(g => g.error).length}, mean rounds ${(res.reduce((t, g) => t + g.rounds, 0) / 150).toFixed(1)}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
