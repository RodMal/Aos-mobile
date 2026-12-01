# GHB 2026-27 battleplans: implementation spec

Source: the owner's copy of the 12 battleplan cards (PDF, not stored in this repo). Everything below is paraphrased: numbers, timing and conditions are exact, the prose is ours. Ability names are the cards' own.

## Reading the layouts

- Board 60 x 44 in, origin top-left, x right, y down (as `data/maps/*.json`). Cards print the board at a few different orientations; all positions below are already in app orientation, i.e. the card drawn as printed with the 4 x 4 grid of 15 x 11 in cells (vertical lines at x = 15, 30, 45; horizontal at y = 11, 22, 33). The compass marker on each card shows N in a corner; it does not change the grid and can be ignored.
- Positions are read off the printed icons and are accurate to about 1.5 in. "Quarter cell" means snap to multiples of 3.75 x 2.75 in if you need a grid; the existing Into the Fire terrain file uses free positions and so may these.
- Terrain icon kinds (map to `data/terrain` kinds): **Obscuring** = `outcrop` (cover, obscuring); **Place of Power** = `spire`; **Area/Obstacle** = `ruin`. The cards show a large and a small icon size. Small icons are a smaller footprint (about 3 x 3 in), large ones about 7 x 4 in for ruins and obscuring pieces and 5 x 5 for spires; these are approximations like the existing file.
- Objective kinds: Sun Seekers (yellow, `sun-seekers`), Golden Lions (red, `golden-lions`), Scions of the Comet (purple, `scions-of-the-comet`), Heldenhain (black crossed hammers, `heldenhain`). The cards call the purple one only by its icon; BSData-parser uses `scions-of-the-comet`.
- "Attacker" is player 0, as in the app. Territory sides are listed per plan as cell rectangles. Neutral territory is everything not listed.
- Every card reads cleanly. Parts that are approximate, not unreadable: icon sizes, and the exact footprints. Nothing on any card was unreadable. The header of Caverns of Slaughter has the year stamp clipped; irrelevant.

Common terms, same on all plans: **control** is the existing objective control; **underdog** is `underdog(state)` (rule I4; if nobody is the underdog, "if you are the underdog" is false for both). "End of each of their turns" means the player whose turn is ending scores. "Start of battle round" abilities happen after priority and CP are settled (the existing round-start hook). Ties between players in "more objectives than your opponent" score nothing.

## Comparison with BSData-parser map files

Checked read-only against `packages/aos-maps/maps/ghb-2026-27-*.json` (all 12 present, board 60 x 44, none flagged placeholder). **Result: every objective position and kind, and every territory polygon, matches the cards (within reading accuracy).** One trap, though:

- **Side labels are not consistent.** In BSData-parser, side `A`/`B` do not mean attacker/defender. The attacker's territory is `B` in Into the Fire, Avalanche of Ash, Bloodstained Coasts, What's Yours Is Ours, Hidden Under Ash-Clouds, Warped Ruins, Treacherous Ground, Escape from the Coast and Power of the Realms, but `A` in Caverns of Slaughter, Curse of the Gnaw and Seize the Embers. In the app, `scenario.sides` already maps player to side (`src/engine/scenario.ts`: attacker takes `attackerSide`), and Into the Fire's rules assume player 0 = side `B`. B1 must therefore record, per map, which side is the attacker (suggested: swap labels while porting so the attacker is always `B`, and keep the geometry unchanged), then check with a test that each plan's attacker territory is the one listed below.
- Objective ids differ in shape: most plans use `golden-lions-1/-2`, `sun-seekers-1/-2`; Into the Fire uses `golden-lions-1/-2` and `sun-seekers`, and Caverns of Slaughter, Curse of the Gnaw and Power of the Realms have one of a kind without suffix. Rules below refer to objectives by kind and position, so code should look up by `kind`.
- Objective control radius 3.79 in everywhere (unchanged).
- BSData-parser maps carry no terrain; the app's `data/terrain/<id>.json` files are authored from the layouts below.

## 1. Into the Fire (exists)

