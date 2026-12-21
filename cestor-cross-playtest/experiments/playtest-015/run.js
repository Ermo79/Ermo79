#!/usr/bin/env node
/* AI Playtest 015 — Educational Rewards: Municipal Service (Generation II, behavioural and reward screening).
   Baseline (approved provisional, Playtest 012 condition B) with Playtest 014 condition B protected educational
   diversification (aiEduStrategy 'diversify', eduGate 'division') in every condition.
   R = service disabled (reproduction of archived Playtest 014 B); M = Municipal Service AI, no reward (rules.aiMuniService);
   A = service AI + production reward (muniServiceReward 'production'); B = service AI + upkeep reward ('upkeep').
   Batch seeding: CC.runBatch with base seed 5000 (game g = seed 5000 + g, personality shuffle makeRng(5000 + 7g + 3)). Not adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { R: [0, 0], M: [1, 0], A: [1, 'production'], B: [1, 'upkeep'] };   // [aiMuniService, muniServiceReward]
const cond = process.argv[2];
if (!(cond in COND)) { console.error('usage: node run.js R|M|A|B [games]'); process.exit(1); }
const N = +(process.argv[3] || 150), [svc, reward] = COND[cond];
const CONFIG = { experiment: 'AI Playtest 015 — Educational Rewards: Municipal Service', condition: cond, aiMuniService: svc, muniServiceReward: reward, games: N, players: 4,
  firstSeed: 5000, seeds: `5000–${5000 + N - 1}`, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0,
    foundationCost: 1, citadelRate: 3, foundationLimit: 8, municipalRate: 1, townUpkeep: 2, cityUpkeep: 5,
    aiEduStrategy: 'diversify', eduGate: 'division', eduTrace: 1, aiMuniService: svc, muniServiceReward: reward } };
const t0 = Date.now();
const res = CC.runBatch({ games: N, players: 4, seed: 5000, rules: CONFIG.rules, personalities: CONFIG.personalities, shufflePersonalities: true, starterPolicy: 'random' });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, `raw-${cond}.json`), JSON.stringify(out));
console.log(cond, 'service', svc, 'reward', reward || 'none', res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
