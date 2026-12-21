#!/usr/bin/env node
/* AI Playtest 010 — The Municipal Upkeep Experiment (Generation II simulator, screening).
   Independent variable: recurring municipal upkeep (rules.townUpkeep = 3, rules.cityUpkeep = 5 tokens per Development,
   paid immediately after production, from the Development after charter / completion; provisional shortfall convention:
   surrender what is available, no debt or penalty). Condition U = upkeep; R = 100% no-upkeep reproduction check.
   Fixed: unlimited construction, cost 1, Citadel 3:1, municipal production 100%, 150 four-Cestor games, seeds 5000–5149.
   Archived comparisons (reused): G1 control (Playtest 008 condition A), Playtest 009 50% and 25%. Not adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { U: [3, 5], R: [0, 0] };
const cond = process.argv[2];
if (!(cond in COND)) { console.error('usage: node run.js U|R [games]'); process.exit(1); }
const N = +(process.argv[3] || 150);
const CONFIG = { experiment: 'AI Playtest 010 — Municipal Upkeep', condition: cond, townUpkeep: COND[cond][0], cityUpkeep: COND[cond][1], games: N, players: 4,
  firstSeed: 5000, seeds: `5000–${5000 + N - 1}`, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  paymentPolicy: 'token by token, AI.chooseLosses: discipline with the largest surplus over tokens reserved for intended foundations',
  shortfall: 'surrender available tokens; shortfall recorded and forgiven (screening convention only)',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0,
    foundationCost: 1, citadelRate: 3, foundationLimit: 0, municipalRate: 1, townUpkeep: COND[cond][0], cityUpkeep: COND[cond][1] } };
const t0 = Date.now();
const res = CC.runBatch({ games: N, players: 4, seed: 5000, rules: CONFIG.rules, personalities: CONFIG.personalities, shufflePersonalities: true, starterPolicy: 'random' });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, `raw-${cond}.json`), JSON.stringify(out));
console.log(cond, 'upkeep', COND[cond].join('/'), res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
