#!/usr/bin/env node
/* AI Playtest 015A — Developmental Capacity Diagnostic: analysis → analysis.txt. Observational; descriptive statistics.
   Part A: archived reference games (Playtest 014 raw-B = Playtest 015 R; 150 games, seeds 5000–5149).
   Part B: instrumented replay of seeds 5000–5019 (trace-20.json; verified identical in play, replay-verify.txt).
   Development rows of the terminal round are excluded from per-Development denominators (the final Development is cut
   short when a Cestor wins). Stages: S1 before own first Charter; S2 Charter → first City; S3 Cities 1–4; S4 Cities 5–9. */
const fs = require('fs'), path = require('path');
const LD = f => JSON.parse(fs.readFileSync(path.join(__dirname, f)));
const ARCH = LD('../playtest-014/raw-B.json').games, TR = LD('trace-20.json').games, M15 = LD('../playtest-015/raw-M.json').games;
const RES = ['Governance', 'Technology', 'Essence', 'Materials', 'Culture', 'Potential', 'Athleticism', 'Knowledge'];
const out = [], say = (...a) => out.push(a.join(' '));
const f1 = v => v == null || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1), f2 = v => v == null || Number.isNaN(v) ? '—' : v.toFixed(2), pc = (a, b) => b ? f1(100 * a / b) : '—';
const mean = a => a.length ? a.reduce((t, x) => t + x, 0) / a.length : null, sum = a => a.reduce((t, x) => t + x, 0);
function table(head, rows) { const w = head.map((h, i) => Math.max(String(h).length, ...rows.map(r => String(r[i]).length)));
  const line = r => r.map((c, i) => i === 0 ? String(c).padEnd(w[i]) : String(c).padStart(w[i])).join(' | '); say(line(head)); say(w.map(x => '-'.repeat(x)).join('-|-')); rows.forEach(r => say(line(r))); say(''); }
const STG = [1, 2, 3, 4], SN = { 1: 'S1 pre-Charter', 2: 'S2 Charter→City', 3: 'S3 Cities 1–4', 4: 'S4 Cities 5–9' };
const S = (p, k) => (p.stats && p.stats[k]) || 0;
// leader at a Development: VP ≥ every other Cestor's VP recorded in the same round's Development
function rowsOf(games, field) { const rows = [];
  for (const g of games) { const byR = {}; for (const p of g.players) for (const e of p.devLog) (byR[e[0]] = byR[e[0]] || []).push(e[5]);
    for (const p of g.players) for (const [i, e] of (p[field] || []).entries()) { if (e[0] >= g.rounds) continue; const vp = field === 'devLog' ? e[5] : e[12];
      rows.push({ g, p, e, won: g.winner === p.seat, lead: (byR[e[0]] || []).every(v => vp >= v) }); } }
  return rows; }

say('AI Playtest 015A — Developmental Capacity Diagnostic: analysis output');
say(`Part A: ${ARCH.length} archived reference games (${ARCH.length * 4} Cestors). Part B: ${TR.length} instrumented replays. Terminal-round Developments excluded.`); say('');
// ============================================================ PART A
say('==== PART A — ARCHIVED REFERENCE GAMES (150) ====');
const DR = rowsOf(ARCH, 'devLog');
const stRow = (rows, s) => rows.filter(r => r.e[1] === s);
table(['Stage', 'Cestor-Devs', 'Paid fdn/Dev', 'At cap 8 %', 'No placement %', 'Unused allowance/Dev', 'Allowance-retained tokens/Dev', 'Devs with retained %', 'Treasury after build', 'Unused Lord capacity/Dev', 'Devs unused cap %'],
  STG.map(s => { const r = stRow(DR, s); const unused = x => Math.max(0, x.e[10] - x.e[12].reduce((a, b) => a + b, 0) - x.e[11]);
    return [SN[s], r.length, f2(mean(r.map(x => x.e[2]))), pc(r.filter(x => x.e[2] >= 8).length, r.length), pc(r.filter(x => !x.e[2] && !x.e[3]).length, r.length), f2(mean(r.map(x => Math.max(0, 8 - x.e[2])))),
      f2(mean(r.map(x => x.e[7] || 0))), pc(r.filter(x => x.e[7] > 0).length, r.length), f1(mean(r.map(x => sum(x.e[4])))), f2(mean(r.map(unused))), pc(r.filter(x => unused(x) > 0).length, r.length)]; }));
