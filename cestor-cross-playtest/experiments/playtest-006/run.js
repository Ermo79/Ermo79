#!/usr/bin/env node
/* AI Playtest 006 — The Foundation Construction Cost Experiment.
   Runs one condition over the fixed seed list and writes raw per-game summaries.
     node run.js cost1  → raw-cost1.json  (A — Control: 1 matching token per paid foundation, Playtest Edition 0.1)
     node run.js cost2  → raw-cost2.json  (B — 2 identical matching tokens per paid foundation)
     node run.js cost3  → raw-cost3.json  (C — 3 identical matching tokens per paid foundation)
   Playtest 002–005 modifications are off in every condition. Free foundations (starting foundation, abilities,
   Situation Cards) stay free. Everything else is identical: seeds 5000–5399, 4 Cestors, personalities shuffled per
   seed, random starting card, all 120 Situation Cards, 10 VP, 400-round cap. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const cond = process.argv[2];
const COST = { cost1: 1, cost2: 2, cost3: 3 }[cond];
if (!COST) { console.error('usage: node run.js cost1|cost2|cost3 [games]'); process.exit(1); }
const CONFIG = {
  experiment: 'AI Playtest 006 — The Foundation Construction Cost Experiment',
  games: 400, players: 4, firstSeed: 5000, seeds: '5000–5399 (game g uses seed 5000+g)',
  personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost: COST },
};
const N = +(process.argv[3] || CONFIG.games); CONFIG.games = N;
const t0 = Date.now();
const res = CC.runBatch({ games: CONFIG.games, players: CONFIG.players, seed: CONFIG.firstSeed, rules: CONFIG.rules,
  personalities: CONFIG.personalities, shufflePersonalities: CONFIG.shufflePersonalities, starterPolicy: CONFIG.starterPolicy });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, N === 400 ? `raw-${cond}.json` : `smoke-${cond}.json`), JSON.stringify(out));
console.log(cond, res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