Implemented in `src/rules/battleplans/index.ts`, map `data/maps/into-the-fire.json`, terrain `data/terrain/into-the-fire.json`. Twist: both armies have Secure the Gateway; the underdog also has Determined Defenders. Scoring: 3 for 1+ objective, a further 3 for 2+, 4 for more than the opponent. Layout matches the existing terrain file to within 1-2 in (card positions: ruins at about (15,3), (37.5,11), (22.5,33), (45,38.5); outcrops (22.5,16.5), (37.5,27.5); spires (52,15), (7.5,29)). Attacker territory: cells x 0-30, y 11-33 plus x 0-15, y 0-11. Defender: x 30-60, y 11-33 plus x 45-60, y 33-44. Objectives: Sun Seekers (30,5.5), Golden Lions (15,22) and (45,22), Scions (30,22), Heldenhain (30,38.5). No changes needed; B1 must keep the hashes identical.

## 2. Bloodstained Coasts (Table 1) - id `bloodstained-coasts`

**Twist** (from the second battle round, both players): two abilities.

- _Emberstone Cache_: once per turn per army, in your hero phase. Target: a friendly unit contesting an objective you control. Effect: the target gains one emberstone sliver (a per-unit counter, cleared if the unit dies).
- _Emberstone-Augmented Weapons_: any combat phase (shooting or fight). Target: a friendly unit that charged this turn and has at least one sliver. Choose one for the rest of the turn: +1 to hit rolls, or +1 to wound rolls, for the target's combat attacks (a combat attack is any attack made in shooting or fight; both are "combat" here). Then clean-up: if you are the underdog, remove all slivers from the target only; otherwise remove all slivers from every friendly unit.

**Scoring** (end of own turn): 3 for 1+ objective; 3 more for 2+; in battle round 1 only, 4 for more objectives than the opponent; from round 2, instead, 4 if you control an objective that the opponent controlled at the start of this turn (a snapshot of control taken at turn start is needed).

**Layout.** Attacker territory: x 15-60, y 0-22. Defender: x 15-60, y 22-44. x 0-15 is neutral. Objectives: Golden Lions (46,11) and (46,33); Sun Seekers (30,17) and (30,27.5); Scions (15,22); Heldenhain (46,22).
Terrain: ruin large (30,6); obscuring large (15,11); ruin large (30,39); obscuring large (15,33.5); obscuring large (37,22); Place of Power large (6.5,22); Place of Power small (22.5,22.5); obscuring small (54,22).

## 3. Avalanche of Ash (Table 1) - id `avalanche-of-ash`

**Twist.** If you are the underdog you must use _Collapsing Pass_ (once per battle round, at the start of the round). Declare: every objective on the battlefield is a target; then pick one target as the focus. Effect: roll one dice per target; add 1 for each unit, friendly or enemy, contesting that target; if the target is the focus, the underdog may add 3 or subtract 3. A target whose total is 8 or more is removed from the battlefield for the rest of the game. (Mandatory for the underdog; the NPC must choose focus and +/-3 sensibly.)

