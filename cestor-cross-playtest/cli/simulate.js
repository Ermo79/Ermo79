#!/usr/bin/env node
/* Headless batch runner:  node cli/simulate.js --games 50 --players 4 --vp 10 --sit deck --sits
   Single verbose game:     node cli/simulate.js --games 1 --log --seed 42 */
const path = require('path');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', 'js', f));
const CC = globalThis.CC;
const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const games = +opt('games', 20), players = +opt('players', 4), seed = +opt('seed', 1000);
const rules = { vpTarget: +opt('vp', 10), maxRounds: +opt('max', 400), situationMode: opt('sit', 'deck'), initiateOrdinaryMin: +opt('initmin', 0), remoteCitadel: +opt('remote', 0), magicInitiateReduce: +opt('magic', 0), universalInitiate: +opt('universal', 0), foundationCost: +opt('fcost', 1), citadelRate: +opt('rate', 3) };
const pers = opt('pers', 'Balanced,Builder,Warlord,Merchant').split(',');
if (opt('log', false)) {
  const st = CC.newGame(CC.makeConfig({ players, seed, log: true, rules, personalities: pers, starterPolicy: opt('starter', 'smart') }));
  const maxR = +opt('rounds', rules.maxRounds);
  while (!st.over && st.round < maxR) CC.stepRound(st);
  for (const e of st.log) console.log(`[R${e.r} ${e.ph}] ${e.t}`);
  console.log(JSON.stringify(CC.summary(st), null, 1));
  process.exit(0);
}
const t0 = Date.now();
const res = CC.runBatch({ games, players, seed, rules, personalities: pers, shufflePersonalities: !!opt('shuffle', false), starterPolicy: opt('starter', 'smart') });
const A = CC.analyze(res);
console.log(`${games} games in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
const show = (title, rows) => { console.log('\n' + title); console.table(rows.map(r => ({ key: r.key, n: r.n, 'win%': r.winPct, vp: r.vp && +r.vp.toFixed(2), 'charter%': r.charterPct, firstCharter: r.firstCharter, 'city%': r.cityPct, firstCity: r.firstCity, 'prod/rnd': r.produced && +r.produced.toFixed(2), deaths: r.deaths && +r.deaths.toFixed(2), kills: r.kills && +r.kills.toFixed(2) }))); };
console.log({ finished: A.finished, capped: A.capped, errors: A.errors.length, rounds: A.roundsWon, firstCestorWin: A.firstCestorWin, vpMaxAvg: A.vpMaxAvg });
if (A.errors.length) console.log(A.errors[0].error);
show('By class', A.byClass); show('By personality', A.byPersonality); show('By seat', A.bySeat);
if (opt('arch', false)) { show('By archetype', A.byArchetype); show('By start institution', A.byStartInst); }
console.log('\nPer-game totals', A.perGame);
console.log('\nNever-used abilities:', A.neverUsed.length, A.neverUsed.slice(0, 60));
if (opt('sits', false) && A.situations) {
  const rows = Object.entries(A.situations).map(([n, v]) => ({ n: +n, title: CC.SITUATION_DECK.find(c => c.n === +n).title, reveals: v.reveals,
    'none%': v.reveals ? Math.round(100 * v.noEligible / v.reveals) : 0, 'favWin%': v.high ? Math.round(100 * v.highWon / v.high) : '', 'penWin%': v.low ? Math.round(100 * v.lowWon / v.low) : '' }));
  console.log('\nSituation cards'); console.table(rows.sort((a, b) => a.n - b.n));
}
