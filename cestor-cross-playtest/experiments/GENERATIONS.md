# Cestor Cross playtest generations

This file classifies the AI playtesting program into **generations**. A new generation begins when the simulator's rules implementation changes in a way that alters results. The playtest folders themselves are preserved unchanged.

## Generation I: Playtests 001–007 (simulator `playtest-lab 2026-12-15`, experiments 001–007)

| Playtest | Topic | Location | Simulator version recorded |
|---|---|---|---|
| 001 | Baseline AI playtest | Claude Doc report (no folder) | `playtest-lab 2026-12-15` |
| 002 | Initiate production | `playtest-002/` | `… / experiment-002` |
| 003 | Early remote Citadel access | `playtest-003/` | `… / experiment-003` |
| 004 | Magical Initiate production adjustment | `playtest-004/` | `… / experiment-004` |
| 005 | Universal Initiate production | `playtest-005/` | `… / experiment-005` |
| 006 | Foundation construction cost | `playtest-006/` | `… / experiment-006` |
| 007 | Citadel exchange rate | `playtest-007/` | `… / experiment-007` |

These playtests were run **before the temporal corrections**. They implement Rulebook Playtest Edition 0.1 faithfully, as written. The conjuration and summoning-sickness differences are discrepancies between the written Rulebook and the PI's intended design, not implementation errors. They implement Rulebook Playtest Edition 0.1, with these two timing behaviours:

1. A conjuration counts the Development in which it begins as its first round. A Corner Lord therefore appears in the same Development it is begun, an Edge Lord one round later and a Face Lord two rounds later.
2. There is no summoning sickness: a Lord may move, negotiate and declare in the round in which it appears.

The PI's Formal Rulings of 15 December 2026 (Rulings R1 and 2) replace both behaviours. The exploratory counterfactuals in `audits-2026-12-temporal/` estimate how Generation I results differ:

- **Game length and late-game pace:** absolute game length and late-game municipal pace are overstated by about two rounds. The winner's 5th→10th City interval is shortened by about one round.
- **Early-game results:** first-Charter timing is unaffected, so early-game findings stand.
- **Class balance:** no detectable effect, so class-balance findings stand.
- **Condition comparisons:** comparisons between conditions within an experiment are probably sound in direction, but magnitudes must be re-measured in Generation II.

Generation I results stay valid records of the rules then in force. Do not overwrite them.

## Generation II: from 16 December 2026 (simulator `playtest-lab 2026-12-16 / generation-II`)

The Generation I simulator is preserved in `../versions/generation-I/`.

Generation II implements the PI's Formal Rulings of 15 December 2026 and the Generation II authorization: conjuration durations of 1/2/3 elapsed rounds, summoning sickness until the following round, educational intervals of 1/2/3 elapsed study Developments with no credit in the enrollment Development, educational commitment, and the Situation rules for education.

| Step | Status | Location |
|---|---|---|
| Corrected simulator | Done | `../js/`, tests in `../tests/` (20 passing; 4 more for the Playtest 008 setting) |
| Independent verification | Done | `generation-II-baseline/verification/` |
| New control baseline (G1–G6) | Done | `generation-II-baseline/` |
| Revalidation of 1·8, 1·10 and 2·6 | Done | `generation-II-baseline/REPORT.txt` §5 |

