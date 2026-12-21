#!/usr/bin/env node
/* AI Playtest 009 — The Municipal Production Experiment (Generation II simulator, screening).
   Independent variable: rules.municipalRate = share of automatic production from chartered Towns and Cities
   (deterministic fractional accumulation per Cestor and discipline). Village (Lord) production, ability and
   Situation grants are not scaled.  A 75%   B 50%   C 25%.  Control (100%) = Generation II G1, reused via the
   Playtest 008 control (identical to G1 in 400/400 games), seeds 5000–5149, after a reproduction check.
   Fixed: unlimited construction, cost 1, Citadel 3:1, 150 four-Cestor games, seeds 5000–5149. Not adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { A: 0.75, B: 0.5, C: 0.25, R: 1 };   // R = reproduction check at 100%
const cond = process.argv[2];
if (!(cond in COND)) { console.error('usage: node run.js A|B|C|R [games]'); process.exit(1); }
const N = +(process.argv[3] || 150);
const CONFIG = { experiment: 'AI Playtest 009 — Municipal Production', condition: cond, municipalRate: COND[cond], games: N, players: 4,
  firstSeed: 5000, seeds: `5000–${5000 + N - 1}`, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0,
    foundationCost: 1, citadelRate: 3, foundationLimit: 0, municipalRate: COND[cond] } };
const t0 = Date.now();
const res = CC.runBatch({ games: N, players: 4, seed: 5000, rules: CONFIG.rules, personalities: CONFIG.personalities, shufflePersonalities: true, starterPolicy: 'random' });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, `raw-${cond}.json`), JSON.stringify(out));
console.log(cond, 'rate', COND[cond], res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
