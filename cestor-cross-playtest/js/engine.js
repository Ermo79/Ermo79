/* Cestor Cross — rules engine (Playtest Edition 0.1 + Appendix A conventions).
   Pure logic: no DOM. Works in the browser and in Node (see cli/simulate.js).
   Every PLAYTEST convention the rulebook marks as provisional is exposed in cfg.rules
   so it can be varied from the UI without editing code. */
(function () {
  const CC = globalThis.CC = globalThis.CC || {};

  // ---------------------------------------------------------------- constants
  const N = 27;          // cells per side on one level (3 macros x 9)
  const NA = N - 1;      // anchor positions per side for a 2x2 footprint
  const LEVELS = ['Egi', 'Miasak', 'Solu'];       // L=0 up (z=+1), L=1 seam, L=2 down (z=-1)
  const RES = ['Governance', 'Technology', 'Essence', 'Materials', 'Culture', 'Potential', 'Athleticism', 'Knowledge'];
  const INSTS = [
    { name: 'Bench', res: 'Governance', inter: 'diplomacy', color: '#BC963D', x: 1, y: 1, z: 1, abbr: 'Be' },
    { name: 'Laboratory', res: 'Technology', inter: 'attack', color: '#4B8C86', x: 1, y: 1, z: -1, abbr: 'La' },
    { name: 'Observatory', res: 'Essence', inter: 'magic', color: '#559DC0', x: 1, y: -1, z: 1, abbr: 'Ob' },
    { name: 'Weavery', res: 'Materials', inter: 'diplomacy', color: '#8D7657', x: 1, y: -1, z: -1, abbr: 'We' },
    { name: 'Conservatory', res: 'Culture', inter: 'defense', color: '#BB6995', x: -1, y: -1, z: 1, abbr: 'Co' },
    { name: 'Monastery', res: 'Potential', inter: 'magic', color: '#62529D', x: -1, y: -1, z: -1, abbr: 'Mo' },
    { name: 'Stadium', res: 'Athleticism', inter: 'attack', color: '#A35342', x: -1, y: 1, z: 1, abbr: 'St' },
    { name: 'Library', res: 'Knowledge', inter: 'defense', color: '#476C9A', x: -1, y: 1, z: -1, abbr: 'Li' },
  ];
  const INST_BY_NAME = Object.fromEntries(INSTS.map(i => [i.name, i]));
  const INST_OF_RES = Object.fromEntries(INSTS.map(i => [i.res, i.name]));
  const RES_COLOR = Object.fromEntries(INSTS.map(i => [i.res, i.color]));
  const PHASES = ['circumstance', 'resolution', 'development', 'movement', 'negotiation', 'declaration'];
  const PHASE_LABEL = { circumstance: 'Circumstance', resolution: 'Resolution', development: 'Development', movement: 'Movement', negotiation: 'Negotiation', declaration: 'Declaration' };
  const T_PLAIN = 0, T_DESERT = 1, T_MOUNTAIN = 2, T_RIVER = 3, T_LAKE = 4;
  // ---------------------------------------------------------------- board geography (Generation II geography correction,
  // Principal Investigator clarification of 21 December 2026). Global zero-based cells x, y = 0..26 on each level
  // (0 = west / north); nine 9 x 9 quadrants per level, quadrant-local columns A–I and rows 1–9.
  //   Institutions (2 x 2, impassable): extreme outer corners of Egi and Solu, anchors (0,0) (25,0) (0,25) (25,25).
  //   Native enrollment (2 x 2, occupiable): NW (2,0) (0,2); NE (23,0) (25,2); SW (2,25) (0,23); SE (23,25) (25,23).
  //   Shared enrollment on Miasak (2 x 2): (0,0) (25,0) (0,25) (25,25), each serving the two Institutions above / below.
  //   Citadel quadrant 000 (Miasak, x, y 9–17): Citadel structure C3–G7 = x, y 11–15 (impassable); the outer two-cell
  //   perimeter (56 cells) is the marketplace (occupiable). Upper / lower transportation areas D4–F6 = x, y 12–14 on Egi
  //   and Solu (occupiable). No cell of these regions may hold municipal construction (211 protected cells).
  const QUAD = 9;
  const CITADEL_Q = { L: 1, x0: 9, y0: 9, x1: 17, y1: 17 };
  const CITADEL_STRUCT = { L: 1, x0: 11, y0: 11, x1: 15, y1: 15 };
  const TRANSPORT = { x0: 12, y0: 12, x1: 14, y1: 14 };
  const inRect = (r, x, y) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
  const isMarketCell = (x, y) => inRect(CITADEL_Q, x, y) && !inRect(CITADEL_STRUCT, x, y);
  // legal 2 x 2 Lord positions wholly inside the marketplace (28 anchors) and inside a transportation area (4 anchors)
  const MARKET = [], TRANSPORT_POS = [];
  for (let y = 0; y < 26; y++) for (let x = 0; x < 26; x++) {
    const cells = [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]];
    if (cells.every(([cx, cy]) => isMarketCell(cx, cy))) MARKET.push({ x, y });
    if (cells.every(([cx, cy]) => inRect(TRANSPORT, cx, cy))) TRANSPORT_POS.push({ x, y });
  }
  const CITADEL = { L: 1, x: 13, y: 13 };   // centre of the Citadel structure (labels only)
  const TRANSFER_PLAN_MP = 4;   // planning weight of one interlevel transfer (it takes a whole Movement; mean roll 3.5)
  const PLAYER_COLORS = { blue: '#3f7fe0', green: '#3fae5a', red: '#d8473f', yellow: '#e0b62f' };

  const DEFAULT_RULES = {
    vpTarget: 10,
    maxRounds: 400,
    eduIntervals: [1, 2, 3],        // full elapsed study Developments for I / II / III; the enrollment Development earns no progress (Generation II)
    // Generation II provisional readings awaiting PI confirmation (see experiments/generation-II/AMBIGUITIES):
    // A1 an enrolled Lord defends with ordinary modifiers only: no institutional or Guardian ability (including defensive,
    //    ally and resource-protection abilities) is applied for it. Set true to let enrolled Lords use reactive abilities.
    enrolledReactiveAbilities: false,
    starterTreasury: { Materials: 2, Governance: 1 },
    starterChoices: 2,              // draw 2, keep 1
    bridgeCost: { Materials: 4, Technology: 2 },
    citadelRate: 3,
    // Rulebook Chapter 10: 1 matching token per foundation. AI Playtest 006 (Foundation Construction Cost) runs 2 and 3:
    // the price of every ordinary paid foundation in identical tokens of its own type. Free foundations (starting foundation,
    // ability and Situation placements) stay free; municipal production, bridges and the Citadel rate are unchanged.
    foundationCost: 1,
    // EXPERIMENTAL (AI Playtest 008: Municipal Acceleration), reversible; 0 = unlimited (Rulebook default).
    // Maximum ordinary PAID foundations a Cestor may install per Development, counted across all of its settlements, no
    // carry-over. Counts paid village/town foundations (including those completing a Charter or City and replacements).
    // Exempt: starting foundations, village cores, free Situation / ability foundations, bridges, Charters, Cities,
    // conjuration. A failed attempt consumes nothing. Shared metropolitan foundations are not supported by the simulator.
    foundationLimit: 0, municipalRate: 1,   // Playtest 009: municipal production rate (1 = 100%; experimental, quarters only)
    // EXPERIMENTAL (AI Playtest 010: Municipal Upkeep), reversible; 0 = no upkeep (Rulebook default). Tokens owed each
    // Development per Town / City chartered or completed in an earlier round. Paid after production; any disciplines.
    townUpkeep: 0, cityUpkeep: 0,
    // EXPERIMENTAL (AI Playtest 013): AI educational strategy, reversible; 0 = original AI. 'specialize' | 'diversify' (js/ai.js).
    // eduTrace = 1 adds diagnostic output only (Lord records, objective state, opportunity snapshot); it does not change play.
    aiEduStrategy: 0, eduTrace: 0,
    // EXPERIMENTAL (AI Playtest 014): gate on the AI educational strategy, reversible; 0 = none (Playtest 013 policy).
    // 'manpower' = select objectives only with at least two active (materialized, non-resting) Lords; 'division' = in addition
    // never select the Citadel exchanger, a sponsor of an unchartered village or a Lord on a settlement-founding task (js/ai.js).
    eduGate: 0,
    // EXPERIMENTAL (AI Playtest 015: Municipal Service), reversible; 0 = off. muniServiceReward: 'production' = an eligible
    // municipality produces one extra token of one eligible matching discipline; 'upkeep' = its upkeep obligation this
    // Development is reduced by one (never below zero). Eligibility: a living, non-resting, non-enrolled Lord on an owned
    // chartered municipality (settlement-residency predicate) at the production step, holding a Stamp whose discipline the
    // municipality currently produces from an installed foundation. One contribution per municipality and per Lord.
    // aiMuniService = 1 enables the AI's service assignments (js/ai.js), independent of the reward.
    aiMuniService: 0, muniServiceReward: 0,
    // AI Playtest 015A: developmental capacity trace (output only; js/ai.js). Does not change play.
    capTrace: 0,
    // EXPERIMENTAL (AI Playtest 015B), reversible; 0 = off. 1 = after a Cestor's construction step (3e), capacity created by
    // its Municipal Charters in that same Development may be used at once for conjuration initiation (existing eligibility,
    // template choice and initiation; nothing else in the Development is repeated; no elapsed-time credit).
    charterConjure: 0,
    // EXPERIMENTAL (AI Playtest 016), reversible; 0 = off. 1 = every newly conjured Lord materializes with one completed
    // Initiate Stamp in one eligible discipline (grantInst). Starting Lords unchanged; nothing else is granted.
    conjureStamp: 0,
    // MEASUREMENT (AI Playtest 016), output only; 0 = off. Per-Lord timing / usefulness records (no decision, no random draw).
    lordTrace: 0,
    // EXPERIMENTAL (AI Playtest 017), reversible; 0 = off. Educational mastery requirements for municipal advancement:
    // eduCharterReq = 2: a Village's sponsoring Lord must hold Practitioner (level II) or higher in one discipline before
    // its Charter; eduCityReq = 3: a Town's qualifying Lord (its sponsor at Charter) must hold Exemplar (level III) in one
    // discipline before City recognition. Infrastructure requirements are unchanged; advancement is re-evaluated each
    // Development (eduAdvance). Settings off leave the engine unchanged.
    eduCharterReq: 0, eduCityReq: 0,
    // MEASUREMENT (AI Playtest 017), output only; 0 = off. Single-Lord pre-Charter activity / inactivity records.
    inactTrace: 0,
    // EXPERIMENTAL (AI Playtest 018), reversible. lordCapBase: Lord capacity = lordCapBase + chartered settlements
    // (1 = Rulebook). cityMilestone = 3: civilization-wide educational milestone; before its first City a Cestor must have
    // completed Exemplar (level III) education with at least one Lord (permanent once achieved; no tie to a settlement or
    // sponsor; later Cities unaffected). 0 = off. openTrace = 1: output-only opening / concurrency records.
    lordCapBase: 1, cityMilestone: 0, openTrace: 0,
    // EXPERIMENTAL (AI Playtest 019), reversible; 0 = off (Rulebook: VP = Cities). eduVP = 1: every actual completion of
    // Exemplar (level III) education in a discipline grants one educational VP held by that Lord; when the Lord dies all of
    // its educational VP are removed (any cause). Total VP = municipal VP + living educational VP; vpTarget is the
    // threshold. The first-Exemplar milestone (cityMilestone) stays permanent. scoreTrace = 1: output-only score events,
    // combat targeting and exposure records.
    eduVP: 0, scoreTrace: 0,
    // GEOGRAPHY CORRECTION (21 December 2026): enforcement of the authoritative board geography (see the constants above).
    // placementInvariant = 1: after every phase the engine verifies municipal construction and Lord occupancy and stops the
    // game on any violation. coreSpacing: 'edge' (cores may not overlap or touch along an edge; diagonal contact allowed,
    // provisional) | 'corner' (diagonal contact also forbidden). Archived experiments are reproduced only by the frozen
    // engine copies in versions/ (e.g. versions/experiment-019 for everything up to Playtest 019 / Diagnostic 019A).
    placementInvariant: 1, coreSpacing: 'edge',
    charterTypes: 4,
    // EXPERIMENTAL (AI Playtest 002), off by default: minimum ordinary production of an Initiate Stamp.
    // 0 = Playtest Edition 0.1 values. 1 = Edge/Face Initiate ordinary production raised from 0 to 1.
    // Potential and Essence (Monastery, Observatory) are never affected; municipal production is unchanged.
    initiateOrdinaryMin: 0,
    // EXPERIMENTAL (AI Playtest 003 only; Rulebook: 0 = off). 1 = Early Remote Citadel Access: from round 2 until its first
    // Municipal Charter a Cestor may make ordinary Citadel exchanges in Development without a Lord at the marketplace
    remoteCitadel: 0,
    // EXPERIMENTAL (AI Playtest 004 only; Rulebook: 0 = off). Magical Initiate Production Adjustment: 1 = the Initiate (level 1)
    // Potential/Essence production of a Lord at its village (Monastery, Observatory) is reduced by this amount, never below 0.
    // Practitioner/Exemplar, municipal production, abilities, Situations, costs, Guardians and the Citadel are unchanged.
    magicInitiateReduce: 0,
    // EXPERIMENTAL (AI Playtest 005 only; Rulebook: 0 = off). Universal Initiate Production: when > 0, every Lord at Initiate
    // (level 1) produces exactly this base amount of its Institution's resource at its village, ordinary and Potential/Essence alike.
    // Practitioner/Exemplar, municipal production, abilities, Situations, dormancy and eligibility are unchanged.
    universalInitiate: 0,
    situationMode: 'deck',          // 'deck' (120 Version Three cards) | 'neutral' (no situations)
    allowCitadelCombat: true,
  };

  const ARCH = {};
  function archById(id) { return ARCH[id] || (ARCH[id] = (CC.ARCHETYPES || []).find(a => a.id === id)); }

  // ---------------------------------------------------------------- utilities
  function makeRng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rand) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
  // separate dice streams once play starts (movement, combat, situations); setup and AI choices use st.rand
  const d6 = (st, k) => 1 + Math.floor(((k && st.rng && st.rng[k]) || st.rand)() * 6);
  // Generation II (PI Formal Rulings, 15 December 2026): elapsed-round conjuration and education, summoning sickness,