| Playtest | Topic | Location |
|---|---|---|
| Gen II baseline | Corrective implementation and baseline validation | `generation-II-baseline/` |
| 008 | Municipal acceleration (foundation limit per Development; 4 conditions, 1,600 games; experimental setting `foundationLimit`, default unlimited, not adopted) | `playtest-008/` (REPORT.txt) |
| 009 | Municipal production (municipalRate 75/50/25%, 450 games, screening; experimental setting `municipalRate`, default 100%, not adopted) | `playtest-009/` (REPORT.txt) |
| 010 | Municipal upkeep (Town 3 / City 5, 150 games, screening; experimental settings `townUpkeep`/`cityUpkeep`, default 0, not adopted) | `playtest-010/` (REPORT.txt) |
| 011 | Revised upkeep (Town 2 / City 5) ± construction allowance 8 (300 games, screening; existing settings, not adopted) | `playtest-011/` (REPORT.txt) |
| 012 | Municipal economy confirmation (upkeep 2/5 ± allowance 8 extended to 400 games; 500 new) | `playtest-012/` (REPORT.txt) |
| 013 | Institutional education and diversification (AI strategy screening, 300 games; experimental settings `aiEduStrategy`/`eduTrace`, default off, not adopted) | `playtest-013/` (REPORT.txt) |
| 014 | Educational timing and division of labor (diversification gated on two active Lords ± protected economic duties, 300 games, screening; experimental setting `eduGate`, default off, not adopted) | `playtest-014/` (REPORT.txt) |
| 015 | Educational rewards: Municipal Service (service AI ± production / upkeep reward, 450 games, screening; experimental settings `aiMuniService`/`muniServiceReward`, default off, not adopted; Playtest 014 accounting audit) | `playtest-015/` (REPORT.txt) |
| 015A | Developmental capacity diagnostic (observational: 150 archived reference games + 20 instrumented replays verified identical; trace setting `capTrace`, output only; no formal simulations) | `playtest-015a/` (REPORT.txt) |
| 015B | Conjuration scheduling and manpower availability (same-Development initiation after a Charter, 150 games, screening; experimental setting `charterConjure`, default off, not adopted; 10 reproduction games + 20 verified traced replays, not formal) | `playtest-015b/` (REPORT.txt) |
| 016 | Conjured Lords and institutional qualification (one Initiate Stamp at materialization, 150 games, screening; experimental setting `conjureStamp`, default off, not adopted; output-only trace `lordTrace`; 10 reproduction games + 150-game verified instrumented reference replay, not formal; Playtest 015B reporting clarifications) | `playtest-016/` (REPORT.txt) |
| 017 | Educational mastery and municipal advancement (mastery AI; Practitioner for Charter + Exemplar for City, or Exemplar for City only; 450 games, screening; experimental settings `aiEduStrategy:'mastery'`, `eduCharterReq`, `eduCityReq`, default off, not adopted; output-only trace `inactTrace`; 10 reproduction games + 150-game verified instrumented reference replay, not formal) | `playtest-017/` (REPORT.txt) |
| 018 | Early Lord availability and civilization-wide educational milestones (Lord capacity 2 + Charters; first City requires one Exemplar, with milestone AI; combined; 450 games, screening; experimental settings `lordCapBase`, `cityMilestone`, default off, not adopted; output-only trace `openTrace`; 10 reproduction games + 150-game verified instrumented reference replay, not formal) | `playtest-018/` (REPORT.txt) |
| 019 | The dual path to victory (living Exemplar qualifications score 1 VP each, removed on the Lord's death; thresholds 10/15/20; 450 games, screening; experimental setting `eduVP`, default off, not adopted; output-only trace `scoreTrace`; 10 reproduction games + 150-game verified instrumented reference replay, not formal) | `playtest-019/` (REPORT.txt) |
| 019A | Developmental diagnostic: integrating mastery into AI strategy (code audit and proposed victory-aware strategic architecture; descriptive analysis of archived PT019 B data; no simulations, no code change; awaiting PI authorization) | `playtest-019a/` (DIAGNOSTIC.txt) |
| C-PL | Engine compliance audit: protected board regions and placement (whole Citadel macrocoordinate 000 now protected from municipal construction; centralized zone map, invariant, renderer overlay; `legacyPlacement` reproduces archives; 600 archived PT019 games replayed output-only, all identical; no formal simulations) | `compliance-placement/` (REPORT.txt) |
| GEO | Comprehensive geographical compliance audit and engine correction (PI geometry: corner Institutions and 20 enrollment positions, 5x5 Citadel structure in an occupiable 56-cell marketplace, D4–F6 transportation areas with whole-Movement transfers, one-quadrant cores with edge spacing, desert unbuildable; centralized zone map and invariant; renderer colour system; browser/Node sort-comparator nondeterminism fixed; archives reproduced on the frozen engine; 600 archived PT019 games replayed output-only, all identical; no formal simulations) | `geography-audit/` (REPORT.txt) |
