#!/usr/bin/env node
/* AI Playtest 003 — The Citadel Accessibility Experiment.
   Runs one condition over the fixed seed list and writes raw per-game summaries.
     node run.js control        → raw-control.json       (remoteCitadel 0: Playtest Edition 0.1 rules)
     node run.js experimental   → raw-experimental.json  (remoteCitadel 1: Early Remote Citadel Access; Playtest 002 modification off)
   Everything else is identical: seeds 5000–5399, 4 Cestors, personalities shuffled per seed, random starting card,
   all 120 Situation Cards, 10 VP. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const cond = process.argv[2];
if (!['control', 'experimental'].includes(cond)) { console.error('usage: node run.js control|experimental'); process.exit(1); }
const CONFIG = {
  experiment: 'AI Playtest 003 — The Citadel Accessibility Experiment',
  games: 400, players: 4, firstSeed: 5000, seeds: '5000–5399 (game g uses seed 5000+g)',
  personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: cond === 'experimental' ? 1 : 0 },
};
const t0 = Date.now();
const res = CC.runBatch({ games: CONFIG.games, players: CONFIG.players, seed: CONFIG.firstSeed, rules: CONFIG.rules,
  personalities: CONFIG.personalities, shufflePersonalities: CONFIG.shufflePersonalities, starterPolicy: CONFIG.starterPolicy });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, `raw-${cond}.json`), JSON.stringify(out));
console.log(cond, res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length);
