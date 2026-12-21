# Temporal implementation audits (December 2026)

These pre-correction audits are in the Generation I research archive (see `../GENERATIONS.md`). The PI commissioned them before Playtest 008.

| Folder | Audit | Status |
|---|---|---|
| `01-summoning-sickness/` | Newly conjured Lords acting in their round of appearance; premature production of new municipal assets | Delivered; followed by Ruling 2 and Ruling 3 |
| `02-conjuration/` | Conjuration durations, capacity and lifecycle | Delivered; followed by Rulings R1–R4 |
| `03-education/` | Educational timing (Initiate, Practitioner and Exemplar at all eight Institutions) | Delivered; questions Q1–Q4 open |
| `04-temporal-mechanics/` | Situation durations, marketplace, Declaration and Resolution, ability frequency, temporary modifiers, production and victory timing | Delivered; questions Q5 and T1 open |
| `PI-RULINGS-2026-12-15.md` | Record of the PI's Formal Rulings and Audit Authorization | — |

**Important correction.** The education audit (`03-education/REPORT.txt`, §0) corrects reports 01 and 02. Those reports call the conjuration timing and the missing summoning sickness "implementation discrepancies". In fact, both behaviours follow Rulebook Playtest Edition 0.1 as written. They are errors only relative to the PI's later rulings. Reports 01 and 02 are kept as delivered.

**Errata (Generation II).** The education audit (§6) and the temporal-mechanics audit list "study abandonment on leaving the slot" as a latent gap. That was wrong. The Generation I engine already ended enrollment immediately when a Lord left its slot, and returning never restored progress. See `../generation-II-baseline/REPORT.txt` §0.

## Reproducing

All scripts are read-only diagnostics. They load the simulator from `../../js/`, wrap engine and AI functions at runtime, and never modify simulator files. Each run uses the Playtest 007 A1 configuration (Citadel 3:1, foundation cost 1) or B1 configuration (3:1, cost 2), with seeds 5000–5399. In observe mode the runs reproduce `../playtest-007/raw-A1.json` and `raw-B1.json` game for game (400/400 each).

Run the commands from this folder (`experiments/audits-2026-12-temporal`).

```
node 01-summoning-sickness/audit-summoning.js observe|enforce <cost> <games>
node 01-summoning-sickness/compare.js
node 02-conjuration/conj-audit.js observe|fulldur|sick|both <cost> <games>
node 02-conjuration/conj-cmp.js
node 03-education/edu-audit.js observe|edushift|fulldur,sick|edushift,fulldur,sick <cost> <games>
node 03-education/edu-cmp.js
node 03-education/edu-ex.js
node 04-temporal-mechanics/temporal-audit.js <cost> <games>
```

**Warning:** each audit script writes its JSON output to its `results/` folder. Running one overwrites the archived file for that mode and cost. After a test run with fewer games, restore the archived files with `git checkout -- <folder>/results`.

The counterfactual modes (`enforce`, `fulldur`, `sick`, `both`, `edushift`) are **exploratory**. They apply the clarified rules through wrappers, and the AI is not aware of the rules. They are not authorized playtests.
