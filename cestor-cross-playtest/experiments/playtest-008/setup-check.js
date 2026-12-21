#!/usr/bin/env node
/* Playtest 008: full starting-state identity across conditions A–D for seeds 5000–5399. For each seed and condition the game is
   set up (CC.newGame) and its complete initial state is hashed: terrain, blocks, Gnome cells, every settlement and foundation,
   every Lord (Archetype, position, Stamps), every treasury, seating and personalities, First Cestor, the complete Situation deck
   order and the complete Archetype deck order. */
const path = require('path');
for (const f of ['data.js', 'engine.js', 'situations-data.js', 'situations.js', 'ai.js', 'batch.js']) require(path.join(__dirname, '..', '..', 'js', f));
const crypto = require('crypto');
const base = { vpTarget: 10, maxRounds: 400, situationMode: 'deck', initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, foundationCost: 1, citadelRate: 3 };
const hash = st => crypto.createHash('sha1').update(JSON.stringify([
  st.board.terrain.map(a => Array.from(a)), st.board.block.map(a => Array.from(a)), st.board.gnome.map(a => Array.from(a)),
  st.settlements.map(s => [s.owner, s.L, s.x, s.y, s.kind, s.foundations]), st.lords.map(l => [l.owner, l.arch, l.L, l.x, l.y, l.stamps, l.born]),
  st.players.map(p => [p.name, p.personality, p.treasury, p.startArch, p.startInst, p.templates, p.guardian]), st.firstCestor,
  st.sitDeck.map(c => c.n), st.archDeck])).digest('hex');
let same = 0;
for (let g = 0; g < 400; g++) {
  const hs = [0, 12, 8, 4].map(lim => {
    const cfg = CC.makeConfig({ players: 4, seed: 5000 + g, rules: Object.assign({}, base, { foundationLimit: lim }), personalities: ['Builder', 'Balanced', 'Warlord', 'Merchant'], starterPolicy: 'random' });
    const r = CC.makeRng(5000 + g * 7 + 3); const list = cfg.players.map(p => p.personality); CC.shuffle(list, r); cfg.players.forEach((p, i) => p.personality = list[i]);
    return hash(CC.newGame(cfg));
  });
  if (hs.every(h => h === hs[0])) same++;
}
console.log(`Complete starting state identical across A, B, C and D: ${same} of 400 seeds.`);
