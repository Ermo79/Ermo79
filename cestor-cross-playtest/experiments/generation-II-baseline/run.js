#!/usr/bin/env node
/* Generation II baseline validation (corrected temporal mechanics).
   Six conditions × 400 four-Cestor games, seeds 5000–5399, everything else identical to AI Playtest 007.
     G1 cost 1, 3:1  (original economic control)       ↔ Generation I PT007 A1
     G2 cost 1, 6:1  (moderate exchange candidate)     ↔ PT007 A3
     G3 cost 1, 8:1  (preferred exchange candidate)    ↔ PT007 A4
     G4 cost 1, 10:1 (high exchange candidate)         ↔ PT007 A5
     G5 cost 2, 3:1  (foundation cost comparison)      ↔ PT007 B1
     G6 cost 2, 6:1  (combined economic candidate)     ↔ PT007 B3
   Experimental economic configurations are measured only; none is adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { G1: [1, 3, 'A1'], G2: [1, 6, 'A3'], G3: [1, 8, 'A4'], G4: [1, 10, 'A5'], G5: [2, 3, 'B1'], G6: [2, 6, 'B3'] };
const cond = process.argv[2];
if (!COND[cond]) { console.error('usage: node run.js G1..G6 [games]'); process.exit(1); }
const [foundationCost, citadelRate, gen1] = COND[cond];
const CONFIG = {
  experiment: 'Generation II baseline validation', condition: cond, generationI: 'playtest-007/raw-' + gen1 + '.json',
  games: 400, players: 4, firstSeed: 5000, seeds: '5000–5399 (game g uses seed 5000+g)',
  personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost, citadelRate },
};
const N = +(process.argv[3] || CONFIG.games); CONFIG.games = N;
const t0 = Date.now();
const res = CC.runBatch({ games: N, players: CONFIG.players, seed: CONFIG.firstSeed, rules: CONFIG.rules,
  personalities: CONFIG.personalities, shufflePersonalities: CONFIG.shufflePersonalities, starterPolicy: CONFIG.starterPolicy });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, N === 400 ? `raw-${cond}.json` : `smoke-${cond}.json`), JSON.stringify(out));
console.log(cond, JSON.stringify({ foundationCost, citadelRate }), res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
