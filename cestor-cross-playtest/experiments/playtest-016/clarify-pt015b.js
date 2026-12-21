#!/usr/bin/env node
/* AI Playtest 016 — clarification of Playtest 015B reporting issues from existing archived data only (no simulation).
   1. Foundation and commerce denominators. 2. Playtest 015A versus 015B "no demand" percentages. → clarify-pt015b.txt */
const fs = require('fs'), path = require('path'), LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f))).games;
const R = LD('../playtest-014/raw-B.json'), A = LD('../playtest-015b/raw-A.json'), TR = LD('../playtest-015a/trace-20.json'), TA = LD('../playtest-015b/trace-A-20.json');
const out = [], say = (...a) => out.push(a.join(' ')), S = (p, k) => (p.stats && p.stats[k]) || 0, sum = a => a.reduce((t, x) => t + x, 0);
const f2 = v => v.toFixed(2), f1 = v => v.toFixed(1), pc = (a, b) => b ? (100 * a / b).toFixed(1) : '—';
const ps = G => G.flatMap(g => g.players.map(p => Object.assign({ g }, p)));
say('Playtest 015B reporting clarifications (archived data only; no new simulation).'); say('');
say('1. FOUNDATION DENOMINATORS');
for (const [k, G] of [['R', R], ['A', A]]) { const P = ps(G), rows = P.flatMap(p => p.devLog.filter(e => e[0] < p.g.rounds).map(e => ({ p, e }))), post = rows.filter(x => x.e[1] >= 2);
  const term = P.flatMap(p => p.devLog.filter(e => e[0] >= p.g.rounds));
  say(`${k}: paid foundations per Cestor (engine total, whole game incl. terminal Development) ${f2(sum(P.map(p => S(p, 'paidFound'))) / 600)}; = construction expenditure ${f2(sum(P.map(p => S(p, 'buildSpend'))) / 600)} tokens at cost 1` +
    ` (rebuilds ${f2(sum(P.map(p => S(p, 'rebuildSpend'))) / 600)});`);
  say(`   of which in post-Charter non-terminal Developments ${f2(sum(post.map(x => x.e[2])) / 600)}, pre-Charter ${f2(sum(rows.filter(x => x.e[1] === 1).map(x => x.e[2])) / 600)}, terminal Development ${f2(sum(term.map(e => e[2])) / 600)};`);
  say(`   post-Charter non-terminal Developments per Cestor ${f2(post.length / 600)}; rate = ${f2(sum(post.map(x => x.e[2])) / 600)} / ${f2(post.length / 600)} = ${f2(sum(post.map(x => x.e[2])) / post.length)} per Development.`); }
say('The per-Development rate (post-Charter, terminal excluded) and the per-Cestor total use different denominators: A reaches its');
say('first Charter at the same time but has fewer post-Charter Developments per Cestor (games 0.29 rounds shorter, n.s.), so a higher rate does');
say('not translate one-for-one into more foundations per game. Both are correct for their stated denominators.'); say('');
say('2. COMMERCE DENOMINATORS');
for (const [k, G] of [['R', R], ['A', A]]) { const P = ps(G);
  say(`${k}: Citadel exchanges per Cestor ${f2(sum(P.map(p => S(p, 'citadelExchanges'))) / 600)} (physical ${f2(sum(P.map(p => S(p, 'exPhysical'))) / 600)}, remote ${f2(sum(P.map(p => S(p, 'exRemote'))) / 600)}; pre-Charter ${f2(sum(P.map(p => S(p, 'exPreCharter'))) / 600)} + post-Charter ${f2(sum(P.map(p => S(p, 'exPostCharter'))) / 600)});` +
    ` per game ${f2(sum(G.map(g => (g.stats && g.stats.citadelExchanges) || 0)) / 150)}.`);
  say(`   Private trades: per Cestor ${f2(sum(P.map(p => S(p, 'trades'))) / 600)} (each trade counted for both parties); per game ${f2(sum(G.map(g => (g.stats && g.stats.trades) || 0)) / 150)} (each trade once).`); }
say('Playtest 015B "Citadel exchanges per Cestor" used the per-Cestor physical count (remote exchange is disabled, so physical = all);');
say('Playtest 015 reported Citadel exchanges and private trades per game. Per game = 4 × per Cestor for exchanges and 2 × per Cestor for trades.'); say('');
say('3. "NO DEMAND" PERCENTAGES: PLAYTEST 015A (S3 65%) VERSUS PLAYTEST 015B (S3 34.4% R)');
say('015A: trace measure, after the construction step — no open settlement × missing-discipline pair remains (all demand met).');
say('015B: engine classification cIdle_nothingMissing — Developments with no installation at all in which nothing was missing');
say('      before construction (i.e., nothing to build from the start), divided by all stage Developments (terminal included).');
for (const [k, T] of [['R (015A trace)', TR], ['A (015B trace)', TA]]) { const P = ps(T);
  for (const s of [3, 4]) { const rows = P.flatMap(p => (p.ctDev || []).filter(e => e[0] < p.g.rounds && e[1] === s).map(e => ({ p, e })));
    const dl = P.flatMap(p => p.devLog.filter(e => e[0] < p.g.rounds && e[1] === s));
    const noOpen = rows.filter(x => !x.e[5].open).length, built = rows.filter(x => !x.e[5].open && x.e[3] !== x.e[2]).length;
    say(`  ${k} S${s}: Developments ${rows.length}; no open pair after construction ${pc(noOpen, rows.length)}%;` +
      ` engine nothing-missing idle ${pc(sum(P.map(p => S(p, 'cIdle_nothingMissing_S' + s))), sum(P.map(p => S(p, 'cDev_S' + s))))}%; no placement ${pc(dl.filter(e => !e[2] && !e[3]).length, dl.length)}%.`); } }
say('The two measures answer different questions: 015A counts Developments that ended with demand exhausted (often after');
say('installing the last missing foundations); 015B counts Developments that began with nothing to build. Both are valid;');
say('the 015A figure is the upper ("demand exhausted by the end of the Development") and the 015B figure the lower ("no');
say('demand at all") bound. Neither changes the 015B conclusions.');
fs.writeFileSync(path.join(__dirname, 'clarify-pt015b.txt'), out.join('\n') + '\n'); console.log(out.join('\n'));
