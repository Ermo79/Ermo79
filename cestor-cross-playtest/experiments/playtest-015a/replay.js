#!/usr/bin/env node
/* AI Playtest 015A — Developmental Capacity Diagnostic: instrumented replay of reference games 5000–5019.
   Reference configuration = Playtest 015 R = Playtest 014 condition B (approved Playtest 012 municipal economy, protected
   educational diversification); Municipal Service disabled. rules.capTrace = 1 adds observational records only.
   Same batch call as the archive (CC.runBatch, base seed 5000, first 20 games), so batch identity is preserved.
   Each replay is verified against archived Playtest 014 raw-B after removing the trace fields. Diagnostic replays are
   not formal simulations. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const ARCH = JSON.parse(fs.readFileSync(path.join(__dirname, '../playtest-014/raw-B.json'))).games;
const rules = Object.assign({}, JSON.parse(fs.readFileSync(path.join(__dirname, '../playtest-014/raw-B.json'))).config.rules, { capTrace: 1 });
const N = 20, t0 = Date.now();
const res = CC.runBatch({ games: N, players: 4, seed: 5000, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null;
  for (const p of c.players) { delete p.ctDev; delete p.ctSites; for (const k of Object.keys(p.stats)) if (k.startsWith('ct_')) delete p.stats[k]; } return JSON.stringify(c); };
const ok = res.map((g, i) => strip(g) === strip(ARCH[i]));
fs.writeFileSync(path.join(__dirname, 'trace-20.json'), JSON.stringify({ config: { rules, games: N, seeds: '5000–5019', base: 5000 }, simVersion: CC.SIM_VERSION, games: res }));
const txt = `Replay verification: ${ok.filter(Boolean).length} of ${N} instrumented games identical to archived Playtest 014 B (seeds 5000–5019) after removing trace fields; ` +
  `errors ${res.filter(g => g.error).length}; ${((Date.now() - t0) / 1000).toFixed(1)}s.\nPer game: ${ok.map((v, i) => (5000 + i) + (v ? ' ok' : ' DIFF')).join(', ')}`;
fs.writeFileSync(path.join(__dirname, 'replay-verify.txt'), txt + '\n'); console.log(txt); process.exit(ok.every(Boolean) ? 0 : 1);
