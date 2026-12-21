/* Cestor Cross — mechanical effects of the 120 Situation Cards (Version Three).
   Card text lives in situations-data.js (generated from the manuscript). Each entry here
   implements that card's instructions through hooks the engine queries. `note` records an
   interpretation, or why a card has no effect in the simulation (e.g. Axisseer disabled). */
(function () {
  const CC = globalThis.CC = globalThis.CC || {};
  const has = (l, inst) => (l.stamps[inst] || 0) > 0;
  const living = (st, p) => st.lords.filter(l => l.alive && l.owner === p.idx);
  const withStamp = inst => st => st.players.filter(p => living(st, p).some(l => has(l, inst)));
  const enrolledAt = inst => st => st.players.filter(p => living(st, p).some(l => l.study && l.study.inst === inst));
  const allP = st => st.players.slice();
  const withLord = st => st.players.filter(p => living(st, p).length);
  const chartered = st => st.players.filter(p => st.settlements.some(s => s.owner === p.idx && s.chartered));
  // marketplace eligibility; under the experimental Early Remote Citadel Access, remote eligibility also qualifies
  const atMarket = st => st.players.filter(p => living(st, p).some(l => CC.citadelEligible(st, l, true)) || CC.remoteEligible(st, p, true));
  const producing = res => st => st.players.filter(p => CC.ordinarilyProduces(st, p, res));
  const devCells = n => st => st.players.filter(p => st.settlements.some(s => s.owner === p.idx && s.kind !== 'ghost' && CC.ringRoom(st, s) >= n));
  const spellOf = l => { const w = CC.archById(l.arch).wedges.Observatory; return w && has(l, 'Observatory') ? w : null; };
  const counterOf = l => l.arch === 9 && has(l, 'Library');

  // selection of a single Lord by its Cestor (AI choice)
  function pick(st, s, who, filter, good) {
    const p = st.players[s[who]]; if (!p) return;
    const id = CC.AI.pickLordForSituation(st, p, living(st, p).filter(filter), good);
    if (id != null) { s[who === 'high' ? 'lordHigh' : 'lordLow'] = id; CC.log(st, `  ${p.name} selects ${CC.lordName(st, st.lords.find(l => l.id === id))}.`, 'situation', p.idx); }
  }
  const gainRes = (st, p, res, n) => { if (!p) return; p.treasury[res] += n; CC.pstat(p, 'sitGain', n); CC.pstat(p, 'sitGain_' + res, n); CC.log(st, `  ${p.name} receives ${n} ${res}.`, 'situation', p.idx); };
  const loseRes = (st, p, res, n) => { if (!p) return; const lost = CC.forfeit(st, p, res, n); CC.pstat(p, 'sitLoss', lost); CC.pstat(p, 'sitLoss_' + res, lost); CC.log(st, `  ${p.name} returns ${lost} ${res}${lost < n ? ' (all available after protections)' : ''}.`, 'situation', p.idx); };
  const gainChoice = (st, p, n) => { if (!p) return; const list = CC.AI.chooseGains(st, p, n); list.forEach(r => { p.treasury[r]++; CC.pstat(p, 'sitGain_' + r); }); CC.pstat(p, 'sitGain', list.length); CC.log(st, `  ${p.name} receives ${CC.fmtList(list)}.`, 'situation', p.idx); };
  const loseChoice = (st, p, n) => { if (!p) return; const list = CC.AI.chooseLosses(st, p, n); list.forEach(r => { p.treasury[r]--; CC.pstat(p, 'sitLoss_' + r); }); CC.pstat(p, 'sitLoss', list.length); CC.log(st, `  ${p.name} returns ${list.length ? CC.fmtList(list) : 'nothing (treasury empty)'}.`, 'situation', p.idx); };
  const P = (st, s, who) => st.players[s[who]];

  // production helpers: ctx = { p, s (settlement), lord (village sponsor or null), chartered, amt }
  const plusPerSource = res => (st, s, c) => { if (c.amt[res] > 0) c.amt[res] += 1; };
  const doubleRes = (res, who) => (st, s, c) => { if ((!who || c.p.idx === s[who]) && c.amt[res] > 0) c.amt[res] *= 2; };
  const lordStampPlus = (inst, res) => (st, s, c) => { if (c.lord && has(c.lord, inst) && c.amt[res] > 0) c.amt[res] += 1; };
  const ban = (res, who) => (st, s, c) => (!who || c.p.idx === s[who]) ? [].concat(res) : [];

  const E = {
    // ---------------- Stadium
    1: { moveMul: (st, s, l) => has(l, 'Stadium') ? 2 : 1 },
    2: { prod: plusPerSource('Athleticism') },
    3: { edu: (st, s, l, inst) => inst === 'Stadium' ? 'block' : 0 },
    4: { roll: withStamp('Stadium'), high: true, reveal: (st, s) => pick(st, s, 'high', l => has(l, 'Stadium'), true), combat: (st, s, l, k) => k === 'attack' && l.id === s.lordHigh ? 3 : 0 },
    5: { roll: withStamp('Stadium'), high: true, reveal: (st, s) => gainRes(st, P(st, s, 'high'), 'Athleticism', 4) },
    6: { roll: withStamp('Stadium'), low: true, reveal: (st, s) => pick(st, s, 'low', l => has(l, 'Stadium'), false), noStadiumMove: (st, s, l) => l.id === s.lordLow },
    7: { ban: (st, s, l, inst) => inst === 'Stadium' },
    8: { roll: withStamp('Stadium'), high: true, low: true, reveal: (st, s) => { pick(st, s, 'high', l => has(l, 'Stadium'), true); pick(st, s, 'low', l => has(l, 'Stadium'), false); }, move: (st, s, l) => (l.id === s.lordHigh ? 3 : 0) + (l.id === s.lordLow ? -2 : 0) },
    // ---------------- Library
    9: { edu: (st, s, l, inst) => inst === 'Library' ? 1 : 0, note: 'Double progress is modelled as one extra Development of progress; a Lord still completes only one level per Development.' },
    10: { prod: plusPerSource('Knowledge') },
    11: { combat: (st, s, l, k) => k === 'defense' && has(l, 'Library') ? 1 : 0 },
    12: { roll: withStamp('Library'), high: true, reveal: (st, s) => pick(st, s, 'high', l => has(l, 'Library'), true), combat: (st, s, l, k) => k === 'defense' && l.id === s.lordHigh ? 3 : 0 },
    13: { roll: withStamp('Library'), high: true, reveal: (st, s) => gainRes(st, P(st, s, 'high'), 'Knowledge', 4) },
    14: { roll: withStamp('Library'), low: true, reveal: (st, s) => pick(st, s, 'low', l => has(l, 'Library'), false), ban: (st, s, l, inst) => inst === 'Library' && l.id === s.lordLow },
    15: { noProd: ban('Knowledge') },
    16: { roll: withStamp('Library'), high: true, low: true, reveal: (st, s) => { gainRes(st, P(st, s, 'high'), 'Knowledge', 3); loseRes(st, P(st, s, 'low'), 'Knowledge', 2); } },
    // ---------------- Conservatory
    17: { prodLate: doubleRes('Culture') },
    18: { prod: lordStampPlus('Conservatory', 'Culture') },
    19: { roll: withStamp('Conservatory'), high: true, reveal: (st, s) => gainRes(st, P(st, s, 'high'), 'Culture', 4) },
    20: { offer: { from: 'Culture', n: 2 } },
    21: { roll: devCells(2), high: true, reveal: (st, s) => CC.AI.situationFoundations(st, P(st, s, 'high'), 21, ['Culture', 'Culture']), note: 'The AI usually declines: a duplicate foundation fills one of the eight ring cells and makes that settlement unable to become a City.' },
    22: { ban: (st, s, l, inst) => inst === 'Conservatory' },
    23: { roll: producing('Culture'), low: true, noProd: ban('Culture', 'low') },
    24: { roll: withStamp('Conservatory'), high: true, low: true, reveal: (st, s) => { gainRes(st, P(st, s, 'high'), 'Culture', 3); loseRes(st, P(st, s, 'low'), 'Culture', 2); } },
    // ---------------- Monastery
    25: { prodLate: doubleRes('Potential') },
    26: { edu: (st, s, l, inst) => inst === 'Monastery' ? 1 : 0 },
    27: { roll: withStamp('Monastery'), high: true, reveal: (st, s) => gainRes(st, P(st, s, 'high'), 'Potential', 4) },
    28: { forfeit: { inst: 'Monastery', res: 'Potential', n: 2 } },
    29: { roll: withStamp('Monastery'), high: true, reveal: (st, s) => pick(st, s, 'high', l => has(l, 'Monastery'), true), free: (st, s, l, inst) => inst === 'Monastery' && l.id === s.lordHigh },
    30: { roll: enrolledAt('Monastery'), low: true, reveal: (st, s) => pick(st, s, 'low', l => l.study && l.study.inst === 'Monastery', false), edu: (st, s, l) => l.id === s.lordLow ? 'block' : 0 },
    31: { noProd: ban('Potential') },
    32: { roll: withStamp('Monastery'), high: true, low: true, reveal: (st, s) => { gainRes(st, P(st, s, 'high'), 'Potential', 3); loseRes(st, P(st, s, 'low'), 'Potential', 2); } },
    // ---------------- Bench
    33: { combat: (st, s, l, k) => k === 'diplomacy' && has(l, 'Bench') ? 2 : 0 },
    34: { prod: plusPerSource('Governance') },
    35: { roll: withStamp('Bench'), high: true, reveal: (st, s) => pick(st, s, 'high', l => has(l, 'Bench'), true), combat: (st, s, l, k) => k === 'diplomacy' && l.id === s.lordHigh ? 3 : 0 },
    36: { forfeit: { inst: 'Bench', res: 'Governance', n: 2 } },
    37: { roll: st => st.players.filter(p => st.settlements.some(s => s.owner === p.idx && s.kind === 'village' && CC.ringRoom(st, s) >= 1)), high: true, reveal: (st, s) => CC.AI.situationFoundations(st, P(st, s, 'high'), 37, ['Governance']) },
    38: { roll: withStamp('Bench'), low: true, reveal: (st, s) => pick(st, s, 'low', l => has(l, 'Bench'), false), ban: (st, s, l, inst) => inst === 'Bench' && l.id === s.lordLow },
    39: { noDiplomacy: true },
    40: { roll: withStamp('Bench'), high: true, low: true, reveal: (st, s) => { gainRes(st, P(st, s, 'high'), 'Governance', 3); loseRes(st, P(st, s, 'low'), 'Governance', 2); } },
    // ---------------- Laboratory
    41: { bridgeCost: () => ({ Materials: 2, Technology: 1 }) },
    42: { edu: (st, s, l, inst) => inst === 'Laboratory' ? 1 : 0 },
    43: { prod: lordStampPlus('Laboratory', 'Technology') },
    44: { roll: allP, high: true, bridgeCost: (st, s, p) => p.idx === s.high && !s.used ? ({ Materials: 2, Technology: 2 }) : null, onBridge: (st, s, p) => { if (p.idx === s.high) s.used = true; } },
    45: { roll: withStamp('Laboratory'), high: true, reveal: (st, s) => gainRes(st, P(st, s, 'high'), 'Technology', 4) },
    46: { roll: st => st.players.filter(p => p.treasury.Materials >= 4 && p.treasury.Technology >= 2), low: true, noBridge: (st, s, p) => p.idx === s.low },
    47: { noProd: ban('Technology') },
    48: { roll: withStamp('Laboratory'), high: true, low: true, reveal: (st, s) => { gainRes(st, P(st, s, 'high'), 'Technology', 3); loseRes(st, P(st, s, 'low'), 'Technology', 2); } },
    // ---------------- Observatory
    49: { prodLate: doubleRes('Essence') },
    50: { potency: (st, s, l) => 1 },
    51: { edu: (st, s, l, inst) => inst === 'Observatory' ? 1 : 0 },
    52: { roll: withStamp('Observatory'), high: true, reveal: (st, s) => gainRes(st, P(st, s, 'high'), 'Essence', 4) },
    53: { roll: st => st.players.filter(p => living(st, p).some(spellOf)), high: true, reveal: (st, s) => pick(st, s, 'high', spellOf, true), free: (st, s, l, inst) => inst === 'Observatory' && l.id === s.lordHigh },
    54: { roll: enrolledAt('Observatory'), low: true, reveal: (st, s) => pick(st, s, 'low', l => l.study && l.study.inst === 'Observatory', false), edu: (st, s, l) => l.id === s.lordLow ? 'block' : 0 },
    55: { ban: (st, s, l, inst) => inst === 'Observatory' },
    56: { roll: st => st.players.filter(p => living(st, p).some(spellOf)), high: true, low: true, reveal: (st, s) => { pick(st, s, 'high', spellOf, true); pick(st, s, 'low', spellOf, false); }, potency: (st, s, l) => (l.id === s.lordHigh ? 2 : 0) - (l.id === s.lordLow ? 1 : 0) },
    // ---------------- Weavery
    57: { roll: producing('Materials'), high: true, prodLate: doubleRes('Materials', 'high') },
    58: { prod: lordStampPlus('Weavery', 'Materials') },
    59: { reveal: st => chartered(st).forEach(p => gainRes(st, p, 'Materials', 2)) },
    60: { roll: producing('Materials'), low: true, noProd: ban('Materials', 'low') },
    61: { roll: allP, high: true, low: true, reveal: (st, s) => { gainRes(st, P(st, s, 'high'), 'Materials', 4); loseRes(st, P(st, s, 'low'), 'Materials', 2); } },
    62: { offer: { from: 'Materials', n: 2 } },
    63: { noProd: ban('Materials') },
    64: { roll: st => st.players.filter(p => p.treasury.Materials >= 2), low: true, reveal: (st, s) => { const p = P(st, s, 'low'); if (p) loseRes(st, p, 'Materials', Math.floor(p.treasury.Materials / 2)); } },
    // ---------------- Gnomes
    65: { roll: devCells(2), high: true, reveal: (st, s) => CC.AI.situationFoundations(st, P(st, s, 'high'), 65, null, 2, true) },
    66: { reveal: st => st.players.forEach(p => gainChoice(st, p, 1)) },
    67: { reveal: st => st.players.forEach(p => CC.AI.situationFoundations(st, p, 67, ['Governance'])) },
    68: { gnomeOffering: true },
    69: { roll: chartered, high: true, low: true, reveal: (st, s) => { gainChoice(st, P(st, s, 'high'), 3); loseChoice(st, P(st, s, 'low'), 2); } },
    70: { noClaim: true },
    71: { roll: st => st.players.filter(p => CC.dormantVillages(st, p).length), low: true, reveal: (st, s) => { const p = P(st, s, 'low'); if (!p) return; const v = CC.AI.chooseSacrifice(st, CC.dormantVillages(st, p)); if (v) { CC.pstat(p, 'sit071Removed'); if (v.starter) CC.pstat(p, 'sit071Starter'); } CC.removeSettlement(st, v, false); } },
    72: { roll: st => st.players.filter(p => st.settlements.some(s => s.kind === 'ghost' && s.formerOwner === p.idx)), low: true, reveal: (st, s) => { const p = P(st, s, 'low'); if (!p) return; const g = CC.AI.chooseSacrifice(st, st.settlements.filter(x => x.kind === 'ghost' && x.formerOwner === p.idx)); CC.removeSettlement(st, g, true); } },
    // ---------------- Cosmology & humans
    73: { move: () => 2, combat: (st, s, l, k) => k === 'defense' ? 1 : 0 },
    74: { note: 'No effect: the base rules define no Mist Vision penalty yet.' },
    75: { roll: st => st.players.filter(p => living(st, p).some(l => CC.archById(l.arch).Z === 1)), high: true, reveal: (st, s) => pick(st, s, 'high', l => CC.archById(l.arch).Z === 1, true), combat: (st, s, l, k) => k === 'attack' && l.id === s.lordHigh ? 3 : 0, note: 'Egi-aligned = native coordinate with U on the vertical axis.' },
    76: { move: (st, s, l) => CC.archById(l.arch).Z === -1 ? -2 : 0, note: 'Solu-aligned = native coordinate with D on the vertical axis.' },
    77: { roll: allP, high: true, low: true, reveal: (st, s) => gainChoice(st, P(st, s, 'high'), 3), move: (st, s, l) => l.owner === s.low ? -2 : 0 },
    78: { roll: st => st.players.filter(p => living(st, p).some(l => l.L === 2)), low: true, reveal: (st, s) => pick(st, s, 'low', l => l.L === 2, false), combat: (st, s, l, k) => k === 'attack' && l.id === s.lordLow && l.L === 2 ? -2 : 0, note: 'No rule grants Mist Vision yet, so every Lord on Solu is treated as lacking it.' },
    79: { roll: withLord, low: true, note: 'No effect: the Axisseer is unavailable in this playtest edition.' },
    80: { noProd: ban(['Potential', 'Essence']) },
    // ---------------- Lords, combat & diplomacy
    81: { roll: st => st.players.filter(p => p.guardian != null && living(st, p).length), high: true, guardianLimit: (st, s, p) => p.idx === s.high ? 2 : 1 },
    82: { combat: (st, s, l, k) => k === 'defense' && l.life <= 3 ? 2 : 0 },
    83: { combat: (st, s, l, k) => k === 'diplomacy' && has(l, 'Bench') ? 2 : 0 },
    84: { noAttack: true },
    85: { roll: withLord, high: true, low: true, reveal: (st, s) => { pick(st, s, 'high', () => true, true); pick(st, s, 'low', () => true, false); }, combat: (st, s, l, k) => k === 'attack' ? (l.id === s.lordHigh ? 3 : 0) + (l.id === s.lordLow ? -2 : 0) : 0 },
    86: { roll: st => st.players.filter(p => living(st, p).some(counterOf)), low: true, reveal: (st, s) => pick(st, s, 'low', counterOf, false), ban: (st, s, l, inst) => inst === 'Library' && l.arch === 9 && l.id === s.lordLow, note: 'Counterattack ability = Ascended Scholar’s The Consequence of Ignorance.' },
    87: { roll: st => st.players.filter(p => p.guardian != null), low: true, guardianBlocked: (st, s, p) => p.idx === s.low },
    88: { extraDamage: 1 },
    // ---------------- Movement
    89: { move: () => 4 },
    90: { roll: withLord, low: true, reveal: (st, s) => pick(st, s, 'low', () => true, false), move: (st, s, l) => l.id === s.lordLow ? -3 : 0 },
    91: { roll: withLord, high: true, freeVertical: (st, s, p) => p.idx === s.high },
    92: { note: 'No effect: the Axisseer is unavailable in this playtest edition.' },
    93: { roll: withLord, high: true, low: true, move: (st, s, l) => (l.owner === s.high ? 3 : 0) + (l.owner === s.low ? -2 : 0) },
    94: { roll: withLord, high: true, reveal: (st, s) => gainRes(st, P(st, s, 'high'), 'Athleticism', 3) },
    95: { desert: () => 3 },
    96: { note: 'No effect: the Axisseer is unavailable in this playtest edition.' },
    // ---------------- Commerce & Citadel
    97: { rate: () => 1 },
    98: { roll: atMarket, high: true, rate: (st, s, p) => p.idx === s.high ? 2 : null },
    99: { afterExchange: (st, s, p) => { s.data.got = s.data.got || {}; if (s.data.got[p.idx]) return; s.data.got[p.idx] = 1; gainChoice(st, p, 1); } },
    100: { reveal: (st, s) => { s.data.restricted = atMarket(st).map(p => p.idx); }, marketAllowed: (st, s, p, from, to) => !s.data.restricted.includes(p.idx) || [from, to].some(r => r === 'Knowledge' || r === 'Materials') },
    101: { roll: atMarket, high: true, low: true, reveal: (st, s) => { gainChoice(st, P(st, s, 'high'), 4); loseChoice(st, P(st, s, 'low'), 2); } },
    102: { roll: atMarket, low: true, rate: (st, s, p) => p.idx === s.low ? 4 : null },
    103: { roll: st => st.players.filter(p => CC.matchedTradeLords(st).some(l => l.owner === p.idx)), low: true, tradeBlocked: (st, s, p) => p.idx === s.low },
    104: { citadelClosed: true, note: 'Axisseer part has no effect (Axisseer unavailable).' },
    // ---------------- Municipal development
    105: { note: 'No effect: metropolitan shared foundations are not simulated.' },
    106: { note: 'No effect: the rulebook has no construction waiting periods.' },
    107: { roll: devCells(2), high: true, reveal: (st, s) => CC.AI.situationFoundations(st, P(st, s, 'high'), 107, null, 2, false) },
    108: { reveal: (st, s) => { s.data.pick = {}; for (const p of st.players) { const c = CC.AI.chooseSpecialization(st, p); if (c) { s.data.pick[p.idx] = c; CC.log(st, `  ${p.name} specialises ${c.name} in ${c.res}.`, 'situation', p.idx); } } },
      prodLate: (st, s, c) => { const k = s.data.pick && s.data.pick[c.p.idx]; if (k && c.s.id === k.id && c.chartered) c.amt[k.res] *= 2; } },
    109: { roll: chartered, high: true, low: true, reveal: (st, s) => { gainChoice(st, P(st, s, 'high'), 4); loseChoice(st, P(st, s, 'low'), 3); } },
    110: { roll: st => st.players.filter(p => st.settlements.some(s => s.owner === p.idx && s.kind === 'village' && s.sponsor != null && s.foundations.length)), low: true,
      reveal: (st, s) => { const p = P(st, s, 'low'); if (!p) return; const v = CC.AI.chooseSacrifice(st, st.settlements.filter(x => x.owner === p.idx && x.kind === 'village' && x.sponsor != null && x.foundations.length)); CC.destroyFoundations(st, v, 2); } },
    111: { noConstruction: true },
    112: { roll: st => st.players.filter(p => st.settlements.some(s => s.owner === p.idx && s.chartered && s.foundations.length)), low: true,
      reveal: (st, s) => { const p = P(st, s, 'low'); if (!p) return; const v = CC.AI.chooseSacrifice(st, st.settlements.filter(x => x.owner === p.idx && x.chartered && x.foundations.length)); CC.destroyFoundations(st, v, 4); }, note: 'A damaged Town keeps its charter and a City keeps its rank and point (rulebook playtest convention).' },
    // ---------------- Geography
    113: { roll: chartered, high: true, prodLate: (st, s, c) => { if (c.chartered && c.p.idx === s.high) { const types = CC.RES.filter(r => c.amt[r] > 0); const pick2 = CC.AI.chooseGains(st, c.p, 2, types); pick2.forEach(r => c.amt[r]++); } } },
    114: { roll: producing('Materials'), high: true, low: true, prodLate: (st, s, c) => { if (c.amt.Materials > 0 || c.base.Materials > 0) { if (c.p.idx === s.high) c.amt.Materials += 1; if (c.p.idx === s.low) c.amt.Materials = Math.max(0, c.amt.Materials - 1); } } },
    115: { desert: () => 1 },
    116: {},
    117: { roll: st => st.players.filter(p => st.settlements.some(s => s.owner === p.idx && s.kind !== 'ghost' && CC.touchesWater(st, s))), low: true,
      prodLate: (st, s, c) => { if (c.p.idx !== s.low || !CC.touchesWater(st, c.s)) return; let n = 2; for (const r of CC.AI.chooseLosses(st, c.p, 99, c.amt)) { if (n <= 0) break; if (c.amt[r] > 0) { c.amt[r]--; n--; } } } },
    118: { roll: st => st.players.filter(p => living(st, p).some(l => CC.onDesert(st, l))), low: true, reveal: (st, s) => pick(st, s, 'low', l => CC.onDesert(st, l), false), move: (st, s, l) => l.id === s.lordLow ? -3 : 0 },
    119: { noProd: ban('Materials') },
    120: { reveal: st => CC.greatFlood(st) },
  };

  CC.SITUATION_EFFECTS = E;
  CC.SITUATION_DECK = (CC.SITUATION_CARDS || []).map(c => Object.assign({}, c, { fx: E[c.n] || {} }));
})();
