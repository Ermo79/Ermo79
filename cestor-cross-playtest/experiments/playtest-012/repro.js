#!/usr/bin/env node
/* Reproduction and integrity check before extending the Playtest 011 batches.
   1. chk-R0-5150: G1 rules from seed 5150 vs Playtest 008 control games 151–155 (confirms per-game seeding is independent of the batch start).
   2. chk-A-5000 / chk-B-5000: Playtest 011 rules from seed 5000 vs Playtest 011 raw-A / raw-B games 1–5.
   3. After extension (if raw-A-ext / raw-B-ext exist): configuration compatibility, seed uniqueness/coverage, and data integrity. */
const fs = require('fs'), path = require('path');
const load = f => JSON.parse(fs.readFileSync(path.join(__dirname, f)));
const strip = g => JSON.stringify(Object.assign({}, g, { simVersion: null, rules: null }));
let ok = true; const say = s => console.log(s);
for (const [mine, ref, off, label] of [['raw-chk-R0-5150.json', '../playtest-008/raw-A.json', 150, 'G1 control, seeds 5150–5154'],
  ['raw-chk-A-5000.json', '../playtest-011/raw-A.json', 0, 'Playtest 011 A, seeds 5000–5004'], ['raw-chk-B-5000.json', '../playtest-011/raw-B.json', 0, 'Playtest 011 B, seeds 5000–5004']]) {
  const R = load(mine).games, A = load(ref).games; const same = R.filter((g, i) => strip(g) === strip(A[off + i])).length; ok = ok && same === R.length;
  say(`Reproduction, ${label}: ${same} of ${R.length} games identical in every field.`);
}
for (const k of ['A', 'B']) {
  const f = `raw-${k}-ext.json`; if (!fs.existsSync(path.join(__dirname, f))) continue;
  const old = load(`../playtest-011/raw-${k}.json`), ext = load(f);
  const cfgSame = JSON.stringify(old.config.rules) === JSON.stringify(ext.config.rules) && old.simVersion === ext.simVersion;
  const seeds = [...old.games, ...ext.games].map(g => g.seed), uniq = new Set(seeds).size, full = seeds.every((s, i) => s === 5000 + i);
  const bad = [...old.games, ...ext.games].filter(g => g.error || g.capped || g.winner == null || !g.players || g.players.length !== 4).length;
  const ok2 = cfgSame && uniq === 400 && full && bad === 0; ok = ok && ok2;
  say(`Integrity, condition ${k}: rules and simulator version identical to Playtest 011: ${cfgSame}; ${seeds.length} games, ${uniq} unique seeds, contiguous 5000–5399: ${full}; errors/capped/incomplete records: ${bad}.`);
}
process.exit(ok ? 0 : 1);