// educational commitment. The Generation I engine is preserved in versions/generation-I/.
const SIM_VERSION = 'playtest-lab 2026-12-21 / generation-II / geography-correction';
  const cellIdx = (x, y) => y * N + x;
  const anchorIdx = (x, y) => y * NA + x;
  const nodeId = (L, x, y) => L * NA * NA + y * NA + x;
  const nodeL = id => Math.floor(id / (NA * NA));
  const nodeX = id => id % NA;
  const nodeY = id => Math.floor((id % (NA * NA)) / NA);
  function macroOf(x, y, L) { return { X: Math.floor(x / 9) - 1, Y: 1 - Math.floor(y / 9), Z: 1 - L }; }
  function coordCode(m) { return (m.X < 0 ? 'W' : m.X > 0 ? 'E' : '0') + (m.Y > 0 ? 'N' : m.Y < 0 ? 'S' : '0') + (m.Z > 0 ? 'U' : m.Z < 0 ? 'D' : '0'); }
  function lawZero(arch, m) { // true if legal
    return !((arch.X !== 0 && m.X === -arch.X) || (arch.Y !== 0 && m.Y === -arch.Y) || (arch.Z !== 0 && m.Z === -arch.Z));
  }
  function footprintCells(x, y) { return [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]; }
  function overlaps(ax, ay, bx, by) { return Math.abs(ax - bx) < 2 && Math.abs(ay - by) < 2; }
  function adjacentFp(a, b) { return a.L === b.L && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 2; }
  function ringCells(x, y) { return [[x - 1, y], [x - 1, y + 1], [x + 2, y], [x + 2, y + 1], [x, y - 1], [x + 1, y - 1], [x, y + 2], [x + 1, y + 2]]; }
  function inBoard(x, y) { return x >= 0 && y >= 0 && x < N && y < N; }
  function emptyTreasury() { return Object.fromEntries(RES.map(r => [r, 0])); }

  // ---------------------------------------------------------------- board
  function buildBoard(rand) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const b = tryBoard(rand);
      if (validateBoard(b)) { b.attempts = attempt + 1; return b; }
    }
    throw new Error('Could not generate a connected board');
  }

  function tryBoard(rand) {
    const b = {
      terrain: [0, 1, 2].map(() => new Uint8Array(N * N)),
      block: [0, 1, 2].map(() => new Uint8Array(N * N)),     // impassable buildings
      reserved: [0, 1, 2].map(() => new Uint8Array(N * N)),  // slots / market / transit: passable, not buildable
      protect: [0, 1, 2].map(() => new Uint8Array(N * N)),
      bridge: [0, 1, 2].map(() => new Uint8Array(N * N)),
      institutions: [], slots: [], features: [],
    };
    const mark = (arr, L, x, y) => { if (inBoard(x, y)) arr[L][cellIdx(x, y)] = 1; };
    const markFp = (arr, L, x, y) => footprintCells(x, y).forEach(([cx, cy]) => mark(arr, L, cx, cy));
    const protectAround = (L, x, y, r) => { for (let dy = -r; dy < 2 + r; dy++) for (let dx = -r; dx < 2 + r; dx++) mark(b.protect, L, x + dx, y + dy); };
    const middle = {};
    for (const inst of INSTS) {
      const L = inst.z > 0 ? 0 : 2, mx = inst.x < 0 ? 0 : 2, my = inst.y > 0 ? 0 : 2;
      const bx = mx ? 25 : 0, by = my ? 25 : 0;   // extreme outer corner of the level (geography correction)
      b.institutions.push({ name: inst.name, L, x: bx, y: by });
      markFp(b.block, L, bx, by); protectAround(L, bx, by, 1);
      for (const [sx, sy] of [[bx + (mx ? -2 : 2), by], [bx, by + (my ? -2 : 2)]]) {
        b.slots.push({ id: b.slots.length, L, x: sx, y: sy, insts: [inst.name], kind: 'native' });
        markFp(b.reserved, L, sx, sy); protectAround(L, sx, sy, 1);
      }
      const key = mx + ',' + my;
      if (!middle[key]) {
        middle[key] = { id: b.slots.length, L: 1, x: bx, y: by, insts: [], kind: 'middle' };
        b.slots.push(middle[key]); markFp(b.reserved, 1, bx, by); protectAround(1, bx, by, 1);
      }
      middle[key].insts.push(inst.name);
    }
    // Citadel quadrant: structure impassable, marketplace reserved; no terrain anywhere in 000 or its one-cell surround
    for (let y = CITADEL_Q.y0 - 1; y <= CITADEL_Q.y1 + 1; y++) for (let x = CITADEL_Q.x0 - 1; x <= CITADEL_Q.x1 + 1; x++) {
      mark(b.protect, 1, x, y);
      if (inRect(CITADEL_STRUCT, x, y)) mark(b.block, 1, x, y); else if (isMarketCell(x, y)) mark(b.reserved, 1, x, y);
    }
    // upper and lower transportation areas: reserved, occupiable, kept free of terrain with a one-cell surround
    for (const L of [0, 2]) for (let y = TRANSPORT.y0 - 1; y <= TRANSPORT.y1 + 1; y++) for (let x = TRANSPORT.x0 - 1; x <= TRANSPORT.x1 + 1; x++) {
      mark(b.protect, L, x, y); if (inRect(TRANSPORT, x, y)) mark(b.reserved, L, x, y); }

    // ---- terrain (working map: 2 deserts, 4 mountain ranges, 6 rivers, 4 lakes; ~30/59/72/36 cells)
    const free = (L, x, y) => inBoard(x, y) && !b.protect[L][cellIdx(x, y)] && b.terrain[L][cellIdx(x, y)] === T_PLAIN;
    const set = (L, x, y, t) => { b.terrain[L][cellIdx(x, y)] = t; };
    const pickStart = (L) => { for (let i = 0; i < 200; i++) { const x = 1 + Math.floor(rand() * (N - 2)), y = 1 + Math.floor(rand() * (N - 2)); if (free(L, x, y)) return [x, y]; } return null; };
    const blob = (L, type, size) => {
      const s = pickStart(L); if (!s) return 0;
      const cells = [s]; set(L, s[0], s[1], type); let n = 1, guard = 0;
      while (n < size && guard++ < 500) {
        const [cx, cy] = cells[Math.floor(rand() * cells.length)];
        const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][Math.floor(rand() * 4)];
        if (free(L, cx + dx, cy + dy)) { set(L, cx + dx, cy + dy, type); cells.push([cx + dx, cy + dy]); n++; }
      }
      b.features.push({ type, L, cells: cells.length }); return n;
    };
    const walk = (L, type, len, start, goalType) => {
      const s = start || pickStart(L); if (!s) return 0;
      let [x, y] = s; let dir = Math.floor(rand() * 4); let n = 0; const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
      if (free(L, x, y)) { set(L, x, y, type); n++; }
      for (let i = 0; i < len * 4 && n < len; i++) {
        if (rand() < 0.3) dir = (dir + (rand() < 0.5 ? 1 : 3)) % 4;
        const [dx, dy] = dirs[dir];
        const nx = x + dx, ny = y + dy;
        if (goalType != null && inBoard(nx, ny) && b.terrain[L][cellIdx(nx, ny)] === goalType) break; // river reached a lake
        if (free(L, nx, ny)) { x = nx; y = ny; set(L, x, y, type); n++; }
        else dir = Math.floor(rand() * 4);
      }
      b.features.push({ type, L, cells: n }); return n;
    };
    const levelOf = () => Math.floor(rand() * 3);
    const mountainLevels = [], lakeLevels = [];
    for (let i = 0; i < 4; i++) { const L = levelOf(); lakeLevels.push(L); blob(L, T_LAKE, 9); }
    const mSizes = [15, 15, 15, 14];
    const mStarts = [];
    for (let i = 0; i < 4; i++) { const L = levelOf(); mountainLevels.push(L); const s = pickStart(L); mStarts.push([L, s]); walk(L, T_MOUNTAIN, mSizes[i], s); }
    for (let i = 0; i < 6; i++) {
      const [L, s] = mStarts[i % 4];
      let start = null;
      if (s) { for (let k = 0; k < 30 && !start; k++) { const x = s[0] + Math.floor(rand() * 7) - 3, y = s[1] + Math.floor(rand() * 7) - 3; if (free(L, x, y)) start = [x, y]; } }
      walk(L, T_RIVER, 12, start, T_LAKE);
    }
    for (let i = 0; i < 2; i++) blob(levelOf(), T_DESERT, 15);
    return b;
  }

  // Static passability for an archetype (terrain, buildings, Law Zero). Lords are ignored.
  function computePass(b, arch, allowVirtualBridge) {
    const out = [];
    for (let L = 0; L < 3; L++) {
      const p = new Uint8Array(NA * NA);
      for (let y = 0; y < NA; y++) for (let x = 0; x < NA; x++) {
        let ok = 1, water = 0;
        for (const [cx, cy] of footprintCells(x, y)) {
          const i = cellIdx(cx, cy), t = b.terrain[L][i];
          if (b.block[L][i] || (b.gnome && b.gnome[L][i])) { ok = 0; break; }
          if (!lawZero(arch, macroOf(cx, cy, L))) { ok = 0; break; }
          if ((t === T_RIVER || t === T_LAKE) && !b.bridge[L][i]) { if (allowVirtualBridge) water = 1; else { ok = 0; break; } }
          if (t === T_MOUNTAIN) { ok = 0; break; }
        }
        p[anchorIdx(x, y)] = ok ? (water ? 2 : 1) : 0;
      }
      out.push(p);
    }
    return out;
  }

  function desertCost(b) {
    return [0, 1, 2].map(L => {
      const c = new Uint8Array(NA * NA);
      for (let y = 0; y < NA; y++) for (let x = 0; x < NA; x++)
        c[anchorIdx(x, y)] = footprintCells(x, y).some(([cx, cy]) => b.terrain[L][cellIdx(cx, cy)] === T_DESERT) ? 2 : 1;
      return c;
    });
  }

  function validateBoard(b) {
    b.desert = desertCost(b);
    for (const arch of CC.ARCHETYPES) {
      if (arch.cls === 'Crux') continue;
      const pass = computePass(b, arch, false);
      const L0 = arch.Z > 0 ? 0 : arch.Z < 0 ? 2 : 1;
      const mx = (arch.X + 1) * 9, my = (1 - arch.Y) * 9;
      let start = -1;
      for (let y = my; y < my + 8 && start < 0; y++) for (let x = mx; x < mx + 8; x++) if (pass[L0][anchorIdx(x, y)]) { start = nodeId(L0, x, y); break; }
      if (start < 0) return false;
      const seen = flood(pass, start);
      let total = 0, reached = 0;
      for (let L = 0; L < 3; L++) for (let a = 0; a < NA * NA; a++) if (pass[L][a]) { total++; if (seen[L * NA * NA + a]) reached++; }
      if (reached < total * 0.9) return false;
      if (!MARKET.some(m => seen[nodeId(1, m.x, m.y)])) return false;
      // every enrollment slot and market slot that is legal for this archetype must be reachable
      for (const s of b.slots) if (pass[s.L][anchorIdx(s.x, s.y)] && !seen[nodeId(s.L, s.x, s.y)]) return false;
      for (const m of MARKET) if (pass[1][anchorIdx(m.x, m.y)] && !seen[nodeId(1, m.x, m.y)]) return false;
      for (const L of [0, 2]) for (const t of TRANSPORT_POS) if (pass[L][anchorIdx(t.x, t.y)] && !seen[nodeId(L, t.x, t.y)]) return false;
    }
    return true;
  }

  function flood(pass, start) {
    const seen = new Uint8Array(3 * NA * NA); const q = [start]; seen[start] = 1;
    while (q.length) {
      const id = q.pop(); const L = nodeL(id), x = nodeX(id), y = nodeY(id);
      const nb = [[L, x + 1, y], [L, x - 1, y], [L, x, y + 1], [L, x, y - 1]].concat(verticalLinks(L, x, y));
      for (const [l, nx, ny] of nb) {
        if (l < 0 || l > 2 || nx < 0 || ny < 0 || nx >= NA || ny >= NA) continue;
        const n = nodeId(l, nx, ny); if (seen[n] || !pass[l][anchorIdx(nx, ny)]) continue;
        seen[n] = 1; q.push(n);
      }
    }
    return seen;
  }

  // ---------------------------------------------------------------- state
  function log(st, text, kind, p) {
    if (!st.cfg.log) return;
    st.log.push({ r: st.round, ph: st.phase, t: text, k: kind || 'info', p: p == null ? null : p });
  }
  function stat(st, key, n) { st.stats[key] = (st.stats[key] || 0) + (n == null ? 1 : n); }
  function pstat(p, key, n) { p.stats[key] = (p.stats[key] || 0) + (n == null ? 1 : n); }

  function newGame(cfg) {
    const rules = Object.assign({}, DEFAULT_RULES, cfg.rules || {});
    const seed = cfg.seed == null ? Math.floor(Math.random() * 1e9) : cfg.seed;
    const st = {
      cfg: Object.assign({ log: true }, cfg, { rules, seed }), rules, seed, rand: makeRng(seed),
      round: 0, phase: 'setup', phaseIdx: -1, log: [], stats: {}, nextId: 1,
      players: [], lords: [], settlements: [], activeSits: [], sitDeck: [], sitDiscard: [],
      archDeck: [], winner: null, over: false, passCache: {}, abilityUse: {}, events: [],
    };
    st.board = buildBoard(st.rand);
    st.board.desert = st.board.desert || desertCost(st.board);
    st.board.gnome = [0, 1, 2].map(() => new Uint8Array(N * N));
    st.board.zone = buildZones(st.board);   // compliance correction: protected regions (derived; no random draws)
    CC.__st = st;
    cfg.players.forEach((pc, i) => st.players.push({
      idx: i, name: pc.name || pc.color, color: pc.color, hex: PLAYER_COLORS[pc.color] || pc.color,
      personality: pc.personality || 'Balanced', treasury: emptyTreasury(), templates: [], guardian: null, ancestral: [],
      vp: 0, conjuring: [], guardianUsedRound: -1, stats: {}, startArch: null, startInst: null, firstCharter: null, firstCity: null,
    }));
    setupFirstCestor(st);
    setupSituations(st);
    setupStarters(st);
    // setup is complete: from here each game system draws from its own stream, so that a change in one
    // (e.g. more production) does not reshuffle unrelated random events in paired games
    st.rng = { move: makeRng(seed ^ 0x9E3779B1), combat: makeRng(seed ^ 0x85EBCA77), sit: makeRng(seed ^ 0xC2B2AE3D), ai: makeRng(seed ^ 0x27D4EB2F) };
    st.rand = st.rng.ai;
    st.setupSignature = setupSignature(st);
    for (const p of st.players) { const l = st.lords.find(x => x.owner === p.idx); p.citDist0 = l ? marketDistance(st, l) : null; }
    st.phase = 'ready';
    return st;
  }

  function setupSignature(st) {
    const terr = st.board.terrain.map(t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t[i]) | 0; return h; }).join('.');
    return [terr, st.firstCestor, st.players.map(p => `${p.personality}:${p.startArch}:${p.startInst}`).join(','), st.sitDeck.slice(-10).map(c => c.n).join(',')].join('|');
  }
  function setupFirstCestor(st) {
    const deck = shuffle(CC.ARCHETYPES.map(a => a.id), st.rand);
    const n = st.players.length;
    let seat = Math.floor(st.rand() * n); // fair random starting seat for the reveal
    log(st, `Crux reveal begins with ${st.players[seat].name} (random starting seat).`, 'setup');
    let i = 0;
    while (true) {
      const card = deck[i++];
      const a = archById(card);
      if (a.cls === 'Crux') { st.firstCestor = seat; st.stone = seat; log(st, `${st.players[seat].name} reveals the Crux Golem and becomes First Cestor (receives the Circumstance Stone).`, 'setup', seat); break; }
      log(st, `${st.players[seat].name} reveals ${a.name}.`, 'setup', seat);
      seat = (seat + 1) % n;
    }
    st.archDeck = shuffle(CC.ARCHETYPES.filter(a => a.cls !== 'Crux').map(a => a.id), st.rand);
  }

  // ---------------------------------------------------------------- situations
  const NEUTRAL = { n: 0, title: 'Neutral test slip', category: 'Test', narrative: 'Mechanical-only test slip.', rules: ['No effect. Not one of the 120 Situation Cards.'], duration: 1, fx: {} };

  function setupSituations(st) {
    st.sitDeck = st.rules.situationMode === 'deck' ? shuffle((CC.SITUATION_DECK || []).slice(), st.rand) : [];
    st.sitSeq = 0; st.sitStats = {};
  }
  // every active Situation that defines a hook, in reveal order (newest last = newest wins on conflicts)
  function sitHooks(st, name) { const out = []; for (const s of st.activeSits) if (s.card.fx && s.card.fx[name] != null) out.push(s); return out; }
  function sitAny(st, name, ...args) { return sitHooks(st, name).some(s => typeof s.card.fx[name] === 'function' ? s.card.fx[name](st, s, ...args) : !!s.card.fx[name]); }
  function sitSum(st, name, ...args) { return sitHooks(st, name).reduce((t, s) => t + (s.card.fx[name](st, s, ...args) || 0), 0); }
  function sitLast(st, name, ...args) { let v = null; for (const s of sitHooks(st, name)) { const r = s.card.fx[name](st, s, ...args); if (r != null) v = r; } return v; }
  function sitCombat(st, lord, kind, ctx) { return sitHooks(st, 'combat').map(s => [s, s.card.fx.combat(st, s, lord, kind, ctx) || 0]).filter(x => x[1]); }
  function sitName(s) { return `“${s.card.title}”`; }
  function sitFlag(st, key) { return sitAny(st, key); }
  function sitMod() { return 0; }

  // ---------------------------------------------------------------- lords & settlements
  function passFor(st, archId, virt) {
    const key = archId + (virt ? 'v' : '');
    if (!st.passCache[key]) st.passCache[key] = computePass(st.board, archById(archId), virt);
    return st.passCache[key];
  }
  function lordAt(st, L, x, y, exceptId) { return st.lords.find(l => l.alive && l.id !== exceptId && l.L === L && overlaps(l.x, l.y, x, y)); }
  function settlementAtCore(st, L, x, y) { return st.settlements.find(s => s.L === L && overlaps(s.x, s.y, x, y)); }
  function foundationAt(st, L, x, y) {
    for (const s of st.settlements) for (const f of s.foundations) if (f.L === L && f.x === x && f.y === y) return { s, f };
    return null;
  }
  function settlementTypes(s) { return new Set(s.foundations.map(f => f.res)); }
  function capacity(st, p) { return (st.rules.lordCapBase || 1) + st.settlements.filter(s => s.owner === p.idx && s.chartered).length; }
  function livingLords(st, p) { return st.lords.filter(l => l.alive && l.owner === p.idx); }

  function makeLord(st, p, archId, L, x, y) {
    const l = { id: st.nextId++, owner: p.idx, arch: archId, L, x, y, life: 10, alive: true, stamps: {}, study: null, marketSince: null,
      sponsorOf: null, decl: null, used: new Set(), moveDebuff: 0, tempDefense: 0, extraMove: 0, task: null, born: st.round, completedDev: -1 };
    st.lords.push(l); return l;
  }

  // ---------------------------------------------------------------- geography: one authoritative representation
  // zone[L][cell] (derived from the board's Institutions and slots and the constants above; no random draws):
  // 0 = potential municipal territory (terrain permitting); otherwise a protected region (no core, no foundation).
  const ZONE = { 1: 'institution', 2: 'enrollment', 3: 'sharedEnrollment', 4: 'citadelStructure', 5: 'marketplace', 6: 'transport' };
  const CITADEL_MACRO = CITADEL_Q;
  function buildZones(b) {
    const z = [0, 1, 2].map(() => new Uint8Array(N * N));
    const fp = (L, x, y, code) => { for (const [cx, cy] of footprintCells(x, y)) if (inBoard(cx, cy) && !z[L][cellIdx(cx, cy)]) z[L][cellIdx(cx, cy)] = code; };
    for (let y = CITADEL_Q.y0; y <= CITADEL_Q.y1; y++) for (let x = CITADEL_Q.x0; x <= CITADEL_Q.x1; x++) z[1][cellIdx(x, y)] = inRect(CITADEL_STRUCT, x, y) ? 4 : 5;
    for (const i of b.institutions) fp(i.L, i.x, i.y, 1);
    for (const s of b.slots) fp(s.L, s.x, s.y, s.kind === 'middle' ? 3 : 2);
    for (const L of [0, 2]) for (let y = TRANSPORT.y0; y <= TRANSPORT.y1; y++) for (let x = TRANSPORT.x0; x <= TRANSPORT.x1; x++) if (!z[L][cellIdx(x, y)]) z[L][cellIdx(x, y)] = 6;
    return z;
  }
  function protectedZone(st, L, x, y) { if (!inBoard(x, y)) return null; const b = st.board; if (!b.zone) b.zone = buildZones(b); return ZONE[b.zone[L][cellIdx(x, y)]] || null; }
  const quadOf = v => Math.floor(v / QUAD);
  function sameQuadrant(x, y) { return quadOf(x) === quadOf(x + 1) && quadOf(y) === quadOf(y + 1); }
  // Interlevel links: a Lord in an upper or lower transportation area (whole footprint inside) and a Lord in the Miasak
  // marketplace (whole footprint inside) are connected through the Citadel tower. Nowhere else.
  const MARKET_KEY = new Set(MARKET.map(m => m.x + ',' + m.y)), TRANSPORT_KEY = new Set(TRANSPORT_POS.map(t => t.x + ',' + t.y));
  function verticalLinks(L, x, y) {
    if (L === 1) return MARKET_KEY.has(x + ',' + y) ? [0, 2].flatMap(L2 => TRANSPORT_POS.map(t => [L2, t.x, t.y])) : [];
    return TRANSPORT_KEY.has(x + ',' + y) ? MARKET.map(m => [1, m.x, m.y]) : [];
  }
  function inMarketplace(l) { return l.L === 1 && MARKET_KEY.has(l.x + ',' + l.y); }
  function inTransport(l) { return l.L !== 1 && TRANSPORT_KEY.has(l.x + ',' + l.y); }
  // municipal construction legality of one cell: protected regions, bridges, Gnome territory and terrain (ordinary land only;
  // desert, mountains and water are not municipally buildable). Occupancy is checked by the callers.
  function municipalForbidden(st, L, i) {
    const b = st.board;
    if (b.bridge[L][i] || b.gnome[L][i]) return true;
    if (!b.zone) b.zone = buildZones(b);
    return b.zone[L][i] !== 0 || b.terrain[L][i] !== T_PLAIN;
  }
  // Core spacing: cores may neither overlap nor touch along an edge (at least one empty cell between them). Diagonal corner
  // contact is permitted unless rules.coreSpacing = 'corner' (unresolved convention; see the geography report).
  function coreSpacingOk(st, L, x, y, ignore) {
    const corner = st.rules.coreSpacing === 'corner';
    for (const s of st.settlements) { if (s === ignore || s.L !== L) continue;
      const dx = Math.abs(s.x - x), dy = Math.abs(s.y - y);
      if (dx < 2 && dy < 2) return false;
      if ((dx === 2 && dy <= 1) || (dy === 2 && dx <= 1)) return false;
      if (corner && dx === 2 && dy === 2) return false; }
    return true;
  }
  // board-state invariant: municipal construction (cores and foundations) and Lord occupancy
  function placementViolations(st) {
    const out = [], T = st.board.terrain;
    for (const s of st.settlements) {
      for (const [cx, cy] of footprintCells(s.x, s.y)) { const i = cellIdx(cx, cy), z = protectedZone(st, s.L, cx, cy);
        if (z) out.push({ piece: 'core', sid: s.id, why: z, L: s.L, x: cx, y: cy });
        else if (T[s.L][i] !== T_PLAIN) out.push({ piece: 'core', sid: s.id, why: 'terrain', L: s.L, x: cx, y: cy }); }
      if (!sameQuadrant(s.x, s.y)) out.push({ piece: 'core', sid: s.id, why: 'straddlesQuadrant', L: s.L, x: s.x, y: s.y });
      if (!coreSpacingOk(st, s.L, s.x, s.y, s)) out.push({ piece: 'core', sid: s.id, why: 'spacing', L: s.L, x: s.x, y: s.y });
      for (const f of s.foundations) { const z = protectedZone(st, f.L, f.x, f.y);
        if (z) out.push({ piece: 'foundation', sid: s.id, why: z, L: f.L, x: f.x, y: f.y });
        else if (T[f.L][cellIdx(f.x, f.y)] !== T_PLAIN) out.push({ piece: 'foundation', sid: s.id, why: 'terrain', L: f.L, x: f.x, y: f.y });
        if (f.L !== s.L || !ringCells(s.x, s.y).some(([rx, ry]) => rx === f.x && ry === f.y)) out.push({ piece: 'foundation', sid: s.id, why: 'notOnOrthogonalSide', L: f.L, x: f.x, y: f.y }); }
    }
    return out;
  }
  function occupancyViolations(st) {
    const out = [], b = st.board;
    for (const l of st.lords) { if (!l.alive) continue;
      const a = archById(l.arch);
      for (const [cx, cy] of footprintCells(l.x, l.y)) { if (!inBoard(cx, cy)) { out.push({ lord: l.id, why: 'offBoard' }); break; }
        const i = cellIdx(cx, cy), t = b.terrain[l.L][i];
        if (b.block[l.L][i]) out.push({ lord: l.id, why: 'structure', L: l.L, x: cx, y: cy });
        else if (t === T_MOUNTAIN || ((t === T_RIVER || t === T_LAKE) && !b.bridge[l.L][i])) out.push({ lord: l.id, why: 'terrain', L: l.L, x: cx, y: cy });
        if (a && !lawZero(a, macroOf(cx, cy, l.L))) out.push({ lord: l.id, why: 'lawZero', L: l.L, x: cx, y: cy }); }
    }
    return out;
  }

  function canClaimSite(st, L, x, y, exceptLordId) {
    if (x < 0 || y < 0 || x >= NA || y >= NA) return false;
    for (const [cx, cy] of footprintCells(x, y)) {
      const i = cellIdx(cx, cy), t = st.board.terrain[L][i];
      if (municipalForbidden(st, L, i)) return false;
      if (t !== T_PLAIN) return false;
      if (foundationAt(st, L, cx, cy)) return false;
    }
    if (!sameQuadrant(x, y)) return false;                 // a core lies within one quadrant
    if (settlementAtCore(st, L, x, y) || !coreSpacingOk(st, L, x, y)) return false;
    if (lordAt(st, L, x, y, exceptLordId)) return false;
    return true;
  }

  // ring-quality: how many of the 8 orthogonal ring cells could ever hold a foundation
  function ringQuality(st, L, x, y, ignoreSettlement) {
    let q = 0;
    for (const [cx, cy] of ringCells(x, y)) if (foundationCellOk(st, L, cx, cy, ignoreSettlement)) q++;
    return q;
  }
  function foundationCellOk(st, L, cx, cy, ownerSettlement) {
    if (!inBoard(cx, cy)) return false;
    const i = cellIdx(cx, cy), t = st.board.terrain[L][i];
    if (municipalForbidden(st, L, i)) return false;
    if (t !== T_PLAIN) return false;
    if (foundationAt(st, L, cx, cy)) return false;
    if (st.settlements.some(s => s.L === L && cx >= s.x && cx <= s.x + 1 && cy >= s.y && cy <= s.y + 1)) return false;
    // keep other settlements' rings for them
    if (st.settlements.some(s => s !== ownerSettlement && s.L === L && ringCells(s.x, s.y).some(([rx, ry]) => rx === cx && ry === cy))) return false;
    return true;
  }

  function foundSettlement(st, p, lord, L, x, y, starter) {
    const s = { id: st.nextId++, owner: p.idx, L, x, y, kind: 'village', chartered: false, name: null, sponsor: lord ? lord.id : null,
      founder: lord ? lord.id : null, foundations: [], cityAwarded: false, founded: st.round, starter: !!starter };
    st.settlements.push(s);
    if (lord) { releaseSponsorship(st, lord); lord.sponsorOf = s.id; if (st.rules.lordTrace && !starter) { if (lord.tFound == null) lord.tFound = st.round; lord.nFound = (lord.nFound || 0) + 1; if (lord.tSponsor == null) lord.tSponsor = st.round; } }
    return s;
  }
  function releaseSponsorship(st, lord) {
    if (lord.sponsorOf == null) return;
    const old = st.settlements.find(s => s.id === lord.sponsorOf);
    if (old && old.sponsor === lord.id && !old.chartered) old.sponsor = null; // dormant
    lord.sponsorOf = null;
  }

  function setupStarters(st) {
    const n = st.players.length;
    const choice = {};
    for (let k = 0; k < n; k++) {
      const p = st.players[(st.firstCestor + k) % n];
      const drawn = st.archDeck.splice(0, st.rules.starterChoices);
      const keep = CC.AI.chooseStarter(st, p, drawn);
      drawn.filter(id => id !== keep).forEach(id => st.archDeck.push(id));
      choice[p.idx] = keep;
      log(st, `${p.name} draws ${drawn.map(id => archById(id).name).join(' & ')}, keeps ${archById(keep).name}.`, 'setup', p.idx);
    }
    shuffle(st.archDeck, st.rand);
    for (let k = 0; k < n; k++) {
      const p = st.players[(st.firstCestor + k) % n];
      const arch = archById(choice[p.idx]);
      p.templates.push(arch.id); p.startArch = arch.id;
      const inst = CC.AI.chooseStarterInst(st, p, arch);
      p.startInst = inst;
      const site = findStartSite(st, arch);
      if (!site) throw new Error('No legal starting site for ' + arch.name);
      const lord = makeLord(st, p, arch.id, site.L, site.x, site.y);
      lord.stamps[inst] = 1;
      const s = foundSettlement(st, p, lord, site.L, site.x, site.y, true);
      const res = INST_BY_NAME[inst].res;
      placeFoundation(st, s, res);
      for (const [r, q] of Object.entries(st.rules.starterTreasury)) p.treasury[r] += q;
      log(st, `${p.name} manifests ${arch.name} (${arch.coord}, ${arch.cls}) with an Initiate Stamp at the ${inst}; starter village with a free ${res} foundation.`, 'setup', p.idx);
    }
  }

  function findStartSite(st, arch) {
    const L = arch.Z > 0 ? 0 : arch.Z < 0 ? 2 : 1;
    const mx = (arch.X + 1) * 9, my = (1 - arch.Y) * 9;
    const pass = passFor(st, arch.id, false)[L];
    let best = null;
    for (let y = my; y <= my + 7; y++) for (let x = mx; x <= mx + 7; x++) {
      if (!pass[anchorIdx(x, y)] || !canClaimSite(st, L, x, y)) continue;
      const q = ringQuality(st, L, x, y) * 10 + st.rand();
      if (!best || q > best.q) best = { L, x, y, q };
    }
    return best;
  }

  function placeFoundation(st, s, res, cell) {
    let target = cell;
    if (!target) {
      // prefer the ring cell nearest to the institution-ordering (deterministic but sensible)
      target = ringCells(s.x, s.y).find(([cx, cy]) => foundationCellOk(st, s.L, cx, cy, s));
      if (!target) return false;
    }
    s.foundations.push({ res, L: s.L, x: target[0], y: target[1] });
    return true;
  }

  // ---------------------------------------------------------------- interaction values
  function ordinaryMod(lord, kind) {
    const a = archById(lord.arch); let best = 0;
    for (const [inst, lv] of Object.entries(lord.stamps)) {
      if (!lv || INST_BY_NAME[inst].inter !== kind) continue;
      const v = a.wedges[inst].mod[lv - 1] || 0; if (v > best) best = v;
    }
    return best;
  }
  function abilityLevel(lord, inst) { return lord.stamps[inst] || 0; }
  function abilityVal(lord, inst) {
    const lv = abilityLevel(lord, inst); if (!lv) return 0;
    let v = archById(lord.arch).wedges[inst].vals[lv - 1] || 0;
    const st = CC.__st; if (st && inst === 'Observatory') v = Math.max(0, v + sitSum(st, 'potency', lord));
    return v;
  }
  function canUse(lord, archId, inst) {
    if (!(lord.alive && lord.arch === archId && abilityLevel(lord, inst) > 0 && !lord.used.has(inst))) return false;
    if (!abilityEligible(lord)) return false;
    const st = CC.__st; return !(st && sitAny(st, 'ban', lord, inst));
  }
  // ---- Generation II eligibility (PI Ruling 2 and Educational Commitment)
  // A newly materialized Lord rests for the rest of its round of appearance; starting Lords never rest.
  function isResting(l) { return !!l.resting; }
  function isEnrolled(l) { return !!l.study; }
  // voluntary actions: move, negotiate, declare, enroll, commerce, claim, sponsor-dependent construction
  function canAct(st, l, kind) {
    if (!l.alive || l.resting) return false;
    if (kind === 'move' || kind === 'enroll') return true;   // an enrolled Lord may leave (abandoning its study)
    return !l.study;
  }
  // institutional / Guardian ability eligibility of a Lord (resting: never; enrolled: only reactive ones when A1 allows)
  function abilityEligible(lord) {
    if (lord.resting) return false;
    if (lord.study) { const st = CC.__st; return !!(st && st.rules.enrolledReactiveAbilities && st.phase === 'resolution'); }
    return true;
  }
  function abandonStudy(st, l, why) {
    if (!l.study) return false;
    log(st, `${lordName(st, l)} abandons its unfinished study at the ${l.study.inst}${why ? ' (' + why + ')' : ''}.`, 'edu', l.owner);
    pstat(st.players[l.owner], 'eduAbandoned'); if (st.rules.eduTrace) pstat(st.players[l.owner], 'eduAbandon_' + (why || 'other').replace(/\s+/g, '_')); l.study = null; return true;
  }
  // pay an ability's resource cost, honouring a Situation that waives it once (cards 029, 053)
  function canPayAbility(st, p, lord, inst, bundle) {
    const ok = freeFor(st, lord, inst) || Object.entries(bundle).every(([r, q]) => p.treasury[r] >= q);
    // Playtest 004 measurement: an ability whose conditions were met but whose cost could not be paid (once per Lord, ability, round)
    if (!ok) { st._unaff = st._unaff || new Set(); const k = st.round + ':' + lord.id + ':' + inst + ':' + st.phase;
      if (!st._unaff.has(k)) { st._unaff.add(k); pstat(p, 'abilityUnaffordable'); stat(st, 'abilityUnaffordable');
        const a = archById(lord.arch); const key = a.name + ' — ' + a.wedges[inst].ability; st.unaffordable = st.unaffordable || {}; st.unaffordable[key] = (st.unaffordable[key] || 0) + 1; } }
    return ok;
  }
  function freeFor(st, lord, inst) { return sitHooks(st, 'free').find(s => !s.data.freeUsed && s.card.fx.free(st, s, lord, inst)); }
  function payAbility(st, p, lord, inst, bundle) {
    const f = freeFor(st, lord, inst);
    if (f) { f.data.freeUsed = true; pstat(p, 'spellFree'); log(st, `  ↳ ${sitName(f)} waives the activation cost.`, 'situation', p.idx); return true; }
    if (!Object.entries(bundle).every(([r, q]) => p.treasury[r] >= q)) return false;
    for (const [r, q] of Object.entries(bundle)) { p.treasury[r] -= q; pstat(p, 'abilityPay_' + r, q); }
    pstat(p, 'spellCasts'); return true;
  }
  const SPELL = { Potential: 1, Essence: 1 };
  function markUse(st, lord, inst, note) {
    lord.used.add(inst);
    const a = archById(lord.arch); const key = a.name + ' — ' + a.wedges[inst].ability;
    st.abilityUse[key] = (st.abilityUse[key] || 0) + 1;
    if (lord.eduAcq && lord.eduAcq[inst] != null) { const o = st.players[lord.owner]; if (o) pstat(o, 'abilityNewStamp'); }   // Playtest 014 measurement
    if (st.rules.lordTrace) { const o = st.players[lord.owner]; if (lord.tAbility == null) lord.tAbility = st.round; lord.nAbility = (lord.nAbility || 0) + 1;   // Playtest 016 measurement
      const src = lord.grantInst === inst ? ((lord.stamps[inst] || 0) > 1 ? 'grantAdv' : 'grant') : lord.born === 0 && o && o.startInst === inst ? 'start' : 'earned';
      if (o) { pstat(o, 'abilSrc_' + src); pstat(o, 'abilCls_' + a.cls); } }
    if (note) log(st, `  ↳ ${a.wedges[inst].ability} (${a.name}): ${note}`, 'ability', lord.owner);
  }
  function guardianReady(st, p, lord) {
    if (p.guardian == null || sitAny(st, 'guardianBlocked', p)) return false;
    if (lord && !abilityEligible(lord)) return false;
    const limit = Math.max(1, sitLast(st, 'guardianLimit', p) || 1);
    return p.guardianUsedRound !== st.round || (p.guardianUses || 0) < limit;
  }
  function useGuardian(st, p, note) {
    if (p.guardianUsedRound !== st.round) { p.guardianUsedRound = st.round; p.guardianUses = 0; }
    p.guardianUses = (p.guardianUses || 0) + 1;
    const a = archById(p.guardian); const key = 'Guardian · ' + a.guardianName;
    st.abilityUse[key] = (st.abilityUse[key] || 0) + 1;
    log(st, `  ↳ Guardian ${a.guardianName} (${a.name}): ${note}`, 'ability', p.idx);
  }
  function friendsAdjacent(st, lord) { return st.lords.filter(o => o.alive && o.id !== lord.id && o.owner === lord.owner && adjacentFp(o, lord)); }
  function lordMacro(lord) { return macroOf(lord.x, lord.y, lord.L); }
  function onOwnFoundation(st, lord) { return footprintCells(lord.x, lord.y).some(([cx, cy]) => { const f = foundationAt(st, lord.L, cx, cy); return f && f.s.owner === lord.owner; }); }
  function onOwnSettlement(st, lord, pred) { return st.settlements.some(s => s.owner === lord.owner && s.L === lord.L && overlaps(s.x, s.y, lord.x, lord.y) && (!pred || pred(s))); }
  function nearOwnSettlement(st, lord) { return st.settlements.some(s => s.owner === lord.owner && s.L === lord.L && Math.max(Math.abs(s.x - lord.x), Math.abs(s.y - lord.y)) <= 2); }
  function inNative(lord) { const m = lordMacro(lord), a = archById(lord.arch); return m.X === a.X && m.Y === a.Y && m.Z === a.Z; }
  function stampCount(lord) { return Object.values(lord.stamps).filter(Boolean).length; }
  function lordName(st, l) { return `${st.players[l.owner].name}'s ${archById(l.arch).name}#${l.id}`; }

  // Situation negatives with cancellation abilities
  function situationNegative(st, lord, kind, parts, ctx) {
    let neg = 0;
    for (const [s, v] of sitCombat(st, lord, kind, ctx || {})) { if (v > 0) parts.push([s.card.title, v]); else neg += v; }
    if (neg >= 0) return 0;
    const p = st.players[lord.owner];
    let cancel = 0;
    if (kind === 'defense' && canUse(lord, 1, 'Library')) { const v = Math.min(-neg, abilityVal(lord, 'Library')); cancel += v; markUse(st, lord, 'Library', `cancels ${v} negative Defense`); }
    if (kind === 'attack' && canUse(lord, 24, 'Laboratory')) { const v = Math.min(-neg - cancel, abilityVal(lord, 'Laboratory')); if (v > 0) { cancel += v; markUse(st, lord, 'Laboratory', `cancels ${v} negative Attack`); } }
    if (cancel < -neg && guardianReady(st, p, lord)) {
      if (kind === 'defense' && p.guardian === 3) { cancel += 1; useGuardian(st, p, 'cancels 1 negative Defense'); }
      else if ((kind === 'attack' || kind === 'defense' || kind === 'diplomacy') && p.guardian === 13) { const v = Math.min(2, -neg - cancel); cancel += v; useGuardian(st, p, `cancels ${v} negative combat modifier`); }
    }
    const net = Math.min(0, neg + cancel);
    if (net) parts.push(['Situation', net]);
    return net;
  }

  // compute one side of an interaction: kind in attack|defense|diplomacy
  function interactionSide(st, me, opp, kind, ctx) {
    const parts = []; const p = st.players[me.owner]; const roll = d6(st, 'combat');
    parts.push(['d6', roll]);
    const ord = ordinaryMod(me, kind); if (ord) parts.push(['ordinary', ord]);
    const add = (label, v) => { if (v) parts.push([label, v]); };
    const A = me.arch;
    if (kind === 'attack') {
      if (canUse(me, 1, 'Stadium') && onOwnFoundation(st, me)) { add('Enduring Record', abilityVal(me, 'Stadium')); markUse(st, me, 'Stadium'); }
      if (canUse(me, 2, 'Laboratory') && ordinaryMod(opp, 'attack') > ordinaryMod(me, 'attack')) { add('Predictive Analysis', abilityVal(me, 'Laboratory')); markUse(st, me, 'Laboratory'); }
      if (canUse(me, 3, 'Stadium') && ctx.targetDecl === 'pass') { add('Test of Reality', abilityVal(me, 'Stadium')); markUse(st, me, 'Stadium'); }
      if (canUse(me, 7, 'Stadium') && onOwnSettlement(st, me, s => s.sponsor === me.id || s.founder === me.id)) { add('Unyielding Lineage', abilityVal(me, 'Stadium')); markUse(st, me, 'Stadium'); }
      if (canUse(me, 15, 'Stadium') && ctx.mutual) { add('Measured Strike', abilityVal(me, 'Stadium')); markUse(st, me, 'Stadium'); }
      if (canUse(me, 17, 'Laboratory') && opp.life < me.life) { add('Calculated Outcome', abilityVal(me, 'Laboratory')); markUse(st, me, 'Laboratory'); }
      if (canUse(me, 19, 'Stadium') && nearOwnSettlement(st, me)) { add('For Those Who Came Before', abilityVal(me, 'Stadium')); markUse(st, me, 'Stadium'); }
      if (canUse(me, 22, 'Laboratory') && opp.life > me.life) { add('Anticipatory Compound', abilityVal(me, 'Laboratory')); markUse(st, me, 'Laboratory'); }
      for (const f of friendsAdjacent(st, me)) if (canUse(f, 6, 'Laboratory')) { add('Shared Discovery (ally)', abilityVal(f, 'Laboratory')); markUse(st, f, 'Laboratory'); break; }
      if (guardianReady(st, p, me)) {
        const g = p.guardian;
        if (g === 2 && opp.life > me.life) { add('Guardian First Light', 1); useGuardian(st, p, '+1 Attack'); }
        else if (g === 5 && friendsAdjacent(st, me).length === 0) { add('Guardian Undiminished Self', 1); useGuardian(st, p, '+1 Attack'); }
        else if (g === 7 && onOwnSettlement(st, me)) { add('Guardian Ancestral Strength', 2); useGuardian(st, p, '+2 Attack'); }
        else if (g === 15 && archById(opp.arch).cls === archById(A).cls) { add('Guardian Familiar Reflection', 1); useGuardian(st, p, '+1 Attack'); }
      }
      situationNegative(st, me, 'attack', parts, ctx);
    } else if (kind === 'defense') {
      if (canUse(me, 3, 'Library') && coordCode(lordMacro(me)) === coordCode(lordMacro(opp))) { add('Evidence Before Us', abilityVal(me, 'Library')); markUse(st, me, 'Library'); }
      if (canUse(me, 4, 'Conservatory') && lordMacro(me).Y === -1) { add('Convincing Mirage', abilityVal(me, 'Conservatory')); markUse(st, me, 'Conservatory'); }
      if (canUse(me, 5, 'Conservatory') && me.life === 10) { add('Unyielding Image', abilityVal(me, 'Conservatory')); markUse(st, me, 'Conservatory'); }
      if (canUse(me, 6, 'Library') && friendsAdjacent(st, me).length) { add('Wisdom of Others', abilityVal(me, 'Library')); markUse(st, me, 'Library'); }
      if (canUse(me, 15, 'Library') && archById(opp.arch).cls === archById(A).cls) { add('Historical Precedent', abilityVal(me, 'Library')); markUse(st, me, 'Library'); }
      if (canUse(me, 16, 'Conservatory') && onOwnSettlement(st, me, s => s.sponsor === me.id && !s.chartered)) { add('Unwritten History', abilityVal(me, 'Conservatory')); markUse(st, me, 'Conservatory'); }
      if (canUse(me, 25, 'Conservatory') && onOwnFoundation(st, me)) { add('Immediate Echo', abilityVal(me, 'Conservatory')); markUse(st, me, 'Conservatory'); }
      // Foretold Shelter: self or adjacent friendly Prophet (costs 1 Potential + 1 Essence)
      const shelterers = [me, ...friendsAdjacent(st, me)].filter(f => canUse(f, 2, 'Observatory'));
      if (shelterers.length && canPayAbility(st, p, shelterers[0], 'Observatory', SPELL)) {
        const f = shelterers[0]; payAbility(st, p, f, 'Observatory', SPELL); add('Foretold Shelter', abilityVal(f, 'Observatory')); markUse(st, f, 'Observatory', 'cast for 1 Potential + 1 Essence');
      }
      for (const f of friendsAdjacent(st, me)) if (canUse(f, 21, 'Library')) { add('Shelter of Knowledge (ally)', abilityVal(f, 'Library')); markUse(st, f, 'Library'); break; }
      if (me.tempDefense) { add('Inherited Tradition', me.tempDefense); me.tempDefense = 0; }
      if (guardianReady(st, p, me)) {
        const g = p.guardian;
        if (g === 1 && onOwnSettlement(st, me, s => s.chartered)) { add('Guardian Nothing Is Forgotten', 1); useGuardian(st, p, '+1 Defense'); }
        else if (g === 4 && lordMacro(me).Y === -1) { add('Guardian Persistent Illusion', 1); useGuardian(st, p, '+1 Defense'); }
        else if (g === 9) { add('Guardian Preserved Wisdom', 2); useGuardian(st, p, '+2 Defense'); }
        else if (g === 17 && ordinaryMod(opp, 'attack') > ordinaryMod(me, 'defense')) { add('Guardian Glimpse of Tomorrow', 1); useGuardian(st, p, '+1 Defense'); }
        else if (g === 19 && onOwnSettlement(st, me, s => !s.chartered)) { add('Guardian Ancestral Watch', 2); useGuardian(st, p, '+2 Defense'); }
        else if (g === 21 && friendsAdjacent(st, me).length) { add('Guardian Weight of Memory', 1); useGuardian(st, p, '+1 Defense'); }
        else if (g === 24 && stampCount(me) === 0) { add('Guardian A New Beginning', 2); useGuardian(st, p, '+2 Defense'); }
        else if (g === 25 && inNative(me)) { add('Guardian Lingering Moment', 2); useGuardian(st, p, '+2 Defense'); }
      }
      situationNegative(st, me, 'defense', parts, ctx);
    } else if (kind === 'diplomacy') {
      if (canUse(me, 2, 'Bench') && opp.life > me.life) { add('Foreseen Objection', abilityVal(me, 'Bench')); markUse(st, me, 'Bench'); }
      if (canUse(me, 5, 'Bench') && opp.life < me.life) { add('Commanding Presence', abilityVal(me, 'Bench')); markUse(st, me, 'Bench'); }
      if (canUse(me, 8, 'Bench')) { add('Authority of Tomorrow', abilityVal(me, 'Bench')); markUse(st, me, 'Bench'); }
      if (canUse(me, 17, 'Bench') && ordinaryMod(opp, 'attack') > ordinaryMod(me, 'diplomacy')) { add('Anticipated Objection', abilityVal(me, 'Bench')); markUse(st, me, 'Bench'); }
      if (canUse(me, 26, 'Weavery') && p.treasury.Materials >= 1) { p.treasury.Materials--; add('Necessary Offering', abilityVal(me, 'Weavery')); markUse(st, me, 'Weavery', 'paid 1 Materials'); }
      for (const f of friendsAdjacent(st, me)) if (canUse(f, 6, 'Weavery')) { add('Shared Burden (ally)', abilityVal(f, 'Weavery')); markUse(st, f, 'Weavery'); break; }
      if (guardianReady(st, p, me)) {
        const g = p.guardian;
        if (g === 6 && me.life <= 3) { add('Guardian Service Beyond Death', 2); useGuardian(st, p, '+2 Diplomacy'); }
        else if (g === 8) { add('Guardian Legacy of Leadership', 2); useGuardian(st, p, '+2 Diplomacy'); }
        else if (g === 14) { add('Guardian Emptiness Before Creation', 1); useGuardian(st, p, '+1 Diplomacy'); ctx.emptiness = true; }
      }
      situationNegative(st, me, 'diplomacy', parts, ctx);
    }
    const total = parts.reduce((t, [, v]) => t + v, 0);
    return { total, parts, roll };
  }

  function fmtParts(parts) { return parts.map(([k, v]) => `${k} ${v >= 0 && k !== 'd6' ? '+' : ''}${v}`).join(', '); }

  // apply damage with prevention chain
  function applyDamage(st, target, dmg, ctx) {
    if (dmg <= 0 || !target.alive) return 0;
    const p = st.players[target.owner];
    let prevented = 0;
    const prevent = (n, label) => { const v = Math.min(n, dmg - prevented); if (v > 0) { prevented += v; } return v; };
    if (canUse(target, 11, 'Conservatory')) { const v = prevent(abilityVal(target, 'Conservatory')); if (v) markUse(st, target, 'Conservatory', `prevents ${v} damage`); }
    if (ctx.defenseFailed && canUse(target, 24, 'Library') && prevented < dmg) { const v = prevent(abilityVal(target, 'Library')); if (v) markUse(st, target, 'Library', `prevents ${v} damage`); }
    if (ctx.diplomacyFailed && canUse(target, 23, 'Bench') && prevented < dmg) { const v = prevent(abilityVal(target, 'Bench')); if (v) markUse(st, target, 'Bench', `prevents ${v} damage`); }
    if (prevented < dmg && guardianReady(st, p, target)) {
      const g = p.guardian;
      if (g === 11) { const v = prevent(2); useGuardian(st, p, `prevents ${v} combat damage`); }
      else if (g === 18 && ctx.diplomacyFailed) { const v = prevent(1); useGuardian(st, p, `prevents ${v} damage`); }
      else if (g === 22 && ctx.attacker && ctx.attacker.life > target.life) { const v = prevent(2); useGuardian(st, p, `prevents ${v} damage`); }
      else if (g === 26) {
        const r = CC.AI.cheapestResource(st, p);
        if (r) { p.treasury[r]--; const v = prevent(2); useGuardian(st, p, `spends 1 ${r} to prevent ${v} damage`); }
      }
    }
    const taken = dmg - prevented;
    if (st.rules.scoreTrace && prevented) { pstat(p, 'defPrevented', prevented); pstat(p, 'defPreventEvents'); }   // Playtest 019 measurement
    if (taken > 0) {
      target.life -= taken;
      pstat(p, 'damageTaken', taken);
      if (ctx.attacker) pstat(st.players[ctx.attacker.owner], 'damageDealt', taken);
      log(st, `  ${lordName(st, target)} loses ${taken} Life Essence${prevented ? ` (${prevented} prevented)` : ''} → ${Math.max(0, target.life)}.`, 'combat', target.owner);
      if (target.life <= 0) killLord(st, target, ctx.attacker);
    } else if (prevented) log(st, `  All ${dmg} damage to ${lordName(st, target)} prevented.`, 'combat', target.owner);
    return taken;
  }

  function killLord(st, lord, killer) {
    lord.alive = false; lord.life = 0; lord.decl = null;
    if (st.rules.charterConjure || st.rules.lordTrace || st.rules.eduCityReq || st.rules.inactTrace || st.rules.openTrace) lord.diedAt = st.round;   // Playtest 015B / 016 record
    const p = st.players[lord.owner];
    pstat(p, 'deaths'); stat(st, 'deaths');
    if (killer) pstat(st.players[killer.owner], 'kills');
    if (st.rules.eduVP || st.rules.scoreTrace) { lord.killedBy = killer ? killer.owner : null; lord.deathEx = Object.values(lord.stamps).filter(v => v >= 3).length;   // Playtest 019 records
      pstat(p, 'death_' + (killer ? 'combat' : 'other')); pstat(p, 'death_' + archById(lord.arch).cls); pstat(p, 'death_L' + Math.max(0, ...Object.values(lord.stamps))); }
    if (st.rules.eduVP && lord.eduVP > 0) {   // Playtest 019: all educational VP of this Lord are removed (once; never below zero)
      const n = Math.min(lord.eduVP, p.eduVP || 0), before = p.vp, rk = vpRank(st, p), top = Math.max(...st.players.map(x => x.vp)), lead = st.players.filter(q => q.vp === top).map(q => q.idx);
      lord.eduVP = 0; p.eduVP -= n; p.vp -= n; p.eduVPLost = (p.eduVPLost || 0) + n;
      pstat(p, 'eduVPLost', n); pstat(p, 'eduVPLost_' + (killer ? 'combat' : 'other'), n); pstat(p, 'eduVPLossEvents'); if (n > (p.stats.eduVPLossMax || 0)) p.stats.eduVPLossMax = n;
      if (killer) pstat(st.players[killer.owner], 'eduVPDestroyed', n);
      log(st, `  ${p.name} loses ${n} educational Victory Point${n > 1 ? 's' : ''} (${before} → ${p.vp}).`, 'death', lord.owner);
      scoreEvent(st, p, 'loss', -n, { l: lord.id, k: killer ? killer.owner : null, rk0: rk, rk1: vpRank(st, p), lead0: lead, cls: archById(lord.arch).cls }); }
    if (st.rules.eduCityReq && st.settlements.some(s => s.qualLord === lord.id && s.chartered && !s.cityAwarded)) pstat(p, 'qualDied');   // Playtest 017
    log(st, `☠ ${lordName(st, lord)} dies.`, 'death', lord.owner);
    if (lord.sponsorOf != null) {
      const s = st.settlements.find(x => x.id === lord.sponsorOf);
      if (s && !s.chartered && s.sponsor === lord.id) {
        s.formerOwner = s.owner; s.kind = 'ghost'; s.owner = null; s.sponsor = null; stat(st, 'ghostVillages');
        log(st, `  Its village becomes a Ghost Village (neutral, dormant; foundations retained).`, 'death');
      }
    }
    if (p.guardian != null) p.ancestral.push(p.guardian);
    p.guardian = lord.arch;
    log(st, `  ${archById(lord.arch).name} becomes ${p.name}'s Guardian (${archById(lord.arch).guardianName}).`, 'death', lord.owner);
  }


  // ---------------------------------------------------------------- situation helpers
  function fmtList(list) { const c = {}; for (const r of list) c[r] = (c[r] || 0) + 1; return fmtRes(c); }
  function ringRoom(st, s) { return ringCells(s.x, s.y).filter(([cx, cy]) => foundationCellOk(st, s.L, cx, cy, s)).length; }
  const PROTECT = { Culture: [1, 'Conservatory'], Materials: [4, 'Weavery'], Potential: [21, 'Monastery'] };
  // a Situation takes resources: Cultural Custodian, Unseen Inventory and What the Void Remembers protect some
  function forfeit(st, p, res, n) {
    const have = p.treasury[res]; let keep = 0;
    const prot = PROTECT[res];
    if (prot) {
      const g = livingLords(st, p).find(l => canUse(l, prot[0], prot[1]));
      if (g) { keep = Math.min(have, abilityVal(g, prot[1])); if (keep && have - keep < n) markUse(st, g, prot[1], `protects ${keep} ${res}`); else keep = 0; }
    }
    const lost = Math.max(0, Math.min(n, have - keep));
    p.treasury[res] -= lost; pstat(p, 'situationLosses', lost);
    return lost;
  }
  function dormantVillages(st, p) {
    return st.settlements.filter(s => s.owner === p.idx && s.kind === 'village' && !s.chartered && s.sponsor != null && (() => {
      const l = st.lords.find(x => x.id === s.sponsor && x.alive); return !l || l.L !== s.L || !overlaps(l.x, l.y, s.x, s.y);
    })());
  }
  function removeSettlement(st, s, gnomeLand) {
    if (!s) return;
    st.settlements = st.settlements.filter(x => x !== s);
    s.removedAt = st.round; (st.removedSettlements = st.removedSettlements || []).push(s);
    const l = st.lords.find(x => x.sponsorOf === s.id); if (l) l.sponsorOf = null;
    const who = s.owner != null ? st.players[s.owner].name : s.formerOwner != null ? `${st.players[s.formerOwner].name}'s former` : 'a';
    log(st, `  ${who} ${s.kind === 'ghost' ? 'Ghost Village' : 'village'} is removed with ${s.foundations.length} foundations.`, 'situation', s.owner != null ? s.owner : s.formerOwner);
    stat(st, 'settlementsRemoved');
    if (gnomeLand) {
      for (const [cx, cy] of footprintCells(s.x, s.y)) st.board.gnome[s.L][cellIdx(cx, cy)] = 1;
      st.passCache = {};
      log(st, `  Its footprint becomes protected Gnome territory for the rest of the game.`, 'situation');
    }
  }
  function destroyFoundations(st, s, n) {
    if (!s) return;
    const lost = [];
    for (let k = 0; k < n && s.foundations.length; k++) {
      // the owner loses the foundation that hurts least: a duplicate type first, otherwise the most recent
      const counts = {}; for (const f of s.foundations) counts[f.res] = (counts[f.res] || 0) + 1;
      let i = s.foundations.findIndex(f => counts[f.res] > 1); if (i < 0) i = s.foundations.length - 1;
      lost.push(s.foundations.splice(i, 1)[0].res);
    }
    s.lostTypes = s.lostTypes || {}; for (const r of lost) s.lostTypes[r] = (s.lostTypes[r] || 0) + 1;
    if (s.owner != null) pstat(st.players[s.owner], 'foundationsLost', lost.length);
    stat(st, 'foundationsDestroyed', lost.length);
    log(st, `  ${s.name || (s.owner != null ? st.players[s.owner].name + '’s village' : 'A Ghost Village')} loses ${lost.length ? fmtList(lost) + ' foundation' + (lost.length > 1 ? 's' : '') : 'nothing'}.`, 'situation', s.owner);
  }
  function matchedTradeLords(st) {
    const out = [];
    for (const l of st.lords) {
      if (!l.alive || !l.decl || l.decl.type !== 'trade') continue;
      const o = st.lords.find(x => x.id === l.decl.partner);
      if (o && o.alive && o.decl && o.decl.type === 'trade' && o.decl.partner === l.id && adjacentFp(l, o) && termsMatch(l.decl, o.decl)) out.push(l);
    }
    return out;
  }
  const isWater = (st, L, x, y) => inBoard(x, y) && [T_RIVER, T_LAKE].includes(st.board.terrain[L][cellIdx(x, y)]);
  const cellTouchesWater = (st, L, x, y) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isWater(st, L, x + dx, y + dy));
  function touchesWater(st, s) {
    return footprintCells(s.x, s.y).some(([x, y]) => cellTouchesWater(st, s.L, x, y)) || s.foundations.some(f => cellTouchesWater(st, f.L, f.x, f.y));
  }
  function onDesert(st, l) { return footprintCells(l.x, l.y).some(([x, y]) => st.board.terrain[l.L][cellIdx(x, y)] === T_DESERT); }
  function greatFlood(st) {
    const per = {};
    for (const s of st.settlements) {
      const keep = [], lost = [];
      for (const f of s.foundations) (cellTouchesWater(st, f.L, f.x, f.y) ? lost : keep).push(f);
      if (!lost.length) continue;
      s.foundations = keep;
      s.lostTypes = s.lostTypes || {}; for (const f of lost) s.lostTypes[f.res] = (s.lostTypes[f.res] || 0) + 1;
      const who = s.owner != null ? s.owner : 'ghost';
      per[who] = (per[who] || 0) + lost.length;
      if (s.owner != null) pstat(st.players[s.owner], 'foundationsLost', lost.length);
      stat(st, 'foundationsDestroyed', lost.length);
    }
    const parts = Object.entries(per).map(([k, n]) => `${k === 'ghost' ? 'Ghost Villages' : st.players[k].name} ${n}`);
    log(st, `  Foundations washed away: ${parts.length ? parts.join(', ') : 'none'}.`, 'situation');
  }

  // ---------------------------------------------------------------- round driver
  function order(st) { const n = st.players.length; return Array.from({ length: n }, (_, k) => st.players[(st.stone + k) % n]); }

  function stepPhase(st) {
    if (st.over) return false;
    CC.__st = st;
    if (st.phase === 'ready' || st.phaseIdx === PHASES.length - 1) { endRoundIfNeeded(st); if (st.over) return false; st.round++; st.phaseIdx = 0; for (const l of st.lords) { l.used.clear(); l.resting = false; } }
    else st.phaseIdx++;
    st.phase = PHASES[st.phaseIdx];
    log(st, `— Round ${st.round} · ${PHASE_LABEL[st.phase]} —`, 'phase');
    ({ circumstance, resolution, development, movement, negotiation, declaration })[st.phase](st);
    if (st.phase === 'declaration') afterDeclaration(st);
    if (st.rules.placementInvariant) { const v = placementViolations(st), o = occupancyViolations(st);   // geography invariants
      if (v.length) throw new Error(`Placement invariant violated in round ${st.round} (${st.phase}): ${v.length} case(s), first ${v[0].piece} of settlement ${v[0].sid}: ${v[0].why}`);
      if (o.length) throw new Error(`Occupancy invariant violated in round ${st.round} (${st.phase}): ${o.length} case(s), first Lord ${o[0].lord}: ${o[0].why}`); }
    if (!st.over && (st.phase === 'circumstance' || st.phase === 'negotiation' || st.phase === 'resolution')) for (const p of st.players) observeFourth(st, p);
    return !st.over;
  }
  function stepRound(st) { do { if (!stepPhase(st)) return false; } while (st.phaseIdx !== PHASES.length - 1); return !st.over; }
  function runToEnd(st, maxRounds) {
    const cap = maxRounds || st.rules.maxRounds;
    while (!st.over && st.round < cap) stepRound(st);
    if (!st.over) { st.over = true; st.capped = true; log(st, `Round cap (${cap}) reached without a winner.`, 'end'); }
    return st;
  }
  function endRoundIfNeeded(st) {
    if (st.round >= st.rules.maxRounds && !st.over) { st.over = true; st.capped = true; log(st, `Round cap (${st.rules.maxRounds}) reached without a winner.`, 'end'); }
  }

  // Phase 1
  function circumstance(st) {
    if (st.rules.situationMode !== 'deck' || !(CC.SITUATION_DECK || []).length) { log(st, `Situation: ${NEUTRAL.title} (no effect).`, 'situation'); st.lastSituation = NEUTRAL; return; }
    if (!st.sitDeck.length) {
      st.sitDeck = shuffle(st.sitDiscard, (st.rng && st.rng.sit) || st.rand); st.sitDiscard = [];
      log(st, 'Situation deck exhausted: discards reshuffled (cards still in effect stay out).', 'situation');
      if (!st.sitDeck.length) return;
    }
    const card = st.sitDeck.pop(); st.lastSituation = card;
    const fx = card.fx || {};
    const s = { card, remaining: card.duration, high: null, low: null, lordHigh: null, lordLow: null, data: {}, seq: ++st.sitSeq, round: st.round };
    log(st, `Situation #${String(card.n).padStart(3, '0')} ${card.title} (${card.category}; ${card.durationText.replace(/\.$/, '')})`, 'situation');
    log(st, `  ${card.rules.join(' ')}`, 'situation');
    stat(st, 'situations');
    const ss = st.sitStats[card.n] = st.sitStats[card.n] || { reveals: 0, noEligible: 0, highs: [], lows: [] };
    ss.reveals++;
    let active = true;
    if (fx.roll) {
      const elig = fx.roll(st);
      if (!elig.length) { log(st, '  No Cestor is eligible: the card has no effect.', 'situation'); ss.noEligible++; active = false; }
      else if (elig.length === 1) {
        // a lone eligible Cestor receives only the favourable outcome; on a penalty-only card it is the lowest by default
        if (fx.high) s.high = elig[0].idx; else s.low = elig[0].idx;
      } else {
        if (fx.high) s.high = rollOff(st, elig, false).idx;
        if (fx.low) s.low = rollOff(st, elig.filter(p => p.idx !== s.high), true).idx;
      }
      const parts = [];
      if (s.high != null) parts.push(`highest: ${st.players[s.high].name}`);
      if (s.low != null) parts.push(`lowest: ${st.players[s.low].name}`);
      if (parts.length) log(st, `  Dice among ${elig.length} eligible: ${parts.join(', ')}.`, 'situation');
    }
    if (s.high != null) ss.highs.push(s.high);
    if (s.low != null) ss.lows.push(s.low);
    if (active && fx.reveal) fx.reveal(st, s);
    if (fx.note) log(st, `  [Simulator] ${fx.note}`, 'situation');
    if (active && card.duration > 0) st.activeSits.push(s); else st.sitDiscard.push(card);
    if (active) stat(st, 'sitTookEffect');
    if (st.activeSits.length >= 2) stat(st, 'sitMultiActiveRounds');
    if (st.activeSits.filter(x => x.card.duration >= 2).length >= 2) stat(st, 'sitExtendedCompoundRounds');
  }

  function rollOff(st, eligible, low) {
    let pool = eligible.slice();
    while (pool.length > 1) {
      const rolls = pool.map(p => [p, d6(st, 'sit')]);
      const best = low ? Math.min(...rolls.map(r => r[1])) : Math.max(...rolls.map(r => r[1]));
      pool = rolls.filter(r => r[1] === best).map(r => r[0]);
    }
    return pool[0];
  }

  // Phase 2
  function resolution(st) {
    const ords = order(st);
    const all = [];
    for (const p of ords) for (const l of st.lords.filter(l => l.alive && l.owner === p.idx && l.decl)) all.push(l);
    if (!all.length) { log(st, st.round === 1 ? 'First round: no declarations to resolve.' : 'No declarations.', 'info'); return; }
    for (const l of all) if (l.decl.type !== 'pass') log(st, `${lordName(st, l)} reveals ${declText(st, l.decl)}.`, 'decl', l.owner);
    const done = new Set();
    const attacksBanned = sitFlag(st, 'noAttack');
    // Attacks
    for (const a of all) {
      if (!a.alive || !a.decl || a.decl.type !== 'attack' || done.has(a.id)) continue;
      const t = st.lords.find(x => x.id === a.decl.target);
      if (attacksBanned || !t || !t.alive || t.owner === a.owner || !adjacentFp(a, t)) {
        log(st, `${lordName(st, a)}'s Attack is invalid${attacksBanned ? ' (prohibited by Situation)' : ''} — no effect.`, 'combat', a.owner);
        a.decl.invalid = true; done.add(a.id); continue;
      }
      done.add(a.id); stat(st, 'attacks'); pstat(st.players[a.owner], 'attacks');
      { const tp = st.players[t.owner], top = Math.max(...st.players.map(x => x.vp));   // Playtest 008 measurement: attacks on the VP leader
        if (top > 0 && tp.vp === top) stat(st, 'attacksOnLeader'); else stat(st, 'attacksOnOther');
        if (st.rules.scoreTrace) { const ap = st.players[a.owner], m = Math.max(0, ...Object.values(t.stamps));   // Playtest 019 measurement
          pstat(ap, 'atk_L' + m); if (t.eduVP > 0) { pstat(ap, 'atk_edVP'); pstat(ap, 'atk_edVPsum', t.eduVP); }
          pstat(ap, ap.vp > tp.vp ? 'atk_onLower' : ap.vp < tp.vp ? 'atk_onHigher' : 'atk_onEqual'); if (ap.vp === top && top > 0) pstat(ap, 'atk_byLeader');
          if (ap._lastTarget === t.owner) pstat(ap, 'atk_repeatTarget'); ap._lastTarget = t.owner; pstat(tp, 'atk_received'); } }
      const tDecl = t.decl && !t.decl.invalid ? t.decl : null;
      if (tDecl && tDecl.type === 'attack' && tDecl.target === a.id && !done.has(t.id)) {
        done.add(t.id); stat(st, 'mutualAttacks');
        const A = interactionSide(st, a, t, 'attack', { mutual: true, targetDecl: 'attack' });
        const B = interactionSide(st, t, a, 'attack', { mutual: true, targetDecl: 'attack' });
        log(st, `⚔ Mutual attack: ${lordName(st, a)} ${A.total} [${fmtParts(A.parts)}] vs ${lordName(st, t)} ${B.total} [${fmtParts(B.parts)}]`, 'combat', a.owner);
        if (A.total > B.total) applyDamage(st, t, A.total - B.total + extraDamage(st), { attacker: a }); else if (B.total > A.total) applyDamage(st, a, B.total - A.total + extraDamage(st), { attacker: t }); else log(st, '  Tie — no damage.', 'combat');
        continue;
      }
      const resp = tDecl && tDecl.type === 'trade' && !sitAny(st, 'noDiplomacy') ? 'diplomacy' : 'defense';
      const A = interactionSide(st, a, t, 'attack', { targetDecl: tDecl ? tDecl.type : 'pass' });
      const ctx = {};
      const D = interactionSide(st, t, a, resp, ctx);
      log(st, `⚔ ${lordName(st, a)} attacks ${lordName(st, t)}: ${A.total} [${fmtParts(A.parts)}] vs ${resp === 'diplomacy' ? 'Diplomacy' : 'Defense'} ${D.total} [${fmtParts(D.parts)}]`, 'combat', a.owner);
      if (A.total > D.total) {
        const dealt = applyDamage(st, t, A.total - D.total + extraDamage(st), { attacker: a, defenseFailed: resp === 'defense', diplomacyFailed: resp === 'diplomacy' });
        if (dealt > 0 && canUse(a, 5, 'Observatory') && t.alive !== undefined) {
          const p = st.players[a.owner];
          if (t.alive && canPayAbility(st, p, a, 'Observatory', SPELL)) { payAbility(st, p, a, 'Observatory', SPELL); markUse(st, a, 'Observatory', 'extra damage'); applyDamage(st, t, abilityVal(a, 'Observatory'), { attacker: a }); }
        }
      } else {
        log(st, `  ${resp === 'diplomacy' ? 'Diplomacy avoids the attack' : 'Defense holds'} — no damage.`, 'combat');
        pstat(st.players[t.owner], resp === 'diplomacy' ? 'diplomacyWins' : 'defenseWins');
        if (resp === 'diplomacy' && ctx.emptiness) t.extraMove += 1;
        if (resp === 'defense') {
          if (canUse(t, 9, 'Library')) { const v = Math.min(D.total - A.total, abilityVal(t, 'Library')); markUse(st, t, 'Library', `counterattacks for ${v}`); if (v > 0) applyDamage(st, a, v, { attacker: t }); }
          if (canUse(t, 19, 'Conservatory')) { const f = friendsAdjacent(st, t)[0]; if (f) { f.tempDefense += abilityVal(t, 'Conservatory'); markUse(st, t, 'Conservatory', `grants +${abilityVal(t, 'Conservatory')} Defense to ${lordName(st, f)}`); } }
        }
      }
    }
    // Bound to the Moment (Present-Locked Phantom, Observatory) is used during Resolution
    for (const l of all) {
      if (!l.alive || !canUse(l, 25, 'Observatory')) continue;
      const p = st.players[l.owner]; if (!canPayAbility(st, p, l, 'Observatory', SPELL)) continue;
      const foe = st.lords.find(o => o.alive && o.owner !== l.owner && adjacentFp(o, l));
      if (foe && CC.AI.wantsBind(st, p, l, foe)) { payAbility(st, p, l, 'Observatory', SPELL); foe.moveDebuff += abilityVal(l, 'Observatory'); markUse(st, l, 'Observatory', `${lordName(st, foe)} −${abilityVal(l, 'Observatory')} movement`); }
    }
    // Claims (First Cestor order)
    const noClaim = sitHooks(st, 'noClaim')[0];
    for (const l of all) {
      if (!l.alive || !l.decl || l.decl.type !== 'claim') continue;
      if (noClaim) { log(st, `${lordName(st, l)}'s Claim is canceled by ${sitName(noClaim)}.`, 'claim', l.owner); continue; }
      resolveClaim(st, l);
    }
    // Trades
    const traded = new Set();
    for (const l of all) {
      if (!l.alive || !l.decl || l.decl.type !== 'trade' || traded.has(l.id)) continue;
      const o = st.lords.find(x => x.id === l.decl.partner);
      const ok = o && o.alive && o.decl && o.decl.type === 'trade' && o.decl.partner === l.id && adjacentFp(l, o) && termsMatch(l.decl, o.decl);
      if (!ok) { log(st, `${lordName(st, l)}'s Trade has no matching commitment — no exchange.`, 'trade', l.owner); pstat(st.players[l.owner], 'tradesFailed'); pstat(st.players[l.owner], o && o.alive && o.decl && o.decl.type === 'attack' ? 'tradeFailBetrayed' : 'tradeFailNoMatch'); continue; }
      traded.add(l.id); traded.add(o.id);
      const P = st.players[l.owner], Q = st.players[o.owner];
      if (sitAny(st, 'tradeBlocked', P) || sitAny(st, 'tradeBlocked', Q)) { log(st, `Trade between ${P.name} and ${Q.name} is canceled by a commercial dispute.`, 'trade'); pstat(P, 'tradeFailDispute'); pstat(Q, 'tradeFailDispute'); continue; }
      if (!canPay(P, l.decl.give) || !canPay(Q, o.decl.give)) { log(st, `Trade between ${P.name} and ${Q.name} fails — a treasury cannot supply its side.`, 'trade'); pstat(P, 'tradeFailPay'); pstat(Q, 'tradeFailPay'); continue; }
      (P.tradePartners = P.tradePartners || new Set()).add(Q.idx); (Q.tradePartners = Q.tradePartners || new Set()).add(P.idx); stat(st, 'tradesR_' + st.round);
      pay(P, l.decl.give); gain(Q, l.decl.give); pay(Q, o.decl.give); gain(P, o.decl.give);
      stat(st, 'trades'); pstat(P, 'trades'); pstat(Q, 'trades');
      for (const [r, q] of Object.entries(l.decl.give)) { pstat(P, 'tradeGive_' + r, q); pstat(Q, 'tradeGet_' + r, q); }
      for (const [r, q] of Object.entries(o.decl.give)) { pstat(Q, 'tradeGive_' + r, q); pstat(P, 'tradeGet_' + r, q); }
      log(st, `🤝 Trade: ${P.name} gives ${fmtRes(l.decl.give)}; ${Q.name} gives ${fmtRes(o.decl.give)}.`, 'trade', l.owner);
      for (const x of [l, o]) {
        const xp = st.players[x.owner];
        if (canUse(x, 3, 'Bench')) { const v = abilityVal(x, 'Bench'); xp.treasury.Knowledge += v; markUse(st, x, 'Bench', `+${v} Knowledge`); }
        if (canUse(x, 20, 'Bench')) { const v = abilityVal(x, 'Bench'); xp.treasury.Governance += v; markUse(st, x, 'Bench', `+${v} Governance`); }
      }
    }
    for (const l of st.lords) { l.decl = null; l.tempDefense = 0; }
  }

  function extraDamage(st) { return sitHooks(st, 'extraDamage').reduce((t, s) => t + s.card.fx.extraDamage, 0); }
  function termsMatch(a, b) { return JSON.stringify(a.give) === JSON.stringify(b.get) && JSON.stringify(a.get) === JSON.stringify(b.give); }
  function canPay(p, bundle) { return Object.entries(bundle).every(([r, q]) => p.treasury[r] >= q); }
  function pay(p, bundle) { for (const [r, q] of Object.entries(bundle)) p.treasury[r] -= q; }
  function gain(p, bundle) { for (const [r, q] of Object.entries(bundle)) p.treasury[r] += q; }
  function fmtRes(b) { return Object.entries(b).filter(([, q]) => q).map(([r, q]) => `${q} ${r}`).join(', ') || 'nothing'; }
  function declText(st, d) {
    if (d.type === 'attack') { const t = st.lords.find(x => x.id === d.target); return `Attack → ${t ? lordName(st, t) : '?'}`; }
    if (d.type === 'trade') return `Trade (${fmtRes(d.give)} for ${fmtRes(d.get)})`;
    if (d.type === 'claim') return 'Claim';
    return 'Pass';
  }

  function resolveClaim(st, l) {
    const p = st.players[l.owner];
    if (!canAct(st, l, 'claim')) { log(st, `${lordName(st, l)}'s Claim is not eligible — no effect.`, 'claim', l.owner); return; }
    const ghost = st.settlements.find(s => s.kind === 'ghost' && s.L === l.L && s.x === l.x && s.y === l.y);
    if (ghost) {
      if (footprintCells(ghost.x, ghost.y).some(([cx, cy]) => protectedZone(st, ghost.L, cx, cy))) {   // geography guard
        log(st, `${lordName(st, l)}'s Claim fails — protected region.`, 'claim', l.owner); pstat(p, 'claimsFailed'); return; }
      if (lordAt(st, l.L, l.x, l.y, l.id)) { log(st, `${lordName(st, l)}'s Claim fails — site occupied.`, 'claim', l.owner); return; }
      ghost.kind = 'village'; ghost.owner = p.idx; releaseSponsorship(st, l); ghost.sponsor = l.id; l.sponsorOf = ghost.id; if (st.rules.lordTrace && l.tSponsor == null) l.tSponsor = st.round;
      stat(st, 'ghostReclaims'); pstat(p, 'ghostReclaims');
      log(st, `🏚 ${p.name} reclaims a Ghost Village with ${ghost.foundations.length} foundations.`, 'claim', p.idx); return;
    }
    if (!canClaimSite(st, l.L, l.x, l.y, l.id)) { log(st, `${lordName(st, l)}'s Claim fails — not an empty legal site.`, 'claim', l.owner); pstat(p, 'claimsFailed'); return; }
    foundSettlement(st, p, l, l.L, l.x, l.y);
    pstat(p, 'villages'); stat(st, 'villages');
    log(st, `🏠 ${p.name} founds a village at ${coordCode(lordMacro(l))} (sponsor ${archById(l.arch).name}#${l.id}).`, 'claim', p.idx);
  }

  // Phase 3

  function development(st) {
    const ords = order(st);
    if (st.rules.openTrace) for (const p of ords) p._opT0 = { charter: p.firstCharter, city: p.firstCity, prod: p.stats.produced || 0, muni: RES.reduce((t, r) => t + (p.stats['muni_' + r] || 0), 0), ex: p.stats.citadelExchanges || 0, vil: p._opVilPrev || 0 };   // Playtest 018
    if (st.rules.inactTrace) for (const p of ords) p._inT0 = { charter: p.firstCharter, prod: p.stats.produced || 0, ex: p.stats.citadelExchanges || 0, vil: p._inVilPrev || 0 };   // Playtest 017 (claims resolve before Development: count from the previous Development)
    for (const p of ords) { p.preDevT = RES.reduce((t, r) => t + p.treasury[r], 0); p.preDevMuni = RES.reduce((t, r) => t + (p.stats['muni_' + r] || 0), 0); }   // Playtest 008 measurement
    // Playtest 016 measurement (output only): each fully active Lord at the start of the Development, whether it holds a
    // Stamp with non-zero printed production at its level, and whether it is enrolled
    if (st.rules.lordTrace) for (const l of st.lords) { if (!l.alive || l.resting) continue; const a = archById(l.arch);
      l.activeRounds = (l.activeRounds || 0) + 1; if (Object.values(l.stamps).some(v => v > 0)) l.accRounds = (l.accRounds || 0) + 1; if (Object.entries(l.stamps).some(([i, v]) => v > 0 && a.wedges[i] && a.wedges[i].prod[v - 1] > 0)) l.prodRounds = (l.prodRounds || 0) + 1;
      if (l.study) l.eduRounds = (l.eduRounds || 0) + 1; }
    // 3a production
    for (const p of ords) produce(st, p);
    // Playtest 010: municipal upkeep, immediately after production (no effect when both rates are 0)
    if (st.rules.townUpkeep || st.rules.cityUpkeep) for (const p of ords) payUpkeep(st, p);
    // 3b education & conjuration progress (and AI decisions to enroll/conjure)
    for (const p of ords) { CC.AI.devEducation(st, p); advanceEducation(st, p); if (st.over) break; }
    if (st.over) { for (const p of ords) recordConstruction(st, p, constructionStage(p)); return; }   // Playtest 019: victory by an Exemplar completion
    for (const p of ords) { CC.AI.devConjure(st, p); advanceConjuration(st, p); }
    // 3c development abilities and Situation offers (exchanges granted by an active card)
    for (const p of ords) CC.AI.devAbilities(st, p);
    for (const p of ords) CC.AI.devSituations(st, p);
    // 3d Citadel
    for (const p of ords) CC.AI.devCitadel(st, p);
    for (const p of ords) observeFourth(st, p);
    for (const p of ords) observeReady(st, p);
    // 3e construction & chartering
    for (const p of ords) { const stg = constructionStage(p), cap0 = capacity(st, p); CC.AI.devBuild(st, p);
      if (st.rules.charterConjure) supplementalConjure(st, p, cap0);   // Playtest 015B
      if (st.rules.eduCharterReq || st.rules.eduCityReq) eduAdvance(st, p);   // Playtest 017
      if (st.rules.cityMilestone) msAdvance(st, p);   // Playtest 018
      recordConstruction(st, p, stg); if (st.over) return; }
    for (const p of ords) observeDevelopment(st, p);
    if (st.rules.inactTrace) for (const p of ords) inactObserve(st, p);   // Playtest 017 measurement
    if (st.rules.openTrace) for (const p of ords) openObserve(st, p);   // Playtest 018 measurement
  }
  // Playtest 018 (experimental, rules.cityMilestone): after construction, every own Town with full City infrastructure is
  // re-evaluated; it is recognized as a City (ordinary checkCity: VP, Archetype card, win check) once the milestone holds.
  // Nothing already completed is repeated. Several Towns may be recognized in the same Development.
  function msAdvance(st, p) {
    for (const s of st.settlements.filter(x => x.owner === p.idx && x.chartered && !x.cityAwarded && x.kind !== 'ghost')) {
      if (st.over) return;
      if (settlementTypes(s).size < 8) continue;
      if (s.cityReadyAt == null) s.cityReadyAt = st.round;
      checkCity(st, p, s);
      if (!s.cityAwarded) { pstat(p, 'msWaitCity'); pstat(p, 'msWaitCity_' + constructionStage(p)); }
      else if (s.cityAt === st.round && s.cityReadyAt < st.round) pstat(p, 'msCityReeval');
    }
  }
  // Playtest 018 measurement (output only): every Development before the Cestor's first City, split at its first Charter
  // (prefix opC_ before, opT_ after). Productive = Lord (non-municipal) production, a paid foundation, a Citadel exchange
  // or a village founding; education = an enrolled Lord progressing or completing; concurrent = both in one Development.
  function openObserve(st, p) {
    const T = p._opT0; p._opT0 = null; p._opVilPrev = p.stats.villages || 0; if (!T || T.city != null) return;
    const X = T.charter == null ? 'opC_' : 'opT_', L = livingLords(st, p);
    const muni = RES.reduce((t, r) => t + (p.stats['muni_' + r] || 0), 0) - T.muni;
    const lprod = (p.stats.produced || 0) - T.prod - muni, ex = (p.stats.citadelExchanges || 0) - T.ex, vil = (p.stats.villages || 0) - T.vil, built = paidThisDev(st, p);
    const productive = lprod > 0 || ex > 0 || vil > 0 || built > 0;
    const edu = L.some(l => (l.study && l.study.started < st.round) || l.completedDev === st.round);
    pstat(p, X + 'devs'); pstat(p, X + 'lords', L.length); if (L.length === 1) pstat(p, X + 'solo');
    if (productive) pstat(p, X + 'prod'); if (edu) pstat(p, X + 'edu'); if (productive && edu) pstat(p, X + 'conc');
    if (lprod > 0) pstat(p, X + 'lprod', lprod); if (ex > 0) pstat(p, X + 'ex', ex); if (built) pstat(p, X + 'built', built);
    for (const l of L) { const task = l.task || {};
      pstat(p, X + 'LR'); pstat(p, X + 'LR_' + (l.resting ? 'rest' : l.study || l.completedDev === st.round ? 'enrolled' : task.type === 'study' ? 'eduTravel' : task.type === 'citadel' ? 'citadel' : task.type === 'home' ? 'sponsor' : task.type === 'claim' ? 'founding' : 'other')); }
    if (!productive && !edu) { pstat(p, X + 'idle');
      const own = st.settlements.filter(s => s.owner === p.idx && s.kind !== 'ghost' && !s.cityAwarded);
      const afford = own.some(s => ringRoom(st, s) > 0 && RES.some(r => !settlementTypes(s).has(r) && p.treasury[r] >= st.rules.foundationCost));
      const conv = RES.some(r => p.treasury[r] >= st.rules.citadelRate);
      const canProd = L.some(l => own.some(s => s.sponsor === l.id && [...settlementTypes(s)].some(r => (l.stamps[INST_OF_RES[r]] || 0) > 0 && lordProd(st, archById(l.arch), INST_OF_RES[r], l.stamps[INST_OF_RES[r]]) > 0)));
      if (!afford && !conv && !canProd) pstat(p, X + 'noLegal'); }
  }
  // Playtest 017 measurement (output only): Developments in which a Cestor, before its first Charter, has a single living
  // Lord. The Lord's activity this round (task / enrolment), whether anything productive was realized (Lord production,
  // a foundation, a Citadel exchange or a founding), whether education progressed, and whether any productive action was
  // available at all (an affordable missing foundation, a 3:1 Citadel exchange, or non-zero production where it stands).
  function inactObserve(st, p) {
    const T = p._inT0; p._inT0 = null; p._inVilPrev = p.stats.villages || 0; if (!T || T.charter != null) return;
    const L = livingLords(st, p); if (L.length !== 1) { if (p._inRun) p._inRun = 0; return; }
    const l = L[0], task = l.task || {};   // the task planned in the previous movement, carried out until this Development
    const eduProg = !!(l.study && l.study.started < st.round) || l.completedDev === st.round;
    const cat = l.study || l.completedDev === st.round ? 'enrolled' : task.type === 'study' ? 'eduTravel' : task.type === 'citadel' ? 'citadel' : task.type === 'home' ? 'sponsor' : task.type === 'claim' ? 'founding' : task.type === 'rest' ? 'rest' : 'other';
    const prod = (p.stats.produced || 0) - T.prod, ex = (p.stats.citadelExchanges || 0) - T.ex, vil = (p.stats.villages || 0) - T.vil, built = paidThisDev(st, p) + (p.devFreeRound === st.round ? p.devFree : 0);
    const productive = prod > 0 || ex > 0 || vil > 0 || built > 0;
    const own = st.settlements.filter(s => s.owner === p.idx && s.kind === 'village' && !s.chartered);
    const afford = own.some(s => ringRoom(st, s) > 0 && RES.some(r => !settlementTypes(s).has(r) && p.treasury[r] >= st.rules.foundationCost));
    const conv = RES.some(r => p.treasury[r] >= st.rules.citadelRate);
    const canProd = own.some(s => s.sponsor === l.id && [...settlementTypes(s)].some(r => (l.stamps[INST_OF_RES[r]] || 0) > 0 && lordProd(st, archById(l.arch), INST_OF_RES[r], l.stamps[INST_OF_RES[r]]) > 0));
    pstat(p, 'in_devs'); pstat(p, 'in_cat_' + cat);
    if (productive) pstat(p, 'in_prod'); if (eduProg) pstat(p, 'in_edu');
    const idle = !productive && !eduProg;
    if (idle) { pstat(p, 'in_idle'); pstat(p, 'in_idle_' + cat); if (!afford && !conv && !canProd) pstat(p, 'in_noLegal'); p._inRun = (p._inRun || 0) + 1; if (p._inRun > (p.stats.in_longest || 0)) p.stats.in_longest = p._inRun; }
    else p._inRun = 0;
    if (!productive) { p._inNP = (p._inNP || 0) + 1; if (p._inNP > (p.stats.in_longestNP || 0)) p.stats.in_longestNP = p._inNP; } else p._inNP = 0;
  }
  // Playtest 004 measurement: first round a non-chartered village of the Cestor has access to the Charter's number of distinct
  // types (installed foundations plus treasury types), Governance included, at the moment it occurs (no ring-room condition)
  // Playtest 008 measurement (no effect on play): paid / free installations of this Development by the Cestor's stage
  function recordConstruction(st, p, stg) {
    const n = paidThisDev(st, p), f = p.devFreeRound === st.round ? p.devFree : 0, lim = st.rules.foundationLimit;
    pstat(p, 'cDev_' + stg); pstat(p, 'cPaid_' + stg, n); if (f) pstat(p, 'cFree_' + stg, f);
    if (lim > 0 && n >= lim) pstat(p, 'cAtLimit_' + stg);
    for (const k of [4, 8, 12]) if (n >= k) pstat(p, 'cGe' + k + '_' + stg);
    if (n > (p.stats.cMaxDev || 0)) p.stats.cMaxDev = n;
    // tokens retained because the allowance prevented otherwise affordable, placeable foundations (per type: min(held/cost, blocked))
    const blk = p.devBlkRound === st.round ? p.devBlk : {}; let kept = 0;
    for (const [r, c] of Object.entries(blk)) kept += Math.min(Math.floor(p.treasury[r] / st.rules.foundationCost), c) * st.rules.foundationCost;
    if (kept) pstat(p, 'cRetained_' + stg, kept);
    // a Development without any placement, classified by the AI's construction outcomes this Development
    const fl = p.devFlagRound === st.round ? p.devFlags : {};
    if (!n && !f) { const why = fl.situation ? 'situation' : fl.resources ? 'resources' : fl.placement ? 'placement' : fl.sponsorshipStudy ? 'education' : fl.sponsorship ? 'sponsorship' : 'nothingMissing'; pstat(p, 'cIdle_' + why); pstat(p, 'cIdle_' + why + '_' + stg); }
    const own = st.settlements.filter(s => s.owner === p.idx && s.chartered).length;
    const cls = c => st.lords.filter(l => l.alive && l.owner === p.idx && archById(l.arch).cls === c).length;
    const muni = RES.reduce((t, r) => t + (p.stats['muni_' + r] || 0), 0) - (p.preDevMuni || 0);
    (p.devLog = p.devLog || []).push([st.round, +stg[1], n, f, RES.map(r => p.treasury[r]), p.vp, p.preDevT == null ? null : p.preDevT, kept, own, muni,
      capacity(st, p), p.conjuring.length, [cls('Corner'), cls('Edge'), cls('Face')], st.lords.filter(l => l.alive && l.owner === p.idx && l.study).length, p.stats.stamps || 0]);
  }
  function observeFourth(st, p) {
    if (p.fourthType != null || p.firstCharter != null && p.firstCharter < st.round) return;
    if (st.settlements.some(s => s.owner === p.idx && s.kind === 'village' && !s.chartered && (() => {
      const t = new Set([...settlementTypes(s), ...RES.filter(r => p.treasury[r] >= 1)]);
      return t.size >= st.rules.charterTypes && t.has('Governance'); })())) p.fourthType = st.round;
  }
  // Playtest 006: quantity-aware Charter readiness, observed BEFORE construction so an immediate Charter is not missed:
  // installed types plus missing types whose full construction price is held reach the Charter requirement, Governance
  // included, with ring room for the missing foundations
  function observeReady(st, p) {
    if (p.charterReady != null) return;
    if (st.settlements.some(s => s.owner === p.idx && s.kind === 'village' && !s.chartered && (() => {
      const t = new Set([...settlementTypes(s), ...RES.filter(r => p.treasury[r] >= st.rules.foundationCost)]);
      return t.size >= st.rules.charterTypes && t.has('Governance') && ringRoom(st, s) >= Math.max(0, st.rules.charterTypes - settlementTypes(s).size);
    })())) p.charterReady = st.round;
  }
  // measurements only (no random draws, no state changes that affect play)
  function observeDevelopment(st, p) {
    // Playtest 004: magical shortage: a buildable settlement lacks Potential or Essence and the treasury holds none of the missing kind
    const magicBlocked = st.settlements.some(s => s.owner === p.idx && s.kind !== 'city' && canInstall(st, p, s) && ringRoom(st, s) > 0 &&
      ['Potential', 'Essence'].some(r => !settlementTypes(s).has(r) && p.treasury[r] < st.rules.foundationCost));
    if (magicBlocked) { pstat(p, 'magicShortRounds'); if (st.round <= 10) pstat(p, 'magicShortR10'); }
    pstat(p, 'heldP', p.treasury.Potential); pstat(p, 'heldE', p.treasury.Essence); pstat(p, 'devRounds');
    // a resource shortage: a buildable settlement is missing types and the treasury holds none of them
    const blocked = st.settlements.some(s => s.owner === p.idx && s.kind !== 'city' && canInstall(st, p, s) && ringRoom(st, s) > 0 &&
      RES.some(r => !settlementTypes(s).has(r)) && RES.filter(r => !settlementTypes(s).has(r)).every(r => p.treasury[r] < st.rules.foundationCost));
    if (blocked) pstat(p, 'shortageRounds');
    // Playtest 006: construction blocked by quantity, settlement stages and treasury
    const buildable = st.settlements.filter(s => s.owner === p.idx && s.kind !== 'city' && s.kind !== 'ghost' && canInstall(st, p, s) && ringRoom(st, s) > 0);
    let partial = 0, any = false;
    for (const s of buildable) for (const r of RES) if (!settlementTypes(s).has(r)) { if (p.treasury[r] >= st.rules.foundationCost) any = true; else if (p.treasury[r] > 0) partial++; }
    const total = RES.reduce((t, r) => t + p.treasury[r], 0);
    if (partial) { pstat(p, 'partialHoldRounds'); pstat(p, 'partialHoldPairs', partial); }
    if (buildable.length && !any && total >= st.rules.foundationCost) pstat(p, 'mismatchRounds');
    pstat(p, 'treasSum', total);
    for (const s of st.settlements) if (s.owner === p.idx) pstat(p, 'stage_' + (s.kind === 'city' ? 'city' : s.chartered ? 'town' : s.kind === 'village' ? 'village' : 'other'));
    // charter readiness: a village whose installed types plus treasury types reach the Charter requirement, Governance included
    if (p.charterReady == null && st.settlements.some(s => s.owner === p.idx && s.kind === 'village' && !s.chartered && (() => {
      const t = new Set([...settlementTypes(s), ...RES.filter(r => p.treasury[r] >= st.rules.foundationCost)]);
      return t.size >= st.rules.charterTypes && t.has('Governance') && ringRoom(st, s) >= Math.max(0, st.rules.charterTypes - settlementTypes(s).size);
    })())) p.charterReady = st.round;
  }

  // ordinary production of one Cestor, one entry per source (chartered settlement or village with its Lord present)
  function rawProduction(st, p) {
    const out = [];
    for (const s of st.settlements.filter(s => s.owner === p.idx)) {
      const amt = emptyTreasury(), uses = [];
      if (s.chartered) { for (const f of s.foundations) amt[f.res] += 1; out.push({ p, s, lord: null, chartered: true, amt, base: Object.assign({}, amt), uses }); continue; }
      if (s.kind !== 'village' || s.sponsor == null) continue;
      const l = st.lords.find(x => x.id === s.sponsor && x.alive);
      if (!l || l.L !== s.L || !overlaps(l.x, l.y, s.x, s.y)) continue;
      const a = archById(l.arch); const types = settlementTypes(s);
      for (const r of types) { const inst = INST_OF_RES[r], lv = l.stamps[inst]; if (lv) amt[r] += lordProd(st, a, inst, lv); }
      if (canUse(l, 4, 'Monastery') && types.has('Essence')) { const v = abilityVal(l, 'Monastery'); amt.Potential += v; uses.push([l, 'Monastery', `+${v} Potential`, v]); }
      if (canUse(l, 13, 'Monastery') && types.has('Potential')) { const v = abilityVal(l, 'Monastery'); amt.Potential += v; uses.push([l, 'Monastery', `+${v} Potential`, v]); }
      if (canUse(l, 22, 'Weavery') && types.has('Materials')) { const v = abilityVal(l, 'Weavery'); amt.Materials += v; uses.push([l, 'Weavery', `+${v} Materials`, v]); }
      out.push({ p, s, lord: l, chartered: false, amt, base: Object.assign({}, amt), uses });
    }
    return out;
  }
  // a Lord's ordinary production at one institution and level (Archetype Master Matrix V2), with the optional
  // experimental Initiate minimum for ordinary (non-Potential/Essence) resources
  function lordProd(st, a, inst, lv) {
    let v = (a.wedges[inst] && a.wedges[inst].prod[lv - 1]) || 0;
    const min = st.rules.initiateOrdinaryMin || 0;
    if (lv === 1 && min > 0 && inst !== 'Monastery' && inst !== 'Observatory') v = Math.max(v, min);
    const uni = st.rules.universalInitiate || 0;
    if (lv === 1 && uni > 0 && a.wedges[inst]) return uni;
    const red = st.rules.magicInitiateReduce || 0;
    if (lv === 1 && red > 0 && (inst === 'Monastery' || inst === 'Observatory')) v = Math.max(0, v - red);
    return v;
  }
  function ordinarilyProduces(st, p, res) { return rawProduction(st, p).some(c => c.amt[res] > 0); }

  // Playtest 010 (experimental convention, not an approved rule): each Town owes rules.townUpkeep and each City
  // rules.cityUpkeep tokens, beginning the Development after it was chartered / completed. The Cestor pays token by
  // token with the AI's existing surrender policy (AI.chooseLosses: the discipline with the largest surplus over the
  // tokens reserved for currently intended foundations). An unaffordable remainder is recorded as a shortfall and
  // forgiven: no debt, no destruction, no revocation.
  function payUpkeep(st, p) {
    const stg = constructionStage(p);
    let towns = 0, cities = 0, relief = 0;
    const rel = st.rules.muniServiceReward === 'upkeep' && p.svcRelief && p.svcRelief.round === st.round ? p.svcRelief.ids : null;   // Playtest 015
    for (const s of st.settlements) { if (s.owner !== p.idx || !s.chartered || s.kind === 'ghost') continue;
      const due = s.kind === 'city' && s.cityAt < st.round ? st.rules.cityUpkeep : s.charteredAt < st.round ? st.rules.townUpkeep : 0;
      if (s.kind === 'city' && s.cityAt < st.round) cities++; else if (s.charteredAt < st.round) towns++;
      if (rel && rel.has(s.id) && due > 0) { relief++; pstat(p, 'svcRelief_' + (s.kind === 'city' && s.cityAt < st.round ? 'city' : 'town')); } }
    const owed = towns * st.rules.townUpkeep + cities * st.rules.cityUpkeep - relief;
    if (relief) { pstat(p, 'svcRelief', relief); pstat(p, 'upkeepGrossOwed', owed + relief); }
    const prod = (p.stats.produced || 0) - (p._prodSeen || 0), muni = RES.reduce((t, r) => t + (p.stats['muni_' + r] || 0), 0) - (p._muniSeen || 0);
    p._prodSeen = p.stats.produced || 0; p._muniSeen = (p._muniSeen || 0) + muni;
    const list = owed ? CC.AI.chooseLosses(st, p, owed) : [];
    for (const r of list) { p.treasury[r]--; pstat(p, 'upkeepPaid_' + r); }
    const paid = list.length, short = owed - paid;
    for (const [k, v] of [['upkeepDevs', 1], ['upkeepOwed', owed], ['upkeepPaid', paid], ['upkeepShort', short], ['upkeepGross', prod], ['upkeepMuni', muni]]) { if (v) { pstat(p, k, v); pstat(p, k + '_' + stg, v); } }
    if (short) { pstat(p, 'upkeepShortDevs'); pstat(p, 'upkeepShortDevs_' + stg); }
    p.upLog = p.upLog || []; p.upLog.push([st.round, +stg[1], prod, muni, owed, paid, towns, cities]);
  }
  function produce(st, p) {
    const got = emptyTreasury(), mraw = emptyTreasury(), muniRate = st.rules.municipalRate == null ? 1 : st.rules.municipalRate;
    const srcs = rawProduction(st, p);
    for (const c of srcs) {
      for (const s of sitHooks(st, 'prod')) s.card.fx.prod(st, s, c);
      for (const s of sitHooks(st, 'prodLate')) s.card.fx.prodLate(st, s, c);
      const banned = new Set(sitHooks(st, 'noProd').flatMap(s => s.card.fx.noProd(st, s, c) || []));
      const scaleMuni = c.chartered && muniRate !== 1;   // Playtest 009: municipal output is aggregated and scaled below
      for (const r of RES) { if (banned.has(r)) c.amt[r] = 0; c.amt[r] = Math.max(0, c.amt[r]); if (scaleMuni) mraw[r] += c.amt[r]; else got[r] += c.amt[r]; }
      const d = RES.reduce((t, r) => t + c.amt[r] - c.base[r], 0);
      if (d > 0) pstat(p, 'sitProdGain', d); else if (d < 0) pstat(p, 'sitProdLoss', -d);
      for (const [l, inst, note, v] of c.uses) if (!banned.has(inst === 'Weavery' ? 'Materials' : 'Potential')) { markUse(st, l, inst, note); pstat(p, 'abilityProd_' + (inst === 'Weavery' ? 'Materials' : 'Potential'), v || 0); }
      for (const r of RES) { const dr = c.amt[r] - c.base[r]; if (dr > 0) pstat(p, 'sitProdGain_' + r, dr); else if (dr < 0) pstat(p, 'sitProdLoss_' + r, -dr); }
      // Playtest 004: matrix (base) production by source type and Lord level; municipal production by resource
      if (c.chartered && muniRate === 1) for (const r of RES) { if (c.amt[r]) { pstat(p, 'muni_' + r, c.amt[r]); pstat(p, p.firstCity == null ? 'muniPreCity' : 'muniPostCity', c.amt[r]); } }
      else if (c.chartered) { for (const r of RES) if (c.amt[r]) pstat(p, 'muniRaw_' + r, c.amt[r]); }
      else if (c.lord) { const a = archById(c.lord.arch); for (const r of settlementTypes(c.s)) { const inst = INST_OF_RES[r], lv = c.lord.stamps[inst];
        if (lv) { const v = lordProd(st, a, inst, lv); pstat(p, 'base_L' + lv + '_' + r, v);
          if (st.rules.lordTrace) { pstat(p, 'vprod_' + a.cls + '_L' + lv, v); pstat(p, 'vprodN_' + a.cls + '_L' + lv); c.lord.vprod = (c.lord.vprod || 0) + v;
            const src = c.lord.grantInst === inst ? 'grant' : c.lord.born === 0 && p.startInst === inst ? 'start' : 'earned'; pstat(p, 'vprodSrc_' + src, v); } pstat(p, 'baseRounds_L' + lv + '_' + r); if (st.round <= 10) pstat(p, 'baseR10_L' + lv + '_' + r, v); if (st.round <= 5) pstat(p, 'baseR5_L' + lv + '_' + r, v); } } }
    }
    if (st.rules.aiMuniService || st.rules.muniServiceReward) municipalService(st, p, srcs, got);   // Playtest 015
    // Playtest 009: deterministic fractional municipal production. Per Cestor and discipline, the eligible
    // (post-Situation) municipal output is multiplied by the rate in quarters, added to the carried remainder,
    // and whole tokens are delivered; the remainder carries forward. Village (Lord) production is not scaled.
    if (muniRate !== 1) {
      const q = Math.round(muniRate * 4); p.muniRem = p.muniRem || emptyTreasury();
      for (const r of RES) { const units = mraw[r] * q + p.muniRem[r], whole = Math.floor(units / 4); p.muniRem[r] = units - whole * 4;
        if (whole) { got[r] += whole; pstat(p, 'muni_' + r, whole); pstat(p, p.firstCity == null ? 'muniPreCity' : 'muniPostCity', whole); } }
    }
    let total = 0;
    for (const r of RES) { p.treasury[r] += got[r]; total += got[r]; pstat(p, 'produced_' + r, got[r]); }
    pstat(p, 'produced', total);
    if (st.round <= 5) pstat(p, 'prodR5', total);
    if (st.round <= 10) pstat(p, 'prodR10', total);
    for (const r of RES) { if (st.round <= 5 && got[r]) pstat(p, 'prodR5_' + r, got[r]); if (st.round <= 10 && got[r]) pstat(p, 'prodR10_' + r, got[r]); }
    if (!total) { pstat(p, 'zeroProdRounds'); if (st.round <= 10) pstat(p, 'zeroProdR10'); }
    const starter = st.settlements.find(s => s.starter && s.owner === p.idx && !s.chartered);
    if (starter) {
      const c = srcs.find(x => x.s === starter); const v = c ? RES.reduce((t, r) => t + c.amt[r], 0) : 0;
      pstat(p, 'starterRounds'); if (!v) { pstat(p, 'starterZeroRounds'); if (st.round <= 10) pstat(p, 'starterZeroR10'); }
    }
    // Playtest 003: causes of starting-village non-production, before the Cestor's first Municipal Charter
    if (starter && p.firstCharter == null) {
      const c = srcs.find(x => x.s === starter);
      pstat(p, 'preRounds');
      if (c) {
        const base = RES.reduce((t, r) => t + c.base[r], 0), fin = RES.reduce((t, r) => t + c.amt[r], 0);
        if (base === 0) pstat(p, 'zeroInitiate'); else if (fin === 0) pstat(p, 'zeroSituation');
        if (p._away) { pstat(p, 'starterReturns'); p._away = false; }
      } else {
        const l = starter.sponsor != null ? st.lords.find(x => x.id === starter.sponsor && x.alive) : null;
        if (l) {
          const a = archById(l.arch); let lost = 0;
          for (const r of settlementTypes(starter)) { const inst = INST_OF_RES[r], lv = l.stamps[inst]; if (lv) lost += lordProd(st, a, inst, lv); }
          pstat(p, 'dormantRounds'); if (st.round <= 10) pstat(p, 'dormantR10'); pstat(p, 'dormantLost', lost); if (st.round <= 10) pstat(p, 'dormantLostR10', lost);
          const why = l.study || (l.task && l.task.type === 'study') ? 'Study' : (l.task && l.task.type === 'citadel') ? 'Citadel' : 'Other';
          pstat(p, 'dormant' + why); pstat(p, 'dormantLost' + why, lost); if (st.round <= 10) pstat(p, 'dormantR10' + why);
          if (!p._away) pstat(p, 'starterDepartures');
          p._away = true;
        } else pstat(p, 'unsponsoredRounds');
      }
    }
    if (st.rules.remoteCitadel && st.round >= 2 && p.firstCharter == null) { pstat(p, 'remoteEligRounds'); if (sitAny(st, 'citadelClosed')) pstat(p, 'remoteSuspendedRounds'); }
    if (total) log(st, `${p.name} produces ${fmtRes(got)}.`, 'econ', p.idx);
  }

  // Playtest 015 (experimental): Municipal Service. Determined at the production step after Situation production effects and
  // prohibitions (a discipline qualifies only if the municipality's post-Situation output of it is positive). The AI's
  // designated service Lord, if resident, is considered first; otherwise Lords in id order. The production reward is added
  // as one plain token, after all modifiers; the upkeep reward is recorded here and applied by payUpkeep.
  function serviceOptions(st, p, c, l) {
    if (!l.alive || isResting(l) || l.study || l.L !== c.s.L || !overlaps(l.x, l.y, c.s.x, c.s.y)) return [];
    const have = settlementTypes(c.s);
    return RES.filter(r => have.has(r) && c.amt[r] > 0 && (l.stamps[INST_OF_RES[r]] || 0) > 0);
  }
  function municipalService(st, p, srcs, got) {
    const reward = st.rules.muniServiceReward, o = p.svcObj || null, used = new Set();
    p.svcRelief = { round: st.round, ids: new Set() };
    const lords = livingLords(st, p).sort((a, b) => (o && b.id === o.lord) - (o && a.id === o.lord) || a.id - b.id);
    for (const c of srcs) {
      if (!c.chartered || c.s.kind === 'ghost') continue;
      let pick = null;
      for (const l of lords) { if (used.has(l.id)) continue; const opts = serviceOptions(st, p, c, l); if (opts.length) { pick = { l, opts }; break; } }
      if (!pick) continue;
      used.add(pick.l.id);
      const l = pick.l, assigned = !!(o && o.lord === l.id && o.sid === c.s.id);
      const lv = Math.max(...pick.opts.map(r => l.stamps[INST_OF_RES[r]])), cls = archById(l.arch).cls;
      const play = pick.opts.some(r => (l.eduAcq && l.eduAcq[INST_OF_RES[r]] != null) || !(l.born === 0 && INST_OF_RES[r] === p.startInst && l.stamps[INST_OF_RES[r]] === 1));
      const startOnly = !play;   // qualifying only through the starting Lord's starting Initiate Stamp
      const tag = (k, v) => { pstat(p, k, v); pstat(p, k + (assigned ? '_asg' : '_inc'), v); pstat(p, k + '_L' + lv, v); pstat(p, k + (startOnly ? '_start' : '_play'), v); pstat(p, k + '_' + cls, v); pstat(p, k + '_' + (c.s.kind === 'city' ? 'city' : 'town'), v); };
      tag('svcOpp', 1);
      if (assigned) o.done = (o.done || 0) + 1;
      if (reward === 'production') {
        const r = pick.opts.length === 1 ? pick.opts[0] : CC.AI.serviceChoice(st, p, pick.opts);
        got[r] += 1; pstat(p, 'svcBonus_' + r); tag('svcBonus', 1);
        if (pick.opts.length > 1) pstat(p, 'svcBonusChoice');
      } else if (reward === 'upkeep') p.svcRelief.ids.add(c.s.id);
    }
  }

  function slotOf(st, l) { return st.board.slots.find(s => s.L === l.L && s.x === l.x && s.y === l.y); }

  function enroll(st, l, inst) {
    const a = archById(l.arch); const slot = slotOf(st, l);
    if (!slot || !slot.insts.includes(inst) || !a.wedges[inst]) return false;
    const lv = l.stamps[inst] || 0; if (lv >= 3 || l.completedDev === st.round || !canAct(st, l, 'enroll')) return false;
    if (l.study && l.study.inst === inst) return true;
    if (l.study) abandonStudy(st, l, 'changes study');
    // Generation II: enrollment begins with zero completed intervals; progress starts in the following Development
    l.study = { inst, target: lv + 1, progress: 0, slot: slot.id, started: st.round };
    pstat(st.players[l.owner], 'eduEnrolled_L' + (lv + 1)); if (l.born > 0) pstat(st.players[l.owner], 'eduEnrolledConjured');
    log(st, `${lordName(st, l)} enrolls at the ${inst} toward ${['Initiate', 'Practitioner', 'Exemplar'][lv]}.`, 'edu', l.owner);
    return true;
  }
  function advanceEducation(st, p) {
    for (const l of livingLords(st, p)) {
      if (st.over) return;
      if (!l.study) continue;
      const slot = slotOf(st, l);
      if (!slot || slot.id !== l.study.slot) { abandonStudy(st, l, 'not at its enrollment slot'); continue; }
      if (l.study.started === st.round) continue;   // Generation II: no progress (nor Situation bonus) in the enrollment Development
      const effects = sitHooks(st, 'edu').map(s => [s, s.card.fx.edu(st, s, l, l.study.inst)]).filter(x => x[1]);
      const block = effects.find(x => x[1] === 'block');
      if (block) { log(st, `${lordName(st, l)} makes no progress at the ${l.study.inst} (${sitName(block[0])}).`, 'edu', l.owner); continue; }
      const extra = effects.reduce((t, x) => t + x[1], 0);
      l.study.progress += 1 + extra;
      const need = st.rules.eduIntervals[l.study.target - 1];
      if (l.study.progress >= need) {
        l.stamps[l.study.inst] = l.study.target; l.completedDev = st.round;
        const lvName = ['Initiate', 'Practitioner', 'Exemplar'][l.study.target - 1];
        log(st, `🎓 ${lordName(st, l)} earns ${lvName} at the ${l.study.inst}.`, 'edu', l.owner);
        pstat(p, 'stamps'); stat(st, 'stamps'); pstat(p, 'stampL' + l.study.target); stat(st, 'stampL' + l.study.target);
        if (p.firstCharter != null) pstat(p, 'stampPostCharter_L' + l.study.target);
        if (l.study.target > 1 && p.firstCharter == null) pstat(p, 'eduPreCharter');
        pstat(p, 'stampL' + l.study.target + '_' + l.study.inst);
        if (st.rules.openTrace && p.firstL3 != null) pstat(p, 'stampPostL3_L' + l.study.target);   // Playtest 018 measurement
        if (st.rules.eduVP && l.study.target === 3) {   // Playtest 019: one educational VP per Exemplar completion, held by this Lord
          l.eduVP = (l.eduVP || 0) + 1; p.eduVP = (p.eduVP || 0) + 1; p.eduVPEarned = (p.eduVPEarned || 0) + 1; p.vp++;
          pstat(p, 'eduVPEarned'); if (l.eduVP > (l.eduVPMax || 0)) l.eduVPMax = l.eduVP; if (p.eduVP > (p.stats.eduVPMax || 0)) p.stats.eduVPMax = p.eduVP;
          log(st, `🎓 ${lordName(st, l)}'s Exemplar qualification is worth 1 Victory Point (${p.name}: ${p.vp}).`, 'edu', p.idx);
          scoreEvent(st, p, 'ex', 1, { l: l.id, cls: archById(l.arch).cls });
          checkWin(st, p); }
        if (st.rules.cityMilestone && l.study.target >= st.rules.cityMilestone && p.exMilestone == null) {   // Playtest 018
          p.exMilestone = st.round; p.exMilestoneLord = l.id; pstat(p, 'msAchieved'); if (p.firstCharter == null) pstat(p, 'msAchievedPreCharter');
          log(st, `🏛 ${p.name} achieves its educational milestone: ${lordName(st, l)} is an Exemplar.`, 'edu', p.idx); }
        if (l.study.target === 2 && p.firstL2 == null) p.firstL2 = st.round;
        if (l.study.target === 3 && p.firstL3 == null) p.firstL3 = st.round;
        if (st.rules.eduTrace) pstat(p, 'eduDone_' + constructionStage(p) + '_L' + l.study.target);   // Playtest 013 diagnostic
        // Playtest 014 measurement only: mark Stamps earned through an AI educational objective (ability attribution)
        if (p.eduObj && p.eduObj.lord === l.id && p.eduObj.inst === l.study.inst) {
          // Playtest 015: completion counted at the moment of completion (Playtest 014 counted it at the next movement)
          if (st.rules.aiMuniService || st.rules.muniServiceReward) { const first = l.study.target === 1 && !Object.entries(l.stamps).some(([i, v]) => v > 0 && i !== l.study.inst);
            pstat(p, 'eduAcqDone'); pstat(p, 'eduAcqDone_' + (first ? 'first' : 'add')); pstat(p, 'eduAcqDone_' + (l.born > 0 ? 'conj' : 'start')); pstat(p, 'eduAcqDone_' + constructionStage(p)); }
          l.eduAcq = l.eduAcq || {}; l.eduAcq[l.study.inst] = st.round; }
        l.study = null;
      }
    }
  }

  function startConjure(st, p, archId) {
    if (!p.templates.includes(archId)) return false;
    if (livingLords(st, p).length + p.conjuring.length >= capacity(st, p)) return false;
    const a = archById(archId);
    p.conjuring.push({ arch: archId, remaining: a.conjure, started: st.round });
    log(st, `${p.name} begins conjuring ${a.name} (${a.conjure} round${a.conjure > 1 ? 's' : ''}).`, 'conjure', p.idx);
    return true;
  }
  function advanceConjuration(st, p) {
    for (const c of p.conjuring.slice()) {
      if (c.started === st.round) continue;   // Generation II: the initiating Development does not count (Ruling R1)
      if (c.remaining > 0) c.remaining--;
      if (c.remaining > 0) continue;
      const site = spawnSite(st, p, c.arch);
      if (!site) { if (st.rules.openTrace) pstat(p, 'conjNoSite'); log(st, `${p.name}'s ${archById(c.arch).name} waits for a legal placement.`, 'conjure', p.idx); continue; }
      p.conjuring.splice(p.conjuring.indexOf(c), 1);
      const l = makeLord(st, p, c.arch, site.L, site.x, site.y);
      if (st.rules.openTrace) l.conjStart = c.started;   // Playtest 018 record
      if (st.rules.charterConjure) { l.conjStart = c.started; l.conjSupp = !!c.supp; }   // Playtest 015B record
      if (st.rules.conjureStamp) grantStamp(st, p, l);   // Playtest 016 (experimental)
      l.resting = true;   // Ruling 2: summoning sickness for the rest of this round (starting Lords are created elsewhere and never rest)
      pstat(p, 'conjured'); stat(st, 'conjured'); pstat(p, 'conjured_' + archById(c.arch).cls); stat(st, 'conjured_' + archById(c.arch).cls); if (p.firstCharter != null) pstat(p, 'conjuredPostCharter');
      log(st, `✨ ${p.name} manifests ${lordName(st, l)} at ${coordCode(lordMacro(l))}.`, 'conjure', p.idx);
    }
  }
  // Playtest 016 (experimental AI selection policy, not a rule restricting a player's choice): the granted discipline is the
  // eligible discipline (Archetype wedge) with the highest printed Initiate production; ties go to the earlier resource
  // in RES order (Governance, Technology, Essence, Materials, Culture, Potential, Athleticism, Knowledge). Deterministic,
  // no random draw. (The starting-Lord choice, AI.chooseStarterInst, breaks ties with a random draw and is not reused.)
  function grantInst(a) {
    let best = null, tie = false;
    for (const [inst, w] of Object.entries(a.wedges)) { const v = w.prod[0], o = RES.indexOf(INST_BY_NAME[inst].res);
      if (!best || v > best.v) { tie = false; best = { inst, v, o }; }
      else if (v === best.v) { tie = true; if (o < best.o) best = { inst, v, o }; } }
    return { inst: best.inst, prod: best.v, tie };
  }
  function grantStamp(st, p, l) {
    const a = archById(l.arch), g = grantInst(a);
    l.stamps[g.inst] = 1; l.grantInst = g.inst;   // a completed Initiate qualification; not education (no eduAcq, no stamp counters)
    pstat(p, 'grantStamp'); pstat(p, 'grant_' + a.cls); pstat(p, 'grant_' + g.inst); if (g.tie) pstat(p, 'grantTie'); if (!g.prod) pstat(p, 'grantZeroProd');
    if (g.inst === 'Monastery' || g.inst === 'Observatory') pstat(p, 'grantMagic');
    log(st, `  ↳ ${lordName(st, l)} arrives with an Initiate Stamp at the ${g.inst}.`, 'conjure', p.idx);
  }
  // Playtest 015B (experimental): supplemental conjuration initiation after construction, limited to the capacity created
  // by this Cestor's Charters in the current Development (cap0 = capacity before its construction step). Uses the AI's
  // ordinary template choice and startConjure (capacity reserved at once). Pending conjurations are not advanced; a
  // conjuration started here has started = this round, so the initiating Development earns no progress (Ruling R1).
  function supplementalConjure(st, p, cap0) {
    if (st.over) return 0;
    const created = Math.max(0, capacity(st, p) - cap0); if (!created) return 0;
    pstat(p, 'scCreated', created);
    const n = CC.AI.conjureSupplement(st, p, created);
    if (n) { pstat(p, 'scInitiated', n); pstat(p, 'scInitiated_' + constructionStage(p), n); }
    const left = Math.max(0, capacity(st, p) - livingLords(st, p).length - p.conjuring.length); if (left) pstat(p, 'scUnusedAfter', left);
    return n;
  }
  function spawnSite(st, p, archId) {
    const a = archById(archId); const L = a.Z > 0 ? 0 : a.Z < 0 ? 2 : 1;
    const mx = (a.X + 1) * 9, my = (1 - a.Y) * 9; const pass = passFor(st, archId, false)[L];
    const own = st.settlements.filter(s => s.owner === p.idx && s.L === L && s.x >= mx - 1 && s.x <= mx + 8 && s.y >= my - 1 && s.y <= my + 8);
    for (const s of own) if (pass[anchorIdx(s.x, s.y)] && !lordAt(st, L, s.x, s.y)) return { L, x: s.x, y: s.y };
    let best = null;
    for (let y = my; y <= my + 7; y++) for (let x = mx; x <= mx + 7; x++) {
      if (!pass[anchorIdx(x, y)] || lordAt(st, L, x, y)) continue;
      const d = own.length ? Math.min(...own.map(s => Math.abs(s.x - x) + Math.abs(s.y - y))) : Math.abs(x - mx - 4) + Math.abs(y - my - 4);
      if (!best || d < best.d) best = { L, x, y, d };
    }
    return best;
  }

  function citadelEligible(st, l, ignoreClosed) {
    if (!canAct(st, l, 'commerce')) return false;
    if (!ignoreClosed && sitAny(st, 'citadelClosed')) return false;
    return l.L === 1 && MARKET.some(m => m.x === l.x && m.y === l.y) && l.marketSince != null && l.marketSince < st.round;
  }
  function citadelExchange(st, l, from, to) {
    const p = st.players[l.owner];
    if (!citadelEligible(st, l)) return false;
    return doExchange(st, p, from, to, false);
  }
  // EXPERIMENTAL (AI Playtest 003): Early Remote Citadel Access. Eligible from round 2 until the Cestor's first
  // Municipal Charter (never restored). Marketplace closures (#104) suspend it like ordinary access.
  function remoteEligible(st, p, ignoreClosed) {
    if (!st.rules.remoteCitadel || st.round < 2 || p.firstCharter != null) return false;
    return ignoreClosed || !sitAny(st, 'citadelClosed');
  }
  function remoteExchange(st, p, from, to) {
    if (!remoteEligible(st, p)) return false;
    return doExchange(st, p, from, to, true);
  }
  function doExchange(st, p, from, to, remote) {
    const rate = citadelRate(st, p);
    if (p.treasury[from] < rate || from === to || !marketAllowed(st, p, from, to)) return false;
    // Playtest 007 measurements: gross surrendered, received, stage, effective rate and the Situation that set it
    const tBefore = RES.reduce((t, r) => t + p.treasury[r], 0);
    p.treasury[from] -= rate; p.treasury[to] += 1;
    { const ord = st.rules.citadelRate, stage = p.firstCharter == null ? 'Pre' : p.firstCity == null ? 'Mid' : 'Post';
      pstat(p, 'exGross', rate); pstat(p, 'exRecv'); pstat(p, 'exTreasBefore', tBefore); pstat(p, 'ex' + stage); pstat(p, 'exGross' + stage, rate);
      stat(st, 'exRateN_' + rate); stat(st, 'exRateGive_' + rate, rate);
      if (rate !== ord) {
        let card = null; for (const s of sitHooks(st, 'rate')) if (s.card.fx.rate(st, s, p) != null) card = s.card.n;
        pstat(p, 'exSit'); pstat(p, 'exSitGive', rate); pstat(p, 'exSitSaved', ord - rate); pstat(p, rate < ord ? 'exFavorable' : 'exPremium');
        if (card != null) { stat(st, 'mktCardEx_' + card); stat(st, 'mktCardGive_' + card, rate); stat(st, 'mktCardSaved_' + card, ord - rate); }
      } }
    pstat(p, 'citadelExchanges'); stat(st, 'citadelExchanges'); pstat(p, 'citGive_' + from, rate); pstat(p, 'citGet_' + to);
    // measurements (Playtest 003)
    pstat(p, remote ? 'exRemote' : 'exPhysical'); stat(st, remote ? 'exRemote' : 'exPhysical');
    pstat(p, p.firstCharter == null ? 'exPreCharter' : 'exPostCharter');
    if (remote) { pstat(p, 'remGive_' + from, rate); pstat(p, 'remGet_' + to); if (p.firstRemote == null) p.firstRemote = st.round; }
    if (p.firstExchange == null) p.firstExchange = st.round;
    for (const s of st.activeSits) if (s.card.n >= 97 && s.card.n <= 104) { stat(st, 'mktEx_' + s.card.n); if (remote) stat(st, 'mktExRemote_' + s.card.n); }
    if (rate !== st.rules.citadelRate) stat(st, 'mktRate_' + rate);
    log(st, `🏛 ${p.name} exchanges ${rate} ${from} → 1 ${to} ${remote ? 'remotely (Early Remote Citadel Access)' : 'at the Citadel'}.`, 'econ', p.idx);
    for (const s of sitHooks(st, 'afterExchange')) s.card.fx.afterExchange(st, s, p);
    return true;
  }
  // shortest legal movement-point distance from a Lord to a Citadel marketplace position (measurement only)
  function marketDistance(st, l) {
    const pr = paths(st, l, false); let d = 1e9;
    for (const m of MARKET) d = Math.min(d, pr.dist[nodeId(1, m.x, m.y)]);
    return d >= 1e9 ? null : d;
  }

  function citadelRate(st, p) { const r = sitLast(st, 'rate', p); return r == null ? st.rules.citadelRate : r; }
  function marketAllowed(st, p, from, to) { return sitHooks(st, 'marketAllowed').every(s => s.card.fx.marketAllowed(st, s, p, from, to)); }
  function situationOffer(st, p, from, n, to, label) {
    if (p.treasury[from] < n || from === to) return false;
    p.treasury[from] -= n; p.treasury[to] += 1; pstat(p, 'situationOffers');
    log(st, `${p.name} exchanges ${n} ${from} for 1 ${to} (${label}).`, 'situation', p.idx); return true;
  }

  // Playtest 008: per-Development allowance of ordinary paid foundations (Infinity when unlimited)
  function paidThisDev(st, p) { return p.devPaidRound === st.round ? p.devPaid : 0; }
  function foundationAllowance(st, p) { const lim = st.rules.foundationLimit; return lim > 0 ? Math.max(0, lim - paidThisDev(st, p)) : Infinity; }
  // measurement: why a paid installation of `res` at `s` would fail now, in the engine's own check order (null = it would succeed)
  function installBlockReason(st, p, s, res) {
    if (!canInstall(st, p, s)) return 'sponsorship';
    if (sitAny(st, 'noConstruction')) return 'situation';
    if (foundationAllowance(st, p) <= 0) return 'limit';
    if (p.treasury[res] < st.rules.foundationCost) return 'resources';
    if (!ringCells(s.x, s.y).some(([cx, cy]) => foundationCellOk(st, s.L, cx, cy, s))) return 'placement';
    return null;
  }
  // a Cestor's own construction stage, by its own milestones
  function constructionStage(p) { const c = (p.cityRounds || []).length; return p.firstCharter == null ? 'S1' : c === 0 ? 'S2' : c < 5 ? 'S3' : 'S4'; }
  function canInstall(st, p, s) {
    if (s.owner !== p.idx || s.kind === 'ghost') return false;
    if (s.chartered) return true;
    const l = st.lords.find(x => x.id === s.sponsor && x.alive);
    return !!(l && !l.resting && l.L === s.L && overlaps(l.x, l.y, s.x, s.y));
  }
  // free === 'situation': granted by a Situation card (no cost, no Lord presence, ignores construction bans)
  function installFoundation(st, p, s, res, free) {
    if (free === 'situation') { if (s.owner !== p.idx || s.kind === 'ghost') return false; }
    else { if (!canInstall(st, p, s)) return false; if (sitAny(st, 'noConstruction')) return false;
      if (!free && foundationAllowance(st, p) <= 0) { pstat(p, 'foundLimitRefused'); return false; } }   // Playtest 008 (engine-level; free ability foundations are exempt)
    const cost = free ? 0 : st.rules.foundationCost;
    if (p.treasury[res] < cost) return false;
    const cell = ringCells(s.x, s.y).find(([cx, cy]) => foundationCellOk(st, s.L, cx, cy, s));
    if (!cell) { pstat(p, 'ringFull'); return false; }
    p.treasury[res] -= cost;
    if (!free) { if (p.devPaidRound !== st.round) { p.devPaidRound = st.round; p.devPaid = 0; } p.devPaid++; }
    else { if (p.devFreeRound !== st.round) { p.devFreeRound = st.round; p.devFree = 0; } p.devFree++; }
    // Playtest 006 measurements (no effect on play): paid vs free, spending by type and stage, rebuilding, per-round activity
    const stage = p.firstCharter == null ? 'Pre' : p.firstCity == null ? 'Mid' : 'Post';
    if (!free) { pstat(p, 'paidFound'); pstat(p, 'buildSpend', cost); pstat(p, 'buildSpend_' + res, cost); pstat(p, 'buildSpend' + stage, cost); pstat(p, 'paidFound' + stage);
      pstat(p, 'paidFound_' + (s.chartered ? 'town' : 'village')); }
    else { pstat(p, free === 'situation' ? 'freeFoundSit' : 'freeFoundAbility'); pstat(p, free === 'situation' ? 'freeFoundSitValue' : 'freeFoundAbilityValue', st.rules.foundationCost); }
    pstat(p, 'found' + stage);
    if (s.lostTypes && s.lostTypes[res] > 0) { s.lostTypes[res]--; pstat(p, 'rebuilt'); if (!free) pstat(p, 'rebuildSpend', cost); }
    st.foundByRound = st.foundByRound || {}; st.foundByRound[st.round] = (st.foundByRound[st.round] || 0) + 1;
    s.foundations.push({ res, L: s.L, x: cell[0], y: cell[1] });
    pstat(p, 'foundations'); stat(st, 'foundations'); pstat(p, 'found_' + res); if (free === 'situation') pstat(p, 'sitFoundations');
    log(st, `🧱 ${p.name} installs ${/^[AEIOU]/.test(res) ? 'an' : 'a'} ${res} foundation${s.name ? ' at ' + s.name : ''} (${settlementTypes(s).size} types).`, 'build', p.idx);
    checkCity(st, p, s);
    return true;
  }
  function charterEligible(st, s) {
    const t = settlementTypes(s); if (!(!s.chartered && s.kind === 'village' && t.size >= st.rules.charterTypes && t.has('Governance'))) return false;
    return !st.rules.eduCharterReq || charterQualified(st, s);   // Playtest 017 (experimental)
  }
  // Playtest 017: completed mastery = the highest level held in any single discipline (several Initiates are not mastery)
  function mastery(l) { return l ? Math.max(0, ...Object.values(l.stamps || {})) : 0; }
  function charterQualified(st, s) { const l = st.lords.find(x => x.id === s.sponsor && x.alive); return !!l && mastery(l) >= st.rules.eduCharterReq; }
  function cityQualified(st, s) { const l = s.qualLord != null ? st.lords.find(x => x.id === s.qualLord && x.alive) : null; return !!l && mastery(l) >= st.rules.eduCityReq; }
  // Playtest 017: Development re-evaluation of municipal advancement (after the Cestor's construction step). Records Villages
  // that are infrastructure-ready but awaiting their sponsor's Practitioner, and fully built Towns awaiting an Exemplar; lets a
  // living friendly Lord physically present at a Town assume qualification once the Town's qualifying Lord has died.
  function eduAdvance(st, p) {
    for (const s of st.settlements.filter(x => x.owner === p.idx && x.kind !== 'ghost')) {
      if (st.over) return;
      const t = settlementTypes(s);
      if (st.rules.eduCharterReq && !s.chartered && s.kind === 'village' && t.size >= st.rules.charterTypes && t.has('Governance')) {
        if (s.readyAt == null) s.readyAt = st.round;
        if (charterEligible(st, s)) { petitionCharter(st, p, s, CC.AI.townName(st)); if (s.chartered) pstat(p, 'qCharterReeval'); }
        else { pstat(p, 'qWaitCharter'); pstat(p, 'qWaitCharter_' + constructionStage(p)); }
      }
      if (s.chartered && !s.cityAwarded && st.rules.eduCityReq) {
        const q = s.qualLord != null ? st.lords.find(x => x.id === s.qualLord) : null;
        if (!q || !q.alive) { const here = livingLords(st, p).filter(l => l.L === s.L && overlaps(l.x, l.y, s.x, s.y)).sort((a, b) => mastery(b) - mastery(a) || a.id - b.id)[0];
          if (here) { s.qualLord = here.id; pstat(p, 'qualReplaced'); log(st, `  ${lordName(st, here)} assumes City qualification for ${s.name}.`, 'build', p.idx); }
          else if (t.size >= 8) pstat(p, 'qWaitCityNoLord'); }
        if (t.size >= 8) { if (s.cityReadyAt == null) s.cityReadyAt = st.round; checkCity(st, p, s); if (!s.cityAwarded) { pstat(p, 'qWaitCity'); pstat(p, 'qWaitCity_' + constructionStage(p)); } }
      }
    }
  }
  function petitionCharter(st, p, s, name) {
    if (!charterEligible(st, s) || s.owner !== p.idx) return false;
    s.chartered = true; s.kind = 'town'; s.name = name;
    const l = st.lords.find(x => x.id === s.sponsor); if (l) l.sponsorOf = null;
    if (st.rules.eduCityReq) s.qualLord = s.sponsor;   // Playtest 017 convention: the Village sponsor keeps City-qualification identity (no residency)
    if (st.rules.eduCharterReq || st.rules.eduCityReq) s.charterSponsorLv = mastery(l);
    s.sponsor = null;
    pstat(p, 'charters'); stat(st, 'charters');
    if (p.firstCharter == null) { p.firstCharter = st.round; p.treasAtCharter = RES.reduce((t, r) => t + p.treasury[r], 0); }
    s.charteredAt = st.round;
    log(st, `📜 ${p.name} is granted a Municipal Charter: the Town of ${name}. Lord capacity now ${capacity(st, p)}.`, 'build', p.idx);
    checkCity(st, p, s);
    return true;
  }
  // Playtest 019: competitive rank (1 = leader; ties share the better rank) and output-only score events
  const vpRank = (st, p) => 1 + st.players.filter(q => q.vp > p.vp).length;
  function scoreEvent(st, p, type, delta, extra) {
    if (!st.rules.scoreTrace) return;
    (st.scoreLog = st.scoreLog || []).push(Object.assign({ r: st.round, t: type, o: p.idx, d: delta, vps: st.players.map(q => q.vp), mu: st.players.map(q => q.muniVP || 0), ed: st.players.map(q => q.eduVP || 0) }, extra || {}));
  }
  // victory at the existing resolution point: immediately after the award that completes the triggering event; the
  // first Cestor (in processing order) to reach the threshold wins and the game ends (existing convention)
  function checkWin(st, p) {
    if (p.vp >= st.rules.vpTarget && !st.over) { st.over = true; st.winner = p.idx; log(st, `🏆 ${p.name} reaches ${p.vp} Victory Points and wins in round ${st.round}.`, 'end', p.idx); }
  }
  function checkCity(st, p, s) {
    if (!s.chartered || s.cityAwarded || settlementTypes(s).size < 8) return;
    if (st.rules.eduCityReq && !cityQualified(st, s)) return;   // Playtest 017 (experimental): awaiting an Exemplar
    if (st.rules.cityMilestone && p.exMilestone == null) { if (s.cityReadyAt == null) s.cityReadyAt = st.round; return; }   // Playtest 018: awaiting the milestone
    if (st.rules.eduCityReq) { s.cityQual = s.qualLord; const q = st.lords.find(x => x.id === s.qualLord); if (q) q.qualCities = (q.qualCities || 0) + 1; }
    s.kind = 'city'; s.cityAwarded = true; p.vp++; pstat(p, 'cities'); stat(st, 'cities');
    if (st.rules.eduVP) p.muniVP = (p.muniVP || 0) + 1;   // Playtest 019: municipal VP kept separately
    scoreEvent(st, p, 'city', 1);
    if (p.firstCity == null) { p.firstCity = st.round; p.treasAtCity = RES.reduce((t, r) => t + p.treasury[r], 0); }
    s.cityAt = st.round; (p.cityRounds = p.cityRounds || []).push(st.round);
    let card = '';
    if (st.archDeck.length) { const id = st.archDeck.shift(); p.templates.push(id); card = ` and draws ${archById(id).name}`; } else card = ' (Archetype pile empty — no card)';
    log(st, `🏙 ${s.name} becomes a CITY! ${p.name} earns a Victory Point (${p.vp})${card}.`, 'city', p.idx);
    checkWin(st, p);
  }

  function bridgeCostFor(st, p, nearLords) {
    const c = Object.assign({}, sitLast(st, 'bridgeCost', p) || st.rules.bridgeCost); const used = [];
    for (const l of nearLords) {
      if (canUse(l, 10, 'Laboratory')) { const v = Math.min(c.Materials, abilityVal(l, 'Laboratory')); c.Materials -= v; used.push([l, 'Laboratory', `saves ${v} Materials`]); break; }
    }
    for (const l of nearLords) {
      if (canUse(l, 3, 'Laboratory')) { const v = Math.min(c.Technology, abilityVal(l, 'Laboratory')); c.Technology -= v; used.push([l, 'Laboratory', `saves ${v} Technology`]); break; }
    }
    return { cost: c, used };
  }
  function bridgeBlocked(st, p) { return sitAny(st, 'noConstruction') || sitAny(st, 'noBridge', p); }
  function buildBridge(st, p, lord, x, y) {
    const L = lord.L;
    if (!canAct(st, lord, 'build')) return false;   // Generation II: resting / enrolled Lords take no voluntary construction action
    if (bridgeBlocked(st, p)) return false;
    if (!(adjacentFp(lord, { L, x, y }) || overlaps(lord.x, lord.y, x, y))) return false;
    let water = 0;
    for (const [cx, cy] of footprintCells(x, y)) {
      const i = cellIdx(cx, cy), t = st.board.terrain[L][i];
      if (st.board.block[L][i] || t === T_MOUNTAIN || st.board.bridge[L][i]) return false;
      if (t === T_RIVER || t === T_LAKE) water++;
    }
    if (!water) return false;
    const near = st.lords.filter(o => o.alive && o.owner === p.idx && (o.id === lord.id || adjacentFp(o, { L, x, y }) || overlaps(o.x, o.y, x, y)));
    const { cost, used } = bridgeCostFor(st, p, near);
    if (!canPay(p, cost)) return false;
    pay(p, cost);
    for (const [l, inst, note] of used) markUse(st, l, inst, note);
    for (const [cx, cy] of footprintCells(x, y)) st.board.bridge[L][cellIdx(cx, cy)] = 1;
    st.passCache = {};
    st.board.bridges = st.board.bridges || []; st.board.bridges.push({ L, x, y, owner: p.idx });
    pstat(p, 'bridges'); stat(st, 'bridges');
    log(st, `🌉 ${p.name} builds a bridge (${fmtRes(cost)}).`, 'build', p.idx);
    for (const s of sitHooks(st, 'onBridge')) s.card.fx.onBridge(st, s, p);
    return true;
  }

  // Phase 4
  function movement(st) {
    for (const p of order(st)) {
      const roll = d6(st, 'move');
      log(st, `${p.name} rolls ${roll} for movement.`, 'move', p.idx);
      CC.AI.movement(st, p, roll);
    }
    for (const l of st.lords) { l.moveDebuff = 0; l.extraMove = 0; }
  }

  function baseMovement(st, l, roll) {
    if (!canAct(st, l, 'move')) return { mp: 0, notes: ['resting (newly materialized)'] };
    const p = st.players[l.owner]; let mp = roll; const notes = [];
    const friends = friendsAdjacent(st, l);
    const pulled = sitAny(st, 'noStadiumMove', l);
    if (pulled && (canUse(l, 5, 'Stadium') || canUse(l, 23, 'Stadium'))) notes.push('Stadium movement bonuses lost');
    if (pulled) { /* Pulled Muscles: no positive Stadium-related movement modifiers */ }
    else if (canUse(l, 5, 'Stadium') && !friends.length) { const v = abilityVal(l, 'Stadium'); mp += v; markUse(st, l, 'Stadium'); notes.push(`Independent Will +${v}`); }
    if (!pulled && canUse(l, 23, 'Stadium') && onOwnSettlement(st, l)) { const v = abilityVal(l, 'Stadium'); mp += v; markUse(st, l, 'Stadium'); notes.push(`Strength in the Present +${v}`); }
    if (guardianReady(st, p, l)) {
      const g = p.guardian;
      const nearBridge = (st.board.bridges || []).some(b => b.L === l.L && (adjacentFp(l, b) || overlaps(l.x, l.y, b.x, b.y)));
      if (g === 10 && nearBridge) { mp += 2; useGuardian(st, p, '+2 movement'); }
      else if (g === 12) { mp += 2; useGuardian(st, p, '+2 movement'); }
      else if (g === 16 && inNative(l)) { mp += 1; useGuardian(st, p, '+1 movement'); }
      else if (g === 20 && !inNative(l)) { mp += 1; useGuardian(st, p, '+1 movement'); }
    }
    if (l.extraMove) { mp += l.extraMove; notes.push(`+${l.extraMove}`); }
    let sitNeg = 0;
    for (const s of sitHooks(st, 'move')) {
      const v = s.card.fx.move(st, s, l) || 0;
      if (v > 0) { mp += v; notes.push(`${sitName(s)} +${v}`); }
      else if (v < 0) { sitNeg += v; notes.push(`${sitName(s)} ${v}`); }
    }
    if (sitNeg < 0 && guardianReady(st, p, l) && p.guardian === 23) { const c = Math.min(2, -sitNeg); sitNeg += c; useGuardian(st, p, `cancels ${c} negative movement`); }
    mp = Math.max(0, mp + sitNeg - l.moveDebuff);
    let mul = 1;
    for (const s of sitHooks(st, 'moveMul')) { const m = s.card.fx.moveMul(st, s, l) || 1; if (m !== 1) { mul *= m; notes.push(`${sitName(s)} ×${m}`); } }
    mp *= mul;
    return { mp, notes };
  }

  function desertStep(st) { const v = sitLast(st, 'desert'); return v == null ? 2 : v; }
  // planning weight of a transfer through the Citadel tower (execution: see moveAlong); Situation #91 makes it free
  function verticalStep(st, p) { return sitAny(st, 'freeVertical', p) ? 0 : TRANSFER_PLAN_MP; }

  // Dijkstra over 2x2 anchors on three levels. Returns dist and prev arrays.
  function paths(st, l, virt) {
    const pass = passFor(st, l.arch, virt);
    const total = 3 * NA * NA;
    const dist = new Int32Array(total).fill(1e9); const prev = new Int32Array(total).fill(-1);
    const start = nodeId(l.L, l.x, l.y); dist[start] = 0;
    const buckets = [[start]]; let cur = 0;
    const desert = st.board.desert; const dCost = desertStep(st); const vCost = verticalStep(st, st.players[l.owner]);
    while (cur < buckets.length) {
      const bucket = buckets[cur];
      if (!bucket || !bucket.length) { cur++; continue; }
      const id = bucket.pop(); if (dist[id] !== cur) continue;
      const L = nodeL(id), x = nodeX(id), y = nodeY(id);
      const tryN = (l2, nx, ny, base) => {
        if (l2 < 0 || l2 > 2 || nx < 0 || ny < 0 || nx >= NA || ny >= NA) return;
        const a = anchorIdx(nx, ny), pv = pass[l2][a]; if (!pv) return;
        const c = (base != null ? base : desert[l2][a] === 2 ? dCost : 1) + (pv === 2 ? 8 : 0);
        const n = nodeId(l2, nx, ny), nd = cur + c;
        if (nd < dist[n]) { dist[n] = nd; prev[n] = id; (buckets[nd] = buckets[nd] || []).push(n); }
      };
      tryN(L, x + 1, y); tryN(L, x - 1, y); tryN(L, x, y + 1); tryN(L, x, y - 1);
      for (const [l2, nx, ny] of verticalLinks(L, x, y)) tryN(l2, nx, ny, vCost);
    }
    return { dist, prev, pass };
  }
  function pathTo(pr, target) { const out = []; let n = target; while (n !== -1) { out.push(n); n = pr.prev[n]; } return out.reverse(); }

  // Move along a path with movement points; never ends overlapping another Lord.
  function moveAlong(st, l, path, mp) {
    if (!canAct(st, l, 'move')) return { moved: false, spent: 0, end: nodeId(l.L, l.x, l.y) };
    const pass = passFor(st, l.arch, false); const desert = st.board.desert; const dCost = desertStep(st); const vCost = verticalStep(st, st.players[l.owner]);
    let spent = 0, i = 0, transfer = false; const trail = [nodeId(l.L, l.x, l.y)];
    while (i + 1 < path.length) {
      const n = path[i + 1]; const L = nodeL(n), x = nodeX(n), y = nodeY(n);
      if (!pass[L][anchorIdx(x, y)]) break; // needs a bridge not yet built
      if (L !== nodeL(path[i])) {
        // Interlevel transfer through the Citadel tower (geography correction, provisional interpretation): only between an
        // upper/lower transportation area and the Miasak marketplace; it takes the Lord's whole Movement, so it must be the
        // first step of this Movement and ends it. Situation #91 (free vertical movement) makes it an ordinary free step.
        if (!verticalLinks(nodeL(path[i]), nodeX(path[i]), nodeY(path[i])).some(([a, b, c]) => a === L && b === x && c === y)) break;
        if (vCost === 0) { i++; trail.push(n); continue; }
        if (i > 0 || mp < 1) break;
        spent = mp; i++; trail.push(n); transfer = true; break;
      }
      const c = desert[L][anchorIdx(x, y)] === 2 ? dCost : 1;
      if (spent + c > mp) break;
      spent += c; i++; trail.push(n);
    }
    // back off from occupied end points
    while (trail.length > 1) { const n = trail[trail.length - 1]; if (!lordAt(st, nodeL(n), nodeX(n), nodeY(n), l.id)) break; trail.pop(); }
    const end = trail[trail.length - 1];
    const moved = trail.length > 1;
    if (moved) {
      const fromSlot = slotOf(st, l);
      if (l.study) abandonStudy(st, l, 'left its enrollment slot');
      l.L = nodeL(end); l.x = nodeX(end); l.y = nodeY(end);
      l.marketSince = inMarketplace(l) ? st.round : null;
      if (nodeL(trail[0]) !== l.L) { pstat(st.players[l.owner], 'transfers'); stat(st, 'transfers'); }
      if (l.marketSince != null) { const op = st.players[l.owner]; pstat(op, 'citVisits'); if (op.firstCharter == null) pstat(op, 'citVisitsPre'); }
      pstat(st.players[l.owner], 'steps', trail.length - 1);
    }
    return { moved, spent, end };
  }

  // Phase 5
  function negotiation(st) {
    CC.AI.negotiate(st);
    // engine enforcement: resting and enrolled Lords cannot negotiate; an agreement involving one is void
    for (const l of st.lords) if (l.agreement && (!canAct(st, l, 'negotiate') || (() => { const q = st.lords.find(x => x.id === l.agreement.partner); return !q || !canAct(st, q, 'negotiate'); })())) {
      l.agreement = null; stat(st, 'agreementsVoided');
    }
  }

  // Phase 6
  function declaration(st) {
    for (const p of order(st)) CC.AI.declare(st, p);
    // engine enforcement: a resting or enrolled Lord submits no voluntary declaration and is treated as passing
    for (const l of st.lords) if (l.alive && !canAct(st, l, 'declare')) {
      if (l.decl && l.decl.type !== 'pass') { stat(st, 'declarationsVoided'); pstat(st.players[l.owner], l.resting ? 'restDeclVoided' : 'eduDeclVoided'); }
      l.decl = { type: 'pass', auto: l.resting ? 'resting' : 'enrolled' };
    }
    const counts = {};
    for (const l of st.lords) if (l.alive && l.decl) counts[l.decl.type] = (counts[l.decl.type] || 0) + 1;
    log(st, `Declarations committed face down (${Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}).`, 'decl');
  }
  function afterDeclaration(st) {
    for (const s of st.activeSits) s.remaining--;
    const expired = st.activeSits.filter(s => s.remaining <= 0);
    st.activeSits = st.activeSits.filter(s => s.remaining > 0);
    for (const s of expired) st.sitDiscard.push(s.card);
    for (const p of st.players) pstat(p, 'lordRounds', livingLords(st, p).length);
    st.stone = (st.stone + 1) % st.players.length;
    log(st, `Circumstance Stone passes to ${st.players[st.stone].name}.`, 'phase');
    if (st.round >= st.rules.maxRounds && !st.over) { st.over = true; st.capped = true; log(st, `Round cap (${st.rules.maxRounds}) reached without a winner.`, 'end'); }
  }

  // ---------------------------------------------------------------- summary for batch stats
  function summary(st) {
    return {
      seed: st.seed, rounds: st.round, winner: st.winner, capped: !!st.capped,
      players: st.players.map(p => ({
        name: p.name, personality: p.personality, startArch: p.startArch, startClass: archById(p.startArch).cls, startInst: p.startInst,
        vp: p.vp, firstCharter: p.firstCharter, firstCity: p.firstCity,
        towns: st.settlements.filter(s => s.owner === p.idx && s.chartered).length,
        lords: livingLords(st, p).length, stats: Object.assign({}, p.stats), seat: p.idx, first: p.idx === st.firstCestor,
        pos: (p.idx - st.firstCestor + st.players.length) % st.players.length,
        startClass2: archById(p.startArch).cls, charterReady: p.charterReady == null ? null : p.charterReady,
        treasury: Object.assign({}, p.treasury), guardian: p.guardian, ancestral: p.ancestral.slice(),
        citDist0: p.citDist0, firstExchange: p.firstExchange == null ? null : p.firstExchange, firstRemote: p.firstRemote == null ? null : p.firstRemote,
        native: archById(p.startArch).custodians[2],
        fourthType: p.fourthType == null ? null : p.fourthType, firstL2: p.firstL2 == null ? null : p.firstL2, firstL3: p.firstL3 == null ? null : p.firstL3,
        ...(st.rules.eduVP ? { muniVP: p.muniVP || 0, eduVP: p.eduVP || 0, eduVPEarned: p.eduVPEarned || 0, eduVPLost: p.eduVPLost || 0 } : {}),
        ...(st.rules.cityMilestone ? { exMilestone: p.exMilestone == null ? null : p.exMilestone, exMilestoneLord: p.exMilestoneLord == null ? null : p.exMilestoneLord } : {}),
        cityRounds: (p.cityRounds || []).slice(), devLog: (p.devLog || []).slice(), ...(p.upLog ? { upLog: p.upLog.slice() } : {}), ...(st.rules.eduTrace ? { eduObj: p.eduObj || null, ...(st.rules.aiMuniService ? { svcObj: p.svcObj || null } : {}), ...(st.rules.capTrace ? { ctDev: p.ctDev || [], ctSites: p.ctSites || [] } : {}), eduSnap: p.eduSnap || null } : {}), tradePartners: p.tradePartners ? [...p.tradePartners] : [],
        instsHeld: (() => { const h = new Set(); for (const l of livingLords(st, p)) for (const [i, v] of Object.entries(l.stamps)) if (v) h.add(i); return h.size; })(), treasAtCharter: p.treasAtCharter == null ? null : p.treasAtCharter, treasAtCity: p.treasAtCity == null ? null : p.treasAtCity,
        starterFate: (() => { const v = st.settlements.find(x => x.starter && (x.owner === p.idx || x.formerOwner === p.idx)); return !v ? 'removed' : v.kind === 'ghost' ? 'ghost' : v.chartered ? 'chartered' : 'village'; })(),
      })),
      simVersion: SIM_VERSION, rules: st.rules, setupSignature: st.setupSignature,
      foundByRound: Object.assign({}, st.foundByRound || {}),
      settlementsLog: [...st.settlements, ...(st.removedSettlements || [])].map(s => ({ owner: s.owner != null ? s.owner : s.formerOwner, starter: !!s.starter, founded: s.founded,
        charteredAt: s.charteredAt == null ? null : s.charteredAt, cityAt: s.cityAt == null ? null : s.cityAt, kind: s.kind, n: s.foundations.length, removedAt: s.removedAt == null ? null : s.removedAt,
        ...(st.rules.cityMilestone ? { cityReadyAt: s.cityReadyAt == null ? null : s.cityReadyAt } : {}),
        ...(st.rules.eduCharterReq || st.rules.eduCityReq ? { readyAt: s.readyAt == null ? null : s.readyAt, cityReadyAt: s.cityReadyAt == null ? null : s.cityReadyAt, qualLord: s.qualLord == null ? null : s.qualLord,
          cityQual: s.cityQual == null ? null : s.cityQual, charterSponsorLv: s.charterSponsorLv == null ? null : s.charterSponsorLv } : {}) })),
      held: (() => { const h = new Set(); for (const l of st.lords) { const a = archById(l.arch); for (const [inst, lv] of Object.entries(l.stamps)) if (lv && a.wedges[inst]) h.add(a.name + ' — ' + a.wedges[inst].ability); }
        for (const p of st.players) for (const g of [p.guardian, ...p.ancestral]) if (g != null) h.add('Guardian · ' + archById(g).guardianName); return [...h]; })(),
      ...(st.rules.eduTrace ? { lordsLog: st.lords.map(l => ({ owner: l.owner, arch: l.arch, cls: archById(l.arch).cls, born: l.born, alive: l.alive, stamps: Object.assign({}, l.stamps), eduAcq: Object.assign({}, l.eduAcq || {}), ...(st.rules.eduCityReq || st.rules.inactTrace ? { id: l.id, qualCities: l.qualCities || 0, died: l.diedAt == null ? null : l.diedAt } : {}), ...(st.rules.lordTrace ? { grantInst: l.grantInst || null, died: l.diedAt == null ? null : l.diedAt, tFound: l.tFound == null ? null : l.tFound, nFound: l.nFound || 0, tSponsor: l.tSponsor == null ? null : l.tSponsor,
        tAbility: l.tAbility == null ? null : l.tAbility, nAbility: l.nAbility || 0, vprod: l.vprod || 0, eduRounds: l.eduRounds || 0, activeRounds: l.activeRounds || 0, accRounds: l.accRounds || 0, prodRounds: l.prodRounds || 0 } : {}), ...(st.rules.charterConjure ? { conjStart: l.conjStart == null ? null : l.conjStart, conjSupp: !!l.conjSupp, died: l.diedAt == null ? null : l.diedAt } : {}), ...(st.rules.openTrace ? { conjStart: l.conjStart == null ? null : l.conjStart, died: l.diedAt == null ? null : l.diedAt } : {}), ...(st.rules.eduVP || st.rules.scoreTrace ? { eduVP: l.eduVP || 0, eduVPMax: l.eduVPMax || 0, killedBy: l.killedBy == null ? null : l.killedBy, deathEx: l.deathEx == null ? null : l.deathEx } : {}) })) } : {}),
      ...(st.rules.scoreTrace ? { scoreLog: (st.scoreLog || []).slice() } : {}),
      stats: Object.assign({}, st.stats), abilityUse: Object.assign({}, st.abilityUse), unaffordable: Object.assign({}, st.unaffordable || {}), sitStats: JSON.parse(JSON.stringify(st.sitStats || {})),
    };
  }

  Object.assign(CC, { payUpkeep, mastery, charterQualified, cityQualified, eduAdvance, msAdvance, checkWin, vpRank, supplementalConjure, grantInst, grantStamp,
    fmtList, ringRoom, forfeit, dormantVillages, removeSettlement, destroyFoundations, matchedTradeLords, touchesWater, onDesert, greatFlood,
    ordinarilyProduces, rawProduction, lordProd, SIM_VERSION, remoteEligible, remoteExchange, marketDistance, citadelRate, marketAllowed, situationOffer, bridgeBlocked, sitHooks, sitAny, sitLast, sitName, payAbility, canPayAbility,
    N, NA, LEVELS, RES, INSTS, INST_BY_NAME, INST_OF_RES, RES_COLOR, PHASES, PHASE_LABEL, PLAYER_COLORS, DEFAULT_RULES,
    T_PLAIN, T_DESERT, T_MOUNTAIN, T_RIVER, T_LAKE, CITADEL, MARKET, NEUTRAL, QUAD, CITADEL_Q, CITADEL_STRUCT, TRANSPORT, TRANSPORT_POS, TRANSFER_PLAN_MP,
    archById, makeRng, shuffle, macroOf, coordCode, lawZero, footprintCells, overlaps, adjacentFp, ringCells, anchorIdx, cellIdx, nodeId, nodeL, nodeX, nodeY,
    newGame, stepPhase, stepRound, runToEnd, summary, log, stat, pstat,
    passFor, paths, pathTo, moveAlong, baseMovement, lordAt, settlementAtCore, foundationAt, settlementTypes, capacity, livingLords,
    canClaimSite, ringQuality, foundationCellOk, buildZones, protectedZone, placementViolations, occupancyViolations, coreSpacingOk, sameQuadrant, verticalLinks, inMarketplace, inTransport, isMarketCell, lawZero, foundSettlement, placeFoundation, resolveClaim, municipalForbidden, ZONE, CITADEL_MACRO, enroll, startConjure, citadelEligible, citadelExchange, canInstall, installFoundation, foundationAllowance, installBlockReason, constructionStage, paidThisDev,
    charterEligible, petitionCharter, buildBridge, bridgeCostFor, ordinaryMod, abilityVal, abilityLevel, canUse, markUse, friendsAdjacent,
    lordName, lordMacro, slotOf, order, isResting, isEnrolled, canAct, abilityEligible, abandonStudy, guardianReady, advanceConjuration, advanceEducation, produce, resolution, development, movement, negotiation, declaration, checkCity, fmtRes, declText, emptyTreasury, sitFlag, sitMod, inNative, onOwnSettlement, killLord, applyDamage,
  });
})();
