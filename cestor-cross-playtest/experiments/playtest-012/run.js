#!/usr/bin/env node
/* AI Playtest 012 — Municipal Economy Confirmation (Generation II simulator, extended confirmation).
   A = Town upkeep 2 / City 5 / Village 0, unlimited construction; B = the same with construction allowance 8.
   Extension: seeds 5150–5399 (250 games) appended to the Playtest 011 batches (5000–5149). R0 = G1 control rules (checks seed offsets).
   Fixed: municipal production 100%, cost 1, Citadel 3:1, Playtest 010 payment policy and shortfall convention, four Cestors.
   Usage: node run.js A|B|R0 [games=250] [firstSeed=5150] [tag].
   Seeding: CC.runBatch derives each game's personality shuffle from the batch base seed and the game index
   (makeRng(base + 7·g + 3)). To reproduce games 151–400 of the archived 5000-based batches exactly, the extension runs as
   indices g = firstSeed − 5000 … of a batch with base 5000, using the same per-game steps as CC.runBatch (no engine change). Archived: G1 control and allowance 8 (Playtest 008). Not adopted. */
const path = require('path'), fs = require('fs');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const COND = { A: [2, 5, 0], B: [2, 5, 8], R0: [0, 0, 0] };   // [townUpkeep, cityUpkeep, foundationLimit]
const cond = process.argv[2];
if (!(cond in COND)) { console.error('usage: node run.js A|B|R0 [games] [firstSeed] [tag]'); process.exit(1); }
const N = +(process.argv[3] || 250), S0 = +(process.argv[4] || 5150), TAG = process.argv[5] || cond, [tu, cu, lim] = COND[cond];
const CONFIG = { experiment: 'AI Playtest 012 — Municipal Economy Confirmation', condition: cond, townUpkeep: tu, cityUpkeep: cu, foundationLimit: lim, games: N, players: 4,
  firstSeed: S0, seeds: `${S0}–${S0 + N - 1}`, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], shufflePersonalities: true, starterPolicy: 'random',
  paymentPolicy: 'Playtest 010: token by token, AI.chooseLosses (largest surplus over tokens reserved for intended foundations)',
  shortfall: 'Playtest 010 convention: surrender available tokens; shortfall recorded, no penalty',
  rules: { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0,
    foundationCost: 1, citadelRate: 3, foundationLimit: lim, municipalRate: 1, townUpkeep: tu, cityUpkeep: cu } };
const t0 = Date.now();
const BASE = 5000, opts = { players: 4, rules: CONFIG.rules, personalities: CONFIG.personalities, shufflePersonalities: true, starterPolicy: 'random' }, res = [];
for (let g = S0 - BASE; g < S0 - BASE + N; g++) {   // mirrors CC.runBatch(opts with seed BASE) for game index g
  const cfg = CC.makeConfig(Object.assign({}, opts, { seed: BASE + g, log: false }));
  const r = CC.makeRng(BASE + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]);
  try { const st = CC.newGame(cfg); CC.runToEnd(st); res.push(CC.summary(st)); } catch (e) { res.push({ error: String(e && e.stack || e), seed: BASE + g }); }
}
const out = { condition: cond, config: CONFIG, simVersion: CC.SIM_VERSION, seconds: (Date.now() - t0) / 1000, games: res };
fs.writeFileSync(path.join(__dirname, `raw-${TAG}.json`), JSON.stringify(out));
console.log(TAG, 'seeds', CONFIG.seeds, 'upkeep', tu + '/' + cu, 'limit', lim || 'none', res.length, 'games', out.seconds.toFixed(1) + 's', 'errors', res.filter(r => r.error).length, 'capped', res.filter(r => r.capped).length);