say('Leaders (VP ≥ all others at that Development) vs trailing Cestors, all post-Charter Developments:');
table(['Group', 'Cestor-Devs', 'Paid fdn/Dev', 'At cap 8 %', 'No placement %', 'Treasury after build'], [['Leader', r => r.lead], ['Trailing', r => !r.lead], ['Eventual winner', r => r.won], ['Eventual non-winner', r => !r.won]].map(([n, f]) => {
  const r = DR.filter(x => x.e[1] >= 2 && f(x)); return [n, r.length, f2(mean(r.map(x => x.e[2]))), pc(r.filter(x => x.e[2] >= 8).length, r.length), pc(r.filter(x => !x.e[2] && !x.e[3]).length, r.length), f1(mean(r.map(x => sum(x.e[4]))))]; }));
// construction demand outcomes (engine measurement since Playtest 008: each settlement × missing type considered per Development)
const PS = ARCH.flatMap(g => g.players.map(p => Object.assign({ g }, p)));
const DEM = ['installed', 'resources', 'limit', 'placement', 'sponsorship', 'sponsorshipStudy', 'situation', 'other'];
say('Construction considerations (settlement × missing discipline per Development; each pair counted once per Development, first blocking cause):');
table(['Stage', 'Pairs', ...DEM.map(d => d + ' %')], STG.map(s => { const v = DEM.map(d => sum(PS.map(p => S(p, `dem_${d}_S${s}`)))), t = sum(v); return [SN[s], t, ...v.map(x => pc(x, t))]; }));
const IDL = ['resources', 'nothingMissing', 'placement', 'situation', 'sponsorship', 'education'];
say('Developments without any placement, by the engine classification (per chartered stage):');
table(['Stage', 'Idle Devs', ...IDL.map(d => d + ' %')], STG.map(s => { const v = IDL.map(d => sum(PS.map(p => S(p, `cIdle_${d}_S${s}`)))), t = sum(v); return [SN[s], t, ...v.map(x => pc(x, t))]; }));
// settlement pipeline
const SL = ARCH.flatMap(g => g.settlementsLog.map(s => Object.assign({ g }, s)));
const own = SL.filter(s => s.owner != null);
const vil = own.filter(s => s.founded != null), ch = own.filter(s => s.charteredAt != null), ci = own.filter(s => s.cityAt != null);
const atEnd = k => own.filter(s => s.removedAt == null && s.kind === k);
say(`Settlement pipeline (600 Cestors): settlements ${own.length} (${f2(own.length / 600)} per Cestor); chartered ${ch.length}; Cities ${ci.length}; removed ${own.filter(s => s.removedAt != null).length}.`);
say(`  Founding → Charter: ${f1(mean(ch.filter(s => s.founded != null).map(s => s.charteredAt - s.founded)))} rounds; Charter → City: ${f1(mean(ci.map(s => s.cityAt - s.charteredAt)))} rounds.`);
const endDem = k => atEnd(k).map(s => 8 - s.n);
say(`  At game end per Cestor: unchartered villages ${f2(atEnd('village').length / 600)} (missing ${f2(sum(endDem('village')) / 600)} foundations), Towns ${f2(atEnd('town').length / 600)} (missing ${f2(sum(endDem('town')) / 600)}), Cities ${f2(atEnd('city').length / 600)}, ghosts ${f2(atEnd('ghost').length / 600)}.`);
const tEnd = PS.map(p => sum(RES.map(r => p.treasury[r])));
say(`  Treasury at game end per Cestor ${f1(mean(tEnd))}; remaining installable demand (missing foundations in owned villages and Towns) ${f2(sum([...endDem('village'), ...endDem('town')]) / 600)} tokens at cost 1.`);
say(`  End treasury by discipline (mean): ${RES.map(r => r + ' ' + f1(mean(PS.map(p => p.treasury[r])))).join(', ')}.`);
say(`  Largest single discipline share of end treasury: ${pc(sum(PS.map(p => Math.max(...RES.map(r => p.treasury[r])))), sum(tEnd))}%.`);
say(`  Lifetime: gross production ${f1(mean(PS.map(p => S(p, 'produced'))))}, upkeep paid ${f1(mean(PS.map(p => S(p, 'upkeepPaid'))))}, construction spending ${f1(mean(PS.map(p => S(p, 'buildSpend'))))} per Cestor.`);
for (const s of [2, 3, 4]) { const r = stRow(DR, s); say(`  ${SN[s]}: municipal production ${f2(mean(r.map(x => x.e[9])))} per Dev against paid foundations ${f2(mean(r.map(x => x.e[2])))} per Dev.`); }
say('');
// ---- first conjuration reconciliation
const ini = p => { const e = p.devLog.find(e => e[11] > 0); return e ? e[0] : null; };
const gameMin = g => { const v = g.players.map(ini).filter(v => v != null); return v.length ? Math.min(...v) : null; };
say('First conjuration (archived PT014 B = PT015 R):');
say(`  Game-level earliest initiation (one value per game, min over 4 Cestors): ${f1(mean(ARCH.map(gameMin).filter(v => v != null)))}  ← PT014 "first conjuration begun in game" 9.4.`);
say(`  Per-Cestor initiation, Cestors that ever conjure (${PS.filter(p => ini(p) != null).length} of 600): ${f1(mean(PS.map(ini).filter(v => v != null)))}  ← PT014 per-Cestor and PT015 "first conjuration" 14.6.`);
const mat = p => { const b = (p.g.lordsLog || []).filter(l => l.owner === p.seat && l.born > 0).map(l => l.born); return b.length ? Math.min(...b) : null; };
say(`  Per-Cestor first materialization (lordsLog born > 0): ${f1(mean(PS.map(mat).filter(v => v != null)))}; first fully active round (Ruling 2: rests in its materialization round): ${f1(mean(PS.map(mat).filter(v => v != null).map(v => v + 1)))}.`);
say(`  Per-Cestor initiation relative to own first Charter: ${f1(mean(PS.filter(p => ini(p) != null && p.firstCharter != null).map(p => ini(p) - p.firstCharter)))} rounds (capacity = 1 + chartered settlements).`);
// ---- first-Stamp accounting check in PT015
{ const ps = M15.flatMap(g => g.players.map(p => Object.assign({ g }, p))), t = k => sum(ps.map(p => S(p, k)));
  const L = M15.flatMap(g => g.lordsLog), first = L.filter(l => Object.keys(l.eduAcq || {}).length && Object.entries(l.stamps).every(([i, v]) => !v || i in l.eduAcq)).length;
  const conjFirst = L.filter(l => l.born > 0 && Object.keys(l.eduAcq || {}).length && Object.entries(l.stamps).every(([i, v]) => !v || i in l.eduAcq)).length;
  say(`PT015 M accounting check: engine-time completions ${t('eduAcqDone')} = Lord-record objective Stamps ${sum(L.map(l => Object.keys(l.eduAcq || {}).length))}; first Stamps engine ${t('eduAcqDone_first')} = Lord records ${first} (conjured Lords ${conjFirst}; conjured completions ${t('eduAcqDone_conj')}); AI-side registered completions ${t('eduObjCompleted')}.`); say(''); }
