#!/usr/bin/env node
/* AI Playtest 015B — Conjuration Scheduling and Manpower Availability.
   R = archived reference (Playtest 015 R = Playtest 014 condition B, ../playtest-014/raw-B.json; not re-run).
   A = R's rules + rules.charterConjure = 1 (capacity created by a Municipal Charter may be used for conjuration
   initiation in the same Development). 150 games, base seed 5000 (seeds 5000–5149), same batch call as the archive.
   Usage: node run.js repro   → 10 reference games with the setting off, compared with the archive (not formal)
          node run.js A       → 150 formal games of condition A (raw-A.json) */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const ARCH = JSON.parse(fs.readFileSync(path.join(__dirname, '../playtest-014/raw-B.json')));
const mode = process.argv[2] || 'A', t0 = Date.now();
const batch = (rules, n) => CC.runBatch({ games: n, players: 4, seed: 5000, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random' });
if (mode === 'repro') {
  const res = batch(ARCH.config.rules, 10);
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null; return JSON.stringify(c); };
  const ok = res.map((g, i) => strip(g) === strip(ARCH.games[i]));
  const txt = `Reference reproduction (setting off): ${ok.filter(Boolean).length} of 10 games identical to archived Playtest 014 B (seeds 5000–5009) ` +
    `after removing simVersion/rules; ${((Date.now() - t0) / 1000).toFixed(1)}s. Not formal simulations.\nPer game: ${ok.map((v, i) => (5000 + i) + (v ? ' ok' : ' DIFF')).join(', ')}`;
  fs.writeFileSync(path.join(__dirname, 'repro.txt'), txt + '\n'); console.log(txt); process.exit(ok.every(Boolean) ? 0 : 1);
}
if (mode === 'trace') {   // observational capacity/activity trace of A seeds 5000–5019 (Playtest 015A instrumentation), verified against raw-A
  const A = JSON.parse(fs.readFileSync(path.join(__dirname, 'raw-A.json')));
  const res = batch(Object.assign({}, A.config.rules, { capTrace: 1 }), 20);
  const strip = g => { const c = JSON.parse(JSON.stringify(g)); c.simVersion = null; c.rules = null;
    for (const p of c.players) { delete p.ctDev; delete p.ctSites; for (const k of Object.keys(p.stats)) if (k.startsWith('ct_')) delete p.stats[k]; } return JSON.stringify(c); };
  const ok = res.map((g, i) => strip(g) === strip(A.games[i]));
  fs.writeFileSync(path.join(__dirname, 'trace-A-20.json'), JSON.stringify({ config: { rules: res[0].rules, games: 20, base: 5000 }, simVersion: CC.SIM_VERSION, games: res }));
  const txt = `Trace replay of A: ${ok.filter(Boolean).length} of 20 instrumented games identical to raw-A (seeds 5000–5019) after removing trace fields. Not formal simulations.`;
  fs.writeFileSync(path.join(__dirname, 'trace-verify.txt'), txt + '\n'); console.log(txt); process.exit(ok.every(Boolean) ? 0 : 1);
}
const rules = Object.assign({}, ARCH.config.rules, { charterConjure: 1 });
const res = batch(rules, 150);
fs.writeFileSync(path.join(__dirname, 'raw-A.json'), JSON.stringify({ config: { rules, games: 150, seeds: '5000–5149', base: 5000, condition: 'A' }, simVersion: CC.SIM_VERSION, games: res }));
console.log(`A: 150 games, errors ${res.filter(g => g.error).length}, mean rounds ${(res.reduce((t, g) => t + g.rounds, 0) / 150).toFixed(1)}, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
