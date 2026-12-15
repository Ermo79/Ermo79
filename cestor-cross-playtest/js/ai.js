/* Cestor Cross — AI Cestors.
   Heuristic players that follow the rules engine strictly. Their job is to exercise the rules
   the way plausible human players would, so that the batch simulator can surface balance
   problems, dead ends and rule gaps. Personalities change aggression, trading and honesty. */
(function () {
  const CC = globalThis.CC = globalThis.CC || {};
  const AI = CC.AI = {};

  const PERS = {
    Builder: { aggr: 0.05, threshold: 3, hunt: false, betray: 0, trade: 0.9, studyBias: 0.8, desc: 'Peaceful economist: educates early, expands steadily, almost never attacks.' },
    Balanced: { aggr: 0.35, threshold: 1, hunt: false, betray: 0, trade: 0.7, studyBias: 0.5, desc: 'Builds first, attacks adjacent Lords when the odds are good.' },
    Warlord: { aggr: 0.9, threshold: -1, hunt: true, betray: 0.25, trade: 0.3, studyBias: 0.3, desc: 'Hunts sponsoring Lords to create Ghost Villages, then reclaims them.' },
    Merchant: { aggr: 0.1, threshold: 2, hunt: false, betray: 0, trade: 1, studyBias: 0.5, desc: 'Seeks trades and parks Lords at the Citadel marketplace.' },
    Trickster: { aggr: 0.5, threshold: 0, hunt: false, betray: 0.6, trade: 0.9, studyBias: 0.4, desc: 'Negotiates freely, then often declares Attack instead of the promised Trade.' },
  };
  AI.PERSONALITIES = PERS;
  const pers = p => PERS[p.personality] || PERS.Balanced;

  // ------------------------------------------------------------- setup choices
  AI.chooseStarter = function (st, p, drawn) {
    if (st.cfg.starterPolicy === 'random') return drawn[Math.floor(st.rand() * drawn.length)];
    if (st.cfg.forceStart && st.cfg.forceStart[p.idx]) { const f = st.cfg.forceStart[p.idx]; if (drawn.includes(f)) return f; }
    let best = null;
    for (const id of drawn) {
      const a = CC.archById(id);
      const initProd = Math.max(...Object.values(a.wedges).map(w => w.prod[0]));
      const score = initProd * 2 + (a.cls === 'Corner' ? 1.5 : a.cls === 'Edge' ? 0.5 : 0) + st.rand();
      if (!best || score > best.score) best = { id, score };
    }
    return best.id;
  };
  AI.chooseStarterInst = function (st, p, arch) {
    if (st.cfg.forceInst && st.cfg.forceInst[p.idx] && arch.wedges[st.cfg.forceInst[p.idx]]) return st.cfg.forceInst[p.idx];
    let best = null;
    for (const [inst, w] of Object.entries(arch.wedges)) {
      const score = w.prod[0] * 10 + (inst === 'Bench' ? 1 : 0) + st.rand();
      if (!best || score > best.score) best = { inst, score };
    }
    return best.inst;
  };

  // ------------------------------------------------------------- economy model
  function ownSettlements(st, p) { return st.settlements.filter(s => s.owner === p.idx && s.kind !== 'ghost'); }
  function missing(s) { const t = CC.settlementTypes(s); return CC.RES.filter(r => !t.has(r)); }
  function ringRoom(st, s) { return CC.ringCells(s.x, s.y).filter(([x, y]) => CC.foundationCellOk(st, s.L, x, y, s)).length; }

  // How many tokens of each resource the Cestor intends to install soon.
  function wants(st, p) {
    const w = CC.emptyTreasury();
    const sets = ownSettlements(st, p).filter(s => s.kind !== 'city');
    for (const s of sets) {
      if (ringRoom(st, s) === 0) continue;
      const miss = missing(s);
      if (s.chartered) { miss.forEach(r => w[r]++); continue; }
      const have = CC.settlementTypes(s).size;
      const need = Math.max(0, st.rules.charterTypes - have);
      const list = [];
      if (miss.includes('Governance')) list.push('Governance');
      const rest = miss.filter(r => r !== 'Governance').sort((a, b) => p.treasury[b] - p.treasury[a]);
      while (list.length < Math.max(need, list.length ? 1 : 0) || (list.length < need)) { const r = rest.shift(); if (!r) break; list.push(r); }
      list.forEach(r => w[r]++);
    }
    // a Cestor planning to expand keeps one Governance for the next village
    if (sets.every(s => s.chartered) && sets.length) w.Governance++;
    return w;
  }
  function surplus(st, p, w) { const s = {}; for (const r of CC.RES) s[r] = p.treasury[r] - (w || wants(st, p))[r]; return s; }
  function purchasable(st, p) {
    const w = wants(st, p), sur = surplus(st, p, w);
    const unmet = CC.RES.reduce((t, r) => t + Math.max(0, w[r] - p.treasury[r]), 0);
    const buys = CC.RES.reduce((t, r) => t + Math.max(0, Math.floor(sur[r] / st.rules.citadelRate)), 0);
    return { buys: Math.min(buys, unmet), unmet };
  }
  AI.cheapestResource = function (st, p) {
    const sur = surplus(st, p); let best = null;
    for (const r of CC.RES) if (p.treasury[r] > 0 && (!best || sur[r] > sur[best])) best = r;
    return best;
  };
  AI.wantsBind = function (st, p, l, foe) { const s = surplus(st, p); return s.Potential >= 1 && s.Essence >= 1 && st.rand() < 0.6; };

  function prodAt(st, l, s) {
    const a = CC.archById(l.arch); let t = 0;
    for (const r of CC.settlementTypes(s)) { const inst = CC.INST_OF_RES[r]; const lv = l.stamps[inst]; if (lv) t += a.wedges[inst].prod[lv - 1] || 0; }
    return t;
  }

  // ------------------------------------------------------------- development
  AI.devEducation = function (st, p) {
    for (const l of CC.livingLords(st, p)) {
      if (l.study || !l.task || l.task.type !== 'study') continue;
      const slot = CC.slotOf(st, l);
      if (slot && slot.insts.includes(l.task.inst)) {
        if ((l.stamps[l.task.inst] || 0) >= l.task.level) { l.task = null; continue; }
        CC.enroll(st, l, l.task.inst);
      }
    }
  };

  AI.devConjure = function (st, p) {
    let guard = 0;
    while (guard++ < 6 && CC.livingLords(st, p).length + p.conjuring.length < CC.capacity(st, p) && p.templates.length) {
      const opts = p.templates.slice().sort((a, b) => CC.archById(a).conjure - CC.archById(b).conjure || st.rand() - 0.5);
      if (!CC.startConjure(st, p, opts[0])) break;
    }
  };

  AI.devAbilities = function (st, p) {
    const w = wants(st, p);
    const sur = () => surplus(st, p, w);
    for (const l of CC.livingLords(st, p)) {
      const t = p.treasury;
      // Memory Returned to the Void: 1 Knowledge -> v Potential
      if (CC.canUse(l, 1, 'Monastery') && sur().Knowledge >= 1) { t.Knowledge--; const v = CC.abilityVal(l, 'Monastery'); t.Potential += v; CC.markUse(st, l, 'Monastery', `1 Knowledge → ${v} Potential`); }
      // Supplies of Tomorrow: up to v other -> Materials
      if (CC.canUse(l, 2, 'Weavery') && w.Materials > t.Materials) {
        let n = Math.min(CC.abilityVal(l, 'Weavery'), w.Materials - t.Materials), done = 0;
        for (const r of CC.RES.filter(r => r !== 'Materials').sort((a, b) => sur()[b] - sur()[a])) while (n > 0 && sur()[r] >= 1) { t[r]--; t.Materials++; n--; done++; }
        if (done) CC.markUse(st, l, 'Weavery', `${done} tokens → Materials`);
      }
      // Else Made Form: spend 1 Potential + 1 Essence -> v Essence
      if (CC.canUse(l, 4, 'Observatory') && t.Potential >= 1 && t.Essence >= 1 && sur().Potential >= 1) { t.Potential--; t.Essence--; const v = CC.abilityVal(l, 'Observatory'); t.Essence += v; CC.markUse(st, l, 'Observatory', `→ ${v} Essence`); }
      // Manifestation of the Unmade: free Materials foundation where present
      if (CC.canUse(l, 14, 'Weavery')) {
        const s = ownSettlements(st, p).find(s => s.L === l.L && CC.overlaps(s.x, s.y, l.x, l.y) && !CC.settlementTypes(s).has('Materials') && CC.canInstall(st, p, s));
        if (s && CC.installFoundation(st, p, s, 'Materials', true)) CC.markUse(st, l, 'Weavery', 'installs a free Materials foundation');
      }
      // Stories That Might Have Been: 1 Culture -> v Potential
      if (CC.canUse(l, 16, 'Monastery') && sur().Culture >= 1) { t.Culture--; const v = CC.abilityVal(l, 'Monastery'); t.Potential += v; CC.markUse(st, l, 'Monastery', `1 Culture → ${v} Potential`); }
      // Return to Potential: 1 Essence -> v Potential
      if (CC.canUse(l, 26, 'Monastery') && sur().Essence >= 1) { t.Essence--; const v = CC.abilityVal(l, 'Monastery'); t.Potential += v; CC.markUse(st, l, 'Monastery', `1 Essence → ${v} Potential`); }
      // Possible Made Practical: up to v Materials -> needed others
      if (CC.canUse(l, 18, 'Weavery') && sur().Materials >= 1) {
        let n = Math.min(CC.abilityVal(l, 'Weavery'), sur().Materials), done = 0;
        for (const r of CC.RES.filter(r => r !== 'Materials' && w[r] > t[r])) { while (n > 0 && w[r] > t[r]) { t.Materials--; t[r]++; n--; done++; } }
        if (done) CC.markUse(st, l, 'Weavery', `${done} Materials → other tokens`);
      }
      // Restoration of the Possible: heal self or adjacent friendly
      if (CC.canUse(l, 18, 'Observatory') && t.Potential >= 1 && t.Essence >= 1 && sur().Potential >= 0 && sur().Essence >= 0) {
        const v = CC.abilityVal(l, 'Observatory');
        const tgt = [l, ...CC.friendsAdjacent(st, l)].filter(x => x.life <= 10 - Math.ceil(v / 2)).sort((a, b) => a.life - b.life)[0];
        if (tgt) { t.Potential--; t.Essence--; const h = Math.min(v, 10 - tgt.life); tgt.life += h; CC.markUse(st, l, 'Observatory', `heals ${CC.lordName(st, tgt)} +${h}`); CC.pstat(p, 'healed', h); }
      }
    }
  };

  AI.devCitadel = function (st, p) {
    for (const l of CC.livingLords(st, p)) {
      if (!CC.citadelEligible(st, l)) continue;
      let guard = 0;
      while (guard++ < 30) {
        const w = wants(st, p), sur = surplus(st, p, w);
        const need = CC.RES.filter(r => w[r] > p.treasury[r]).sort((a, b) => (w[b] - p.treasury[b]) - (w[a] - p.treasury[a]))[0];
        const from = CC.RES.filter(r => sur[r] >= st.rules.citadelRate).sort((a, b) => sur[b] - sur[a])[0];
        if (!need || !from) break;
        CC.citadelExchange(st, l, from, need);
      }
    }
  };

  const NAMES_A = ['Cor', 'Ove', 'Mar', 'Spin', 'Cin', 'Still', 'Pel', 'Lau', 'Rad', 'Cres', 'Thren', 'Yul', 'Mor', 'Lux', 'Umb', 'Ast', 'Bel', 'Hal'];
  const NAMES_B = ['ward', 'holm', 'stead', 'mere', 'gate', 'cross', 'hollow', 'reach', 'mount', 'fold', 'haven', 'brook', 'spire', 'field'];
  function townName(st) { return NAMES_A[Math.floor(st.rand() * NAMES_A.length)] + NAMES_B[Math.floor(st.rand() * NAMES_B.length)]; }

  AI.devBuild = function (st, p) {
    const sets = ownSettlements(st, p).sort((a, b) => (b.chartered - a.chartered) || (CC.settlementTypes(b).size - CC.settlementTypes(a).size));
    for (const s of sets) {
      if (s.kind === 'city' || !CC.canInstall(st, p, s)) continue;
      const miss = missing(s).sort((a, b) => (b === 'Governance') - (a === 'Governance'));
      for (const r of miss) {
        if (p.treasury[r] < st.rules.foundationCost) continue;
        // villages: only install charter-useful types beyond Governance if Governance is installable/installed
        CC.installFoundation(st, p, s, r);
        if (st.over) return;
      }
      if (CC.charterEligible(st, s)) CC.petitionCharter(st, p, s, townName(st));
      if (st.over) return;
    }
    // planned bridges
    for (const l of CC.livingLords(st, p)) if (l.bridgePlan) { const b = l.bridgePlan; if (CC.buildBridge(st, p, l, b.x, b.y)) l.bridgePlan = null; }
  };

  // ------------------------------------------------------------- movement
  function freeAnchorTargets(st, l, anchors) { return anchors.filter(a => !CC.lordAt(st, a.L, a.x, a.y, l.id)).map(a => CC.nodeId(a.L, a.x, a.y)); }
  function nearest(pr, ids) { let best = -1, bd = 1e9; for (const id of ids) if (pr.dist[id] < bd) { bd = pr.dist[id]; best = id; } return best < 0 ? null : { id: best, d: bd }; }

  function chooseSite(st, p, l, pr) {
    // empty legal sites with a full ring of 8 buildable foundation cells
    const own = ownSettlements(st, p);
    const enemies = st.lords.filter(o => o.alive && o.owner !== p.idx);
    let best = null;
    for (let L = 0; L < 3; L++) for (let y = 1; y < CC.NA - 1; y++) for (let x = 1; x < CC.NA - 1; x++) {
      const id = CC.nodeId(L, x, y), d = pr.dist[id]; if (d >= 1e9 || d > 40) continue;
      if (!CC.canClaimSite(st, L, x, y, l.id)) continue;
      if (CC.ringQuality(st, L, x, y) < 8) continue;
      // keep our rings from colliding with other settlements' cores / rings
      let clash = false;
      for (const s of st.settlements) {
        if (s.L !== L) continue;
        if (Math.abs(s.x - x) < 5 && Math.abs(s.y - y) < 5) { clash = true; break; }
      }
      if (clash) continue;
      const nearEnemy = enemies.some(o => o.L === L && Math.abs(o.x - x) + Math.abs(o.y - y) < 4) ? 6 : 0;
      const home = own.length ? Math.min(...own.map(s => (s.L === L ? 0 : 6) + Math.abs(s.x - x) + Math.abs(s.y - y))) : 0;
      const score = d + home * 0.3 + nearEnemy + st.rand();
      if (!best || score < best.score) best = { L, x, y, score };
    }
    return best;
  }

  function bestStudy(st, l, s, pr) {
    const a = CC.archById(l.arch);
    let best = null;
    for (const r of CC.settlementTypes(s)) {
      const inst = CC.INST_OF_RES[r]; if (!a.wedges[inst]) continue;
      const lv = l.stamps[inst] || 0; if (lv >= 3) continue;
      const gain = (a.wedges[inst].prod[lv] || 0) - (lv ? a.wedges[inst].prod[lv - 1] : 0);
      const slots = st.board.slots.filter(sl => sl.insts.includes(inst));
      const n = nearest(pr, freeAnchorTargets(st, l, slots)); if (!n) continue;
      const score = gain * 10 - n.d;
      if (gain > 0 && (!best || score > best.score)) best = { inst, level: lv + 1, d: n.d, gain, score };
    }
    return best;
  }

  function planLord(st, p, l, pr, roles) {
    const P = pers(p);
    if (l.study) return { type: 'study', inst: l.study.inst, level: l.study.target, stay: true, label: `Studying at ${l.study.inst}` };
    // keep a running Citadel visit until purchases are done
    const atMarket = l.L === 1 && CC.MARKET.some(m => m.x === l.x && m.y === l.y);
    const s = l.sponsorOf != null ? st.settlements.find(x => x.id === l.sponsorOf && x.owner === p.idx && !x.chartered) : null;
    if (s) {
      const miss = missing(s);
      const room = ringRoom(st, s) > 0;
      const affordable = room && miss.some(r => p.treasury[r] >= st.rules.foundationCost);
      const home = { type: 'home', target: [CC.nodeId(s.L, s.x, s.y)], label: 'Tending sponsored village' };
      if (affordable) return home;
      const prod = prodAt(st, l, s);
      const { buys, unmet } = purchasable(st, p);
      if (atMarket && (!CC.citadelEligible(st, l) || buys > 0) && l.marketSince === st.round) return { type: 'citadel', stay: true, label: 'Waiting at the Citadel marketplace' };
      if (atMarket && buys > 0) return { type: 'citadel', stay: true, label: 'Trading at the Citadel' };
      if (l.task && l.task.type === 'study' && (l.stamps[l.task.inst] || 0) < l.task.level) return Object.assign(l.task, { target: null });
      const up = bestStudy(st, l, s, pr);
      if (prod === 0 && up) return { type: 'study', inst: up.inst, level: up.level, label: `Going to study at the ${up.inst}` };
      if (buys > 0 && buys >= Math.min(unmet, 2)) return { type: 'citadel', label: 'Going to the Citadel to exchange' };
      if (up && up.level <= (up.d <= 12 ? 3 : 2) && st.rand() < P.studyBias * 0.25) return { type: 'study', inst: up.inst, level: up.level, label: `Upgrading education at the ${up.inst}` };
      if (prod === 0 && buys > 0) return { type: 'citadel', label: 'Going to the Citadel to exchange' };
      return home;
    }
    // free Lord
    if (l.task && l.task.type === 'claim' && l.task.site) {
      const t = l.task.site;
      const ghost = st.settlements.find(g => g.kind === 'ghost' && g.L === t.L && g.x === t.x && g.y === t.y);
      if (ghost || CC.canClaimSite(st, t.L, t.x, t.y, l.id)) return l.task;
    }
    if (roles.hunter === l.id) {
      const tgt = pickPrey(st, p, l, pr);
      if (tgt) return { type: 'hunt', prey: tgt.id, label: `Hunting ${CC.lordName(st, tgt)}` };
    }
    // reclaim ghost villages
    const ghosts = st.settlements.filter(g => g.kind === 'ghost' && !CC.lordAt(st, g.L, g.x, g.y, l.id));
    const gn = nearest(pr, ghosts.map(g => CC.nodeId(g.L, g.x, g.y)));
    if (gn && gn.d <= 30) return { type: 'claim', site: { L: CC.nodeL(gn.id), x: CC.nodeX(gn.id), y: CC.nodeY(gn.id) }, label: 'Reclaiming a Ghost Village' };
    if (roles.citadel === l.id) return { type: 'citadel', park: true, stay: atMarket, label: 'Parked at the Citadel as exchanger' };
    const site = chooseSite(st, p, l, pr);
    if (site) return { type: 'claim', site, label: `Founding a village at ${CC.coordCode(CC.macroOf(site.x, site.y, site.L))}` };
    return { type: 'citadel', park: true, stay: atMarket, label: 'No site found — heading to the Citadel' };
  }

  function pickPrey(st, p, l, pr) {
    let best = null;
    for (const o of st.lords) {
      if (!o.alive || o.owner === p.idx) continue;
      const d = pr.dist[CC.nodeId(o.L, o.x, o.y)]; if (d >= 1e9 || d > 30) continue;
      const score = d - (o.sponsorOf != null ? 8 : 0) - (10 - o.life) + CC.ordinaryMod(o, 'defense') * 2;
      if (!best || score < best.score) best = { o, score };
    }
    return best && best.o;
  }

  function assignRoles(st, p) {
    const roles = {};
    const lords = CC.livingLords(st, p);
    const free = lords.filter(l => (l.sponsorOf == null || !st.settlements.some(s => s.id === l.sponsorOf && !s.chartered && s.owner === p.idx)) && !l.study);
    const chartered = ownSettlements(st, p).some(s => s.chartered);
    const { unmet } = purchasable(st, p);
    if (chartered && free.length && unmet > 0) {
      // the free Lord closest to (or already at) the Citadel; with a single free Lord, only if no village is being founded
      const sorted = free.slice().sort((a, b) => dCit(a) - dCit(b));
      const founding = lords.some(l => l.sponsorOf != null && st.settlements.some(s => s.id === l.sponsorOf && !s.chartered));
      if (free.length >= 2 || founding || p.personality === 'Merchant' || st.rand() < 0.5) roles.citadel = sorted[0].id;
    }
    if (pers(p).hunt) {
      const h = free.filter(l => l.id !== roles.citadel).sort((a, b) => b.life - a.life)[0];
      if (h && (lords.length >= 2 || st.round > 30)) roles.hunter = h.id;
    }
    return roles;
    function dCit(l) { return Math.abs(l.x - 12) + Math.abs(l.y - 12) + Math.abs(l.L - 1) * 10; }
  }

  AI.movement = function (st, p, roll) {
    const roles = assignRoles(st, p);
    for (const l of CC.livingLords(st, p).sort((a, b) => a.id - b.id)) {
      const pr = CC.paths(st, l, false);
      const task = planLord(st, p, l, pr, roles);
      l.task = task;
      const { mp: base, notes } = CC.baseMovement(st, l, roll);
      // build the list of target anchors for this task
      let targets = [];
      if (task.type === 'home') targets = task.target;
      else if (task.type === 'study') targets = freeAnchorTargets(st, l, st.board.slots.filter(s => s.insts.includes(task.inst)));
      else if (task.type === 'citadel') targets = freeAnchorTargets(st, l, CC.MARKET.map(m => ({ L: 1, x: m.x, y: m.y })));
      else if (task.type === 'claim') targets = [CC.nodeId(task.site.L, task.site.x, task.site.y)];
      else if (task.type === 'hunt') {
        const o = st.lords.find(x => x.id === task.prey);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) {
          const x = o.x + dx, y = o.y + dy; if (x < 0 || y < 0 || x >= CC.NA || y >= CC.NA) continue;
          if (!CC.lordAt(st, o.L, x, y, l.id)) targets.push(CC.nodeId(o.L, x, y));
        }
      }
      const here = CC.nodeId(l.L, l.x, l.y);
      if (targets.includes(here) || task.stay) {
        // Empty Vessel: forgo movement for Potential when staying put
        if (CC.canUse(l, 6, 'Monastery')) { const v = CC.abilityVal(l, 'Monastery'); p.treasury.Potential += v; CC.markUse(st, l, 'Monastery', `forgoes movement for ${v} Potential`); }
        continue;
      }
      let goal = nearest(pr, targets), usePr = pr;
      if (!goal) {
        // try planning across water with a bridge
        const { cost } = CC.bridgeCostFor(st, p, [l]);
        if (Object.entries(cost).every(([r, q]) => p.treasury[r] >= q)) {
          const vp = CC.paths(st, l, true); const g2 = nearest(vp, targets);
          if (g2) { goal = g2; usePr = vp; }
        }
        if (!goal) { l.task = { type: 'stuck', label: 'No legal route to its goal' }; CC.pstat(p, 'stuck'); continue; }
      }
      let mp = base;
      const sur = surplus(st, p);
      if (goal.d > mp && CC.canUse(l, 12, 'Observatory') && p.treasury.Potential >= 1 && p.treasury.Essence >= 1 && sur.Potential >= 0 && sur.Essence >= 0) {
        p.treasury.Potential--; p.treasury.Essence--; const v = CC.abilityVal(l, 'Observatory'); mp += v; CC.markUse(st, l, 'Observatory', `+${v} movement (paid 1 Potential + 1 Essence)`);
      }
      if (goal.d > mp) {
        const h = CC.friendsAdjacent(st, l).find(f => CC.canUse(f, 20, 'Observatory'));
        if (h && p.treasury.Potential >= 1 && p.treasury.Essence >= 1 && sur.Potential >= 1) { p.treasury.Potential--; p.treasury.Essence--; const v = CC.abilityVal(h, 'Observatory'); mp += v; CC.markUse(st, h, 'Observatory', `gives ${CC.lordName(st, l)} +${v} movement`); }
      }
      const path = CC.pathTo(usePr, goal.id);
      const res = CC.moveAlong(st, l, path, mp);
      // if blocked by water on a bridge plan, remember where to build
      if (usePr !== pr) {
        const pass = CC.passFor(st, l.arch, false);
        const idx = path.findIndex(n => !pass[CC.nodeL(n)][CC.anchorIdx(CC.nodeX(n), CC.nodeY(n))]);
        if (idx > 0) l.bridgePlan = { L: CC.nodeL(path[idx]), x: CC.nodeX(path[idx]), y: CC.nodeY(path[idx]) };
      }
      if (res.moved) CC.log(st, `${CC.lordName(st, l)} moves ${res.spent}/${mp} → ${CC.coordCode(CC.lordMacro(l))}${notes.length ? ' (' + notes.join(', ') + ')' : ''}. Task: ${task.label}.`, 'move', p.idx);
    }
  };

  // ------------------------------------------------------------- negotiation & declaration
  AI.negotiate = function (st) {
    for (const l of st.lords) l.agreement = null;
    const alive = st.lords.filter(l => l.alive);
    for (const a of alive) {
      if (a.agreement) continue;
      for (const b of alive) {
        if (b.owner === a.owner || b.agreement || a.agreement || !CC.adjacentFp(a, b)) continue;
        const P = st.players[a.owner], Q = st.players[b.owner];
        if (st.rand() > pers(P).trade || st.rand() > pers(Q).trade) continue;
        const wP = wants(st, P), wQ = wants(st, Q), sP = surplus(st, P, wP), sQ = surplus(st, Q, wQ);
        let deal = null;
        for (const r of CC.RES) for (const s of CC.RES) {
          if (r === s) continue;
          const q = Math.min(sP[r], wQ[r] - Q.treasury[r], sQ[s], wP[s] - P.treasury[s], 3);
          if (q >= 1 && (!deal || q > deal.q)) deal = { r, s, q };
        }
        if (!deal) continue;
        a.agreement = { partner: b.id, give: { [deal.r]: deal.q }, get: { [deal.s]: deal.q } };
        b.agreement = { partner: a.id, give: { [deal.s]: deal.q }, get: { [deal.r]: deal.q } };
        CC.stat(st, 'negotiations');
        CC.log(st, `${P.name} and ${Q.name} negotiate: ${deal.q} ${deal.r} for ${deal.q} ${deal.s} (non-binding).`, 'trade', a.owner);
      }
    }
  };

  function attackEstimate(st, me, t) {
    let est = CC.ordinaryMod(me, 'attack') - CC.ordinaryMod(t, 'defense');
    const a = me.arch;
    const v = inst => CC.abilityVal(me, inst);
    if (a === 7 && CC.onOwnSettlement(st, me)) est += v('Stadium');
    if (a === 15) est += 0;
    if (a === 17 && t.life < me.life) est += v('Laboratory');
    if (a === 22 && t.life > me.life) est += v('Laboratory');
    if (a === 19) est += v('Stadium') * 0.5;
    if (a === 1 && CC.abilityLevel(me, 'Stadium')) est += v('Stadium') * 0.5;
    if (t.arch === 11) est -= CC.abilityVal(t, 'Conservatory');
    if (t.arch === 9) est -= CC.abilityVal(t, 'Library') * 0.5;
    return est;
  }

  AI.declare = function (st, p) {
    const P = pers(p);
    for (const l of CC.livingLords(st, p)) {
      l.decl = { type: 'pass' };
      // claim
      if (l.task && l.task.type === 'claim' && l.task.site && l.task.site.L === l.L && l.task.site.x === l.x && l.task.site.y === l.y) { l.decl = { type: 'claim' }; continue; }
      const foes = st.lords.filter(o => o.alive && o.owner !== p.idx && CC.adjacentFp(o, l));
      const atCitadel = l.L === 1 && Math.abs(l.x - 12) <= 3 && Math.abs(l.y - 12) <= 3;
      let attack = null;
      if (foes.length && !CC.sitFlag(st, 'noAttack') && (st.rules.allowCitadelCombat || !atCitadel)) {
        const prey = l.task && l.task.type === 'hunt' ? foes.find(f => f.id === l.task.prey) : null;
        const ranked = foes.map(f => ({ f, e: attackEstimate(st, l, f) + (f.sponsorOf != null ? 1 : 0) + (f.life <= 3 ? 2 : 0) })).sort((a, b) => b.e - a.e);
        const best = prey ? { f: prey, e: attackEstimate(st, l, prey) } : ranked[0];
        if ((prey || (best.e >= P.threshold && st.rand() < P.aggr)) && (l.life > 3 || P.hunt)) attack = best.f;
      }
      if (l.agreement) {
        const betray = attack || (P.betray && st.rand() < P.betray ? st.lords.find(x => x.id === l.agreement.partner) : null);
        if (betray && st.rand() < (P.betray || 0)) { l.decl = { type: 'attack', target: betray.id }; CC.pstat(p, 'betrayals'); CC.stat(st, 'betrayals'); continue; }
        l.decl = Object.assign({ type: 'trade' }, l.agreement); continue;
      }
      if (attack) { l.decl = { type: 'attack', target: attack.id }; continue; }
    }
  };
})();
