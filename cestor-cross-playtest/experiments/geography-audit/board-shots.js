#!/usr/bin/env node
/* Geography report screenshots, corrected engine (js/). Board states are produced in Node and injected into the page
   (terrain, bridges and Gnome territory included), then drawn by the corrected renderer (js/ui.js) with its legend.
   - the three empty levels (no pieces) of one board;
   - representative populated boards: final states of engineering games under the PT019 B settings and one mid-game state.
   Also verifies (pixel colour) that every protected cell is drawn in its zone colour and every free plain cell in the
   territory colour, and that foundations appear at their cells. Engineering illustrations, not formal simulations.
   Usage: STATE_DIR=<scratch dir> node board-shots.js */
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const ARCH = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments', 'playtest-019', 'raw-B.json')));
const STATE_DIR = process.env.STATE_DIR || require('os').tmpdir();
function dump(seed, stopRound, empty, out) {
  const code = `for(const f of ['data.js','engine.js','situations-data.js','situations.js','ai.js','batch.js'])require(${JSON.stringify(path.join(ROOT, 'js'))}+'/'+f);
  const rules=Object.assign({}, ${JSON.stringify(ARCH.config.rules)});
  const cfg=CC.makeConfig({players:4,seed:${seed},rules,personalities:['Builder','Balanced','Warlord','Merchant'],starterPolicy:'random'});
  const st=CC.newGame(cfg);
  if(${empty}){st.settlements=[];st.lords=[];} else if(${stopRound}) { while(!st.over && st.round < ${stopRound}) CC.stepPhase(st); } else CC.runToEnd(st);
  require('fs').writeFileSync(${JSON.stringify(out)},JSON.stringify({cfg,round:st.round,over:st.over,winner:st.winner,settlements:st.settlements,lords:st.lords,
    players:st.players.map(p=>({vp:p.vp,muniVP:p.muniVP,eduVP:p.eduVP,treasury:p.treasury,personality:p.personality,cityRounds:p.cityRounds})),
    terrain:st.board.terrain.map(a=>Array.from(a)),bridge:st.board.bridge.map(a=>Array.from(a)),gnome:st.board.gnome.map(a=>Array.from(a)),
    violations:CC.placementViolations(st).length+CC.occupancyViolations(st).length},(k,v)=>v instanceof Set?[...v]:v));`;
  execFileSync(process.execPath, ['-e', code], { stdio: 'inherit' });
}
const JOBS = [
  { tag: 'empty-9001', seed: 9001, empty: true },
  { tag: 'final-9001', seed: 9001 },
  { tag: 'final-9004', seed: 9004 },
  { tag: 'round12-9002', seed: 9002, stop: 12 },
];
for (const j of JOBS) { j.file = path.join(STATE_DIR, `geo-state-${j.tag}.json`); dump(j.seed, j.stop || 0, !!j.empty, j.file); }
(async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1750, height: 1100 }, deviceScaleFactor: 2 });
  pg.on('pageerror', e => console.log('ERR', e.message));
  const report = [];
  for (const j of JOBS) {
    await pg.goto('file://' + path.join(ROOT, 'index.html'));
    const S = JSON.parse(fs.readFileSync(j.file));
    const info = await pg.evaluate((S) => {
      const orig = CC.newGame;
      CC.newGame = () => { const st = orig(S.cfg);
        st.settlements = S.settlements; st.lords = S.lords; st.round = S.round; st.over = S.over; st.winner = S.winner;
        S.players.forEach((q, i) => Object.assign(st.players[i], q));
        for (let L = 0; L < 3; L++) { st.board.terrain[L].set(S.terrain[L]); st.board.bridge[L].set(S.bridge[L]); st.board.gnome[L].set(S.gnome[L]); }
        st.board.zone = null; st.passCache = {}; window.__st = st; return st; };
      document.querySelector('#g-new').click(); CC.newGame = orig;
      const st = window.__st, canv = [...document.querySelectorAll('#boards canvas')], CS = 16, M = 14;
      const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), near = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))) <= 40;
      const GEO = { institution: '#1e5a34', enrollment: '#86cf96', sharedEnrollment: '#86cf96', citadelStructure: '#8a6a1f', marketplace: '#e3cb84', transport: '#e3cb84', land: '#1d2a55' };
      const occupied = (L, x, y) => st.settlements.some(s => s.L === L && (x >= s.x - 0 && x <= s.x + 1 && y >= s.y && y <= s.y + 1 || s.foundations.some(f => f.x === x && f.y === y)))
        || st.lords.some(l => l.alive && l.L === L && x >= l.x - 1 && x <= l.x + 2 && y >= l.y - 1 && y <= l.y + 2);
      let zoneChecked = 0, zoneBad = 0, landChecked = 0, landBad = 0, fChecked = 0, fBad = 0;
      for (let L = 0; L < 3; L++) { const g = canv[L].getContext('2d');
        for (let y = 0; y < CC.N; y++) for (let x = 0; x < CC.N; x++) { if (occupied(L, x, y)) continue;
          // four sample points near the cell corners (labels are centred), the cell passes if any shows its colour
          const pts = [[3, 3], [13, 3], [3, 13], [13, 13]].map(([dx, dy]) => g.getImageData(M + x * CS + dx, M + y * CS + dy, 1, 1).data), z = CC.protectedZone(st, L, x, y), t = st.board.terrain[L][y * CC.N + x];
          const ok = col => pts.some(px => near(hex(col), px));
          if (z) { zoneChecked++; if (!ok(GEO[z])) zoneBad++; } else if (t === CC.T_PLAIN && !st.board.bridge[L][y * CC.N + x]) { landChecked++; if (!ok(GEO.land)) landBad++; } }
        for (const s of st.settlements.filter(s => s.L === L)) for (const f of s.foundations) {
          if (st.lords.some(l => l.alive && l.L === f.L && Math.abs(l.x + 1 - (f.x + 0.5)) < 1.6 && Math.abs(l.y + 1 - (f.y + 0.5)) < 1.6)) continue;
          const px = g.getImageData(M + Math.floor((f.x + 0.5) * CS), M + Math.floor((f.y + 0.5) * CS), 1, 1).data; fChecked++; if (!near(hex(CC.RES_COLOR[f.res]), px)) fBad++; } }
      return { round: st.round, winner: st.winner, vp: st.players.map(p => p.vp), settlements: st.settlements.length, cities: st.settlements.filter(s => s.kind === 'city').length,
        lords: st.lords.filter(l => l.alive).length, violations: CC.placementViolations(st).length + CC.occupancyViolations(st).length, zoneChecked, zoneBad, landChecked, landBad, fChecked, fBad };
    }, S);
    info.nodeViolations = S.violations; report.push(Object.assign({ tag: j.tag, seed: j.seed }, info)); console.log(j.tag, JSON.stringify(info));
    await pg.waitForTimeout(300);
    const bb = await (await pg.$('#boards')).boundingBox(), lb = await (await pg.$('#legend')).boundingBox();
    await pg.screenshot({ path: path.join(OUT, `${j.tag}-all-levels.png`), clip: { x: bb.x - 4, y: bb.y - 4, width: bb.width + 8, height: lb.y + lb.height - bb.y + 10 } });
    if (j.empty || j.tag === 'final-9001') {
      const cs = await pg.$$('#boards canvas'), legend = await (await pg.$('#legend')).boundingBox();
      for (let L = 0; L < 3; L++) { const box = await cs[L].boundingBox();
        await pg.screenshot({ path: path.join(OUT, `${j.tag}-${['egi', 'miasak', 'solu'][L]}.png`), clip: { x: box.x - 6, y: box.y - 30, width: box.width + 12, height: box.height + 36 } }); }
      await pg.screenshot({ path: path.join(OUT, `legend.png`), clip: { x: legend.x - 4, y: legend.y - 4, width: legend.width + 8, height: legend.height + 8 } });
    }
  }
  fs.writeFileSync(path.join(OUT, 'shots.json'), JSON.stringify(report, null, 1));
  await b.close();
})();