// ============================================================ PART B
say('==== PART B — INSTRUMENTED REPLAY (20 games, seeds 5000–5019) ====');
const TP = TR.flatMap(g => g.players.map(p => Object.assign({ g }, p)));
const CAT = ['sponsorHome', 'sponsorCitadel', 'sponsorStudyTravel', 'enrolled', 'eduTravel', 'founding', 'citadel', 'combat', 'idleNoSite', 'other'];
say('Lord activity, Lord-rounds by primary activity (exclusive; resting Lords are not planned and are counted from rest records):');
const restBy = s => sum(TP.map(p => (p.g.lordsLog || []).filter(l => l.owner === p.seat && l.born > 0 && STG.includes(s)).length)) ;
table(['Stage', 'Lord-rounds', ...CAT.map(c => c + ' %')], STG.map(s => { const t = sum(TP.map(p => S(p, 'ct_lordRounds_S' + s))); return [SN[s], t, ...CAT.map(c => pc(sum(TP.map(p => S(p, `ct_lord_${c}_S${s}`))), t))]; }));
say(`Overlaps: sponsor also enrolled ${sum(TP.map(p => S(p, 'ct_overlap_sponsorEnrolled')))} Lord-rounds; sponsor travelling to Citadel ${sum(TP.map(p => S(p, 'ct_overlap_sponsorCitadel')))}; exchanger role assigned ${STG.map(s => SN[s].split(' ')[0] + ' ' + sum(TP.map(p => S(p, 'ct_role_exchanger_S' + s)))).join(', ')}.`);
say(`Summoning sickness: ${sum(TP.map(p => (p.g.lordsLog || []).filter(l => l.owner === p.seat && l.born > 0).length))} conjured Lords, one resting round each (not planned; excluded from the table).`);
const claims = sum(TP.map(p => S(p, 'ct_lord_founding')));
say(`Mean path MP to the founding site on founding Lord-rounds: ${f1(sum(TP.map(p => S(p, 'ct_claimDist'))) / claims)}.`); say('');
// post-build exclusive blockers
const TRW = rowsOf(TR, 'ctDev');
const K = ['sponsorship', 'situation', 'placement', 'resInsufficient', 'resReserved', 'resConvertibleNoCommerce', 'resConvertibleClosed', 'resConvertibleOther', 'allowance', 'declined'];
say('Open construction pairs after the construction step (settlement × missing discipline, exclusive first cause: sponsorship → Situation ban → no free ring cell → resources → allowance → declined):');
table(['Stage', 'Devs', 'Open pairs/Dev', ...K.map(k => k + ' %')], STG.map(s => { const r = TRW.filter(x => x.e[1] === s), o = sum(r.map(x => x.e[5].open)); return [SN[s], r.length, f2(o / Math.max(1, r.length)), ...K.map(k => pc(sum(r.map(x => x.e[5][k])), o))]; }));
table(['Stage', 'Devs', 'Allowance binding (affordable placeable pair left) %', 'Pairs left by allowance/Dev', 'Declined pairs', 'Devs with no open pair %', 'Treasury at build', 'Treasury after', 'Reserved for wants', 'Convertible units (3:1)', 'Unused Lord cap %', 'Pending waiting placement'],
  STG.map(s => { const r = TRW.filter(x => x.e[1] === s); return [SN[s], r.length, pc(r.filter(x => x.e[5].allowance > 0).length, r.length), f2(mean(r.map(x => x.e[5].allowance))), sum(r.map(x => x.e[5].declined)),
    pc(r.filter(x => !x.e[5].open).length, r.length), f1(mean(r.map(x => x.e[2]))), f1(mean(r.map(x => x.e[3]))), f1(mean(r.map(x => x.e[4]))), f1(mean(r.map(x => x.e[5].convertible))), pc(r.filter(x => x.e[10] > 0).length, r.length), sum(r.map(x => x.e[9]))]; }));