**Scoring**: 3 for 1+ objective; 3 more for 2+; 4 for more than the opponent; 3 if at most one objective remains on the battlefield and you control a non-Faction-Terrain terrain feature within enemy territory (use the existing `terrainController`; the card says "within enemy territory", so require the feature's centre to lie in enemy territory; awaiting ruling) ; 7 if no objectives remain and you control more non-Faction-Terrain features than the opponent. The two terrain scores are in addition to the objective scores where those apply (with no objectives the first three score nothing anyway). If one objective remains, the 3-point terrain score and the objective scores can both apply.

**Layout.** Attacker: x 0-30, y 0-33. Defender: x 30-60, y 11-44. Neutral: x 30-60, y 0-11 and x 0-30, y 33-44. Objectives: Golden Lions (15,11) and (45,33); Heldenhain (30,11); Sun Seekers (45,11) and (15,33); Scions (30,33).
Terrain: ruin large (22,6); Place of Power small (37.5,3.5); obscuring small (7.5,22); obscuring large (22.5,22); obscuring large (37.5,22); obscuring small (52.5,22); Place of Power small (22.5,38.5); ruin large (37.5,38.5).

## 4. Caverns of Slaughter (Table 1) - id `caverns-of-slaughter`

**Twist.** Hidden passage tokens are placed on non-Faction-Terrain terrain features.

- _Shifting Passages_ (underdog only, once per battle round at round start): pick 2 non-Faction-Terrain terrain features; remove all hidden passage tokens from the battlefield, then give each of the 2 a token.
- _Navigate the Tunnels_ (both players, once per turn per army, in your movement phase): pick a friendly unit wholly within 6 in of a terrain feature that has a token. Remove it and set it up again wholly within 6 in of a different terrain feature with a token and more than 9 in from all enemy units. (The card says nothing more, so the unit may still move normally in the same phase, and the set-up point must be legal as usual; record as awaiting ruling.)

**Scoring**: 3 for 1+ objective; 3 more for 2+; 4 if you control any pair of objectives (read literally: at least one pair of objectives of the same kind, i.e. both Golden Lions or both Sun Seekers; Scions has no pair. Record this as awaiting ruling).

**Layout.** Attacker: x 0-30, y 11-33. Defender: x 30-60, y 11-33. Neutral: the top strip y 0-11 and bottom strip y 33-44. Objectives: Golden Lions (15,11) and (30,33); Sun Seekers (30,11) and (45,33); Scions (30,22).
Terrain: obscuring small (7.5,5.5); Place of Power small (37.5,5.5); ruin large (52.5,11); obscuring large (20.5,21.5); obscuring large (39,21.5); ruin large (7.5,32); Place of Power small (22.5,38); obscuring small (52.5,38).

## 5. What's Yours Is Ours (Table 1) - id `whats-yours-is-ours`

**Twist.** The _coveted pair_ is the pair of Golden Lions objectives while the battle round number is odd, and the pair of Sun Seekers while it is even. If you are the underdog you can use _All the Rage_ (once per battle round, at round start): pick a pair of objectives (Lions or Suns); for the rest of the round that pair is coveted instead of the other.

**Scoring**: 3 for 1+ objective; 3 for controlling both objectives of the coveted pair; 4 for more objectives than the opponent.

**Layout.** Attacker: x 0-30, y 0-22 plus x 45-60, y 0-11. Defender: x 0-30, y 22-44 plus x 45-60, y 33-44. Neutral: x 30-45 all y, and x 45-60, y 11-33. Objectives: Sun Seekers (45,11) and (45,33); Golden Lions (15,22) and (45,22); Scions (30,22). No Heldenhain.
Terrain: ruin large (37.5,5.5); obscuring large (15,11.5); obscuring large (6.5,22.5); Place of Power small (22.5,22.5); obscuring small (37.5,22.5); Place of Power large (52.5,23); obscuring large (15,33.5); ruin large (37.5,39).

## 6. Hidden Under Ash-Clouds (Table 1) - id `hidden-under-ash-clouds`

**Twist.** At the start of each battle round the underdog chooses whether the ash-clouds are _low-lying_ for that round; with no underdog they are low-lying. A passive ability, _Rolling Ash-Clouds_, applies while they are low-lying:

- units and manifestations cannot be set up in neutral territory;
- they cannot end a move in neutral territory unless the move started wholly in neutral territory;
- a model or manifestation is not visible to another model more than 3 in away unless a straight line can be drawn between points on their bases that does not cross neutral territory.

**Scoring**: 3 for 1+ objective; 3 more for 2+; 4 for more than the opponent.

**Layout.** Attacker: x 0-60, y 0-11 plus x 0-15 and x 45-60 for y 11-22. Defender: x 0-60, y 33-44 plus x 0-15 and x 45-60 for y 22-33. Neutral: the middle block x 15-45, y 11-33. Objectives: Golden Lions (37.5,11) and (22.5,33); Sun Seekers (15,22) and (45,22); Scions (30,22).
Terrain: Place of Power large (7.5,11.5); ruin large (22.5,14); ruin large (46.5,11.5); obscuring small (37.5,17.5); obscuring small (22.5,26.5); ruin large (37.5,30); ruin large (13,33.5); Place of Power large (53,33.5).

Implementation note: the neutral-territory polygon must be derived (board minus both territories). Visibility needs a hook in the existing line-of-sight code (the same place Obscuring terrain is applied); the NPC's movement and deployment filters must respect the setup and end-of-move limits.

## 7. Warped Ruins (Table 2) - id `warped-ruins`

**Setup rule.** Each non-Faction-Terrain terrain feature must be set up within 12 in of at least one other non-Faction-Terrain feature (all printed layouts already satisfy this; it matters for randomised or user-edited layouts, and for a check in the terrain-setup code).

**Twist.** The underdog must use _Spreading Warpfire_ (once per battle round, at round start). Declare: if no feature is flaming, pick any non-Faction-Terrain feature; otherwise pick a non-Faction-Terrain feature that is not flaming and is within 12 in of a flaming one. Effect: the target is flaming for the rest of the battle; then every unit, friendly and enemy, within 6 in of any flaming feature suffers D3 mortal damage (each unit once, not once per feature).

**Scoring**: 3 for 1+ objective; 3 for controlling any pair of objectives (read literally as in Caverns: two objectives of the same kind; awaiting ruling); 4 for more than the opponent.

**Layout.** Attacker: x 0-60, y 0-22. Defender: x 0-60, y 22-44. No neutral territory. Objectives: Sun Seekers (22.5,11) and (37.5,33); Golden Lions (37.5,11) and (22.5,33); Heldenhain (15,22); Scions (45,22).
Terrain: ruin large (11,11); obscuring large (49,11); obscuring small (7.5,22); obscuring large (23,22); Place of Power small (37.5,22); Place of Power large (54,22); ruin large (11,33); obscuring large (49,33).

## 8. Curse of the Gnaw (Table 2) - id `curse-of-the-gnaw`

**Twist.** The _instability level_ starts at 1. Each time either player uses the existing _Activate Place of Power_ ability, it rises by 1, to a maximum of 6. After deciding who takes the first turn, the underdog can use _Echoes of Blight City_ (once per battle round, at round start): pick an objective; each unit, friendly and enemy, contesting it takes mortal damage equal to the instability level; then the level resets to 1. (The ability is "once per round, start of round" but the wording about "after deciding who goes first" means the round start is after priority; use the same hook as other round-start abilities.)

**Scoring**: 3 if you control the Golden Lions objective; 3 if you control the Sun Seekers objective; 4 for more objectives than the opponent (all four objectives count here, including Scions and Heldenhain).

**Layout (staircase).** Per 15 x 11 cell, rows top to bottom, columns left to right: row 0: neutral, defender, defender, defender; row 1: attacker, neutral, defender, defender; row 2: attacker, attacker, neutral, defender; row 3: attacker, attacker, attacker, neutral. Objectives: Golden Lions (15,11); Heldenhain (22.5,22); Scions (37.5,22); Sun Seekers (45,33).
Terrain: Place of Power large (9,16); obscuring small (22.5,14.5); ruin large (31,11); ruin large (46,11); obscuring small (37.5,28); Place of Power large (52.5,27); ruin large (13,32.5); ruin large (28.5,32).

## 9. Seize the Embers (Table 2) - id `seize-the-embers`

**Twist.** Both players can use two abilities; units can carry an _emberstone nugget_ (a per-unit marker, lost on death).

- _Search the Ruin_: at the end of your turn, target a friendly unit that has no nugget and is contesting a Sun Seekers objective. It gains a nugget. If you are the underdog, the target may immediately move up to 6 in, but cannot end that move in combat. The target cannot use _Back to Base Camp_ or _Power Through_ for the rest of the turn.
- _Back to Base Camp_: once per turn per army, at the end of your turn. Target: a friendly unit with a nugget that was not set up this turn and is contesting a Golden Lions objective. Remove its nugget.
- _Power Through_ is referred to by the card but not defined on it; treat as the Seraphon-style ability only if the engine has it, otherwise ignore the reference (record in decisions).

**Scoring**: 3 for 1+ objective; in battle round 1 only, 3 more for 2+; from round 2, 3 if you used _Back to Base Camp_ this turn (instead of the 2+ rule); 4 for more than the opponent.

**Layout.** Attacker: x 0-15, y 0-22 plus x 0-45, y 22-44. Defender: x 15-60, y 0-22 plus x 45-60, y 22-44. No neutral. Objectives: Sun Seekers (15,11) and (45,33); Golden Lions (45,11) and (15,33); Heldenhain (30,22).
Terrain: obscuring small (7,5.5); ruin large (22.5,16); obscuring large (36,11); Place of Power small (12,22); Place of Power small (49,22); ruin large (37.5,27.5); obscuring large (23.5,32.5); obscuring small (52.5,39).

## 10. Treacherous Ground (Table 2) - id `treacherous-ground`

**Twist.** At the start of the battle all objectives are _stable_ (a boolean per objective).

- _Tread Carefully_: both players must use it, once per battle per army, at the start of the first battle round. Pick an objective within friendly territory; it is no longer stable. (A player with no objective in own territory picks nothing; note that by the layout below each player has at least one.)
- _Violent Tremor_: from the second battle round onwards, if you are the underdog, once per battle round at round start: pick a pair of objectives where one is stable and the other is not; the stable one stops being stable and the other becomes stable. (If the pair is not one stable and one unstable, the pick is invalid.)

**Scoring**: as the standard 3 / 3 / 4, but counting only stable objectives, both for "control at least 1", "2 or more" and the comparison.

**Layout.** Attacker: x 0-60, y 0-11 plus x 15-45, y 11-22. Defender: x 0-60, y 33-44 plus x 15-45, y 22-33. Neutral: x 0-15 and x 45-60, y 11-33. Objectives: Sun Seekers (15,11) and (45,11); Scions (7.5,22); Heldenhain (52.5,22); Golden Lions (15,33) and (45,33).
Terrain: ruin large (6,11); obscuring large (25,11.5); obscuring small (52.5,5.5); Place of Power small (22.5,22); Place of Power small (37.5,22); obscuring large (34.5,33); ruin large (53.5,33); obscuring small (7.5,38.5).

## 11. Escape from the Coast (Table 2) - id `escape-from-the-coast`

**Twist.** If you are the underdog you can use _To the Ships!_ (once per battle round, at round start): pick the Heldenhain objective or a Sun Seekers objective; remove it from the battlefield (for the rest of the game; removal is as in Avalanche of Ash).

**Scoring**: 3 for 1+ objective; 3 more for 2+; 4 for more than the opponent.

**Layout.** Attacker: x 0-30, y 0-22 plus x 30-60, y 0-11. Defender: x 0-30, y 22-44 plus x 30-60, y 33-44. Neutral: x 30-60, y 11-33. Objectives: Golden Lions (7.5,11) and (7.5,33); Sun Seekers (45,11) and (45,33); Scions (22.5,22); Heldenhain (45,22).
Terrain: obscuring large (22.5,11); ruin large (37.5,5.5); Place of Power small (5.5,22); obscuring small (15,22); obscuring large (36,22); Place of Power large (54.5,22); obscuring large (22,32.5); ruin large (37.5,39).

## 12. Power of the Realms (Table 2) - id `power-of-the-realms`

**Twist.** At the start of the battle the Sun Seekers objective is the _primary_ objective and all others are _secondary_. If you are the underdog you can use _Arcane Charge_ (once per battle round, at round start): pick a Place of Power you control; draw a straight line from the centre of the primary objective to the target. If it crosses any secondary objective (the circle of its control area), the first one it crosses becomes primary and all others secondary. If it crosses none, nothing changes.

**Scoring**: 3 if you control the primary objective; 3 if you control 2 or more secondary objectives; 4 for more objectives than the opponent.

**Layout.** Attacker: x 0-60, y 0-22. Defender: x 0-60, y 22-44. Objectives: Golden Lions (30,11) and (30,33); Scions (15,22); Sun Seekers (30,22); Heldenhain (45,22).
Terrain: obscuring small (22.5,5.5); ruin large (15,11); ruin large (45,11); Place of Power large (4.5,22); Place of Power large (55.5,22); ruin large (15,33); ruin large (45,33); obscuring small (37.5,39).

## Notes for implementers

- The "Place of Power" icons are the Places of Power: they are what _Activate Place of Power_ and Arcane Charge refer to, so `spire` pieces need `placeOfPower` as in the existing engine (`src/engine/terrain.ts`).
- Anything described as "removed from the battlefield" for an objective must be handled by control, scoring, the NPC's evaluation and the board drawing; add a per-game flag in state, additively (`types.ts` is the contract).
- Where "Awaiting ruling" appears, implement the literal reading and record it under "Awaiting the owner's ruling" in `docs/RULES-DECISIONS.md`.
