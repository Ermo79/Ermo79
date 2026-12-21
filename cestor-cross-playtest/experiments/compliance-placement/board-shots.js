#!/usr/bin/env node
/* Board screenshots for the compliance report: one archived Playtest 019 B game replayed in Node with the original
   engine (versions/experiment-019; identical to the archive) and the same seed and settings under the corrected engine
   (js/). Each final state is drawn by the current renderer (js/ui.js, with the protected-region overlay). The game runs in
   Node because the browser engine does not reproduce archived games exactly (see REPORT). Also checks that every drawn
   foundation appears at its board cell in the renderer's canvas (pixel colour). Not formal simulations.
   Usage: STATE_DIR=<scratch dir> node board-shots.js [seed] */
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), seed = +(process.argv[2] || 5092);
const ARCH = JSON.parse(fs.readFileSync(path.join(ROOT, 'experiments', 'playtest-019', 'raw-B.json')));
function dump(dir, out) {
  const code = `for(const f of ['data.js','engine.js','situations-data.js','situations.js','ai.js','batch.js'])require(${JSON.stringify(dir)}+'/'+f);
  const rules=Object.assign({}, ${JSON.stringify(ARCH.config.rules)}), base=5000, g=${seed}-base;
  const cfg=CC.makeConfig({players:4,seed:${seed},rules,personalities:['Builder','Balanced','Warlord','Merchant'],starterPolicy:'random'});
  const r=CC.makeRng(base+g*7+3);const list=cfg.players.map(p=>p.personality);CC.shuffle(list,r);cfg.players.forEach((p,i)=>p.personality=list[i]);
  const st=CC.newGame(cfg);CC.runToEnd(st);
  require('fs').writeFileSync(${JSON.stringify(out)},JSON.stringify({cfg,round:st.round,over:st.over,winner:st.winner,settlements:st.settlements,lords:st.lords,
    players:st.players.map(p=>({vp:p.vp,muniVP:p.muniVP,eduVP:p.eduVP,treasury:p.treasury,personality:p.personality,cityRounds:p.cityRounds})),bridge:st.board.bridge.map(a=>Array.from(a))},(k,v)=>v instanceof Set?[...v]:v));`;
  execFileSync(process.execPath, ['-e', code], { stdio: 'inherit' });
}
const tmp = path.join(process.env.STATE_DIR || require('os').tmpdir(), `cc-state-${seed}`);
const legacyOut = tmp + '-legacy.json', corrOut = tmp + '-corrected.json';
dump(path.join(ROOT, 'versions', 'experiment-019', 'js'), legacyOut);
dump(path.join(ROOT, 'js'), corrOut);
(async () => {
  const { chromium } = require('playwright');
  const b = await chromium.launch(); const pg = await b.newPage({ viewport: { width: 1700, height: 1000 }, deviceScaleFactor: 2 });
  pg.on('pageerror', e => console.log('ERR', e.message));
  for (const [tag, file] of [['before', legacyOut], ['after', corrOut]]) {
    await pg.goto('file://' + path.join(ROOT, 'index.html'));
    const S = JSON.parse(fs.readFileSync(file));
    const info = await pg.evaluate((S) => {
      const orig = CC.newGame;
      CC.newGame = () => { const st = orig(Object.assign({}, S.cfg, { rules: Object.assign({}, S.cfg.rules, { legacyPlacement: 0 }) }));
        st.settlements = S.settlements; st.lords = S.lords; st.round = S.round; st.over = S.over; st.winner = S.winner;
        S.players.forEach((q, i) => Object.assign(st.players[i], q)); S.bridge.forEach((a, L) => st.board.bridge[L].set(a)); window.__st = st; return st; };
      document.querySelector('#g-new').click(); CC.newGame = orig;
      const st = window.__st, canv = [...document.querySelectorAll('#boards canvas')], CS = canv[0].width / CC.N;
      // renderer check: each foundation not covered by a Lord shows its resource colour at its own cell
      const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); let checked = 0, bad = 0;
      for (const s of st.settlements) for (const f of s.foundations) {
        if (st.lords.some(l => l.alive && l.L === f.L && Math.abs(l.x + 1 - (f.x + 0.5)) < 1.6 && Math.abs(l.y + 1 - (f.y + 0.5)) < 1.6)) continue;
        const px = canv[f.L].getContext('2d').getImageData(Math.floor((f.x + 0.5) * CS), Math.floor((f.y + 0.5) * CS), 1, 1).data, want = hex(CC.RES_COLOR[f.res]);
        checked++; if (Math.max(...want.map((v, i) => Math.abs(v - px[i]))) > 40) bad++; }
      return { round: st.round, winner: st.winner, vp: st.players.map(p => p.vp), violations: CC.placementViolations(st).length,
        cores000: st.settlements.filter(s => CC.footprintCells(s.x, s.y).some(([x, y]) => CC.protectedZone(st, s.L, x, y))).length, checked, bad };
    }, S);
    console.log(tag, JSON.stringify(info));
    await pg.waitForTimeout(300);
    await (await pg.$('#boards')).screenshot({ path: path.join(__dirname, `board-${seed}-${tag}.png`) });
    const box = await (await pg.$$('#boards canvas'))[1].boundingBox();
    await pg.screenshot({ path: path.join(__dirname, `miasak-${seed}-${tag}.png`), clip: { x: box.x - 4, y: box.y - 30, width: box.width + 8, height: box.height + 34 } });
  }
  await b.close();
})();