say(`Unused Lord capacity after construction, by reason: ${JSON.stringify(TRW.filter(x => x.e[10] > 0).reduce((o, x) => (o[x.e[11]] = (o[x.e[11]] || 0) + 1, o), {}))} (Developments).`);
const big = TRW.filter(x => x.e[1] >= 2 && x.e[3] >= 30), bigRes = big.filter(x => x.e[5].resInsufficient + x.e[5].resReserved + x.e[5].resConvertibleNoCommerce + x.e[5].resConvertibleClosed + x.e[5].resConvertibleOther > 0);
say(`Large treasury with a specific shortage: of ${big.length} post-Charter Developments ending with ≥30 tokens, ${bigRes.length} (${pc(bigRes.length, big.length)}%) still had a resource-blocked pair; of those, convertible but no Lord at the marketplace ${bigRes.filter(x => x.e[5].resConvertibleNoCommerce).length}, reserved ${bigRes.filter(x => x.e[5].resReserved).length}.`);
say('Leaders vs trailing (post-Charter Developments, trace):');
table(['Group', 'Devs', 'Open pairs/Dev', 'Sponsorship-blocked %', 'Resource-blocked %', 'Allowance-binding Devs %', 'No open pair %', 'Treasury after'], [['Leader', x => x.lead], ['Trailing', x => !x.lead]].map(([n, f]) => {
  const r = TRW.filter(x => x.e[1] >= 2 && f(x)), o = sum(r.map(x => x.e[5].open)), res = sum(r.map(x => x.e[5].resInsufficient + x.e[5].resReserved + x.e[5].resConvertibleNoCommerce + x.e[5].resConvertibleClosed + x.e[5].resConvertibleOther));
  return [n, r.length, f2(o / r.length), pc(sum(r.map(x => x.e[5].sponsorship)), o), pc(res, o), pc(r.filter(x => x.e[5].allowance > 0).length, r.length), pc(r.filter(x => !x.e[5].open).length, r.length), f1(mean(r.map(x => x.e[3])))]; }));
