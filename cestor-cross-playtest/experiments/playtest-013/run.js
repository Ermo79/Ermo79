#!/usr/bin/env node
/* AI Playtest 013 — Institutional Education and Diversification (Generation II, educational diagnostic and behavioural screening).
   Baseline (approved provisional, Playtest 012 condition B): upkeep Town 2 / City 5 / Village 0, allowance 8, production 100%.
   C = original AI (diagnostic re-run with rules.eduTrace = 1, output-only instrumentation); S = specialization strategy;
   D = diversification strategy (rules.aiEduStrategy). Batch seeding: CC.runBatch with base seed 5000 (game g = seed 5000 + g,
   personality shuffle makeRng(5000 + 7g + 3)), the procedure established in Playtest 012. Not adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { C: [0, 1], S: ['specialize', 1], D: ['diversify', 1], R: [0, 0] };   // [aiEduStrategy, eduTrace]
const cond = process.argv[2];
if (!(cond in COND)) { console.error('usage: node run.js C|S|D|R [games]'); process.exit(1); }
const N = +(process.argv[3] || 150), [strat, trace] = COND[cond];
const CONFIG = { experiment: 'AI Playtest 013 — Institutional Education and Diversification', condition: cond, aiEduStrategy: strat, eduTrace: trace, games: N, players: 4,
  firstSeed: 5000, seeds: `5000–${5000 + N - 1}`, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0,
    foundationCost: 1, citadelRate: 3, foundationLimit: 8, municipalRate: 1, townUpkeep: 2, cityUpkeep: 5, aiEduStrategy: strat, eduTrace: trace } };
const t0 = Date.now();
const res = CC.runBatch({ games: N, players: 4, seed: 5000, rules: CONFIG.rules, personalities: CONFIG.personalities, shufflePersonalities: true, starterPolicy: 'random' });
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, `raw-${cond}.json`), JSON.stringify(out));
console.log(cond, 'strategy', strat || 'original', 'trace', trace, res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
