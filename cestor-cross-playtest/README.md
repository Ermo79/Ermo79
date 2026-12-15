# Cestor Cross — AI Playtest Lab

A browser app where AI players play **Cestor Cross** by the *Official Rulebook, Playtest Edition 0.1* (with the Appendix A conventions). It uses card data from the *Archetype Master Matrix V2*. Use it to find balance problems and rule gaps before table playtesting.

## Run it

- **Browser:** open `index.html`. It needs no build step and no server.
- **Command line (Node 18+):**
  ```
  node cli/simulate.js --games 200 --shuffle --starter random   # batch statistics
  node cli/simulate.js --games 1 --log --seed 42                  # one full game log
  ```
  Options: `--players 2-4`, `--vp 10`, `--max 400`, `--sit neutral|stress`, `--pers Balanced,Builder,Warlord,Merchant`, `--arch` (adds per-Archetype tables).

## Tabs

| Tab | What it does |
| --- | --- |
| Watch a game | Shows all three board levels (Egi, Miasak, Solu). Step through a game one phase or one round at a time, or let it auto-play. Hover over a cell to inspect it. Click a Lord to see its card, education and plan. The full log can be filtered and downloaded. |
| Batch lab | Runs hundreds of AI games and reports win rates by class, personality, turn position, starting Stamp and Archetype. It also counts which abilities triggered and which never did, and writes automatic findings. Results export to CSV and JSON. |
| Archetypes | Shows all 27 cards from the master matrix, each with a wedge-ring diagram. |
| Rules & settings | Holds every provisional PLAYTEST number. Change one, then run a batch again to compare. This tab also lists how the engine interprets rules the rulebook leaves open. |

## Files

- `js/data.js`: generated from the master matrix xlsx. Change the matrix and regenerate this file; don't edit it by hand.
- `js/engine.js`: the rules engine (board, Law Zero, movement, education, conjuration, economy, charters and Cities, combat, abilities, Guardians and Situations).
- `js/ai.js`: the heuristic AI players. There are five personalities: Builder, Balanced, Warlord, Merchant and Trickster.
- `js/batch.js`: batch runner and statistics.
- `js/ui.js`, `css/app.css`, `index.html`: the browser interface.

## First findings (default rules, 4 Cestors, 200 games with random starting cards)

These come from AI behaviour, so treat them as leads to test at the table, not as verdicts.

1. **The late game snowballs.** A median game ends in about 22 rounds. The winner goes from its first City to 10 VP in about 5 rounds. Once a City produces all eight resources, a newly conjured Lord can found a village and finish a City in a single Development, because each foundation costs only 1 token.
2. **Starting class is unbalanced.** Faces win about 48% of their games; Corners and Edges win about 18%. Faces start on Miasak, beside the Citadel marketplace. Corners start in the far corners of Egi and Solu, several rounds away.
3. **Zero-production starts fall behind.** Edges and Faces whose Initiate Stamp produces 0 must study to Practitioner before their village produces anything.
4. **Conflict is rare.** Each game has about 4 attacks and almost no Lord deaths. Lords seldom end a move adjacent to an enemy, so many combat abilities and Guardians never trigger.
5. **There is a rule gap.** Foundations sit in the eight cells around the core, so a full City uses all of them. A "City-sponsored village with cores adjacent edge-to-edge" would need those same cells.

## Not included

- The genuine 120-card Situation deck is missing. By default the app uses neutral slips. An optional deck of clearly labelled **TEST** stress cards exists only to exercise the abilities that react to Situations; it is not canon.
- Metropolitan connections and the Axisseer (which the rulebook disables) are not simulated.
- All seats are AI players; there is no human seat yet.
