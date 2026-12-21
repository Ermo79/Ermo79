#!/usr/bin/env node
/* Playtest 008 preliminary municipal acceleration audit — read-only reconstruction of multi-City rounds.
   usage: node reconstruct.js <gen1|gen2> <foundationCost> <citadelRate> <gameIndex> [minCities=6]
   Replays game <gameIndex> (seed 5000+g) with the chosen simulator and the Playtest 007 / Generation II configuration,
   wraps the AI's development-construction step and reports, for every Cestor-round in which >= minCities Cities were
   completed, the state before the round's Development, before construction, and every installation, Charter and City. */
const path = require('path');
const [gen, cost, rate, gi, minC] = process.argv.slice(2);
const dir = gen === 'gen1' ? path.join(__dirname, '..', '..', '..', 'versions', 'generation-I', 'js') : path.join(__dirname, '..', '..', '..', 'js');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(dir, f));
const g = +gi, MIN = +(minC || 6);
const rules = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost: +cost, citadelRate: +rate };
const cfg = CC.makeConfig({ players: 4, seed: 5000 + g, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random' });
{ const r = CC.makeRng(5000 + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]); }
const tot = t => CC.RES.reduce((a, r) => a + t[r], 0);
const snap = (st, p) => {
  const own = st.settlements.filter(s => s.owner === p.idx);
  const towns = own.filter(s => s.chartered && s.kind !== 'city');
  return { treasury: tot(p.treasury), byType: Object.assign({}, p.treasury), vp: p.vp,
    towns: towns.length, townMissing: towns.map(s => 8 - CC.settlementTypes(s).size).sort((a, b) => a - b),
    villages: own.filter(s => s.kind === 'village' && !s.chartered).length, cities: own.filter(s => s.kind === 'city').length,
    lords: st.lords.filter(l => l.alive && l.owner === p.idx).length,
    restingLords: st.lords.filter(l => l.alive && l.owner === p.idx && (l.resting || l.born === st.round)).length,
    conjuring: p.conjuring.length, capacity: CC.capacity(st, p),
    townMissingTypes: (() => { const m = {}; for (const s of towns) for (const r of CC.RES) if (!CC.settlementTypes(s).has(r)) m[r] = (m[r] || 0) + 1; return m; })(),
    citadelExchanges: (p.stats && p.stats.citadelExchanges) || 0 };
};
const st = CC.newGame(cfg);
const rec = {}; let cur = null;
const AI = CC.AI;
const oDev = CC.development || null;
// wrap production to capture start-of-Development treasury (the engine calls the local produce(); wrap via AI.devEducation, which runs right after production)
const oEdu = AI.devEducation, oBuild = AI.devBuild, oInst = CC.installFoundation, oPet = CC.petitionCharter, oSit = AI.devSituations, oAb = AI.devAbilities;
const preDev = {};
const startRound = {};
// capture "before the Development" at the start of each round's development phase via a phase hook: we snapshot at Movement of the previous round end is unreliable; use devEducation (after production) and record production separately
AI.devEducation = function (st, p) { const k = st.round + ':' + p.idx; if (!preDev[k]) preDev[k] = { afterProd: snap(st, p), prodThisDev: tot(p.treasury) - (startRound[k] != null ? startRound[k] : tot(p.treasury)) }; return oEdu.apply(this, arguments); };
AI.devAbilities = function (st, p) { cur = { st, p, phase: 'ability' }; const r = oAb.apply(this, arguments); cur = null; return r; };
AI.devSituations = function (st, p) { cur = { st, p, phase: 'situation' }; const r = oSit.apply(this, arguments); cur = null; return r; };
CC.installFoundation = function (st, p, s, res, free) {
  const before = !!s.cityAwarded, wasTown = s.chartered, typesBefore = CC.settlementTypes(s).size;
  const ok = oInst.apply(this, arguments);
  if (ok) { const k = st.round + ':' + p.idx; (rec[k] = rec[k] || { inst: [], charters: [], cities: [] }).inst.push({ res, free: free || false, phase: cur && cur.p === p ? cur.phase : 'build', town: wasTown, typesBefore, settlementId: s.id });
    if (!before && s.cityAwarded) rec[k].cities.push({ settlementId: s.id, charteredAt: s.charteredAt, chartedThisRound: s.charteredAt === st.round, foundedAt: s.founded }); }
  return ok;
};
const oEx = CC.citadelExchange, exLords = {};
CC.citadelExchange = function (st, l) { const ok = oEx.apply(this, arguments); if (ok) { const k = st.round + ':' + l.owner; (exLords[k] = exLords[k] || {})[l.id] = { born: l.born, marketSince: l.marketSince, starting: l.born === 0 }; } return ok; };
CC.petitionCharter = function (st, p, s) { const ok = oPet.apply(this, arguments); if (ok) { const k = st.round + ':' + p.idx; (rec[k] = rec[k] || { inst: [], charters: [], cities: [] }).charters.push(s.id); } return ok; };
AI.devBuild = function (st, p) { const k = st.round + ':' + p.idx; (preDev[k] = preDev[k] || {}).preBuild = snap(st, p); cur = { st, p, phase: 'build' }; const r = oBuild.apply(this, arguments); cur = null; preDev[k].postBuild = snap(st, p); return r; };
// start-of-round treasury: snapshot when the circumstance phase begins (stepPhase advances phases; poll each step)
const roundSnaps = {};
let lastRound = -1;
while (!st.over && st.round <= 400) {
  if (st.round !== lastRound) { lastRound = st.round; for (const p of st.players) { roundSnaps[st.round + ':' + p.idx] = snap(st, p); startRound[st.round + ':' + p.idx] = tot(p.treasury); } }
  CC.stepPhase(st);
}
const out = [];
for (const p of st.players) {
  const c = {}; (p.cityRounds || []).forEach(r => c[r] = (c[r] || 0) + 1);
  for (const [r, n] of Object.entries(c)) if (n >= MIN) {
    const k = r + ':' + p.idx, R = rec[k] || { inst: [], charters: [], cities: [] };
    out.push({ engine: CC.SIM_VERSION, game: g, seed: 5000 + g, cestor: p.idx, personality: p.personality, startArch: CC.archById(p.startArch).name, round: +r, citiesThisRound: n,
      gameRounds: st.round, winner: st.winner === p.idx, vpAfter: preDev[k] && preDev[k].postBuild ? preDev[k].postBuild.vp : null,
      startOfRound: roundSnaps[k], afterProduction: preDev[k] && preDev[k].afterProd, productionThisDevelopment: preDev[k] && preDev[k].prodThisDev, beforeConstruction: preDev[k] && preDev[k].preBuild, afterConstruction: preDev[k] && preDev[k].postBuild,
      paidFoundations: R.inst.filter(i => !i.free).length, freeFoundations: R.inst.filter(i => i.free).map(i => i.free + '@' + i.phase),
      foundationsInTowns: R.inst.filter(i => i.town).length, foundationsInVillages: R.inst.filter(i => !i.town).length,
      chartersThisRound: R.charters.length, citadelExchangesThisRound: preDev[k] && preDev[k].preBuild ? preDev[k].preBuild.citadelExchanges - roundSnaps[k].citadelExchanges : null,
      citiesViaVillageCharter: n - R.cities.length,
      exchangingLords: Object.values(exLords[k] || {}).map(x => ({ born: x.born, arrivedMarket: x.marketSince, ageAtExchange: +r - x.born, starting: x.starting,
        reachedMarketOnlyByActingInBirthRound: !x.starting && x.marketSince != null && x.marketSince <= x.born })), citiesFromTownsCharteredEarlier: R.cities.filter(x => !x.chartedThisRound).length,
      citiesFromTownsCharteredThisRound: R.cities.filter(x => x.chartedThisRound).length, cityTownAges: R.cities.map(x => +r - x.charteredAt) });
  }
}
console.log(JSON.stringify(out, null, 1));
