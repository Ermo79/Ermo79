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
  const ringRoom = (st, s) => CC.ringRoom(st, s);
  const SPELL = { Potential: 1, Essence: 1 };

  // How many tokens of each resource the Cestor intends to install soon.
  // Playtest 006: each intended foundation reserves the active construction price (rules.foundationCost) of its type;
  // at the Rulebook price of 1 this is exactly the original one-token reservation.
  function wants(st, p) {
    const w = CC.emptyTreasury(), c = Math.max(1, st.rules.foundationCost || 1);
    const sets = ownSettlements(st, p).filter(s => s.kind !== 'city');
    for (const s of sets) {
      if (ringRoom(st, s) === 0) continue;
      const miss = missing(s);
      if (s.chartered) { miss.forEach(r => w[r] += c); continue; }
      const have = CC.settlementTypes(s).size;
      const need = Math.max(0, st.rules.charterTypes - have);
      const list = [];
      if (miss.includes('Governance')) list.push('Governance');
      const rest = miss.filter(r => r !== 'Governance').sort((a, b) => p.treasury[b] - p.treasury[a]);
      while (list.length < Math.max(need, list.length ? 1 : 0) || (list.length < need)) { const r = rest.shift(); if (!r) break; list.push(r); }
      list.forEach(r => w[r] += c);
    }
    // a Cestor planning to expand keeps one Governance foundation's price for the next village
    if (sets.every(s => s.chartered) && sets.length) w.Governance += c;
    return w;
  }
  function surplus(st, p, w) { const s = {}; for (const r of CC.RES) s[r] = p.treasury[r] - (w || wants(st, p))[r]; return s; }
  function purchasable(st, p) {
    const w = wants(st, p), sur = surplus(st, p, w);
    const unmet = CC.RES.reduce((t, r) => t + Math.max(0, w[r] - p.treasury[r]), 0);
    const buys = CC.RES.reduce((t, r) => t + Math.max(0, Math.floor(sur[r] / CC.citadelRate(st, p))), 0);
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
    for (const r of CC.settlementTypes(s)) { const inst = CC.INST_OF_RES[r]; const lv = l.stamps[inst]; if (lv) t += CC.lordProd(st, a, inst, lv); }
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
    if (st.rules.capTrace) p._capAtConj = CC.capacity(st, p);   // Playtest 015A trace
    let guard = 0;
    while (guard++ < 6 && CC.livingLords(st, p).length + p.conjuring.length < CC.capacity(st, p) && p.templates.length) {
      if (!CC.startConjure(st, p, conjureChoice(st, p))) break;
    }
  };
  // the ordinary template choice: shortest conjuration duration, ties at random
  // Geography correction (21 Dec 2026), reproducibility: the former comparator drew st.rand() inside Array.sort, so the
  // number of draws depended on the JavaScript engine's sort algorithm (Node and Chromium diverged). One key per template,
  // drawn in template order, makes the choice identical in every runtime; ties are still broken uniformly at random.
  function conjureChoice(st, p) { const k = p.templates.map(id => [id, CC.archById(id).conjure, st.rand()]); k.sort((a, b) => a[1] - b[1] || a[2] - b[2]); return k[0][0]; }
  // Playtest 015B: at most `slots` initiations with the ordinary eligibility and choice; returns the number started
  AI.conjureSupplement = function (st, p, slots) {
    let n = 0;
    while (n < slots && CC.livingLords(st, p).length + p.conjuring.length < CC.capacity(st, p) && p.templates.length) {
      const id = conjureChoice(st, p); if (!CC.startConjure(st, p, id)) break;
      n++; p.conjuring[p.conjuring.length - 1].supp = true; CC.pstat(p, 'scInitiated_' + CC.archById(id).cls);
    }
    return n;
  };

  AI.devAbilities = function (st, p) {
    const w = wants(st, p);
    const sur = () => surplus(st, p, w);
    for (const l of CC.livingLords(st, p)) {
      const t = p.treasury;
      // Memory Returned to the Void: 1 Knowledge -> v Potential
      if (CC.canUse(l, 1, 'Monastery') && sur().Knowledge >= 1) { t.Knowledge--; const v = CC.abilityVal(l, 'Monastery'); t.Potential += v; CC.pstat(p, 'abilityGain_Potential', v); CC.markUse(st, l, 'Monastery', `1 Knowledge → ${v} Potential`); }
      // Supplies of Tomorrow: up to v other -> Materials
      if (CC.canUse(l, 2, 'Weavery') && w.Materials > t.Materials) {
        let n = Math.min(CC.abilityVal(l, 'Weavery'), w.Materials - t.Materials), done = 0;
        for (const r of CC.RES.filter(r => r !== 'Materials').sort((a, b) => sur()[b] - sur()[a])) while (n > 0 && sur()[r] >= 1) { t[r]--; t.Materials++; n--; done++; }
        if (done) CC.markUse(st, l, 'Weavery', `${done} tokens → Materials`);
      }
      // Else Made Form: spend 1 Potential + 1 Essence -> v Essence
      if (CC.canUse(l, 4, 'Observatory') && CC.canPayAbility(st, p, l, 'Observatory', SPELL) && sur().Potential >= 1) { CC.payAbility(st, p, l, 'Observatory', SPELL); const v = CC.abilityVal(l, 'Observatory'); t.Essence += v; CC.pstat(p, 'abilityGain_Essence', v); CC.markUse(st, l, 'Observatory', `→ ${v} Essence`); }
      // Manifestation of the Unmade: free Materials foundation where present
      if (CC.canUse(l, 14, 'Weavery')) {
        const s = ownSettlements(st, p).find(s => s.L === l.L && CC.overlaps(s.x, s.y, l.x, l.y) && !CC.settlementTypes(s).has('Materials') && CC.canInstall(st, p, s));
        if (s && CC.installFoundation(st, p, s, 'Materials', true)) CC.markUse(st, l, 'Weavery', 'installs a free Materials foundation');
      }
      // Stories That Might Have Been: 1 Culture -> v Potential
      if (CC.canUse(l, 16, 'Monastery') && sur().Culture >= 1) { t.Culture--; const v = CC.abilityVal(l, 'Monastery'); t.Potential += v; CC.pstat(p, 'abilityGain_Potential', v); CC.markUse(st, l, 'Monastery', `1 Culture → ${v} Potential`); }
      // Return to Potential: 1 Essence -> v Potential
      if (CC.canUse(l, 26, 'Monastery') && sur().Essence >= 1) { t.Essence--; const v = CC.abilityVal(l, 'Monastery'); t.Potential += v; CC.pstat(p, 'abilityGain_Potential', v); CC.markUse(st, l, 'Monastery', `1 Essence → ${v} Potential`); }
      // Possible Made Practical: up to v Materials -> needed others
      if (CC.canUse(l, 18, 'Weavery') && sur().Materials >= 1) {
        let n = Math.min(CC.abilityVal(l, 'Weavery'), sur().Materials), done = 0;
        for (const r of CC.RES.filter(r => r !== 'Materials' && w[r] > t[r])) { while (n > 0 && w[r] > t[r]) { t.Materials--; t[r]++; n--; done++; } }
        if (done) CC.markUse(st, l, 'Weavery', `${done} Materials → other tokens`);
      }
      // Restoration of the Possible: heal self or adjacent friendly
      if (CC.canUse(l, 18, 'Observatory') && CC.canPayAbility(st, p, l, 'Observatory', SPELL) && sur().Potential >= 0 && sur().Essence >= 0) {
        const v = CC.abilityVal(l, 'Observatory');
        const tgt = [l, ...CC.friendsAdjacent(st, l)].filter(x => x.life <= 10 - Math.ceil(v / 2)).sort((a, b) => a.life - b.life)[0];
        if (tgt) { CC.payAbility(st, p, l, 'Observatory', SPELL); const h = Math.min(v, 10 - tgt.life); tgt.life += h; CC.markUse(st, l, 'Observatory', `heals ${CC.lordName(st, tgt)} +${h}`); CC.pstat(p, 'healed', h); }
      }
    }
  };

  AI.devCitadel = function (st, p) {
    // the same exchange choices, made remotely when the experimental Early Remote Citadel Access applies
    const exchange = l => {
      let guard = 0;
      while (guard++ < 30) {
        const w = wants(st, p), sur = surplus(st, p, w);
        const need = CC.RES.filter(r => w[r] > p.treasury[r]).sort((a, b) => (w[b] - p.treasury[b]) - (w[a] - p.treasury[a]))[0];
        const rate = CC.citadelRate(st, p);
        const from = need && CC.RES.filter(r => r !== need && sur[r] >= rate && CC.marketAllowed(st, p, r, need)).sort((a, b) => sur[b] - sur[a])[0];
        if (need && !from) {
          // measurement only (Playtest 007): an unmet need at an eligible marketplace position that is not bought —
          // either no allowed type has `rate` tokens at all (cannot afford), or one does but those tokens are reserved (declined)
          const anyHeld = CC.RES.some(r => r !== need && p.treasury[r] >= rate && CC.marketAllowed(st, p, r, need));
          CC.pstat(p, anyHeld ? 'exDeclined' : 'exCannotAfford');
        }
        if (!need || !from) break;
        if (!(l ? CC.citadelExchange(st, l, from, need) : CC.remoteExchange(st, p, from, need))) break;
      }
    };
    if (CC.remoteEligible(st, p)) exchange(null);
    for (const l of CC.livingLords(st, p)) if (CC.citadelEligible(st, l)) exchange(l);
  };

  const NAMES_A = ['Cor', 'Ove', 'Mar', 'Spin', 'Cin', 'Still', 'Pel', 'Lau', 'Rad', 'Cres', 'Thren', 'Yul', 'Mor', 'Lux', 'Umb', 'Ast', 'Bel', 'Hal'];
  const NAMES_B = ['ward', 'holm', 'stead', 'mere', 'gate', 'cross', 'hollow', 'reach', 'mount', 'fold', 'haven', 'brook', 'spire', 'field'];
  function townName(st) { return NAMES_A[Math.floor(st.rand() * NAMES_A.length)] + NAMES_B[Math.floor(st.rand() * NAMES_B.length)]; }
  AI.townName = townName;   // Playtest 017: Charters granted by the engine's Development re-evaluation

  // Playtest 008 measurement only: each (settlement, missing type) the construction step considers, once per Development,
  // with its outcome. Pairs once blocked by the allowance are remembered to count deferred installations.
  function demand(st, p, s, r, why) {
    const stg = CC.constructionStage(p), key = s.id + ':' + r;
    if (why === 'sponsorship') { const l = st.lords.find(x => x.id === s.sponsor && x.alive); if (l && l.study) why = 'sponsorshipStudy'; }
    CC.pstat(p, 'dem_' + why); CC.pstat(p, 'dem_' + why + '_' + stg);
    if (s.chartered) CC.pstat(p, 'demTown_' + why);
    if (p.devFlagRound !== st.round) { p.devFlagRound = st.round; p.devFlags = {}; }
    p.devFlags[why] = true;
    if (why === 'limit') { if (p.devBlkRound !== st.round) { p.devBlkRound = st.round; p.devBlk = {}; } p.devBlk[r] = (p.devBlk[r] || 0) + 1; }
    // unique (settlement, type) pairs: each counted once per outcome over the game, however often it recurs
    p.demSeen = p.demSeen || {};
    if (!p.demSeen.any) p.demSeen.any = new Set();
    if (!p.demSeen.any.has(key)) { p.demSeen.any.add(key); CC.pstat(p, 'demU_requested'); }
    if (!p.demSeen[why]) p.demSeen[why] = new Set();
    if (!p.demSeen[why].has(key)) { p.demSeen[why].add(key); CC.pstat(p, 'demU_' + why); }
    p.limBlocked = p.limBlocked || new Set();
    if (why === 'limit' && !p.limBlocked.has(key)) { p.limBlocked.add(key); CC.pstat(p, 'limUniquePairs'); }
    if (why === 'installed' && p.limBlocked.has(key)) { p.limBlocked.delete(key); CC.pstat(p, 'limDeferredInstalled'); }
  }
  // ------------------------------------------------------------- Playtest 015A: developmental capacity trace (rules.capTrace)
  // Observational only: reads state through pure functions, never calls st.rand(), never changes state other than
  // the trace records p.ctDev, p.ctSites and ct_* statistics. Verified against archived games (replay identity).
  function ctPairs(st, p) {
    const cost = st.rules.foundationCost, rate = CC.citadelRate(st, p), w = wants(st, p), sur = surplus(st, p, w);
    const ban = CC.sitAny(st, 'noConstruction'), closed = CC.sitAny(st, 'citadelClosed');
    const atMarket = CC.livingLords(st, p).some(l => CC.citadelEligible(st, l, true));
    const out = { sponsorship: 0, sponsorEnrolled: 0, sponsorAway: 0, sponsorResting: 0, situation: 0, placement: 0, resInsufficient: 0, resReserved: 0, resConvertibleNoCommerce: 0, resConvertibleClosed: 0, resConvertibleOther: 0, allowance: 0, declined: 0, open: 0, convertible: 0 };
    for (const r of CC.RES) if (sur[r] >= rate) out.convertible += Math.floor(sur[r] / rate);
    for (const t of ownSettlements(st, p)) {
      if (t.kind === 'city') continue;
      for (const r of missing(t)) {
        out.open++;
        if (!CC.canInstall(st, p, t)) { out.sponsorship++; const l = st.lords.find(x => x.id === t.sponsor && x.alive);
          if (l && l.study) out.sponsorEnrolled++; else if (l && l.resting) out.sponsorResting++; else out.sponsorAway++; continue; }
        if (ban) { out.situation++; continue; }
        if (CC.ringRoom(st, t) <= 0) { out.placement++; continue; }
        if (p.treasury[r] < cost) {
          const conv = CC.RES.some(x => x !== r && sur[x] >= rate && CC.marketAllowed(st, p, x, r)), held = CC.RES.some(x => x !== r && p.treasury[x] >= rate);
          if (conv) out[closed ? 'resConvertibleClosed' : !atMarket ? 'resConvertibleNoCommerce' : 'resConvertibleOther']++; else out[held ? 'resReserved' : 'resInsufficient']++;
          continue; }
        if (CC.foundationAllowance(st, p) <= 0) out.allowance++; else out.declined++;
      }
    }
    return { out, w, sur, atMarket };
  }
  function ctDevelopment(st, p, T0) {
    const { out, w, sur } = ctPairs(st, p), T = CC.RES.reduce((t, r) => t + p.treasury[r], 0);
    const reserved = CC.RES.reduce((t, r) => t + Math.min(p.treasury[r], w[r]), 0);
    const living = CC.livingLords(st, p).length, cap = CC.capacity(st, p), pend = p.conjuring.length, waitPl = p.conjuring.filter(c => c.remaining <= 0).length;
    const unused = Math.max(0, cap - living - pend);
    const why = !unused ? '' : !p.templates.length ? 'noTemplate' : cap > (p._capAtConj || 0) ? 'capacityRoseAfterConjuration' : 'other';
    (p.ctDev = p.ctDev || []).push([st.round, +CC.constructionStage(p)[1], T0, T, reserved, out, cap, living, pend, waitPl, unused, why, p.vp]);
  }
  AI.devBuild = function (st, p) {
    const ctT0 = st.rules.capTrace ? CC.RES.reduce((t, r) => t + p.treasury[r], 0) : 0;
    if (st.rules.capTrace) { const r = AI._devBuild(st, p); ctDevelopment(st, p, ctT0); return r; }
    return AI._devBuild(st, p);
  };
  AI._devBuild = function (st, p) {
    const sets = ownSettlements(st, p).sort((a, b) => (b.chartered - a.chartered) || (CC.settlementTypes(b).size - CC.settlementTypes(a).size));
    for (const s of sets) {
      if (s.kind === 'city') continue;
      if (!CC.canInstall(st, p, s)) { for (const r of missing(s)) demand(st, p, s, r, 'sponsorship'); continue; }
      const miss = missing(s).sort((a, b) => (b === 'Governance') - (a === 'Governance'));
      for (const r of miss) {
        // Playtest 008: the AI respects the remaining per-Development allowance (unlimited by default); order and priorities unchanged
        // a pair counts as prevented by capacity only when it is otherwise affordable and placeable (exclusive capacity prevention)
        if (CC.foundationAllowance(st, p) <= 0) { const w = p.treasury[r] < st.rules.foundationCost ? 'resources' : CC.ringRoom(st, s) > 0 ? 'limit' : 'placement'; demand(st, p, s, r, w); continue; }
        if (p.treasury[r] < st.rules.foundationCost) { demand(st, p, s, r, 'resources'); continue; }
        const why = CC.installBlockReason(st, p, s, r);
        if (CC.installFoundation(st, p, s, r)) demand(st, p, s, r, 'installed'); else demand(st, p, s, r, why || 'other');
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
      const gain = CC.lordProd(st, a, inst, lv + 1) - (lv ? CC.lordProd(st, a, inst, lv) : 0);
      const slots = st.board.slots.filter(sl => sl.insts.includes(inst));
      const n = nearest(pr, freeAnchorTargets(st, l, slots)); if (!n) continue;
      const score = gain * 10 - n.d;
      if (gain > 0 && (!best || score > best.score)) best = { inst, level: lv + 1, d: n.d, gain, score };
    }
    return best;
  }

  // ------------------------------------------------------------- Playtest 013: experimental educational strategies
  // rules.aiEduStrategy: 0 = original AI (default); 'specialize' = Practitioner / Exemplar in a discipline the Lord already holds;
  // 'diversify' = an Initiate Stamp in an eligible discipline (one of the Archetype's wedges) the Lord does not hold.
  // Active only after the Cestor's first Municipal Charter; at most one educational Lord per Cestor at a time. Selection:
  // uncommitted Lords (not sponsoring an unchartered village) first, then the lowest estimated rounds to completion
  // (ceil(path MP to the nearest unoccupied enrollment slot / 3.5 mean roll) + elapsed intervals + 1 enrollment round), then
  // Lord id, then institution order. Uses ordinary movement, enrollment and study; nothing is granted or bypassed.
  const MEAN_MP = 3.5;
  function eduOpts(st, l, mode) {
    const a = CC.archById(l.arch), out = [];
    for (const inst of CC.INSTS.map(i => i.name)) {
      if (!a.wedges[inst]) continue; const lv = l.stamps[inst] || 0;
      if (mode === 'specialize' && lv >= 1 && lv < 3) out.push({ inst, level: lv + 1 });
      if (mode === 'diversify' && lv === 0) out.push({ inst, level: 1 });
      if (mode === 'mastery' && lv < 3) out.push({ inst, level: lv + 1 });   // Playtest 017: every legal objective
    }
    return out;
  }
  function eduReach(st, l, pr, inst) {
    const slots = st.board.slots.filter(sl => sl.insts.includes(inst));
    const free = nearest(pr, freeAnchorTargets(st, l, slots)), any = nearest(pr, slots.map(a => CC.nodeId(a.L, a.x, a.y)));
    return { free, any };
  }
  const sponsoring = (st, p, l) => l.sponsorOf != null && st.settlements.some(s => s.id === l.sponsorOf && s.owner === p.idx && !s.chartered);
  function eduEnd(st, p, why) { CC.pstat(p, 'eduObjEnd_' + why); p.eduObj = null; }
  // Playtest 014: economic assignments of a Lord at objective selection (measurement for all modes; protection under
  // rules.eduGate 'division'). exchanger = the free Lord nearest the Citadel once the Cestor holds a chartered settlement
  // (the Lord assignRoles gives the Citadel role, determined without its random draw); claim = an ongoing founding task.
  function eduDuties(st, p) {
    const lords = CC.livingLords(st, p), duty = {};
    const chartered = st.settlements.some(s => s.owner === p.idx && s.chartered);
    const free = lords.filter(l => !sponsoring(st, p, l) && !l.study && !(p.eduObj && p.eduObj.lord === l.id) && !(p.svcObj && p.svcObj.lord === l.id));
    const dC = l => Math.abs(l.x - CC.CITADEL.x) + Math.abs(l.y - CC.CITADEL.y) + Math.abs(l.L - 1) * 10;
    const ex = chartered && free.length ? free.slice().sort((a, b) => dC(a) - dC(b))[0] : null;
    for (const l of lords) duty[l.id] = p.svcObj && p.svcObj.lord === l.id ? 'service' : sponsoring(st, p, l) ? 'sponsor' : ex && ex.id === l.id ? 'exchanger'
      : l.task && l.task.type === 'claim' && l.task.site ? 'claim' : null;
    return duty;
  }
  function eduManage(st, p) {
    const mode = st.rules.aiEduStrategy; if (!mode || p.firstCharter == null) return null;
    const stg = 'S' + (p.firstCharter == null ? 1 : !(p.cityRounds || []).length ? 2 : p.cityRounds.length < 5 ? 3 : 4);
    const gate = st.rules.eduGate;
    let o = p.eduObj;
    if (o) {
      const l = st.lords.find(x => x.id === o.lord);
      // Playtest 014 measurement: another Lord of the Cestor died during the objective (the objective is not abandoned)
      if (o.others) { for (const id of o.others) { const x = st.lords.find(y => y.id === id); if (!x || !x.alive) { CC.pstat(p, 'eduOtherLordDied'); o.others = o.others.filter(z => z !== id); } } }
      if (!l || !l.alive) eduEnd(st, p, 'lordLost');
      else if ((l.stamps[o.inst] || 0) >= o.level) {
        CC.pstat(p, 'eduObjCompleted_' + (o.first ? 'first' : 'add')); CC.pstat(p, 'eduObjCompleted_' + (o.conj ? 'conj' : 'start'));
        CC.pstat(p, 'eduObjCompleted'); CC.pstat(p, 'eduObjCompleted_L' + o.level); CC.pstat(p, 'eduObjCompleted_' + stg);
        CC.pstat(p, 'eduObjCompleted_' + o.inst); CC.pstat(p, 'eduEnrolledRounds', (l.completedDev || st.round) - o.enrolled); eduEnd(st, p, 'completed');
      } else if (o.enrolled != null && !(l.study && l.study.inst === o.inst)) eduEnd(st, p, 'interrupted');
      else if (o.enrolled == null && l.study && l.study.inst === o.inst) { o.enrolled = l.study.started; CC.pstat(p, 'eduObjEnrolled'); CC.pstat(p, 'eduTravelRounds', o.enrolled - o.selected); }
      else if (o.enrolled == null) {
        const r = eduReach(st, l, CC.paths(st, l, false), o.inst);
        if (!r.free) { o.blocked = (o.blocked || 0) + 1; if (o.blocked >= 5) eduEnd(st, p, r.any ? 'slotsOccupied' : 'unreachable'); } else o.blocked = 0;
      }
    }
    if (p.eduObj) return p.eduObj;
    const active = CC.livingLords(st, p).filter(l => !CC.isResting(l));
    if (gate && active.length < 2) { CC.pstat(p, 'eduDeferred_fewLords'); CC.pstat(p, 'eduDeferredRounds'); return null; }   // Playtest 014
    const duty = eduDuties(st, p);
    let best = null, anyOpt = false, anyReach = false, anyProt = false;
    for (const l of CC.livingLords(st, p)) {
      if (CC.isResting(l) || l.study) continue;
      if (l.req) continue;   // Playtest 017: a Lord under a mandatory qualification objective is managed by reqManage
      if (gate === 'division' && duty[l.id]) { if (eduOpts(st, l, mode).length) { anyProt = true; CC.pstat(p, 'eduProtected_' + duty[l.id]); } continue; }
      const opts = eduOpts(st, l, mode); if (!opts.length) continue; anyOpt = true;
      const pr = CC.paths(st, l, false), com = sponsoring(st, p, l) ? 1 : 0;
      for (const op of opts) {
        const r = eduReach(st, l, pr, op.inst); if (r.any) anyReach = true; if (!r.free) continue;
        const est = Math.ceil(r.free.d / MEAN_MP) + st.rules.eduIntervals[op.level - 1] + 1;
        // Playtest 017 'mastery': advancement of a qualified Lord first (Practitioner/Exemplar), then first qualification of
        // an unstamped Lord, then diversification (an additional Initiate); within a category the original key
        const mcat = mode !== 'mastery' ? 0 : op.level >= 2 ? 0 : Object.values(l.stamps).some(v => v > 0) ? 2 : 1;
        const key = [mcat, com, est, l.id, CC.INSTS.findIndex(i => i.name === op.inst)];
        const j = best ? key.findIndex((v, i) => v !== best.key[i]) : -1;   // lexicographic comparison of the keys
        if (!best || (j >= 0 && key[j] < best.key[j])) best = { key, l, op, est, d: r.free.d, com };
      }
    }
    if (!best && anyProt) { CC.pstat(p, 'eduDeferred_protected'); CC.pstat(p, 'eduDeferredRounds'); return null; }   // Playtest 014
    if (!best) { CC.pstat(p, 'eduNoObj_' + (!anyOpt ? 'noEligibleObjective' : anyReach ? 'slotsOccupied' : 'unreachable')); CC.pstat(p, 'eduNoObjRounds'); return null; }
    p.eduObj = { lord: best.l.id, inst: best.op.inst, level: best.op.level, selected: st.round, enrolled: null, est: best.est, d: best.d, cls: CC.archById(best.l.arch).cls };
    // Playtest 014 measurement: first Stamp or additional, starting or conjured Lord, Lord population, displaced duty
    Object.assign(p.eduObj, { first: !Object.values(best.l.stamps).some(v => v > 0), conj: best.l.born > 0, pop: active.length,
      others: CC.livingLords(st, p).filter(x => x.id !== best.l.id).map(x => x.id) });
    CC.pstat(p, 'eduObjSel_' + (p.eduObj.first ? 'first' : 'add')); CC.pstat(p, 'eduObjSel_' + (p.eduObj.conj ? 'conj' : 'start'));
    CC.pstat(p, 'eduObjSelPop_' + Math.min(active.length, 5)); CC.pstat(p, 'eduObjSelDuty_' + (duty[best.l.id] || 'none'));
    CC.pstat(p, 'eduObjSelected'); CC.pstat(p, 'eduObjSelected_' + stg); CC.pstat(p, 'eduObjSelected_L' + best.op.level); CC.pstat(p, 'eduObjSelMP', best.d);
    if (best.com) CC.pstat(p, 'eduReassignSponsor');
    return p.eduObj;
  }
  // Playtest 013 diagnostic (rules.eduTrace, output only): each Lord's theoretical educational options at the Cestor's first
  // post-Charter movement — specialization and diversification objectives and MP to the nearest unoccupied slot.
  function eduSnapshot(st, p) {
    p.eduSnap = CC.livingLords(st, p).map(l => { const pr = CC.paths(st, l, false); const row = { arch: l.arch, cls: CC.archById(l.arch).cls, sponsor: sponsoring(st, p, l), study: !!l.study, stamps: Object.assign({}, l.stamps) };
      for (const mode of ['specialize', 'diversify']) { const o = eduOpts(st, l, mode); let dmin = null, occ = 0;
        for (const op of o) { const r = eduReach(st, l, pr, op.inst); if (r.free) dmin = dmin == null ? r.free.d : Math.min(dmin, r.free.d); else if (r.any) occ++; }
        row[mode] = { n: o.length, dmin, occupiedOnly: occ }; }
      return row; });
  }

  // ------------------------------------------------------------- Playtest 015: Municipal Service AI (rules.aiMuniService)
  // Identical in every reward condition. After the first Charter and with at least two active Lords, after the educational
  // objective has been chosen, one otherwise uncommitted Lord (no educational objective, not the Citadel exchanger, not a
  // sponsor of an unchartered village, no ongoing founding task) holding a Stamp that matches an installed foundation of an
  // owned chartered municipality is assigned there. Choice: already resident first, then shortest legal path, then Lord id,
  // then settlement id. It travels normally, serves three qualifying production opportunities at that municipality, and is
  // then released; it cannot be reassigned in the round of its release (ordinary planning runs first). Cancelled if the
  // Lord or municipality becomes ineligible, or after 5 consecutive rounds without a reachable free position.
  const RES_INST = Object.fromEntries(CC.INSTS.map(i => [i.res, i.name]));
  const svcMatch = (s, l) => s.foundations.some(f => (l.stamps[RES_INST[f.res]] || 0) > 0);
  const resident = (l, s) => l.L === s.L && Math.abs(l.x - s.x) < 2 && Math.abs(l.y - s.y) < 2;
  function svcTargets(st, l, s) { const out = []; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const x = s.x + dx, y = s.y + dy;
    if (x < 0 || y < 0 || x >= CC.NA || y >= CC.NA || CC.lordAt(st, s.L, x, y, l.id)) continue; out.push(CC.nodeId(s.L, x, y)); } return out; }
  function svcEnd(st, p, why) { CC.pstat(p, 'svcEnd_' + why); p.svcObj = null; }
  function svcManage(st, p) {
    if (!st.rules.aiMuniService || p.firstCharter == null) return null;
    const o = p.svcObj;
    if (o) {
      const l = st.lords.find(x => x.id === o.lord), s = st.settlements.find(x => x.id === o.sid);
      if (!l || !l.alive) svcEnd(st, p, 'lordLost');
      else if (!s || s.owner !== p.idx || !s.chartered || s.kind === 'ghost') svcEnd(st, p, 'municipalityLost');
      else if (l.study) svcEnd(st, p, 'enrolled');
      else if (!svcMatch(s, l)) svcEnd(st, p, 'noMatch');
      else if ((o.done || 0) >= 3) { svcEnd(st, p, 'completed'); CC.pstat(p, 'svcCompleted'); p.svcReleased = { lord: l.id, round: st.round }; }
      else if (resident(l, s)) { if (o.arrived == null) { o.arrived = st.round; CC.pstat(p, 'svcArrived'); CC.pstat(p, 'svcTravelRounds', st.round - o.selected); } o.blocked = 0; }
      else { const r = nearest(CC.paths(st, l, false), svcTargets(st, l, s)); if (!r) { o.blocked = (o.blocked || 0) + 1; if (o.blocked >= 5) svcEnd(st, p, 'unreachable'); } else o.blocked = 0; }
      if (p.svcObj) { CC.pstat(p, 'svcLordRounds'); return p.svcObj; }
    }
    const active = CC.livingLords(st, p).filter(l => !CC.isResting(l));
    if (active.length < 2) { CC.pstat(p, 'svcDeferred_fewLords'); return null; }
    const duty = eduDuties(st, p), towns = ownSettlements(st, p).filter(s => s.chartered && s.kind !== 'ghost');
    let best = null, anyFree = false;
    for (const l of CC.livingLords(st, p)) {
      if (CC.isResting(l) || l.study || (p.eduObj && p.eduObj.lord === l.id) || duty[l.id]) continue;
      if (p.svcReleased && p.svcReleased.lord === l.id && p.svcReleased.round === st.round) continue;
      anyFree = true; let pr = null;
      for (const s of towns) {
        if (!svcMatch(s, l)) continue;
        let d = 0; const res = resident(l, s);
        if (!res) { pr = pr || CC.paths(st, l, false); const r = nearest(pr, svcTargets(st, l, s)); if (!r) continue; d = r.d; }
        const key = [res ? 0 : 1, d, l.id, s.id];
        const j = best ? key.findIndex((v, i) => v !== best.key[i]) : -1;
        if (!best || (j >= 0 && key[j] < best.key[j])) best = { key, l, s, d, res };
      }
    }
    if (!best) { CC.pstat(p, 'svcNoCandidate_' + (anyFree ? 'noMatchOrReach' : 'noUncommittedLord')); return null; }
    const l = best.l, lv = Math.max(...best.s.foundations.map(f => l.stamps[RES_INST[f.res]] || 0));
    const startOnly = best.s.foundations.every(f => !(l.stamps[RES_INST[f.res]] > 0) || (l.born === 0 && RES_INST[f.res] === p.startInst && l.stamps[RES_INST[f.res]] === 1 && !(l.eduAcq && l.eduAcq[RES_INST[f.res]] != null)));
    p.svcObj = { lord: l.id, sid: best.s.id, selected: st.round, done: 0, arrived: best.res ? st.round : null, d: best.d };
    CC.pstat(p, 'svcSelected'); CC.pstat(p, 'svcSelected_' + (best.res ? 'resident' : 'travel')); CC.pstat(p, 'svcSelMP', best.d);
    CC.pstat(p, 'svcSelected_' + (startOnly ? 'start' : 'play')); CC.pstat(p, 'svcSelected_L' + lv); CC.pstat(p, 'svcSelected_' + CC.archById(l.arch).cls);
    CC.pstat(p, 'svcLordRounds');
    return p.svcObj;
  }
  // ------------------------------------------------------------- Playtest 017: mandatory qualification objectives
  // When municipal advancement depends on a Lord's mastery, that Lord receives a mandatory objective (l.req), one per Lord,
  // any number per Cestor at once. Needs: (Charter, rules.eduCharterReq) the sponsor of an own unchartered Village with at
  // least REQ_ANTICIPATE distinct foundation types (anticipation before the Village is complete; a starting Village with
  // one free foundation qualifies as soon as a second type is installed) lacks the required level; (City, rules.eduCityReq)
  // the qualifying Lord of an own Town not yet a City lacks Exemplar (anticipated from the Charter). The discipline
  // minimizes the estimated rounds to the required level (remaining study intervals + enrolment Developments + travel at
  // 3.5 MP per round to the nearest free slot), ties to the higher current level, then institution order; once chosen it is
  // kept while still valid. Mandatory objectives override the two-active-Lord gate, protected duties, sponsorship and the
  // pre-Charter restriction on objectives; study itself uses ordinary movement, enrolment and full intervals.
  // An orphaned Town (qualifying Lord dead) is assigned the uncommitted Lord with the highest mastery, which travels there
  // so that the engine lets it assume qualification at the next Development.
  const REQ_ANTICIPATE = 2;
  function reqNeeds(st, p) {
    const need = {};
    for (const s of ownSettlements(st, p)) {
      if (st.rules.eduCharterReq && !s.chartered && s.kind === 'village' && s.sponsor != null && CC.settlementTypes(s).size >= REQ_ANTICIPATE) {
        const l = st.lords.find(x => x.id === s.sponsor && x.alive); if (l && CC.mastery(l) < st.rules.eduCharterReq) need[l.id] = Math.max(need[l.id] || 0, st.rules.eduCharterReq); }
      if (st.rules.eduCityReq && s.chartered && !s.cityAwarded) {
        const l = s.qualLord != null ? st.lords.find(x => x.id === s.qualLord && x.alive) : null; if (l && CC.mastery(l) < st.rules.eduCityReq) need[l.id] = Math.max(need[l.id] || 0, st.rules.eduCityReq); }
    }
    return need;
  }
  function reqPlan(st, l, level) {
    const a = CC.archById(l.arch), pr = CC.paths(st, l, false); let best = null;
    for (const inst of CC.INSTS.map(i => i.name)) {
      if (!a.wedges[inst]) continue; const lv = l.stamps[inst] || 0; if (lv >= level) continue;
      const r = eduReach(st, l, pr, inst), n = r.free || r.any; if (!n) continue;
      let rem = 0; for (let k = lv; k < level; k++) rem += st.rules.eduIntervals[k] + 1;
      const key = [rem + Math.ceil(n.d / MEAN_MP), -lv, CC.INSTS.findIndex(i => i.name === inst)];
      const j = best ? key.findIndex((v, i) => v !== best.key[i]) : -1;
      if (!best || (j >= 0 && key[j] < best.key[j])) best = { key, inst };
    }
    return best ? best.inst : null;
  }
  function reqManage(st, p) {
    const need = reqNeeds(st, p);
    for (const l of CC.livingLords(st, p)) {
      const lvl = need[l.id];
      if (!lvl) { if (l.req) { CC.pstat(p, 'reqCompleted'); CC.pstat(p, 'reqCompleted_L' + l.req.level); CC.pstat(p, 'reqRounds', st.round - l.req.since); l.req = null; } continue; }
      if (l.req && (l.req.level !== lvl || (l.stamps[l.req.inst] || 0) >= lvl)) l.req = null;
      if (!l.req) { const inst = reqPlan(st, l, lvl); if (!inst) { CC.pstat(p, 'reqUnreachable'); continue; }
        l.req = { level: lvl, inst, since: st.round }; CC.pstat(p, 'reqSelected'); CC.pstat(p, 'reqSelected_L' + lvl); if (p.firstCharter == null) CC.pstat(p, 'reqSelectedPre');
        if (p.eduObj && p.eduObj.lord === l.id) eduEnd(st, p, 'mandatory'); }
      CC.pstat(p, 'reqLordRounds'); CC.pstat(p, l.study ? 'reqEnrolledRounds' : 'reqTravelRounds');
      if (p.firstCharter == null) CC.pstat(p, 'reqLordRoundsPre');
    }
    // orphaned Towns: the qualifying Lord is dead and no friendly Lord holds the role
    if (st.rules.eduCityReq) {
      const orphans = ownSettlements(st, p).filter(s => s.chartered && !s.cityAwarded && !(s.qualLord != null && st.lords.some(x => x.id === s.qualLord && x.alive)));
      for (const l of CC.livingLords(st, p)) if (l.qualTown != null && !orphans.some(s => s.id === l.qualTown)) l.qualTown = null;
      for (const s of orphans) { if (CC.livingLords(st, p).some(l => l.qualTown === s.id)) continue;
        const c = CC.livingLords(st, p).filter(l => !CC.isResting(l) && !l.req && !l.study && l.qualTown == null && !sponsoring(st, p, l)).sort((a, b) => CC.mastery(b) - CC.mastery(a) || a.id - b.id)[0];
        if (c) { c.qualTown = s.id; CC.pstat(p, 'qualAssigned'); } }
    }
  }
  // ------------------------------------------------------------- Playtest 018: civilization-wide milestone objective
  // rules.cityMilestone: until the Cestor's milestone holds, one Lord at a time carries a milestone objective (l.req with
  // ms: true, level = rules.cityMilestone). Selection begins once the Cestor has at least two fully active (materialized,
  // non-resting) Lords; with fewer, only when progression is blocked (an own Town with full City infrastructure awaits the
  // milestone), so a sole Lord may study without a permanent manpower deadlock. Candidates: living, non-resting Lords with an
  // eligible discipline whose nearest Institution slot is reachable. Key (lexicographic): (1) protected duty (sponsor of an
  // unchartered Village, Citadel exchanger, ongoing founding task: eduDuties) last — overridden only when every candidate
  // holds one; (2) estimated rounds to Exemplar = remaining study intervals + enrolment Developments + travel at 3.5 MP per
  // round (an enrolled Lord: only its current discipline, remaining progress counted, no travel); (3) higher current level;
  // (4) Lord id; (5) institution order. No Archetype or discipline is forced. The objective is kept while the Lord lives and
  // the milestone is open; it overrides voluntary objectives (a conflicting eduObj of the same Lord ends) and the PT014
  // gates. After the milestone, ordinary education resumes; nothing raises later attendance.
  function msEstimate(st, l, inst, pr, level) {
    const lv = l.stamps[inst] || 0; let rem = 0, d = 0;
    if (l.study) { if (l.study.inst !== inst) return null; rem = st.rules.eduIntervals[l.study.target - 1] - l.study.progress; for (let k = l.study.target; k < level; k++) rem += st.rules.eduIntervals[k] + 1; return { est: rem, d: 0 }; }
    const r = eduReach(st, l, pr, inst), n = r.free || r.any; if (!n) return null; d = n.d;
    for (let k = lv; k < level; k++) rem += st.rules.eduIntervals[k] + 1;
    return { est: rem + Math.ceil(d / MEAN_MP), d };
  }
  function msManage(st, p) {
    const level = st.rules.cityMilestone, lords = CC.livingLords(st, p);
    if (p.exMilestone != null) { for (const l of lords) if (l.req && l.req.ms) { CC.pstat(p, 'msObjCompleted'); CC.pstat(p, 'msObjRounds', st.round - l.req.since); l.req = null; } return; }
    let cur = lords.find(l => l.req && l.req.ms);
    if (!cur && p._msLord != null) { CC.pstat(p, 'msObjLordLost'); p._msLord = null; }
    if (cur && (cur.stamps[cur.req.inst] || 0) >= level) { cur.req = null; cur = null; }
    if (!cur) {
      const active = lords.filter(l => !CC.isResting(l));
      const blocked = ownSettlements(st, p).some(s => s.chartered && !s.cityAwarded && CC.settlementTypes(s).size >= 8);
      if (active.length < 2 && !blocked) { CC.pstat(p, 'msWaitLords'); return; }
      const duty = eduDuties(st, p); let best = null;
      for (const l of active) {
        const a = CC.archById(l.arch), pr = l.study ? null : CC.paths(st, l, false);
        for (const inst of CC.INSTS.map(i => i.name)) { if (!a.wedges[inst]) continue;
          const e = msEstimate(st, l, inst, pr, level); if (!e) continue;
          const key = [duty[l.id] ? 1 : 0, e.est, -(l.stamps[inst] || 0), l.id, CC.INSTS.findIndex(i => i.name === inst)];
          const j = best ? key.findIndex((v, i) => v !== best.key[i]) : -1;
          if (!best || (j >= 0 && key[j] < best.key[j])) best = { key, l, inst, e }; } }
      if (!best) { CC.pstat(p, 'msUnreachable'); return; }
      const l = best.l; cur = l; p._msLord = l.id;
      l.req = { level, inst: best.inst, since: st.round, ms: true };
      CC.pstat(p, 'msObjSelected'); CC.pstat(p, 'msSel_' + (l.born > 0 ? 'conj' : 'start')); CC.pstat(p, 'msSel_' + CC.archById(l.arch).cls); CC.pstat(p, 'msSel_L' + (l.stamps[best.inst] || 0));
      CC.pstat(p, 'msSelEst', best.e.est); CC.pstat(p, 'msSelPop_' + Math.min(active.length, 5)); if (p.firstCharter == null) CC.pstat(p, 'msSelPreCharter');
      if (active.length < 2) CC.pstat(p, 'msSelSolo'); if (duty[l.id]) { CC.pstat(p, 'msSelOverride'); CC.pstat(p, 'msSelOverride_' + duty[l.id]); }
      if (best.inst === 'Monastery' || best.inst === 'Observatory') CC.pstat(p, 'msSelMagic');
      if (p.ms1 == null) p.ms1 = st.round;
      if (p.eduObj && p.eduObj.lord === l.id) eduEnd(st, p, 'milestone');
    }
    CC.pstat(p, 'msLordRounds'); CC.pstat(p, cur.study ? 'msEnrolledRounds' : 'msTravelRounds'); if (p.firstCharter == null) CC.pstat(p, 'msLordRoundsPre');
  }
  AI.serviceChoice = function (st, p, opts) {   // the discipline most needed for intended foundations; ties in resource order
    const w = wants(st, p);
    return opts.slice().sort((a, b) => ((w[b] - p.treasury[b]) - (w[a] - p.treasury[a])) || CC.RES.indexOf(a) - CC.RES.indexOf(b))[0];
  };

  function planLord(st, p, l, pr, roles) {
    const P = pers(p);
    if (l.study) return { type: 'study', inst: l.study.inst, level: l.study.target, stay: true, label: `Studying at ${l.study.inst}` };
    if (l.req) return { type: 'study', inst: l.req.inst, level: (l.stamps[l.req.inst] || 0) + 1, req: true, label: `Required qualification: ${['Initiate', 'Practitioner', 'Exemplar'][l.stamps[l.req.inst] || 0]} at the ${l.req.inst}` };   // Playtest 017
    if (l.qualTown != null) { const t = st.settlements.find(x => x.id === l.qualTown);   // Playtest 017: assume qualification of an orphaned Town
      if (t) return { type: 'qualify', target: [CC.nodeId(t.L, t.x, t.y)], label: `Assuming City qualification at ${t.name}` }; }
    if (roles.edu && roles.edu.lord === l.id) return { type: 'study', inst: roles.edu.inst, level: roles.edu.level, label: `Educational objective: ${['Initiate', 'Practitioner', 'Exemplar'][roles.edu.level - 1]} at the ${roles.edu.inst}` };   // Playtest 013
    if (roles.svc && roles.svc.lord === l.id) {   // Playtest 015
      const s = st.settlements.find(x => x.id === roles.svc.sid);
      if (resident(l, s)) return { type: 'serve', stay: true, label: `Municipal service at ${s.name}` };
      return { type: 'serve', target: svcTargets(st, l, s), label: `Travelling to municipal service at ${s.name}` };
    }
    // keep a running Citadel visit until purchases are done
    const atMarket = CC.inMarketplace(l);
    const s = l.sponsorOf != null ? st.settlements.find(x => x.id === l.sponsorOf && x.owner === p.idx && !x.chartered) : null;
    if (s) {
      const miss = missing(s);
      const room = ringRoom(st, s) > 0;
      const affordable = room && miss.some(r => p.treasury[r] >= st.rules.foundationCost);
      const home = { type: 'home', target: [CC.nodeId(s.L, s.x, s.y)], label: 'Tending sponsored village' };
      if (affordable) return home;
      const prod = prodAt(st, l, s);
      // EXPERIMENTAL (Playtest 003): with Early Remote Citadel Access the exchanges happen remotely, so no trip is needed
      const remote = st.rules.remoteCitadel && p.firstCharter == null;
      const { buys: buys0, unmet } = purchasable(st, p);
      const buys = remote ? 0 : buys0;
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

  // Playtest 015A trace: primary activity of each Lord each movement (exclusive), with overlap counters, and an
  // enumeration of legal founding sites when a free Lord finds none (or begins a founding task).
  function ctLord(st, p, l, task, pr, roles) {
    const stg = CC.constructionStage(p), sp = sponsoring(st, p, l);
    const cat = l.study ? 'enrolled' : task.type === 'study' ? (roles.edu && roles.edu.lord === l.id ? 'eduTravel' : 'sponsorStudyTravel')
      : sp ? (task.type === 'citadel' ? 'sponsorCitadel' : 'sponsorHome')
      : task.type === 'claim' ? 'founding' : task.type === 'hunt' ? 'combat'
      : task.label && task.label.startsWith('No site found') ? 'idleNoSite' : task.type === 'citadel' ? 'citadel' : 'other';
    CC.pstat(p, 'ct_lord_' + cat); CC.pstat(p, 'ct_lord_' + cat + '_' + stg); CC.pstat(p, 'ct_lordRounds_' + stg);
    if (l.study && sp) CC.pstat(p, 'ct_overlap_sponsorEnrolled');
    if (sp && task.type === 'citadel') CC.pstat(p, 'ct_overlap_sponsorCitadel');
    if (roles.citadel === l.id) CC.pstat(p, 'ct_role_exchanger_' + stg);
    if (task.type === 'claim' && task.site) CC.pstat(p, 'ct_claimDist', pr.dist[CC.nodeId(task.site.L, task.site.x, task.site.y)] || 0);
    const newClaim = task.type === 'claim' && !(l._ctClaim && l._ctClaim === CC.nodeId(task.site.L, task.site.x, task.site.y));
    if (task.type === 'claim') l._ctClaim = CC.nodeId(task.site.L, task.site.x, task.site.y); else l._ctClaim = null;
    if (cat === 'idleNoSite' || newClaim) {
      let legal = 0, reach = 0, range = 0;
      for (let L = 0; L < 3; L++) for (let y = 1; y < CC.NA - 1; y++) for (let x = 1; x < CC.NA - 1; x++) {
        if (!CC.canClaimSite(st, L, x, y, l.id) || CC.ringQuality(st, L, x, y) < 8) continue;
        if (st.settlements.some(s => s.L === L && Math.abs(s.x - x) < 5 && Math.abs(s.y - y) < 5)) continue;
        legal++; const d = pr.dist[CC.nodeId(L, x, y)]; if (d < 1e9) { reach++; if (d <= 40) range++; }
      }
      (p.ctSites = p.ctSites || []).push([st.round, +stg[1], cat === 'idleNoSite' ? 0 : 1, legal, reach, range, CC.archById(l.arch).cls]);
    }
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

  function assignRoles(st, p, edu) {
    const roles = {};
    const lords = CC.livingLords(st, p);
    const free = lords.filter(l => !(edu && edu.lord === l.id) && !(p.svcObj && p.svcObj.lord === l.id) && (l.sponsorOf == null || !st.settlements.some(s => s.id === l.sponsorOf && !s.chartered && s.owner === p.idx)) && !l.study);
    const chartered = ownSettlements(st, p).some(s => s.chartered);
    const { unmet } = purchasable(st, p);
    // Playtest 013 measurement: the educational Lord would otherwise have been the only candidate for the Citadel role
    if (edu && chartered && unmet > 0 && !free.length) { const l = lords.find(x => x.id === edu.lord); if (l && !l.study && !(l.sponsorOf != null && st.settlements.some(s => s.id === l.sponsorOf && !s.chartered && s.owner === p.idx))) CC.pstat(p, 'eduDisplacedCitadel'); }
    if (edu) { CC.pstat(p, 'eduLordRounds'); if (lords.length === 1) CC.pstat(p, 'eduOnlyLordRounds'); }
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
    function dCit(l) { return Math.abs(l.x - CC.CITADEL.x) + Math.abs(l.y - CC.CITADEL.y) + Math.abs(l.L - 1) * 10; }
  }

  AI.movement = function (st, p, roll) {
    if (st.rules.eduTrace && p.firstCharter != null && !p.eduSnap) eduSnapshot(st, p);   // Playtest 013 diagnostic (output only)
    const edu = st.rules.aiEduStrategy ? eduManage(st, p) : null;                         // Playtest 013 experimental strategy
    const svc = st.rules.aiMuniService ? svcManage(st, p) : null;                         // Playtest 015 experimental assignment
    if (st.rules.eduCharterReq || st.rules.eduCityReq) reqManage(st, p);                   // Playtest 017 mandatory qualification
    if (st.rules.cityMilestone) msManage(st, p);                                           // Playtest 018 milestone objective
    const roles = assignRoles(st, p, edu); if (edu) roles.edu = edu; if (svc) roles.svc = svc;
    // Playtest 019 measurement (output only): enemy Lords holding educational VP, and whether any own active Lord can reach
    // them under Law Zero (static passability for its Archetype) at all / within 30 MP, from start-of-movement positions
    const edFoes = st.rules.scoreTrace ? st.lords.filter(o => o.alive && o.owner !== p.idx && o.eduVP > 0) : [], edReach = new Set(), edNear = new Set();
    for (const l of CC.livingLords(st, p).sort((a, b) => a.id - b.id)) {
      // Generation II: a newly materialized Lord rests (no plan, no movement, no Guardian)
      if (CC.isResting(l)) { l.task = { type: 'rest', stay: true, label: 'Resting (newly materialized)' }; continue; }
      const pr = CC.paths(st, l, false);
      for (const o of edFoes) { const d = pr.dist[CC.nodeId(o.L, o.x, o.y)]; if (d < 1e9) { edReach.add(o.id); if (d <= 30) edNear.add(o.id); } }
      const task = planLord(st, p, l, pr, roles);
      l.task = task;
      if (st.rules.capTrace) ctLord(st, p, l, task, pr, roles);   // Playtest 015A trace
      const { mp: base, notes } = CC.baseMovement(st, l, roll);
      // build the list of target anchors for this task
      let targets = [];
      if (task.type === 'home') targets = task.target;
      else if (task.type === 'study') targets = freeAnchorTargets(st, l, st.board.slots.filter(s => s.insts.includes(task.inst)));
      else if (task.type === 'citadel') targets = freeAnchorTargets(st, l, CC.MARKET.map(m => ({ L: 1, x: m.x, y: m.y })));
      else if (task.type === 'claim') targets = [CC.nodeId(task.site.L, task.site.x, task.site.y)];
      else if (task.type === 'serve' || task.type === 'qualify') targets = task.target || [];
      else if (task.type === 'hunt') {
        const o = st.lords.find(x => x.id === task.prey);
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === 2) {
          const x = o.x + dx, y = o.y + dy; if (x < 0 || y < 0 || x >= CC.NA || y >= CC.NA) continue;
          if (!CC.lordAt(st, o.L, x, y, l.id)) targets.push(CC.nodeId(o.L, x, y));
        }
      }
      const here = CC.nodeId(l.L, l.x, l.y);
      if (task.label === 'Waiting at the Citadel marketplace') { CC.pstat(p, 'marketWaitRounds'); if (p.firstCharter == null) CC.pstat(p, 'marketWaitPre'); }
      if (targets.includes(here) || task.stay) {
        // Empty Vessel: forgo movement for Potential when staying put
        const vessel = CC.canUse(l, 6, 'Monastery') ? CC.abilityVal(l, 'Monastery') : 0;
        const vow = base > 0 && CC.canAct(st, l, 'situationForfeit') ? CC.sitHooks(st, 'forfeit').map(s => [s, s.card.fx.forfeit]).find(([, f]) => (l.stamps[f.inst] || 0) > 0) : null;
        if (vow && vow[1].n >= vessel) { p.treasury[vow[1].res] += vow[1].n; CC.pstat(p, 'situationForfeits'); CC.pstat(p, 'sitGain', vow[1].n); CC.log(st, `${CC.lordName(st, l)} forfeits its movement for ${vow[1].n} ${vow[1].res} (${CC.sitName(vow[0])}).`, 'situation', p.idx); }
        else if (vessel) { p.treasury.Potential += vessel; CC.pstat(p, 'abilityGain_Potential', vessel); CC.markUse(st, l, 'Monastery', `forgoes movement for ${vessel} Potential`); }
        continue;
      }
      if (task.type === 'citadel' && !targets.length && !targets.includes(here)) CC.pstat(p, 'marketFull');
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
      if (goal.d > mp && CC.canUse(l, 12, 'Observatory') && CC.canPayAbility(st, p, l, 'Observatory', SPELL) && sur.Potential >= 0 && sur.Essence >= 0) {
        CC.payAbility(st, p, l, 'Observatory', SPELL); const v = CC.abilityVal(l, 'Observatory'); mp += v; CC.markUse(st, l, 'Observatory', `+${v} movement (paid 1 Potential + 1 Essence)`);
      }
      if (goal.d > mp) {
        const h = CC.friendsAdjacent(st, l).find(f => CC.canUse(f, 20, 'Observatory'));
        if (h && CC.canPayAbility(st, p, h, 'Observatory', SPELL) && sur.Potential >= 1) { CC.payAbility(st, p, h, 'Observatory', SPELL); const v = CC.abilityVal(h, 'Observatory'); mp += v; CC.markUse(st, h, 'Observatory', `gives ${CC.lordName(st, l)} +${v} movement`); }
      }
      const path = CC.pathTo(usePr, goal.id);
      const res = CC.moveAlong(st, l, path, mp);
      if (task.type === 'citadel' && p.firstCharter == null && res.moved) { CC.pstat(p, 'citTravelRounds'); CC.pstat(p, 'citTravelMP', res.spent); }
      // if blocked by water on a bridge plan, remember where to build
      if (usePr !== pr) {
        const pass = CC.passFor(st, l.arch, false);
        const idx = path.findIndex(n => !pass[CC.nodeL(n)][CC.anchorIdx(CC.nodeX(n), CC.nodeY(n))]);
        if (idx > 0) l.bridgePlan = { L: CC.nodeL(path[idx]), x: CC.nodeX(path[idx]), y: CC.nodeY(path[idx]) };
      }
      if (res.moved) CC.log(st, `${CC.lordName(st, l)} moves ${res.spent}/${mp} → ${CC.coordCode(CC.lordMacro(l))}${notes.length ? ' (' + notes.join(', ') + ')' : ''}. Task: ${task.label}.`, 'move', p.idx);
    }
    if (edFoes.length) { CC.pstat(p, "acc_edTargets", edFoes.length); CC.pstat(p, "acc_edReach", edReach.size); CC.pstat(p, "acc_edNear", edNear.size); CC.pstat(p, "acc_rounds"); }   // Playtest 019
  };


  // ------------------------------------------------------------- Situation card decisions
  const lordValue = l => Object.values(l.stamps).reduce((t, v) => t + v, 0) * 2 + l.life / 5 + (l.task && l.task.type === 'hunt' ? 3 : 0);
  AI.pickLordForSituation = function (st, p, cands, good) {
    if (!cands.length) return null;
    const sorted = cands.slice().sort((a, b) => lordValue(b) - lordValue(a));
    return (good ? sorted[0] : sorted[sorted.length - 1]).id;
  };
  // n resources the Cestor most wants (optionally limited to `types`)
  AI.chooseGains = function (st, p, n, types) {
    const w = wants(st, p), have = Object.assign({}, p.treasury), out = [];
    const pool = (types && types.length ? types : CC.RES).slice();
    if (!pool.length) return out;
    for (let k = 0; k < n; k++) {
      const r = pool.slice().sort((a, b) => (w[b] - have[b]) - (w[a] - have[a]) || have[a] - have[b])[0];
      out.push(r); have[r]++;
    }
    return out;
  };
  // up to n tokens the Cestor minds losing least, drawn from `amt` (defaults to the treasury)
  AI.chooseLosses = function (st, p, n, amt) {
    const src = Object.assign({}, amt || p.treasury), w = wants(st, p), out = [];
    for (let k = 0; k < n; k++) {
      const opts = CC.RES.filter(r => src[r] > 0);
      if (!opts.length) break;
      const r = opts.sort((a, b) => ((src[b] + (amt ? p.treasury[b] : 0)) - w[b]) - ((src[a] + (amt ? p.treasury[a] : 0)) - w[a]))[0];
      out.push(r); src[r]--;
    }
    return out;
  };
  AI.chooseSacrifice = function (st, list) {
    return list.slice().sort((a, b) => (a.chartered - b.chartered) || (a.foundations.length - b.foundations.length))[0];
  };
  AI.chooseSpecialization = function (st, p) {
    let best = null;
    const w = wants(st, p);
    for (const c of CC.rawProduction(st, p)) {
      if (!c.chartered) continue;
      for (const r of CC.RES) if (c.amt[r] > 0) {
        const v = c.amt[r] * 10 + (w[r] - p.treasury[r]);
        if (!best || v > best.v) best = { id: c.s.id, name: c.s.name, res: r, v };
      }
    }
    return best;
  };
  // free foundations granted by a card (21, 37, 65, 67, 107). types: fixed list, or null = Cestor's choice
  AI.situationFoundations = function (st, p, cardN, types, count, distinct) {
    if (!p) return;
    const sets = ownSettlements(st, p).filter(s => s.kind !== 'city');
    const want = types ? types.length : count;
    if (types && types.length > 1 && types.every(r => r === types[0])) {
      // e.g. two Culture foundations: the second is always a duplicate that fills one of the eight ring cells a City needs
      CC.log(st, `  ${p.name} declines: duplicate ${types[0]} foundations would block a future City.`, 'situation', p.idx);
      CC.pstat(p, 'situationDeclined'); return;
    }
    let best = null;
    for (const s of sets) {
      const miss = missing(s), room = ringRoom(st, s);
      if (room < want) continue;
      if (cardN === 67 && (s.kind !== 'village' || CC.settlementTypes(s).has('Governance'))) continue;
      if (cardN === 37 && s.kind !== 'village') continue;
      const pickList = types ? types.filter(r => miss.includes(r)) : miss.sort((a, b) => (b === 'Governance') - (a === 'Governance') || p.treasury[a] - p.treasury[b]).slice(0, want);
      if (pickList.length < want) continue;
      const score = CC.settlementTypes(s).size + (s.chartered ? 3 : 0) + (miss.includes('Governance') ? 2 : 0);
      if (!best || score > best.score) best = { s, pickList, score };
    }
    if (!best) { CC.log(st, `  ${p.name} has no settlement where the free foundations would help, and declines.`, 'situation', p.idx); CC.pstat(p, 'situationDeclined'); return; }
    for (const r of best.pickList) CC.installFoundation(st, p, best.s, r, 'situation');
    CC.pstat(p, 'situationFoundations', best.pickList.length);
    if (CC.charterEligible(st, best.s)) CC.petitionCharter(st, p, best.s, townName(st));
  };
  // once-per-Cestor exchanges an active card offers (020, 062) and the Gnomes' offering (068)
  AI.devSituations = function (st, p) {
    for (const s of CC.sitHooks(st, 'offer')) {
      const o = s.card.fx.offer; s.data.used = s.data.used || {};
      if (s.data.used[p.idx]) continue;
      const w = wants(st, p), sur = surplus(st, p, w);
      const need = CC.RES.filter(r => r !== o.from && w[r] > p.treasury[r]).sort((a, b) => (w[b] - p.treasury[b]) - (w[a] - p.treasury[a]))[0];
      if (need && sur[o.from] >= o.n && CC.situationOffer(st, p, o.from, o.n, need, CC.sitName(s))) s.data.used[p.idx] = 1;
    }
    for (const s of CC.sitHooks(st, 'gnomeOffering')) {
      if (!st.settlements.some(x => x.owner === p.idx && x.chartered)) continue;
      s.data.used = s.data.used || {}; const key = st.round + ':' + p.idx;
      if (s.data.used[key]) continue;
      const w = wants(st, p), sur = surplus(st, p, w);
      const gain = (w.Governance > p.treasury.Governance ? 1 : 0) + (w.Knowledge > p.treasury.Knowledge ? 1 : 0);
      const give = CC.RES.filter(r => r !== 'Governance' && r !== 'Knowledge' && sur[r] >= 1).sort((a, b) => sur[b] - sur[a]);
      const list = give[0] && sur[give[0]] >= 2 ? [give[0], give[0]] : give.slice(0, 2);
      if (gain < 1 || list.length < 2) continue;
      list.forEach(r => p.treasury[r]--); p.treasury.Governance++; p.treasury.Knowledge++; s.data.used[key] = 1; CC.pstat(p, 'sitExchanged', 2);
      CC.pstat(p, 'situationOffers');
      CC.log(st, `${p.name} offers the Gnomes ${CC.fmtList(list)} for 1 Governance and 1 Knowledge (${CC.sitName(s)}).`, 'situation', p.idx);
    }
  };

  // ------------------------------------------------------------- negotiation & declaration
  AI.negotiate = function (st) {
    for (const l of st.lords) l.agreement = null;
    const alive = st.lords.filter(l => l.alive && CC.canAct(st, l, 'negotiate'));   // Generation II: resting and enrolled Lords do not negotiate
    for (const a of alive) {
      if (a.agreement) continue;
      for (const b of alive) {
        if (b.owner === a.owner || b.agreement || a.agreement || !CC.adjacentFp(a, b)) continue;
        const P = st.players[a.owner], Q = st.players[b.owner];
        // Playtest 007 measurement: the deal is evaluated before the personality rolls (it uses no randomness, so the
        // random stream and every decision are unchanged); complementary pairs can then be counted.
        const wP = wants(st, P), wQ = wants(st, Q), sP = surplus(st, P, wP), sQ = surplus(st, Q, wQ);
        let deal = null;
        for (const r of CC.RES) for (const s of CC.RES) {
          if (r === s) continue;
          const q = Math.min(sP[r], wQ[r] - Q.treasury[r], sQ[s], wP[s] - P.treasury[s], 3);
          if (q >= 1 && (!deal || q > deal.q)) deal = { r, s, q };
        }
        CC.stat(st, 'adjPairs'); if (deal) CC.stat(st, 'compPairs');
        if (st.rand() > pers(P).trade || st.rand() > pers(Q).trade) { if (deal) CC.stat(st, 'compPairsDeclined'); continue; }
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
    if (st.rules.scoreTrace) for (const l of CC.livingLords(st, p)) if (l.eduVP > 0) {   // Playtest 019 measurement: exposure of own scoring Lords
      CC.pstat(p, 'expo_edLordRounds'); if (st.lords.some(o => o.alive && o.owner !== p.idx && CC.adjacentFp(o, l))) CC.pstat(p, 'expo_edAdjacent'); }
    for (const l of CC.livingLords(st, p)) {
      l.decl = { type: 'pass' };
      if (!CC.canAct(st, l, 'declare')) continue;   // Generation II: resting and enrolled Lords pass
      // claim
      if (l.task && l.task.type === 'claim' && l.task.site && l.task.site.L === l.L && l.task.site.x === l.x && l.task.site.y === l.y) { l.decl = { type: 'claim' }; continue; }
      const foes = st.lords.filter(o => o.alive && o.owner !== p.idx && CC.adjacentFp(o, l));
      const atCitadel = l.L === 1 && CC.footprintCells(l.x, l.y).some(([cx, cy]) => cx >= CC.CITADEL_Q.x0 && cx <= CC.CITADEL_Q.x1 && cy >= CC.CITADEL_Q.y0 && cy <= CC.CITADEL_Q.y1);   // in quadrant 000
      let attack = null;
      if (foes.length && !CC.sitAny(st, 'noAttack') && (st.rules.allowCitadelCombat || !atCitadel)) {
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
      if (st.rules.scoreTrace && foes.length) {   // Playtest 019 measurement: does the existing AI single out scoring Lords?
        CC.pstat(p, 'dec_withFoe'); const ed = foes.some(f => f.eduVP > 0); if (ed) CC.pstat(p, 'dec_withEdFoe');
        if (attack) { CC.pstat(p, 'dec_attack'); if (ed) CC.pstat(p, 'dec_attackWithEdFoe'); if (attack.eduVP > 0) CC.pstat(p, 'dec_attackEd'); } }
      if (attack) { l.decl = { type: 'attack', target: attack.id }; continue; }
    }
  };
})();