// sites
const SI = TP.flatMap(p => (p.ctSites || []).map(e => ({ p, e }))).filter(x => x.e[0] < x.p.g.rounds || true);
const ns = SI.filter(x => x.e[2] === 0), nc = SI.filter(x => x.e[2] === 1);
say(`Founding-site enumeration (every anchor on the three levels; legal = empty claimable footprint, 8 buildable ring cells, no settlement core within 4):`);
table(['Event', 'Count', 'Legal sites (mean)', 'Reachable (mean)', 'Reachable ≤40 MP (mean)', 'Events with 0 legal %', 'Legal but none reachable %', 'Reachable but none ≤40 %'], [['Free Lord finds no site', ns], ['New founding task', nc]].map(([n, r]) =>
  [n, r.length, f1(mean(r.map(x => x.e[3]))), f1(mean(r.map(x => x.e[4]))), f1(mean(r.map(x => x.e[5]))), pc(r.filter(x => !x.e[3]).length, r.length), pc(r.filter(x => x.e[3] && !x.e[4]).length, r.length), pc(r.filter(x => x.e[4] && !x.e[5]).length, r.length)]));
say(`No-site events by stage: ${STG.map(s => SN[s].split(' ')[0] + ' ' + ns.filter(x => x.e[1] === s).length).join(', ')}; by Lord class: ${['Face', 'Edge', 'Corner'].map(c => c + ' ' + ns.filter(x => x.e[6] === c).length).join(', ')}.`);
say(`Citadel: marketplace full on ${sum(TP.map(p => S(p, 'marketFull')))} Lord-rounds; waiting rounds ${sum(TP.map(p => S(p, 'marketWaitRounds')))}.`);
say('');
say('==== SUPPLEMENTARY ====');
say('Lord capacity by stage (archived, per Cestor-Development after construction):');
table(['Stage', 'Capacity', 'Living Lords', 'Pending conjurations', 'Unused', 'Lords as % of capacity'], STG.map(s => { const r = stRow(DR, s), cap = mean(r.map(x => x.e[10])), liv = mean(r.map(x => sum(x.e[12]))), pen = mean(r.map(x => x.e[11]));
  return [SN[s], f2(cap), f2(liv), f2(pen), f2(mean(r.map(x => Math.max(0, x.e[10] - sum(x.e[12]) - x.e[11])))), f1(100 * liv / cap)]; }));
{ const L = ARCH.flatMap(g => g.lordsLog.filter(l => l.born > 0)); say(`Conjured Lords by class (archived): ${['Corner', 'Edge', 'Face'].map(c => c + ' ' + pc(L.filter(l => l.cls === c).length, L.length) + '%').join(', ')} of ${L.length} (the AI conjures the shortest-duration template first).`); }
const AB = ['Supplies of Tomorrow', 'Possible Made Practical', 'Manifestation of the Unmade'];
say(`Construction/economic ability activations per game (archived): ${AB.map(n => n + ' ' + f2(sum(ARCH.map(g => sum(Object.entries(g.abilityUse || {}).filter(([k]) => k.includes(n)).map(([, v]) => v)))) / ARCH.length)).join('; ')}.`);
{ const r = TRW.filter(x => x.e[1] === 2); say(`S2 stranded conversion (trace): convertible-but-no-marketplace pairs ${f2(sum(r.map(x => x.e[5].resConvertibleNoCommerce)) / r.length)} per Development; Developments with at least one ${pc(r.filter(x => x.e[5].resConvertibleNoCommerce > 0).length, r.length)}%; insufficient-total pairs ${f2(sum(r.map(x => x.e[5].resInsufficient)) / r.length)} per Development.`); }
{ const r = stRow(DR, 4); say(`S4 allowance-retained tokens (archived): ${f1(sum(r.map(x => x.e[7] || 0)) / 600)} per Cestor over the game (deferred, not lost: a retained pair is installable in the next Development).`); }
fs.writeFileSync(path.join(__dirname, 'analysis.txt'), out.join('\n') + '\n'); console.log(out.join('\n'));
