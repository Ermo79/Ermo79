#!/usr/bin/env node
/* Engine compliance audit — protected board regions. Output-only diagnostic replay of archived Playtest 019 games with the
   ORIGINAL engine (frozen copy in versions/experiment-019/js). Nothing in the game is changed: the only hook wraps
   CC.installFoundation to record where and when each foundation is placed (no random draws, no state change).
   Each replayed game must be byte-identical (JSON) to its archived record. Not formal simulations.
   Usage: node replay-audit.js R|A|B|C [from] [to] */
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..', '..');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(ROOT, 'versions', 'experiment-019', 'js', f));
const cond = process.argv[2] || 'B';
const file = cond === 'R' ? 'traceR.json' : `raw-${cond}.json`;
const ARCH = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments', 'playtest-019', file)));
const rules = ARCH.config.rules, base = ARCH.config.base;
const from = +(process.argv[3] || 0), to = +(process.argv[4] || ARCH.games.length);

// protected-region classification of one cell, from the board's own geometry (identical to the corrected engine's definition)
function region(st, L, x, y) {
  const b = st.board;
  if (L === 1 && x >= 9 && x <= 17 && y >= 9 && y <= 17) return 'citadel000';
  for (const i of b.institutions) if (i.L === L && x >= i.x && x <= i.x + 1 && y >= i.y && y <= i.y + 1) return 'institution';
  for (const s of b.slots) if (s.L === L && x >= s.x && x <= s.x + 1 && y >= s.y && y <= s.y + 1) return s.kind === 'middle' ? 'slotMiddle' : 'slotNative';
  if (x >= 15 && x <= 16 && y >= 15 && y <= 16) return 'transit';
  return null;
}
const out = [];
const orig = CC.installFoundation;
for (let g = from; g < to; g++) {
  const seed = base + g;
  const cfg = CC.makeConfig({ players: 4, seed, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random' });
  const r = CC.makeRng(base + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]);
  const ev = [];
  let st;
  CC.installFoundation = function (st_, p, s, res, free) {
    const n = s.foundations.length, ok = orig.apply(this, arguments);
    if (ok && s.foundations.length > n) { const f = s.foundations[s.foundations.length - 1]; const reg = region(st_, f.L, f.x, f.y);
      if (reg) ev.push({ t: 'foundation', reg, r: st_.round, sid: s.id, owner: p.idx, res, how: free === 'situation' ? 'situation' : free ? 'ability' : 'paid', L: f.L, x: f.x, y: f.y }); }
    return ok;
  };
  st = CC.newGame(cfg); CC.runToEnd(st);
  const summ = CC.summary(st);
  const same = JSON.stringify(JSON.parse(JSON.stringify(summ))) === JSON.stringify(ARCH.games[g]);
  // cores (all settlements ever created, including removed ones) and setup foundations
  const all = st.settlements.concat(st.removedSettlements || []);
  const cores = [];
  for (const s of all) {
    const regs = new Set(); for (const [cx, cy] of CC.footprintCells(s.x, s.y)) { const reg = region(st, s.L, cx, cy); if (reg) regs.add(reg); }
    if (regs.size) cores.push({ sid: s.id, owner: s.owner != null ? s.owner : s.formerOwner, regs: [...regs], cells: CC.footprintCells(s.x, s.y).filter(([cx, cy]) => region(st, s.L, cx, cy)).length,
      founded: s.founded, starter: s.starter, kind: s.kind, cityAt: s.cityAt == null ? null : s.cityAt, charteredAt: s.charteredAt == null ? null : s.charteredAt, removed: s.removedAt != null, L: s.L, x: s.x, y: s.y, nF: s.foundations.length,
      fIn: s.foundations.filter(f => region(st, f.L, f.x, f.y)).length });
    if (s.starter) for (const f of s.foundations) { const reg = region(st, f.L, f.x, f.y); if (reg) ev.push({ t: 'foundation', reg, r: 0, sid: s.id, owner: s.owner, res: f.res, how: 'setup', L: f.L, x: f.x, y: f.y }); }
  }
  // settlements with any foundation (final state) in a protected cell
  const finalF = [];
  for (const s of st.settlements) for (const f of s.foundations) { const reg = region(st, f.L, f.x, f.y); if (reg) finalF.push({ sid: s.id, reg, kind: s.kind, owner: s.owner }); }
  // bridges inside protected regions (reported separately: bridges are infrastructure, not municipal construction)
  const bridges = (st.board.bridges || []).map(b => ({ L: b.L, x: b.x, y: b.y, regs: CC.footprintCells(b.x, b.y).map(([cx, cy]) => region(st, b.L, cx, cy)).filter(Boolean) })).filter(b => b.regs.length);
  const cityShare = all.filter(s => s.cityAt != null).length;
  out.push({ g, seed, same, rounds: st.round, winner: st.winner, cores, foundEvents: ev, finalF, bridges, cities: cityShare,
    winnerCities: st.winner == null ? null : all.filter(s => s.owner === st.winner && s.kind === 'city').length });
  if (!same) console.log('DIFF', cond, seed);
}
CC.installFoundation = orig;
const fn = path.join(__dirname, `audit-${cond}${from || to !== ARCH.games.length ? `-${from}-${to}` : ''}.json`);
fs.writeFileSync(fn, JSON.stringify({ cond, archive: file, engine: 'versions/experiment-019 (original)', games: out }));
console.log(cond, 'games', out.length, 'identical', out.filter(o => o.same).length, 'with violating cores', out.filter(o => o.cores.length).length, 'foundation events', out.reduce((t, o) => t + o.foundEvents.length, 0));
