#!/usr/bin/env node
/* AI Playtest 008 — The Municipal Acceleration Experiment (Generation II simulator).
   Independent variable: rules.foundationLimit = maximum ordinary paid foundations per Cestor per Development
   (cumulative across all of that Cestor's settlements, no carry-over; 0 = unlimited).
     A unlimited (control; must reproduce Generation II G1 game for game)   B 12   C 8   D 4
   Fixed: foundation cost 1, Citadel 3:1, 400 four-Cestor games, seeds 5000–5399, everything else as Generation II G1.
   The limit is experimental and is not adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { A: 0, B: 12, C: 8, D: 4 };
const cond = process.argv[2];
if (!(cond in COND)) { console.error('usage: node run.js A|B|C|D [games]'); process.exit(1); }
const CONFIG = {
  experiment: 'AI Playtest 008 — Municipal Acceleration', condition: cond, foundationLimit: COND[cond] || 'unlimited',
  control: '../generation-II-baseline/raw-G1.json', games: 400, players: 4, firstSeed: 5000, seeds: '5000–5399 (game g uses seed 5000+g)',
  personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0,
    foundationCost: 1, citadelRate: 3, foundationLimit: COND[cond] },
};
const N = +(process.argv[3] || CONFIG.games); CONFIG.games = N;
const t0 = Date.now();
const res = CC.runBatch({ games: N, players: CONFIG.players, seed: CONFIG.firstSeed, rules: CONFIG.rules,
  personalities: CONFIG.personalities, shufflePersonalities: CONFIG.shufflePersonalities, starterPolicy: CONFIG.starterPolicy });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, N === 400 ? `raw-${cond}.json` : `smoke-${cond}.json`), JSON.stringify(out));
console.log(cond, 'limit', COND[cond] || 'unlimited', res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
