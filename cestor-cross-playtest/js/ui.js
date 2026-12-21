/* Cestor Cross — browser UI for the AI playtest lab. */
(function () {
  const CC = globalThis.CC;
  const $ = s => document.querySelector(s);
  const el = (tag, attrs, html) => { const e = document.createElement(tag); if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const COLORS = ['blue', 'green', 'red', 'yellow'];
  const PERS_LIST = Object.keys(CC.AI.PERSONALITIES);
  const CS = 16; // canvas cell size

  // ------------------------------------------------------------ settings (rules)
  const RULE_FIELDS = [
    ['vpTarget', 'Victory Points to win', 'Chapter 14: ten Cities', 1, 30],
    ['maxRounds', 'Round cap (declare a stalemate)', 'Simulation safety limit, not a rule', 20, 2000],
    ['eduI', 'Initiate: Developments', 'Appendix A: 1', 1, 6],
    ['eduII', 'Practitioner: further Developments', 'Appendix A: 2', 1, 8],
    ['eduIII', 'Exemplar: further Developments', 'Appendix A: 3', 1, 10],
    ['startMat', 'Starting Materials', 'Chapter 5: 2', 0, 10],
    ['startGov', 'Starting Governance', 'Chapter 5: 1', 0, 10],
    ['starterChoices', 'Starting Archetype cards drawn', 'Chapter 5: draw 2, keep 1', 1, 4],
    ['foundationCost', 'Tokens per foundation', 'Chapter 10: 1 matching token (Rulebook). AI Playtest 006 tested 2 and 3 identical tokens of the foundation’s type; free foundations stay free.', 0, 6],
    ['charterTypes', 'Distinct types for a Charter', 'Chapter 10: 4 incl. Governance', 2, 8],
    ['citadelRate', 'Citadel exchange rate (n : 1)', 'Chapter 9: 3 : 1 (Rulebook). AI Playtest 007 tested 4, 6, 8 and 10 : 1; Situation rates (#097 1:1, #098 2:1, #102 4:1) stay absolute.', 1, 12],
    ['bridgeMat', 'Bridge: Materials', 'Chapter 7: 4', 0, 10],
    ['bridgeTech', 'Bridge: Technology', 'Chapter 7: 2', 0, 10],
    ['initiateOrdinaryMin', 'EXPERIMENTAL · Minimum Initiate ordinary production', 'AI Playtest 002 only. Rulebook: 0 (off). 1 = Edge/Face Initiate 0 → 1; Potential/Essence unchanged', 0, 1],
    ['remoteCitadel', 'EXPERIMENTAL · Early Remote Citadel Access', 'AI Playtest 003 only. Rulebook: 0 (off). 1 = from round 2 until its first Charter a Cestor may exchange at the Citadel rate without a Lord there', 0, 1],
    ['magicInitiateReduce', 'EXPERIMENTAL · Magical Initiate Production Adjustment', 'AI Playtest 004 only. Rulebook: 0 (off). 1 = Initiate Potential/Essence village production reduced by 1 (Corner 2→1, Edge/Face 1→0); Practitioner, Exemplar and municipal production unchanged', 0, 1],
    ['universalInitiate', 'EXPERIMENTAL · Universal Initiate Production', 'AI Playtest 005 only. Rulebook: 0 (off). 1 = every Initiate Lord produces exactly 1 base token of its resource at its village (ordinary and Potential/Essence); Practitioner, Exemplar and municipal production unchanged', 0, 1],
  ];
  const defaults = () => ({
    vpTarget: 10, maxRounds: 400, eduI: 1, eduII: 2, eduIII: 3, startMat: 2, startGov: 1, starterChoices: 2,
    foundationCost: 1, charterTypes: 4, citadelRate: 3, bridgeMat: 4, bridgeTech: 2, situationMode: 'deck', allowCitadelCombat: true, initiateOrdinaryMin: 0, remoteCitadel: 0, magicInitiateReduce: 0, universalInitiate: 0, v: 2,
  });
  let settings = defaults(); try { Object.assign(settings, JSON.parse(localStorage.getItem('cc-settings') || '{}')); } catch (e) {}
  // settings saved before the real deck existed defaulted to neutral slips: move them onto the 120-card deck
  if (settings.v !== 2 || !['deck', 'neutral'].includes(settings.situationMode)) { settings.situationMode = 'deck'; settings.v = 2; }
  function rulesFromSettings() {
    const s = settings;
    return {
      vpTarget: +s.vpTarget, maxRounds: +s.maxRounds, eduIntervals: [+s.eduI, +s.eduII, +s.eduIII],
      starterTreasury: { Materials: +s.startMat, Governance: +s.startGov }, starterChoices: +s.starterChoices,
      foundationCost: +s.foundationCost, charterTypes: +s.charterTypes, citadelRate: +s.citadelRate,
      bridgeCost: { Materials: +s.bridgeMat, Technology: +s.bridgeTech }, situationMode: s.situationMode, allowCitadelCombat: !!s.allowCitadelCombat, initiateOrdinaryMin: +s.initiateOrdinaryMin || 0, remoteCitadel: +s.remoteCitadel || 0, magicInitiateReduce: +s.magicInitiateReduce || 0, universalInitiate: +s.universalInitiate || 0,
    };
  }
  function saveSettings() { try { localStorage.setItem('cc-settings', JSON.stringify(settings)); } catch (e) {} }

  // ------------------------------------------------------------ tabs
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
    document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + b.dataset.tab));
  });

  // ------------------------------------------------------------ personality pickers
  function persPickers(container, n, prefix) {
    container.innerHTML = '';
    const def = ['Balanced', 'Builder', 'Warlord', 'Merchant'];
    for (let i = 0; i < n; i++) {
      const sel = el('select', { id: prefix + i, title: COLORS[i] + ' Cestor personality' });
      PERS_LIST.forEach(p => { const o = el('option', { value: p }, p); if (p === def[i]) o.selected = true; sel.appendChild(o); });
      sel.style.borderLeft = '4px solid ' + CC.PLAYER_COLORS[COLORS[i]];
      container.appendChild(sel);
    }
  }
  const pers = (prefix, n) => Array.from({ length: n }, (_, i) => $('#' + prefix + i).value);

  // ============================================================ PLAY TAB
  let st = null, sel = null, auto = null, logShown = 0;
  const logKinds = { phase: 'Phases', move: 'Movement', econ: 'Economy', build: 'Building', combat: 'Combat', ability: 'Abilities', trade: 'Trade', edu: 'Education', conjure: 'Conjuring', situation: 'Situations', claim: 'Claims', decl: 'Declarations' };
  const logOn = Object.fromEntries(Object.keys(logKinds).map(k => [k, true]));
  logOn.move = false;

  function initPlay() {
    const n = +$('#g-players').value; persPickers($('#g-pers'), n, 'gp');
    $('#g-players').onchange = () => persPickers($('#g-pers'), +$('#g-players').value, 'gp');
    $('#g-random').onclick = () => { $('#g-seed').value = Math.floor(Math.random() * 1e6); };
    $('#g-new').onclick = newGame;
    $('#g-phase').onclick = () => { stop(); if (st) { CC.stepPhase(st); render(); } };
    $('#g-round').onclick = () => { stop(); if (st) { CC.stepRound(st); render(); } };
    $('#g-auto').onclick = () => auto ? stop() : start();
    $('#g-end').onclick = () => { stop(); if (st) { CC.runToEnd(st); render(); } };
    $('#g-logdl').onclick = () => { if (st) download(`cestor-cross-seed${st.seed}-log.txt`, st.log.map(e => `[R${e.r} ${e.ph}] ${e.t}`).join('\n'), 'text/plain'); };
    const lf = $('#logfilters');
    for (const [k, label] of Object.entries(logKinds)) {
      const id = 'lf-' + k; const lab = el('label', {}, `<input type="checkbox" id="${id}" ${logOn[k] ? 'checked' : ''}> ${label}`);
      lf.appendChild(lab); lab.querySelector('input').onchange = e => { logOn[k] = e.target.checked; logShown = 0; $('#log').innerHTML = ''; renderLog(); };
    }
    buildBoards(); legend();
    newGame();
  }
  function start() { if (!st || st.over) return; $('#g-auto').textContent = '⏸ Pause'; tick(); }
  function stop() { if (auto) clearTimeout(auto); auto = null; $('#g-auto').textContent = '▶ Auto'; }
  function tick() {
    if (!st || st.over) { stop(); return; }
    CC.stepPhase(st); render();
    auto = setTimeout(tick, Math.max(10, 1000 / +$('#g-speed').value));
  }

  function newGame() {
    stop();
    const n = +$('#g-players').value;
    const cfg = CC.makeConfig({ players: n, seed: +$('#g-seed').value, log: true, personalities: pers('gp', n), rules: rulesFromSettings() });
    try { st = CC.newGame(cfg); } catch (e) { alert('Could not start: ' + e.message); return; }
    sel = null; logShown = 0; $('#log').innerHTML = ''; render();
  }

  // ------------------------------------------------------------ board
  const canv = [];
  function buildBoards() {
    const wrap = $('#boards'); wrap.innerHTML = '';
    CC.LEVELS.forEach((name, L) => {
      const b = el('div', { class: 'board' });
      b.appendChild(el('h3', {}, `${name} <small>${['Up · self (U)', 'Seam (0) · Citadel', 'Down · all (D)'][L]}</small>`));
      const c = el('canvas', { width: CC.N * CS, height: CC.N * CS });
      b.appendChild(c); wrap.appendChild(b); canv[L] = c;
      c.addEventListener('mousemove', e => hover(e, L));
      c.addEventListener('mouseleave', () => { $('#tooltip').style.display = 'none'; });
      c.addEventListener('click', e => clickBoard(e, L));
    });
  }
  function cellFromEvent(e, L) { const r = canv[L].getBoundingClientRect(); return { x: Math.floor((e.clientX - r.left) / (r.width / CC.N)), y: Math.floor((e.clientY - r.top) / (r.height / CC.N)) }; }
  const TER = ['Open ground', 'Desert', 'Mountain', 'River', 'Lake'];
  function hover(e, L) {
    if (!st) return;
    const { x, y } = cellFromEvent(e, L); if (x < 0 || y < 0 || x >= CC.N || y >= CC.N) return;
    const m = CC.macroOf(x, y, L); const code = CC.coordCode(m);
    const lines = [`<b>${code}</b> · ${CC.LEVELS[L]} cell (${x},${y})`, TER[st.board.terrain[L][CC.cellIdx(x, y)]] + (st.board.bridge[L][CC.cellIdx(x, y)] ? ' · bridge' : '')];
    const inst = st.board.institutions.find(i => i.L === L && x >= i.x && x <= i.x + 1 && y >= i.y && y <= i.y + 1);
    if (inst) lines.push(`<b style="color:${CC.INST_BY_NAME[inst.name].color}">The ${inst.name}</b> (${CC.INST_BY_NAME[inst.name].res})`);
    const slot = st.board.slots.find(s => s.L === L && x >= s.x && x <= s.x + 1 && y >= s.y && y <= s.y + 1);
    if (slot) lines.push(`Enrollment slot: ${slot.insts.join(' / ')}${slot.kind === 'middle' ? ' (shared middle-level slot)' : ''}`);
    if (L === 1 && x >= 12 && x <= 13 && y >= 12 && y <= 13) lines.push('<b>The Citadel</b> (neutral)');
    if (L === 1 && CC.MARKET.some(m => x >= m.x && x <= m.x + 1 && y >= m.y && y <= m.y + 1)) lines.push('Citadel marketplace slot');
    if (x >= CC.TRANSIT.x && x <= CC.TRANSIT.x + 1 && y >= CC.TRANSIT.y && y <= CC.TRANSIT.y + 1) lines.push('Vertical transit entrance');
    const s = st.settlements.find(s => s.L === L && x >= s.x && x <= s.x + 1 && y >= s.y && y <= s.y + 1);
    if (s) lines.push(settlementText(s));
    const f = CC.foundationAt(st, L, x, y); if (f) lines.push(`${f.f.res} foundation (${f.s.owner == null ? 'neutral' : st.players[f.s.owner].name})`);
    const l = st.lords.find(l => l.alive && l.L === L && x >= l.x && x <= l.x + 1 && y >= l.y && y <= l.y + 1);
    if (l) lines.push(`<b style="color:${st.players[l.owner].hex}">${esc(CC.lordName(st, l))}</b> · ${l.life} LE${l.task ? '<br>' + esc(l.task.label) : ''}`);
    const t = $('#tooltip'); t.innerHTML = lines.join('<br>'); t.style.display = 'block';
    t.style.left = (e.clientX + 14) + 'px'; t.style.top = (e.clientY + 14) + 'px';
  }
  function clickBoard(e, L) {
    if (!st) return; const { x, y } = cellFromEvent(e, L);
    const l = st.lords.find(l => l.alive && l.L === L && x >= l.x && x <= l.x + 1 && y >= l.y && y <= l.y + 1);
    sel = l ? l.id : null; render();
  }
  function settlementText(s) {
    const own = s.owner == null ? 'Neutral' : st.players[s.owner].name;
    const kind = { village: 'Village', town: 'Town', city: 'City', ghost: 'Ghost Village' }[s.kind];
    const types = [...CC.settlementTypes(s)];
    return `<b>${esc(s.name || kind)}</b> · ${own} ${kind}<br>${types.length}/8 types: ${types.map(r => `<span style="color:${CC.RES_COLOR[r]}">${r}</span>`).join(', ') || 'none'}`;
  }

  function macroTint(code) {
    const a = code.split('').map(c => c === '0' ? 0 : 1).reduce((t, v) => t + v, 0);
    return ['#262b4d', '#21264a', '#1d2244', '#191d3c'][a];
  }
  function drawBoard(L) {
    const c = canv[L], g = c.getContext('2d'); const b = st.board;
    g.clearRect(0, 0, c.width, c.height);
    for (let y = 0; y < CC.N; y++) for (let x = 0; x < CC.N; x++) {
      const t = b.terrain[L][CC.cellIdx(x, y)];
      g.fillStyle = t === CC.T_PLAIN ? macroTint(CC.coordCode(CC.macroOf(x, y, L))) : ['', '#8a7748', '#5f5866', '#2f6fa8', '#244f84'][t];
      g.fillRect(x * CS, y * CS, CS, CS);
      if (t === CC.T_MOUNTAIN) { g.fillStyle = '#8d8597'; g.beginPath(); g.moveTo(x * CS + 3, y * CS + CS - 3); g.lineTo(x * CS + CS / 2, y * CS + 3); g.lineTo(x * CS + CS - 3, y * CS + CS - 3); g.fill(); }
      if (t === CC.T_DESERT) { g.fillStyle = '#a99559'; g.fillRect(x * CS + 4, y * CS + 5, 2, 2); g.fillRect(x * CS + 10, y * CS + 10, 2, 2); }
      if (b.bridge[L][CC.cellIdx(x, y)]) { g.fillStyle = '#9b7a4f'; g.fillRect(x * CS + 1, y * CS + 3, CS - 2, CS - 6); g.fillStyle = '#6b5232'; g.fillRect(x * CS + 1, y * CS + 7, CS - 2, 2); }
    }
    g.strokeStyle = '#ffffff0a'; g.lineWidth = 1;
    for (let i = 0; i <= CC.N; i++) { g.beginPath(); g.moveTo(i * CS + .5, 0); g.lineTo(i * CS + .5, c.height); g.stroke(); g.beginPath(); g.moveTo(0, i * CS + .5); g.lineTo(c.width, i * CS + .5); g.stroke(); }
    g.strokeStyle = '#c9a45c88'; g.lineWidth = 2;
    for (let i = 1; i < 3; i++) { g.beginPath(); g.moveTo(i * 9 * CS, 0); g.lineTo(i * 9 * CS, c.height); g.stroke(); g.beginPath(); g.moveTo(0, i * 9 * CS); g.lineTo(c.width, i * 9 * CS); g.stroke(); }
    g.font = '600 10px system-ui'; g.fillStyle = '#c9a45caa'; g.textBaseline = 'top';
    for (let my = 0; my < 3; my++) for (let mx = 0; mx < 3; mx++) g.fillText(CC.coordCode({ X: mx - 1, Y: 1 - my, Z: 1 - L }), mx * 9 * CS + 3, my * 9 * CS + 2);
    // protected regions (compliance correction): no settlement core or foundation may occupy a hatched cell
    const zn = b.zone || (b.zone = CC.buildZones(b));
    g.save(); g.strokeStyle = '#ffffff30'; g.lineWidth = 1;
    for (let y = 0; y < CC.N; y++) for (let x = 0; x < CC.N; x++) if (zn[L][CC.cellIdx(x, y)]) {
      g.fillStyle = '#00000026'; g.fillRect(x * CS, y * CS, CS, CS);
      g.beginPath(); g.moveTo(x * CS, y * CS + CS); g.lineTo(x * CS + CS, y * CS); g.moveTo(x * CS, y * CS + CS / 2); g.lineTo(x * CS + CS / 2, y * CS); g.moveTo(x * CS + CS / 2, y * CS + CS); g.lineTo(x * CS + CS, y * CS + CS / 2); g.stroke();
    }
    if (L === 1) { const m = CC.CITADEL_MACRO; g.strokeStyle = '#f1dca4'; g.lineWidth = 2.5; g.setLineDash([6, 3]);
      g.strokeRect(m.x0 * CS + 1.5, m.y0 * CS + 1.5, (m.x1 - m.x0 + 1) * CS - 3, (m.y1 - m.y0 + 1) * CS - 3); g.setLineDash([]);
      g.fillStyle = '#f1dca4'; g.font = '600 9px system-ui'; g.textBaseline = 'top'; g.fillText('000 · neutral · no construction', m.x0 * CS + 4, (m.y1 + 1) * CS - 12); }
    g.restore();
    // slots, market, transit
    g.setLineDash([3, 2]); g.lineWidth = 1.5;
    for (const s of b.slots.filter(s => s.L === L)) {
      g.strokeStyle = s.insts.length > 1 ? '#e8cf8f' : CC.INST_BY_NAME[s.insts[0]].color;
      g.strokeRect(s.x * CS + 1.5, s.y * CS + 1.5, CS * 2 - 3, CS * 2 - 3);
      if (s.kind === 'middle') { g.fillStyle = '#e8cf8f99'; g.font = '9px system-ui'; g.fillText(s.insts.map(i => CC.INST_BY_NAME[i].abbr).join('/'), s.x * CS + 4, s.y * CS + 11); }
    }
    if (L === 1) { g.strokeStyle = '#e8cf8f'; for (const m of CC.MARKET) g.strokeRect(m.x * CS + 1.5, m.y * CS + 1.5, CS * 2 - 3, CS * 2 - 3); }
    g.strokeStyle = '#9fd3ff'; g.strokeRect(CC.TRANSIT.x * CS + 1.5, CC.TRANSIT.y * CS + 1.5, CS * 2 - 3, CS * 2 - 3);
    g.setLineDash([]);
    g.fillStyle = '#9fd3ff'; g.font = '700 14px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(L === 0 ? '⇩' : L === 2 ? '⇧' : '⇅', (CC.TRANSIT.x + 1) * CS, (CC.TRANSIT.y + 1) * CS);
    // institutions & citadel
    for (const i of b.institutions.filter(i => i.L === L)) {
      const info = CC.INST_BY_NAME[i.name];
      g.fillStyle = info.color; g.fillRect(i.x * CS + 1, i.y * CS + 1, CS * 2 - 2, CS * 2 - 2);
      g.strokeStyle = '#f3e3b8'; g.lineWidth = 1.5; g.strokeRect(i.x * CS + 1, i.y * CS + 1, CS * 2 - 2, CS * 2 - 2);
      g.fillStyle = '#fff'; g.font = '700 11px system-ui'; g.fillText(info.abbr, (i.x + 1) * CS, (i.y + 1) * CS);
    }
    if (L === 1) {
      const x = CC.CITADEL.x, y = CC.CITADEL.y;
      const grd = g.createRadialGradient((x + 1) * CS, (y + 1) * CS, 2, (x + 1) * CS, (y + 1) * CS, CS * 1.4);
      grd.addColorStop(0, '#f1dca4'); grd.addColorStop(1, '#8d6a2e'); g.fillStyle = grd; g.fillRect(x * CS + 1, y * CS + 1, CS * 2 - 2, CS * 2 - 2);
      g.fillStyle = '#1a1204'; g.font = '700 13px Georgia'; g.fillText('✦', (x + 1) * CS, (y + 1) * CS);
    }
    // settlements & foundations
    for (const s of st.settlements.filter(s => s.L === L)) {
      for (const f of s.foundations) {
        g.fillStyle = CC.RES_COLOR[f.res]; g.fillRect(f.x * CS + 3, f.y * CS + 3, CS - 6, CS - 6);
        g.strokeStyle = s.owner == null ? '#888' : st.players[s.owner].hex; g.lineWidth = 1.5; g.strokeRect(f.x * CS + 2.5, f.y * CS + 2.5, CS - 5, CS - 5);
      }
      const col = s.owner == null ? '#6c6f86' : st.players[s.owner].hex;
      g.fillStyle = col + (s.kind === 'village' ? '88' : 'dd'); g.fillRect(s.x * CS + 2, s.y * CS + 2, CS * 2 - 4, CS * 2 - 4);
      g.strokeStyle = s.kind === 'city' ? '#f1dca4' : col; g.lineWidth = s.kind === 'city' ? 3 : 1.5; g.strokeRect(s.x * CS + 2, s.y * CS + 2, CS * 2 - 4, CS * 2 - 4);
      g.fillStyle = '#fff'; g.font = '700 12px Georgia'; g.fillText({ village: 'V', town: 'T', city: '♛', ghost: '☁' }[s.kind], (s.x + 1) * CS, (s.y + 1) * CS);
    }
    // lords
    for (const l of st.lords.filter(l => l.alive && l.L === L)) {
      const p = st.players[l.owner]; const cx = (l.x + 1) * CS, cy = (l.y + 1) * CS, r = CS * 0.86;
      if (l.id === sel) { g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r + 4, 0, Math.PI * 2); g.stroke(); }
      g.fillStyle = '#0b0d1c'; g.beginPath(); g.arc(cx, cy, r + 1.5, 0, Math.PI * 2); g.fill();
      g.fillStyle = p.hex; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      g.strokeStyle = l.life > 6 ? '#7ef0a0' : l.life > 3 ? '#f3d36a' : '#ff6b5f'; g.lineWidth = 3;
      g.beginPath(); g.arc(cx, cy, r - 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * l.life / 10); g.stroke();
      const a = CC.archById(l.arch); const ini = a.name.split(/\s+/).filter(w => !/^(of|the|to|who)$/i.test(w)).map(w => w[0]).join('').slice(0, 2);
      g.fillStyle = '#fff'; g.font = '700 11px system-ui'; g.fillText(ini, cx, cy + .5);
      if (l.study) { g.fillStyle = '#ffe9a8'; g.font = '10px system-ui'; g.fillText('🎓', cx + r - 2, cy - r + 2); }
    }
    g.textAlign = 'start'; g.textBaseline = 'alphabetic';
  }
  function legend() {
    const items = [['#8a7748', 'Desert (2 MP)'], ['#5f5866', 'Mountain'], ['#2f6fa8', 'River'], ['#244f84', 'Lake'], ['#9b7a4f', 'Bridge']];
    $('#legend').innerHTML = items.map(([c, t]) => `<span><i style="background:${c}"></i>${t}</span>`).join('') +
      CC.INSTS.map(i => `<span><i style="background:${i.color}"></i>${i.abbr} ${i.name} · ${i.res}</span>`).join('') +
      '<span><i style="background:repeating-linear-gradient(135deg,#ffffff40 0 2px,#0000 2px 6px)"></i>Protected: Institution, enrollment positions, transit, Citadel macrocoordinate 000 (no cores or foundations)</span>' +
      '<span>Dashed squares: enrollment slots · gold dashes: Citadel marketplace · ⇅ transit · V/T/♛ village/town/city · ☁ ghost · circles: Lords (arc = Life Essence)</span>';
  }

  // ------------------------------------------------------------ side panels
  function tokHtml(p) {
    return '<div class="treasury">' + CC.RES.map(r => `<div class="tok" style="background:${CC.RES_COLOR[r]}" title="${r}">${p.treasury[r]}<small>${r.slice(0, 4)}</small></div>`).join('') + '</div>';
  }
  function stampHtml(l) {
    return '<span class="stamps">' + Object.entries(l.stamps).filter(([, v]) => v).map(([i, v]) => `<span style="background:${CC.INST_BY_NAME[i].color}" title="${i} ${['Initiate', 'Practitioner', 'Exemplar'][v - 1]}">${CC.INST_BY_NAME[i].abbr}${'I'.repeat(v)}</span>`).join('') + '</span>';
  }
  function renderPlayers() {
    const box = $('#players'); box.innerHTML = '';
    for (const p of st.players) {
      const d = el('div', { class: 'pcard' + (st.winner === p.idx ? ' win' : '') }); d.style.setProperty('--c', p.hex);
      const sets = st.settlements.filter(s => s.owner === p.idx);
      const count = k => sets.filter(s => s.kind === k).length;
      d.innerHTML = `<div class="row"><span class="name">${p.name}${p.idx === st.firstCestor ? ' ✦' : ''}${p.idx === st.stone ? ' <span title="holds the Circumstance Stone">◉</span>' : ''}</span><span class="pers">${p.personality}</span></div>
        <div class="vp">${Array.from({ length: st.rules.vpTarget }, (_, i) => `<i class="${i < p.vp ? 'on' : ''}"></i>`).join('')}</div>
        <div class="meta">${p.vp} VP · ${count('city')} cities · ${count('town')} towns · ${count('village')} villages · capacity ${CC.capacity(st, p)}${p.conjuring.length ? ` · conjuring ${p.conjuring.map(c => CC.archById(c.arch).name + ' (' + c.remaining + ')').join(', ')}` : ''}</div>
        ${tokHtml(p)}
        <div class="meta">Templates: ${p.templates.map(id => CC.archById(id).name).join(', ')}${p.guardian ? ` · Guardian: <b>${CC.archById(p.guardian).guardianName}</b>` : ''}</div>`;
      const ul = el('ul', { class: 'lords' });
      for (const l of CC.livingLords(st, p)) {
        const a = CC.archById(l.arch);
        const li = el('li', { class: l.id === sel ? 'sel' : '' }, `<span>${esc(a.name)} <span class="meta">#${l.id} ${a.coord}</span> ${stampHtml(l)}</span><span><span class="life"><b style="width:${l.life * 10}%"></b></span> ${l.life}</span><span class="task">${esc(CC.coordCode(CC.lordMacro(l)))} · ${esc(l.task ? l.task.label : 'Idle')}</span>`);
        li.onclick = () => { sel = l.id; render(); };
        ul.appendChild(li);
      }
      d.appendChild(ul); box.appendChild(d);
    }
  }
  function renderDetail() {
    const box = $('#detail'); const l = st.lords.find(x => x.id === sel);
    if (!l) { box.innerHTML = '<span class="meta">Click a Lord on the board or in a player panel to inspect its card, education and current plan.</span>'; return; }
    const a = CC.archById(l.arch);
    let rows = '';
    for (const [inst, w] of Object.entries(a.wedges)) {
      const lv = l.stamps[inst] || 0;
      rows += `<tr><td style="color:${CC.INST_BY_NAME[inst].color};font-weight:700">${inst}</td><td>${lv ? ['I', 'II', 'III'][lv - 1] : '—'}</td><td>${w.prod.join('/')}</td><td>${w.mod.map(v => (v >= 0 ? '+' : '') + v).join('/')}</td><td><b>${esc(w.ability)}</b> ${w.vals.join('/')}<br><span class="meta">${esc(w.text)}</span></td></tr>`;
    }
    box.innerHTML = `<h3 style="color:${st.players[l.owner].hex}">${esc(a.name)} #${l.id}</h3>
      <div class="meta">${a.epithet ? esc(a.epithet) + ' · ' : ''}${a.coord} (${a.custodians.join(' · ')}) · ${a.cls} · ${l.life}/10 Life Essence · at ${CC.coordCode(CC.lordMacro(l))}</div>
      <div class="meta">Ordinary modifiers: Attack +${CC.ordinaryMod(l, 'attack')}, Defense +${CC.ordinaryMod(l, 'defense')}, Diplomacy +${CC.ordinaryMod(l, 'diplomacy')}${l.study ? ` · enrolled at the ${l.study.inst} (${l.study.progress}/${st.rules.eduIntervals[l.study.target - 1]}${l.study.started === st.round ? ', enrolled this Development' : ''})` : ''}${l.resting ? ' · <b>resting</b> (newly materialized; active next round)' : ''}</div>
      <div class="meta">Plan: ${esc(l.task ? l.task.label : 'none yet')}</div>
      <table><tr><th>Institution</th><th>Stamp</th><th>Prod</th><th>Mod</th><th>Ability</th></tr>${rows}</table>
      <div class="meta" style="margin-top:.4rem">Guardian · <b>${esc(a.guardianName)}</b>: ${esc(a.guardianText)}</div>`;
  }
  function renderStatus() {
    const s = $('#g-status');
    const ph = CC.PHASES.map(p => `<span class="${st.phase === p ? 'on' : ''}">${CC.PHASE_LABEL[p]}</span>`).join('');
    const sits = st.activeSits.map(a => `${a.card.title} (${a.remaining} rnd)`).join(', ');
    s.innerHTML = `<b>Round ${st.round}</b><span class="phase">${ph}</span><span class="sit">${st.lastSituation ? 'Situation: ' + esc((st.lastSituation.n ? '#' + st.lastSituation.n + ' ' : '') + st.lastSituation.title) : ''}${sits ? ' · active: ' + esc(sits) : ''}</span><span class="meta">Seed ${st.seed} · board generated in ${st.board.attempts} attempt(s)</span>` +
      (st.over ? `<span class="winner">${st.winner != null ? '🏆 ' + st.players[st.winner].name + ' wins in round ' + st.round : 'Stopped at the round cap — no winner'}</span>` : '');
  }
  function renderLog() {
    const box = $('#log'); const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 30;
    const frag = document.createDocumentFragment();
    for (; logShown < st.log.length; logShown++) {
      const e = st.log[logShown];
      const kindKey = e.k === 'death' ? 'combat' : e.k === 'city' || e.k === 'end' ? 'build' : e.k;
      if (logOn[kindKey] === false) continue;
      const d = el('div', { class: e.k }); if (e.p != null) d.style.borderLeftColor = st.players[e.p].hex;
      d.innerHTML = `<span class="r">R${e.r}</span>${esc(e.t)}`; frag.appendChild(d);
    }
    box.appendChild(frag);
    while (box.childNodes.length > 2500) box.removeChild(box.firstChild);
    if (atBottom) box.scrollTop = box.scrollHeight;
  }
  function render() { if (!st) return; for (let L = 0; L < 3; L++) drawBoard(L); renderPlayers(); renderDetail(); renderStatus(); renderLog(); }

  // ============================================================ BATCH TAB
  let lastResults = null;
  function initBatch() {
    persPickers($('#b-pers'), 4, 'bp');
    $('#b-players').onchange = () => persPickers($('#b-pers'), +$('#b-players').value, 'bp');
    $('#b-run').onclick = runBatchUI;
    $('#b-csv').onclick = () => lastResults && download('cestor-cross-batch.csv', toCSV(lastResults), 'text/csv');
    $('#b-json').onclick = () => lastResults && download('cestor-cross-batch.json', JSON.stringify(lastResults, null, 1), 'application/json');
  }
  function runBatchUI() {
    const games = Math.max(1, Math.min(5000, +$('#b-games').value)); const n = +$('#b-players').value;
    const opts = { games: 1, players: n, personalities: pers('bp', n), shufflePersonalities: $('#b-shuffle').checked, starterPolicy: $('#b-starter').value, rules: rulesFromSettings() };
    const seed0 = +$('#b-seed').value; const results = []; let g = 0;
    $('#b-run').disabled = true; $('#b-results').innerHTML = '<div class="panel">Running…</div>';
    const t0 = performance.now();
    (function chunk() {
      const until = performance.now() + 40;
      while (g < games && performance.now() < until) { results.push(...CC.runBatch(Object.assign({}, opts, { seed: seed0 + g }))); g++; }
      $('#b-bar').style.width = (100 * g / games) + '%';
      if (g < games) setTimeout(chunk, 0);
      else { $('#b-run').disabled = false; $('#b-csv').disabled = $('#b-json').disabled = false; lastResults = { settings: Object.assign({}, settings), opts: Object.assign({}, opts, { games, seed: seed0 }), results }; showResults(results, (performance.now() - t0) / 1000); }
    })();
  }
  const f1 = v => v == null || isNaN(v) ? '—' : (Math.round(v * 10) / 10).toString();
  function table(title, rows, note) {
    const max = Math.max(1, ...rows.map(r => r.winPct));
    return `<div class="panel"><h3>${title}</h3>${note ? `<p class="hint">${note}</p>` : ''}<div class="scroll"><table class="data"><tr><th>Group</th><th>n</th><th>Win %</th><th>Avg VP</th><th>Chartered %</th><th>1st charter (median rnd)</th><th>Built a City %</th><th>1st City (median rnd)</th><th>Production / round</th><th>Deaths</th><th>Kills</th></tr>` +
      rows.map(r => `<tr><td>${esc(r.key)}</td><td class="num">${r.n}</td><td class="num">${f1(r.winPct)} <span class="bar" style="width:${40 * r.winPct / max}px"></span></td><td class="num">${f1(r.vp)}</td><td class="num">${f1(r.charterPct)}</td><td class="num">${f1(r.firstCharter)}</td><td class="num">${f1(r.cityPct)}</td><td class="num">${f1(r.firstCity)}</td><td class="num">${f1(r.produced)}</td><td class="num">${f1(r.deaths)}</td><td class="num">${f1(r.kills)}</td></tr>`).join('') + '</table></div></div>';
  }
  function findings(A, results) {
    const out = [];
    const n = results.length;
    const tag = (t, cls) => `<span class="tag ${cls || ''}">${t}</span>`;
    if (A.errors.length) out.push(tag('engine', 'warn') + `${A.errors.length} game(s) raised an engine error — see JSON export.`);
    if (A.capped) out.push(tag('deadlock', 'warn') + `${A.capped} of ${n} games reached the round cap without a winner (possible stalemate or economic dead end).`);
    if (A.roundsWon.median != null) out.push(tag('length') + `Median game length ${A.roundsWon.median} rounds (range ${A.roundsWon.min}–${A.roundsWon.max}). First City appears around round ${A.firstCityRound.median ?? '—'}.`);
    if (A.snowball.median != null && A.roundsWon.median) {
      const share = A.snowball.median / A.roundsWon.median;
      out.push(tag('snowball', share < 0.35 ? 'warn' : '') + `The winner needs a median of only ${A.snowball.median} rounds from its first City to ${settings.vpTarget} VP (${Math.round(share * 100)}% of the game). ${share < 0.35 ? 'Once a City produces all eight resources, each newly conjured Lord can found a village and complete a City in a single Development — the late game snowballs. Consider raising foundation cost, limiting charters per Development, or requiring Lord presence for City completion.' : ''}`);
    }
    const cls = Object.fromEntries(A.byClass.map(r => [r.key, r]));
    if (cls.Corner && cls.Face) {
      const diff = cls.Face.winPct - cls.Corner.winPct;
      if (Math.abs(diff) > 10) out.push(tag('class balance', 'warn') + `Starting class matters: Faces win ${f1(cls.Face.winPct)}%, Edges ${f1(cls.Edge && cls.Edge.winPct)}%, Corners ${f1(cls.Corner.winPct)}% of their games. Faces start on Miasak next to the Citadel; Corners start in the far corners of Egi/Solu.`);
      else out.push(tag('class balance', 'ok') + `Class win rates are within 10 points (Face ${f1(cls.Face.winPct)}%, Edge ${f1(cls.Edge && cls.Edge.winPct)}%, Corner ${f1(cls.Corner.winPct)}%).`);
    }
    const zero = A.byStartInst.filter(r => !/Monastery|Observatory/.test(r.key) && !/Corner/.test(r.key));
    if (zero.length) {
      const z = zero.reduce((t, r) => ({ n: t.n + r.n, c: t.c + r.charterPct * r.n / 100, w: t.w + r.winPct * r.n / 100 }), { n: 0, c: 0, w: 0 });
      if (z.n) out.push(tag('zero production') + `${z.n} starts produced 0 ordinary resources at Initiate (Edge/Face outside Monastery/Observatory). They chartered a Town in ${f1(100 * z.c / z.n)}% of games and won ${f1(100 * z.w / z.n)}%.`);
    }
    const pos = A.byPosition.slice().sort((a, b) => a.key.localeCompare(b.key));
    if (pos.length) out.push(tag('turn order') + 'Win % by position after the First Cestor: ' + pos.map(r => `${r.key} ${f1(r.winPct)}%`).join(' · ') + '.');
    out.push(tag('interaction') + `Per game: ${A.perGame.attacks || 0} attacks, ${A.perGame.deaths || 0} Lord deaths, ${A.perGame.trades || 0} completed trades, ${A.perGame.betrayals || 0} betrayals, ${A.perGame.citadelExchanges || 0} Citadel exchanges, ${A.perGame.bridges || 0} bridges.`);
    if ((A.perGame.attacks || 0) < 5) out.push(tag('low conflict', 'warn') + 'Combat is rare: Lords seldom end adjacent because the board is large relative to a d6 move, and games end quickly. Many combat abilities and Guardians never trigger.');
    if (A.situations && Object.keys(A.situations).length) {
      const S = Object.entries(A.situations).map(([n, v]) => Object.assign({ n: +n, card: CC.SITUATION_DECK.find(c => c.n === +n) }, v));
      const rev = S.reduce((t, x) => t + x.reveals, 0), none = S.reduce((t, x) => t + x.noEligible, 0);
      out.push(tag('situations') + `${f1(rev / Math.max(1, A.games - A.errors.length))} Situation Cards revealed per game. ${f1(100 * none / Math.max(1, rev))}% of reveals found no eligible Cestor and did nothing. Destruction per game: ${A.perGame.foundationsDestroyed || 0} foundations, ${A.perGame.settlementsRemoved || 0} settlements.`);
      const dead = S.filter(x => x.reveals >= 3 && x.noEligible / x.reveals >= 0.75).sort((a, b) => b.noEligible / b.reveals - a.noEligible / a.reveals);
      if (dead.length) out.push(tag('dead cards', 'warn') + `Usually nobody qualifies for: ${dead.slice(0, 8).map(x => `#${x.n} ${esc(x.card.title)} (${Math.round(100 * x.noEligible / x.reveals)}%)`).join(', ')}${dead.length > 8 ? ` and ${dead.length - 8} more` : ''}. Their conditions (a Stamp, an enrolment, a Ghost Village) are rare under this AI.`);
      const swing = S.filter(x => x.high >= 8).map(x => Object.assign(x, { hw: 100 * x.highWon / x.high })).sort((a, b) => b.hw - a.hw).slice(0, 3);
      if (swing.length) out.push(tag('swing') + `Highest win rate after being favoured by a card (baseline ${f1(100 / lastPlayers)}%): ${swing.map(x => `#${x.n} ${esc(x.card.title)} ${f1(x.hw)}% of ${x.high}`).join(' · ')}. Small samples: run 200+ games before reading much into it.`);
    }
    out.push(tag('coverage') + `${A.neverUsed.length} of 82 abilities/Guardians never triggered in this batch (listed below). Use “Random” starting card choice and more games to widen coverage.`);
    return '<ul class="findings">' + out.map(x => `<li>${x}</li>`).join('') + '</ul>';
  }
  function showResults(results, secs) {
    const A = CC.analyze(results);
    const box = $('#b-results');
    const card = (v, t) => `<div class="stat"><b>${v}</b><span>${t}</span></div>`;
    let html = `<div class="cards">${card(results.length, `games simulated (${secs.toFixed(1)}s)`)}${card(A.finished, 'reached the VP target')}${card(A.capped, 'hit the round cap')}${card(f1(A.roundsWon.median), 'median rounds to win')}${card(f1(A.snowball.median), 'rounds from first City to win')}${card(f1(A.firstCestorWin) + '%', 'First Cestor win rate')}</div>`;
    html += `<div class="panel"><h3>Automatic findings</h3>${findings(A, results)}<p class="hint">Settings: VP ${settings.vpTarget}, education ${settings.eduI}/${settings.eduII}/${settings.eduIII}, foundation cost ${settings.foundationCost}, Citadel ${settings.citadelRate}:1, charter ${settings.charterTypes} types, Situations: ${settings.situationMode}. AI behaviour is heuristic: treat findings as leads for table playtesting, not verdicts.</p></div>`;
    html += '<div class="twocol">' + table('By starting class', A.byClass) + table('By personality', A.byPersonality) + table('By turn position', A.byPosition, 'Position 1 is the First Cestor (found the Crux Golem).') + table('By starting Stamp', A.byStartInst, 'Class · institution of the free Initiate Stamp chosen at setup.') + '</div>';
    html += table('By starting Archetype', A.byArchetype);
    const maxU = Math.max(1, ...A.abilityUse.map(a => a[1]));
    html += `<div class="twocol"><div class="panel"><h3>Ability activations</h3><div class="scroll"><table class="data"><tr><th>Ability</th><th>Uses</th></tr>${A.abilityUse.map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${v} <span class="bar" style="width:${60 * v / maxU}px"></span></td></tr>`).join('')}</table></div></div>
      <div class="panel"><h3>Never triggered (${A.neverUsed.length})</h3><div class="scroll"><ul>${A.neverUsed.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div></div></div>`;
    box.innerHTML = html;
    lastSituations = A.situations; lastPlayers = results[0] ? results[0].players.length : 4; renderSituations();
  }
  function toCSV(R) {
    const head = ['seed', 'rounds', 'capped', 'winner', 'seat', 'position', 'personality', 'startArchetype', 'class', 'startInstitution', 'vp', 'towns', 'firstCharter', 'firstCity', 'produced', 'deaths', 'kills', 'attacks', 'trades', 'citadelExchanges'];
    const lines = [head.join(',')];
    for (const r of R.results) if (!r.error) for (const p of r.players) lines.push([r.seed, r.rounds, r.capped, r.winner === p.seat, p.seat + 1, p.pos + 1, p.personality, '"' + CC.archById(p.startArch).name + '"', p.startClass, p.startInst, p.vp, p.towns, p.firstCharter ?? '', p.firstCity ?? '', p.stats.produced || 0, p.stats.deaths || 0, p.stats.kills || 0, p.stats.attacks || 0, p.stats.trades || 0, p.stats.citadelExchanges || 0].join(','));
    return lines.join('\n');
  }
  function download(name, text, type) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.appendChild(a); a.click(); a.remove(); }

  // ============================================================ ARCHETYPES TAB
  function ringSvg(a) {
    const R = 46, r = 26, c = 50; let s = `<svg width="100" height="100" viewBox="0 0 100 100">`;
    CC.INSTS.forEach((inst, i) => {
      const a0 = (-90 + i * 45) * Math.PI / 180, a1 = (-90 + (i + 1) * 45) * Math.PI / 180;
      const p = (ang, rad) => `${c + rad * Math.cos(ang)},${c + rad * Math.sin(ang)}`;
      const on = !!a.wedges[inst.name];
      s += `<path d="M${p(a0, r)} L${p(a0, R)} A${R},${R} 0 0 1 ${p(a1, R)} L${p(a1, r)} A${r},${r} 0 0 0 ${p(a0, r)}Z" fill="${on ? inst.color : '#0c0e1d'}" stroke="#c9a45c" stroke-width="1"><title>${inst.name}${on ? '' : ' (inactive)'}</title></path>`;
    });
    s += `<circle cx="50" cy="50" r="24" fill="#1b2040" stroke="#c9a45c"/><text x="50" y="47" text-anchor="middle" fill="#e8cf8f" font-size="11" font-family="Georgia">${a.coord}</text><text x="50" y="60" text-anchor="middle" fill="#9a9cc0" font-size="8">${a.cls}</text></svg>`;
    return s;
  }
  function initArch() {
    const grid = $('#archgrid');
    const cards = CC.ARCHETYPES.map(a => {
      const d = el('div', { class: 'acard' });
      let rows = '';
      for (const [inst, w] of Object.entries(a.wedges)) rows += `<tr><td class="inst" style="color:${CC.INST_BY_NAME[inst].color}">${inst}<br><span class="meta">prod ${w.prod.join('/')} · ${CC.INST_BY_NAME[inst].inter} ${w.mod.map(v => (v >= 0 ? '+' : '') + v).join('/')}</span></td><td><b>${esc(w.ability)}</b> (${w.vals.join('/')} ${esc(w.meaning || '')})<br>${esc(w.text)}<br><span class="meta">Cost: ${esc(w.cost || '—')} · ${esc(w.phase || '')}</span></td></tr>`;
      d.innerHTML = `<header>${ringSvg(a)}<div><h3>${a.id}. ${esc(a.name)}</h3><div class="coord">${a.epithet ? esc(a.epithet) + ' · ' : ''}${a.coord} — ${a.custodians.join(' · ')}</div><div class="coord">${a.cls}${a.cls !== 'Crux' ? ` · conjure ${a.conjure} round${a.conjure > 1 ? 's' : ''} · ${a.life} Life Essence` : ''} · ${esc(a.status || '')}</div></div></header>` +
        (a.cls === 'Crux' ? '<p class="meta">Identifies the First Cestor during setup, then tracks Victory Points. Not a Lord, Institution or Guardian.</p>' : `<table>${rows}</table><div class="guardian">Guardian · ${esc(a.guardianName)}: <span>${esc(a.guardianText)}</span></div>`) +
        (a.id === 1 ? '<img src="assets/living_archive.jpg" alt="The Living Archive card, prototype V3">' : '');
      d.dataset.search = (a.name + ' ' + a.coord + ' ' + a.cls + ' ' + Object.keys(a.wedges).join(' ') + ' ' + Object.values(a.wedges).map(w => w.ability).join(' ') + ' ' + a.guardianName).toLowerCase();
      grid.appendChild(d); return d;
    });
    $('#a-filter').oninput = e => { const q = e.target.value.toLowerCase(); cards.forEach(c => c.style.display = c.dataset.search.includes(q) ? '' : 'none'); };
  }

  // ============================================================ SITUATIONS TAB
  let lastSituations = null, lastPlayers = 4;
  const DUR = ['Immediate', 'One round', 'Two rounds', 'Three rounds'];
  function initSituations() {
    const D = CC.SITUATION_DECK || [];
    const cats = [...new Set(D.map(c => c.category))];
    const row = c => { const cs = D.filter(x => x.category === c); return { c, n: cs.length, ext: cs.filter(x => x.duration >= 2).length, rnd: cs.filter(x => x.randomized).length, imm: cs.filter(x => x.duration === 0).length, one: cs.filter(x => x.duration === 1).length }; };
    const rows = cats.map(row);
    const ok = (v, want) => `<td class="num ${v === want ? 'okc' : 'badc'}">${v}</td>`;
    const byDur = [0, 1, 2, 3].map(d => D.filter(c => c.duration === d).length);
    const want = [30, 60, 20, 10];
    const pass = rows.every(r => r.n === 8 && r.ext === 2 && r.rnd === 4) && byDur.every((v, i) => v === want[i]) && D.length === 120;
    $('#s-audit').innerHTML = `<h3>Deck audit ${pass ? '<span class="tag ok">passes</span>' : '<span class="tag warn">check</span>'}</h3>
      <p class="hint">Targets for each category: 8 cards, 2 extended (two or three rounds) and 4 decided by dice. Whole deck: 30 immediate, 60 one-round, 20 two-round and 10 three-round cards. Counted from the card text as transcribed.</p>
      <div class="twocol"><div class="scroll"><table class="data"><tr><th>Category</th><th>Cards</th><th>Extended</th><th>Dice</th><th>Immediate</th><th>One round</th></tr>
      ${rows.map(r => `<tr><td>${esc(r.c)}</td>${ok(r.n, 8)}${ok(r.ext, 2)}${ok(r.rnd, 4)}<td class="num">${r.imm}</td><td class="num">${r.one}</td></tr>`).join('')}</table></div>
      <div><table class="data"><tr><th>Duration</th><th>Cards</th><th>Target</th></tr>${byDur.map((v, i) => `<tr><td>${DUR[i]}</td>${ok(v, want[i])}<td class="num">${want[i]}</td></tr>`).join('')}<tr><td><b>Total</b></td>${ok(D.length, 120)}<td class="num">120</td></tr></table>
      <p class="hint">Each card's text is applied through engine hooks (production, movement, education, combat, the Citadel, construction). The simulator notes beside a card mark interpretations and the cards that depend on systems the Playtest Edition does not include.</p></div></div>`;
    const sel = $('#s-cat'); sel.innerHTML = '<option value="">All categories</option>' + cats.map(c => `<option>${esc(c)}</option>`).join('');
    sel.onchange = renderSituations; $('#s-filter').oninput = renderSituations;
    renderSituations();
  }
  function renderSituations() {
    const D = CC.SITUATION_DECK || []; const q = ($('#s-filter').value || '').toLowerCase(), cat = $('#s-cat').value;
    const S = lastSituations || {};
    const games = Object.values(S).reduce((t, v) => t + v.reveals, 0);
    $('#s-note').textContent = lastSituations ? `Statistics from the last batch (${games} reveals). Favoured or penalised win % compares with a baseline of ${f1(100 / lastPlayers)}%.` : 'Run a batch in the Batch lab to add how often each card fired, how often nobody was eligible, and how often its favoured or penalised Cestor won.';
    $('#s-cards').innerHTML = D.filter(c => (!cat || c.category === cat) && (!q || (c.n + ' ' + c.title + ' ' + c.rules.join(' ') + ' ' + c.narrative).toLowerCase().includes(q))).map(c => {
      const s = S[c.n]; const fx = c.fx || {};
      const stats = s ? `<div class="sstats">Revealed ${s.reveals}×${fx.roll ? ` · nobody eligible ${s.reveals ? Math.round(100 * s.noEligible / s.reveals) : 0}%` : ''}${s.high ? ` · favoured Cestor won ${Math.round(100 * s.highWon / s.high)}% of ${s.high}` : ''}${s.low ? ` · penalised Cestor won ${Math.round(100 * s.lowWon / s.low)}% of ${s.low}` : ''}</div>` : '';
      return `<div class="scard d${c.duration}"><header><span class="num">#${String(c.n).padStart(3, '0')}</span><h4>${esc(c.title)}</h4></header>
        <div class="meta">${esc(c.category)} · ${esc(c.durationText)}${c.randomized ? ' · 🎲 dice' : ''}</div>
        <p class="narr">${esc(c.narrative)}</p><ul>${c.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul>
        ${fx.note ? `<div class="snote">Simulator: ${esc(fx.note)}</div>` : ''}${stats}</div>`;
    }).join('') || '<p class="hint">No card matches.</p>';
  }

  // ============================================================ RULES TAB
  function initRules() {
    const form = $('#rules-form'); form.innerHTML = '';
    for (const [k, label, note, min, max] of RULE_FIELDS) {
      const lab = el('label', {}, `<span>${label}<small>${note}</small></span><input type="number" min="${min}" max="${max}" value="${settings[k]}">`);
      lab.querySelector('input').onchange = e => { settings[k] = +e.target.value; saveSettings(); };
      form.appendChild(lab);
    }
    const sit = el('label', {}, `<span>Situation deck<small>Version Three, Master Reference Edition</small></span><select><option value="deck">All 120 Situation Cards</option><option value="neutral">None (neutral slips, for a baseline)</option></select>`);
    sit.querySelector('select').value = settings.situationMode; sit.querySelector('select').onchange = e => { settings.situationMode = e.target.value; saveSettings(); };
    form.appendChild(sit);
    const cit = el('label', {}, `<span>Allow attacks at the Citadel<small>Rulebook is silent; Citadel is “neutral”</small></span><input type="checkbox" ${settings.allowCitadelCombat ? 'checked' : ''}>`);
    cit.querySelector('input').onchange = e => { settings.allowCitadelCombat = e.target.checked; saveSettings(); };
    form.appendChild(cit);
    $('#r-reset').onclick = () => { settings = defaults(); saveSettings(); initRules(); };
    $('#interp').innerHTML = `<h2>How this app reads the rules</h2>
      <p class="hint">Where the Playtest Edition is silent or flags an open question, the engine uses the interpretation below. Each one is a candidate for an author ruling.</p>
      <h3>Board geometry</h3><ul>
      <li>Each level is 27 × 27 cells (nine 9 × 9 macrocoordinates). West is left, north is up. Egi is level U, Miasak 0, Solu D.</li>
      <li>Each Institution is a 2 × 2 building inside its corner macrocoordinate with two native-level enrollment slots beside it. The “shared middle-level slot” is placed on Miasak in the macrocoordinate between the two Institutions that share a compass corner (e.g. WN0 serves both the Stadium and the Library).</li>
      <li>The Citadel is at the centre of 000 with four marketplace slots on its sides. Vertical transit uses one 2 × 2 entrance at the same spot in the central macrocoordinate of every level; a level change costs 1 movement point.</li>
      <li>Terrain is generated to the working-map counts (2 deserts, 4 ranges, 6 rivers, 4 lakes ≈ 30/59/72/36 cells). A board is rejected unless every Archetype can reach every enrollment slot and marketplace slot that Law Zero allows it.</li>
      <li>Lords may pass through other Lords but may not end overlapping one. Bridges span water only; mountains are impassable.</li></ul>
      <h3>Economy</h3><ul>
      <li>Foundations go in the eight cells orthogonally adjacent to the settlement core. A core therefore has exactly eight foundation cells, so a City needs all eight buildable. <b>Rule gap:</b> a City-sponsored neighbouring village “with cores adjacent edge-to-edge” would have to sit on those same cells, so it can never coexist with a full City. Metropolitan connections are not simulated.</li>
      <li>A Charter petition does not require the sponsoring Lord to be present. Installing at an unchartered village does.</li>
      <li>Unformed Possibility needs an Essence foundation, Through the Cracks a Potential foundation and Prepared Storehouses a Materials foundation at the village.</li>
      <li>Unyielding Lineage (“own sponsored settlement”) also counts the settlement the Lord founded after it is chartered.</li></ul>
      <h3>Interactions</h3><ul>
      <li>A Lord that declared Trade answers any incoming Attack with Diplomacy even if its trade partner did not commit.</li>
      <li>Abilities apply automatically when their condition is met, once per Lord per round. Abilities with a cost (Potential + Essence, Materials) are spent by the AI when it judges them worthwhile.</li>
      <li>Combat at the Citadel is allowed unless you switch it off above. The Axisseer is unavailable, as the rulebook directs.</li>
</ul>
      <h3>Situation Cards</h3><ul>
      <li>The deck is the 120-card Version Three. One card is revealed each Circumstance phase; when the draw pile runs out, the discards are reshuffled and cards still in effect stay out. Extended cards last until the end of the round in which their duration runs out. Where two active cards conflict, the newer one wins.</li>
      <li>Dice: every eligible Cestor rolls a d6 and ties re-roll. The highest and lowest are different Cestors. If only one Cestor is eligible, it receives the favourable result alone; on a penalty-only card it is the lowest by default. If none is eligible, the card does nothing.</li>
      <li>“Ordinarily producing” means producing that resource this round before any Situation is applied. Additions are applied first, then doublings, then bans.</li>
      <li>Double educational progress (cards 009, 026, 042, 051) adds one extra step of progress, and a Lord still completes only one level per Development.</li>
      <li>Card 021 grants two Culture foundations. The second is always a duplicate that permanently fills one of the eight cells a City needs, so the AI declines it.</li>
      <li>Cards that name the Axisseer, Mist Vision, metropolitan shared foundations or construction waiting periods have no effect, or only partial effect, because those systems are not in the Playtest Edition (cards 074, 079, 092, 096, 104, 105, 106). On 078, every Lord on Solu counts as lacking Mist Vision.</li>
      <li>Fires and floods leave a Town its charter and a City its rank and Victory Point. When a card destroys foundations, the AI gives up duplicates first. Card 072 turns the removed Ghost Village's footprint into permanent Gnome territory, which nobody may enter, claim or develop.</li>
      <li>The Situations tab lists every card, how the simulator applies it, and, after a batch, how often each card fired and how often its favoured or penalised Cestor went on to win.</li></ul>
      <h3>The AI Cestors</h3><ul>${Object.entries(CC.AI.PERSONALITIES).map(([k, v]) => `<li><b>${k}</b>: ${v.desc}</li>`).join('')}</ul>`;
  }

  // ------------------------------------------------------------ boot
  initRules(); initArch(); initSituations(); initBatch(); initPlay();
})();
