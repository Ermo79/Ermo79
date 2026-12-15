#!/usr/bin/env node
/* AI Playtest 007 — The Citadel Exchange Rate Experiment (2 × 5 factorial).
   Runs one condition over the fixed seed list and writes raw per-game summaries.
     node run.js A1 … A5   → foundation cost 1 with Citadel rates 3, 4, 6, 8, 10 : 1
     node run.js B1 … B5   → foundation cost 2 with Citadel rates 3, 4, 6, 8, 10 : 1
   A1 is the Rulebook control (Playtest Edition 0.1); B1 is Playtest 006 Cost 2.
   Playtest 002–005 modifications are off. Situation Card exchange rates (#097 1:1, #098 2:1, #102 4:1) are absolute
   and unchanged. Everything else is identical: seeds 5000–5399, 4 Cestors, personalities shuffled per seed,
   random starting card, all 120 Situation Cards, 10 VP, 400-round cap. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const RATES = [3, 4, 6, 8, 10];
const COND = {};
RATES.forEach((r, i) => { COND['A' + (i + 1)] = { foundationCost: 1, citadelRate: r }; COND['B' + (i + 1)] = { foundationCost: 2, citadelRate: r }; });
const cond = process.argv[2];
if (!COND[cond]) { console.error('usage: node run.js A1..A5|B1..B5 [games]'); process.exit(1); }
const CONFIG = {
  experiment: 'AI Playtest 007 — The Citadel Exchange Rate Experiment',
  condition: cond, games: 400, players: 4, firstSeed: 5000, seeds: '5000–5399 (game g uses seed 5000+g)',
  personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: Object.assign({ vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0 }, COND[cond]),
};
const N = +(process.argv[3] || CONFIG.games); CONFIG.games = N;
const t0 = Date.now();
const res = CC.runBatch({ games: CONFIG.games, players: CONFIG.players, seed: CONFIG.firstSeed, rules: CONFIG.rules,
  personalities: CONFIG.personalities, shufflePersonalities: CONFIG.shufflePersonalities, starterPolicy: CONFIG.starterPolicy });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, N === 400 ? `raw-${cond}.json` : `smoke-${cond}.json`), JSON.stringify(out));
console.log(cond, JSON.stringify(COND[cond]), res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
