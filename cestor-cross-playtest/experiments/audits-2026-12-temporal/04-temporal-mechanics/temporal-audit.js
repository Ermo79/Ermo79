// Temporal invariants audit (runtime wrappers only; no simulator file modified).
const path = require('path'); const ROOT = path.join(__dirname, '../../../js');
for (const f of ['data.js','engine.js','situations-data.js','situations.js','ai.js','batch.js']) require(path.join(ROOT, f));
const cost = +(process.argv[2] || 1), N = +(process.argv[3] || 400);
const rules = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost: cost, citadelRate: 3 };
const C = {}; const inc = (k, n = 1) => C[k] = (C[k] || 0) + n; let ST;
class CountingSet extends Set { add(v) { if (this.has(v)) { inc('abilityRepeatSameRound'); } else inc('abilityActivations'); return super.add(v); } }
const oCit = CC.citadelExchange;
CC.citadelExchange = function (st, l, a, b) { inc('citadelCalls'); const atM = CC.citadelEligible(st, l, true); if (!atM) inc('citadelIneligibleCall'); if (l.marketSince == null || l.marketSince >= st.round) inc('citadelBeforeWait'); return oCit(st, l, a, b); };
const starterBorn = {};
for (let g = 0; g < N; g++) {
  const seed = 5000 + g;
  const cfg = CC.makeConfig({ seed, players: 4, personalities: ['Builder','Balanced','Warlord','Merchant'], starterPolicy: 'random', rules });
  { const r = CC.makeRng(5000 + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]); }
  const st = CC.newGame(cfg); ST = st; let guard = 0; const sitSeen = new Map();
  for (const l of st.lords) starterBorn[l.born] = (starterBorn[l.born] || 0) + 1;
  while (!st.over && guard++ < 10000) {
    const nextIdx = st.phase === 'ready' || st.phaseIdx === CC.PHASES.length - 1 ? 0 : st.phaseIdx + 1; const next = CC.PHASES[nextIdx];
    const declBefore = next === 'resolution' ? st.lords.filter(l => l.alive && l.decl && l.decl.type !== 'pass').length : 0;
    const guardBefore = st.players.map(p => p.guardianUsedRound === st.round ? p.guardianUses : 0);
    for (const l of st.lords) if (!(l.used instanceof CountingSet)) l.used = new CountingSet(l.used);
    if (!CC.stepPhase(st)) break;
    for (const l of st.lords) if (!(l.used instanceof CountingSet)) l.used = new CountingSet(l.used);
    // Situation activity windows: every active card must satisfy round - drawRound < duration
    for (const s of st.activeSits) { inc('sitActiveChecks'); if (st.round - s.round >= s.card.duration) inc('sitActiveTooLong'); sitSeen.set(s, Math.max(sitSeen.get(s) || 0, st.round)); }
    if (next === 'circumstance') for (const [s, last] of sitSeen) if (!st.activeSits.includes(s)) { const span = last - s.round + 1; inc('sitSpan_' + (span === s.card.duration ? 'exact' : 'short')); sitSeen.delete(s); }
    // declarations: all must be cleared after Resolution, and none may exist during Movement/Negotiation
    if (next === 'resolution') { inc('declResolvedBatches'); if (st.lords.some(l => l.decl)) inc('declNotClearedAfterResolution'); }
    if (next === 'movement' || next === 'negotiation') if (st.lords.some(l => l.alive && l.decl)) inc('declPresentOutsideWindow');
    // temporary modifiers: cleared after Movement, Defense bonus cleared after Resolution
    if (next === 'movement' && st.lords.some(l => l.moveDebuff || l.extraMove)) inc('moveModNotCleared');
    if (next === 'resolution' && st.lords.some(l => l.tempDefense)) inc('tempDefenseNotCleared');
    // Guardian: uses per Cestor per round within the limit
    for (const p of st.players) if (p.guardianUsedRound === st.round) { const lim = Math.max(1, CC.sitLast ? (CC.sitLast(st, 'guardianLimit', p) || 1) : 1); if (p.guardianUses > lim) inc('guardianOverLimit'); }
    // marketplace: Lords at market have marketSince set to arrival round
    for (const l of st.lords) if (l.alive && l.L === 1 && l.marketSince == null && CC.MARKET && CC.MARKET.some(m => m.x === l.x && m.y === l.y)) inc('atMarketWithoutArrival');
    inc('phaseChecks');
  }
}
console.log('cost', cost, JSON.stringify(C)); console.log('starter born rounds', JSON.stringify(starterBorn));
