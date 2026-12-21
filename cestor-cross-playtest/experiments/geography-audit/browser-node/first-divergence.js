const ROOT='/home/user/Ermo79/cestor-cross-playtest',fs=require('fs');
const ARCH=JSON.parse(fs.readFileSync(ROOT+'/experiments/playtest-019/raw-C.json'));
const INSTR = function (CC, rules, K) {
  const base = 5000, g = 147, seed = base + g;
  const cfg = CC.makeConfig({ players: 4, seed, rules, personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random' });
  const r = CC.makeRng(base + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]);
  const st = CC.newGame(cfg); const R = st.rand; let rec = null;
  st.rand = function () { const v = R(); if (rec) rec.push(v.toFixed(6) + ' ' + new Error().stack.split('\n').slice(2, 6).map(s => s.trim().replace(/\(.*\/(\w+\.js):(\d+):\d+\)/, '$1:$2').replace(/^at /, '')).join(' < ')); return v; };
  for (let k = 1; k <= K; k++) { if (k === K) rec = []; CC.stepPhase(st); }
  return rec;
};
(async () => {
  const F = require(ROOT + '/tests/lib/frozen-engine')();
  const a = INSTR(F, ARCH.config.rules, 159);
  const { chromium } = require('playwright'); const b = await chromium.launch(); const pg = await b.newPage();
  await pg.goto('file://' + ROOT + '/versions/experiment-019/index.html');
  const bb = await pg.evaluate(([src, rules]) => (new Function('return ' + src))()(CC, rules, 159), [INSTR.toString(), ARCH.config.rules]);
  await b.close();
  const norm = s => s && s.split(' ')[0] + ' ' + (s.match(/conjureChoice|townName|sort|\w+ ai\.js:\d+|\w+ engine\.js:\d+/g) || []).join(',');
  let i = 0; while (i < a.length && norm(a[i]) === norm(bb[i])) i++;
  console.log('draws node', a.length, 'browser', bb.length, 'first difference at draw', i);
  for (let j = Math.max(0, i - 3); j < i + 4; j++) console.log('N', a[j], '\nB', bb[j]);
})();
