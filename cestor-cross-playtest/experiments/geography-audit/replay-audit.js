#!/usr/bin/env node
/* Comprehensive geographical compliance audit — historical diagnostic.
   Output-only replays of archived Playtest 019 games with the ORIGINAL engine (frozen copy in versions/experiment-019/js),
   judged against the Principal Investigator's authoritative geometry (21 December 2026), which is written out here
   independently from explicit coordinates (not taken from any engine function). Hooks wrap CC.installFoundation,
   CC.moveAlong and CC.buildBridge only to observe; they draw no random numbers and change nothing. Every replayed game
   must be JSON-identical to its archived record. Not formal simulations.
   Usage: node replay-audit.js R|A|B|C [from] [to] */
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(ROOT, 'versions', 'experiment-019', 'js', f));
const cond = process.argv[2] || 'B';
const ARCH = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments', 'playtest-019', cond === 'R' ? 'traceR.json' : `raw-${cond}.json`)));
const rules = ARCH.config.rules, base = ARCH.config.base;
const from = +(process.argv[3] || 0), to = +(process.argv[4] || ARCH.games.length);

// ---------------- authoritative geometry (PI clarification; global zero-based cells, 27 x 27 per level)
const fp = (x, y) => [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
const REG = [new Map(), new Map(), new Map()];   // level -> "x,y" -> region
const put = (L, x, y, r) => { const k = x + ',' + y; if (!REG[L].has(k)) REG[L].set(k, r); };
for (const L of [0, 2]) {
  for (const [x, y] of [[0, 0], [25, 0], [0, 25], [25, 25]]) for (const [cx, cy] of fp(x, y)) put(L, cx, cy, 'institution');
  for (const [x, y] of [[2, 0], [0, 2], [23, 0], [25, 2], [2, 25], [0, 23], [23, 25], [25, 23]]) for (const [cx, cy] of fp(x, y)) put(L, cx, cy, 'enrollment');
  for (let y = 12; y <= 14; y++) for (let x = 12; x <= 14; x++) put(L, x, y, 'transport');
}
for (const [x, y] of [[0, 0], [25, 0], [0, 25], [25, 25]]) for (const [cx, cy] of fp(x, y)) put(1, cx, cy, 'sharedEnrollment');
for (let y = 9; y <= 17; y++) for (let x = 9; x <= 17; x++) put(1, x, y, x >= 11 && x <= 15 && y >= 11 && y <= 15 ? 'citadelStructure' : 'marketplace');
const reg = (L, x, y) => REG[L].get(x + ',' + y) || null;
const solid = (L, x, y) => { const r = reg(L, x, y); return r === 'institution' || r === 'citadelStructure'; };
const quad = v => Math.floor(v / 9);
const inMarketFp = (x, y) => fp(x, y).every(([cx, cy]) => reg(1, cx, cy) === 'marketplace');
const inTransportFp = (x, y) => fp(x, y).every(([cx, cy]) => cx >= 12 && cx <= 14 && cy >= 12 && cy <= 14);
let total = 0; for (const m of REG) total += m.size; if (total !== 211) throw new Error('authoritative inventory ' + total);

const out = [];
const origF = CC.installFoundation, origM = CC.moveAlong, origB = CC.buildBridge;
for (let g = from; g < to; g++) {
  const seed = base + g;
  const cfg = CC.makeConfig({ players: 4, seed, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random' });
  const r = CC.makeRng(base + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]);
  const R = { foundEv: [], moves: 0, solidSteps: 0, solidMoves: 0, transitions: 0, transIllegalPlace: 0, transMidMove: 0, endSolid: 0, endOld000: 0,
    bridgeTry: 0, bridgeOk: 0, bridgeSpend: 0, bridgeDiscount: 0, bridgeTask: {}, crossSteps: 0, crossLords: new Set(), crossMoves: 0, bridgeGainSlots: 0, bridgeGainSettl: 0, bridgeGainAny: 0 };
  let st;
  CC.installFoundation = function (st_, p, s, res, free) {
    const n = s.foundations.length, ok = origF.apply(this, arguments);
    if (ok && s.foundations.length > n) { const f = s.foundations[s.foundations.length - 1];
      R.foundEv.push({ r: st_.round, how: free === 'situation' ? 'situation' : free ? 'ability' : 'paid', reg: reg(f.L, f.x, f.y), desert: st_.board.terrain[f.L][f.y * 27 + f.x] === CC.T_DESERT }); }
    return ok;
  };
  CC.moveAlong = function (st_, l, pth, mp) {
    const start = [l.L, l.x, l.y], res = origM.apply(this, arguments);
    if (res.moved) {
      R.moves++;
      // reconstruct the steps actually taken: the path prefix from the start to the end node
      const k = pth.indexOf(res.end); const steps = k > 0 ? pth.slice(0, k + 1) : [];
      let solidHere = 0, crossed = 0;
      for (let i = 1; i < steps.length; i++) {
        const a = steps[i - 1], b = steps[i], L = CC.nodeL(b), x = CC.nodeX(b), y = CC.nodeY(b);
        if (CC.nodeL(a) !== L) { R.transitions++; const ax = CC.nodeX(a), ay = CC.nodeY(a), aL = CC.nodeL(a);
          const legal = (aL !== 1 && inTransportFp(ax, ay) && L === 1 && inMarketFp(x, y)) || (aL === 1 && inMarketFp(ax, ay) && L !== 1 && inTransportFp(x, y));
          if (!legal) R.transIllegalPlace++; if (i > 1 || i < steps.length - 1) R.transMidMove++; }
        if (fp(x, y).some(([cx, cy]) => solid(L, cx, cy))) { R.solidSteps++; solidHere = 1; }
        if (fp(x, y).some(([cx, cy]) => st_.board.bridge[L][cy * 27 + cx])) crossed++;
      }
      if (solidHere) R.solidMoves++;
      if (crossed) { R.crossSteps += crossed; R.crossMoves++; R.crossLords.add(l.id); }
      if (fp(l.x, l.y).some(([cx, cy]) => solid(l.L, cx, cy))) R.endSolid++;
    }
    return res;
  };
  CC.buildBridge = function (st_, p, lord, x, y) {
    R.bridgeTry++;
    const reach = () => { const pr = CC.paths(st_, lord, false); let slots = 0, sets = 0, any = 0;
      for (const s of st_.board.slots) if (pr.dist[CC.nodeId(s.L, s.x, s.y)] < 1e9) slots++;
      for (const s of st_.settlements) if (pr.dist[CC.nodeId(s.L, s.x, s.y)] < 1e9) sets++;
      for (let i = 0; i < pr.dist.length; i++) if (pr.dist[i] < 1e9) any++; return { slots, sets, any }; };
    const t0 = Object.assign({}, p.treasury), before = reach();
    const ok = origB.apply(this, arguments);
    if (ok) { R.bridgeOk++; const spent = Object.keys(t0).reduce((t, k) => t + (t0[k] - p.treasury[k]), 0); R.bridgeSpend += spent; R.bridgeDiscount += 6 - spent;
      const task = lord.task ? lord.task.type : 'none'; R.bridgeTask[task] = (R.bridgeTask[task] || 0) + 1;
      const after = reach(); R.bridgeGainSlots += after.slots - before.slots; R.bridgeGainSettl += after.sets - before.sets; R.bridgeGainAny += after.any - before.any; }
    return ok;
  };
  st = CC.newGame(cfg); CC.runToEnd(st);
  const same = JSON.stringify(JSON.parse(JSON.stringify(CC.summary(st)))) === JSON.stringify(ARCH.games[g]);
  const all = st.settlements.concat(st.removedSettlements || []);
  const cores = all.map(s => {
    const regs = [...new Set(fp(s.x, s.y).map(([cx, cy]) => reg(s.L, cx, cy)).filter(Boolean))];
    const desert = fp(s.x, s.y).some(([cx, cy]) => st.board.terrain[s.L][cy * 27 + cx] === CC.T_DESERT);
    const straddle = quad(s.x) !== quad(s.x + 1) || quad(s.y) !== quad(s.y + 1);
    const badF = s.foundations.filter(f => reg(f.L, f.x, f.y) || st.board.terrain[f.L][f.y * 27 + f.x] !== CC.T_PLAIN).length;
    const ringOk = s.foundations.every(f => CC.ringCells(s.x, s.y).some(([rx, ry]) => rx === f.x && ry === f.y));
    return { sid: s.id, L: s.L, x: s.x, y: s.y, owner: s.owner != null ? s.owner : s.formerOwner, regs, desert, straddle, badF, ringOk, nF: s.foundations.length,
      city: s.cityAt != null, kind: s.kind, founded: s.founded, starter: !!s.starter, removed: s.removedAt != null };
  });
  // pairwise core spacing among settlements that coexisted at the end, plus removed ones (conservative: any pair ever recorded)
  let edge = 0, diag = 0;
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j]; if (a.L !== b.L) continue;
    const dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y);
    if ((dx === 2 && dy <= 1) || (dy === 2 && dx <= 1)) edge++; else if (dx === 2 && dy === 2) diag++; }
  const tot = k => st.players.reduce((t, p) => t + ((p.stats || {})[k] || 0), 0);
  const enroll = ['eduEnrolled_L1', 'eduEnrolled_L2', 'eduEnrolled_L3'].reduce((t, k) => t + tot(k), 0);
  out.push({ g, seed, same, rounds: st.round, winner: st.winner, cores, edge, diag,
    found: R.foundEv, moves: R.moves, solidSteps: R.solidSteps, solidMoves: R.solidMoves, endSolid: R.endSolid,
    transitions: R.transitions, transIllegalPlace: R.transIllegalPlace, transMidMove: R.transMidMove,
    enroll, exchanges: tot('citadelExchanges'), stuck: tot('stuck'),
    bridges: { tried: R.bridgeTry, built: R.bridgeOk, spend: R.bridgeSpend, discount: R.bridgeDiscount, task: R.bridgeTask, crossSteps: R.crossSteps, crossMoves: R.crossMoves,
      crossLords: R.crossLords.size, gainSlots: R.bridgeGainSlots, gainSettlements: R.bridgeGainSettl, gainAnchors: R.bridgeGainAny, statBridges: tot('bridges') } });
  if (!same) console.log('DIFF', cond, seed);
}
CC.installFoundation = origF; CC.moveAlong = origM; CC.buildBridge = origB;
const fn = path.join(__dirname, `audit-${cond}${from || to !== ARCH.games.length ? `-${from}-${to}` : ''}.json`);
fs.writeFileSync(fn, JSON.stringify({ cond, archive: ARCH.config.condition, engine: 'versions/experiment-019 (original)', games: out }));
console.log(cond, 'games', out.length, 'identical', out.filter(o => o.same).length);
