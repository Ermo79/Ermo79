/* Cestor Cross — batch simulation & statistics (shared by the browser app and the CLI). */
(function () {
  const CC = globalThis.CC = globalThis.CC || {};
  const COLORS = ['blue', 'green', 'red', 'yellow'];

  CC.makeConfig = function (opts) {
    const n = opts.players || 4;
    const pers = opts.personalities || ['Balanced', 'Builder', 'Warlord', 'Merchant'];
    return {
      seed: opts.seed, log: !!opts.log, starterPolicy: opts.starterPolicy || 'smart',
      players: Array.from({ length: n }, (_, i) => ({ color: COLORS[i], name: COLORS[i][0].toUpperCase() + COLORS[i].slice(1), personality: pers[i % pers.length] })),
      rules: Object.assign({}, opts.rules || {}),
    };
  };

  CC.runBatch = function (opts, onProgress) {
    const out = [];
    const base = opts.seed == null ? 1000 : opts.seed;
    for (let g = 0; g < opts.games; g++) {
      const cfg = CC.makeConfig(Object.assign({}, opts, { seed: base + g, log: false }));
      if (opts.shufflePersonalities) {
        const r = CC.makeRng(base + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]);
      }
      let st;
      try { st = CC.newGame(cfg); CC.runToEnd(st); out.push(CC.summary(st)); }
      catch (e) { out.push({ error: String(e && e.stack || e), seed: base + g }); }
      if (onProgress) onProgress(g + 1, opts.games);
    }
    return out;
  };

  function avg(a) { return a.length ? a.reduce((t, x) => t + x, 0) / a.length : null; }
  function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
  function pct(n, d) { return d ? Math.round(1000 * n / d) / 10 : 0; }

  CC.analyze = function (results) {
    const ok = results.filter(r => !r.error);
    const errors = results.filter(r => r.error);
    const won = ok.filter(r => r.winner != null);
    const rows = ok.flatMap(r => r.players.map(p => Object.assign({ game: r }, p)));
    const group = (key) => {
      const g = {};
      for (const p of rows) { const k = key(p); (g[k] = g[k] || []).push(p); }
      return Object.entries(g).map(([k, ps]) => ({
        key: k, n: ps.length,
        winPct: pct(ps.filter(p => p.game.winner === p.seat).length, ps.length),
        vp: avg(ps.map(p => p.vp)),
        charterPct: pct(ps.filter(p => p.firstCharter != null).length, ps.length),
        firstCharter: median(ps.filter(p => p.firstCharter != null).map(p => p.firstCharter)),
        cityPct: pct(ps.filter(p => p.firstCity != null).length, ps.length),
        firstCity: median(ps.filter(p => p.firstCity != null).map(p => p.firstCity)),
        produced: avg(ps.map(p => (p.stats.produced || 0) / Math.max(1, p.game.rounds))),
        deaths: avg(ps.map(p => p.stats.deaths || 0)),
        kills: avg(ps.map(p => p.stats.kills || 0)),
        stuck: avg(ps.map(p => p.stats.stuck || 0)),
      })).sort((a, b) => b.winPct - a.winPct || (b.vp - a.vp));
    };
    const abil = {};
    for (const r of ok) for (const [k, v] of Object.entries(r.abilityUse || {})) abil[k] = (abil[k] || 0) + v;
    const allAbilities = [];
    for (const a of CC.ARCHETYPES) {
      if (a.cls === 'Crux') continue;
      for (const w of Object.values(a.wedges)) allAbilities.push(a.name + ' — ' + w.ability);
      allAbilities.push('Guardian · ' + a.guardianName);
    }
    const never = allAbilities.filter(k => !abil[k]);
    // Situation cards: reveals, how often nobody was eligible, and whether the favoured / penalised Cestor went on to win
    const sit = {};
    for (const r of ok) for (const [n, v] of Object.entries(r.sitStats || {})) {
      const t = sit[n] = sit[n] || { reveals: 0, noEligible: 0, high: 0, highWon: 0, low: 0, lowWon: 0 };
      t.reveals += v.reveals; t.noEligible += v.noEligible;
      for (const i of v.highs || []) { t.high++; if (r.winner === i) t.highWon++; }
      for (const i of v.lows || []) { t.low++; if (r.winner === i) t.lowWon++; }
    }
    const totals = {};
    for (const r of ok) for (const [k, v] of Object.entries(r.stats)) totals[k] = (totals[k] || 0) + v;
    return {
      games: results.length, errors, finished: won.length, capped: ok.filter(r => r.capped).length,
      roundsWon: { avg: avg(won.map(r => r.rounds)), median: median(won.map(r => r.rounds)), min: won.length ? Math.min(...won.map(r => r.rounds)) : null, max: won.length ? Math.max(...won.map(r => r.rounds)) : null },
      firstCestorWin: pct(won.filter(r => r.players[r.winner].first).length, won.length),
      bySeat: group(p => 'Seat ' + (p.seat + 1)),
      byPosition: group(p => p.pos === 0 ? '1st (First Cestor)' : ['', '2nd', '3rd', '4th'][p.pos]),
      byClass: group(p => p.startClass),
      byPersonality: group(p => p.personality),
      byArchetype: group(p => CC.archById(p.startArch).name),
      byStartInst: group(p => p.startClass + ' · ' + p.startInst),
      abilityUse: Object.entries(abil).sort((a, b) => b[1] - a[1]),
      neverUsed: never,
      perGame: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, Math.round(10 * v / Math.max(1, ok.length)) / 10])),
      snowball: { median: median(won.map(r => r.rounds - r.players[r.winner].firstCity)), avg: avg(won.map(r => r.rounds - r.players[r.winner].firstCity)) },
      firstCityRound: { median: median(ok.map(r => Math.min(...r.players.map(p => p.firstCity == null ? 1e9 : p.firstCity))).filter(x => x < 1e9)) },
      situations: sit,
      vpMaxAvg: avg(ok.map(r => Math.max(...r.players.map(p => p.vp)))),
    };
  };
})();
