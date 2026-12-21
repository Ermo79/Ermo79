#!/usr/bin/env node
/* AI Playtest 011 — Revised Municipal Upkeep and Construction Capacity (Generation II simulator, screening).
   A = Town upkeep 2 / City 5 / Village 0, unlimited construction; B = the same with construction allowance 8.
   RU = reproduction of Playtest 010 (upkeep 3/5, unlimited); RL = reproduction of Playtest 008 condition C (allowance 8, no upkeep).
   Fixed: municipal production 100%, cost 1, Citadel 3:1, Playtest 010 payment policy and shortfall convention, 150 four-Cestor
   games, seeds 5000–5149. Archived comparisons: G1 control, Playtest 008 allowance 8, Playtest 009 50%, Playtest 010 upkeep 3/5. Not adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { A: [2, 5, 0], B: [2, 5, 8], RU: [3, 5, 0], RL: [0, 0, 8] };   // [townUpkeep, cityUpkeep, foundationLimit]
const cond = process.argv[2];
if (!(cond in COND)) { console.error('usage: node run.js A|B|RU|RL [games]'); process.exit(1); }
const N = +(process.argv[3] || 150), [tu, cu, lim] = COND[cond];
const CONFIG = { experiment: 'AI Playtest 011 — Revised Upkeep and Construction Capacity', condition: cond, townUpkeep: tu, cityUpkeep: cu, foundationLimit: lim, games: N, players: 4,
  firstSeed: 5000, seeds: `5000–${5000 + N - 1}`, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  paymentPolicy: 'Playtest 010: token by token, AI.chooseLosses (largest surplus over tokens reserved for intended foundations)',
  shortfall: 'Playtest 010 convention: surrender available tokens; shortfall recorded, no penalty',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0,
    foundationCost: 1, citadelRate: 3, foundationLimit: lim, municipalRate: 1, townUpkeep: tu, cityUpkeep: cu } };
const t0 = Date.now();
const res = CC.runBatch({ games: N, players: 4, seed: 5000, rules: CONFIG.rules, personalities: CONFIG.personalities, shufflePersonalities: true, starterPolicy: 'random' });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, `raw-${cond}.json`), JSON.stringify(out));
console.log(cond, 'upkeep', tu + '/' + cu, 'limit', lim || 'none', res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
