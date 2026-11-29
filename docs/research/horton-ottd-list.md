# Brian Horton's Old Town Throwdown 2026 Seraphon list

Event: Old Town Throwdown Summer Stampede, 2026-08-08/09 (see `docs/research/seraphon-horton.md`). Supplied by the owner on 2026-11-29.

Points: the 2000 total below is under _our_ data, as pinned in `data/SOURCE.md`: BSData commit `28ca9405c89880a6cea0480603247993275dfb6b` (the date of that commit is not recorded in `data/SOURCE.md`). Points were adjusted after the event, so the current points may differ again and the OTTD list may no longer be legal. M5v checks it against the current data before it ships. The list is the owner's text, checked against our data (`data/factions/seraphon.json`, `data/lores.json`, `data/ruleset.json`). BSData ids are the entry ids in those files. The list is intended as a built-in, saved Seraphon list in the L3 builder, and it must validate as legal under GHB 2026-27.

## Header

| Item                | As supplied                           | Our data                                                                       |
| ------------------- | ------------------------------------- | ------------------------------------------------------------------------------ |
| Faction             | Seraphon, Sunclaw Starhost            | Seraphon `4e3-e1a7-a8d4-8719`                                                  |
| Battle formation    | Sunclaw Starhost                      | `8468-aa4c-c167-b4f4` (battleFormations)                                       |
| Spell lore          | Lore of Celestial Manipulation        | `952b-16dc-5986-cf19` (Seraphon lores entry); lores.json `0984-90ee-155f-15cb` |
| Manifestation lore  | Morbid Conjuration (20 pts)           | `b4d2-4178-ff43-a44b` (Seraphon lores entry); lores.json `e422-604d-4aea-ea7a` |
| Battle tactic cards | Burning for Vengeance, Siege of Ashes | `2cf4-fa15-532b-64af`, `f94b-bda7-237e-74be` (ruleset.json pool)               |

## General's regiment

| Unit as supplied                          | BSData id             | Points (ours) | Points (list) |
| ----------------------------------------- | --------------------- | ------------- | ------------- |
| Lord Kroak (General)                      | `df01-5aa1-a502-7a0c` | 410           | 410           |
| Hunters of Huanchi with Dartpipes         | `85bb-bb0c-b1e9-e870` | 80            | 80            |
| Hunters of Huanchi with Dartpipes         | `85bb-bb0c-b1e9-e870` | 80            | 80            |
| Kroxigor, Reinforced, 2x Moonstone Hammer | `9544-33d8-1d69-2be9` | 400 (200 x2)  | 400           |
| Skink Starseer                            | `cde3-25dc-fe17-858c` | 140           | 140           |

Moonstone Hammer weapon id (Kroxigor): `8876-93ba-275a-639`. Reinforce is allowed for Kroxigor (`maxTimes` 1, `pointsMultiplier` 2).

## Regiment 1

| Unit as supplied                             | BSData id             | Points (ours) | Points (list)        |
| -------------------------------------------- | --------------------- | ------------- | -------------------- |
| Saurus Scar-Veteran on Carnosaur             | `6a0c-795a-49f9-67e9` | 190           | 200 (incl. Cruncher) |
| - Incandescent Rectrices (Artefact of Power) | `8512-c133-c055-2804` | none in data  | not stated           |
| - Armour Cruncher (Monstrous Trait)          | `ea2f-0674-d1c2-81f2` | 10            | 10                   |
| - Being of the Stars (Heroic Trait)          | `249e-88d9-32cd-8e77` | none in data  | not stated           |
| Saurus Warriors                              | `f5a9-66a7-bb69-533f` | 140           | 140                  |
| Saurus Warriors                              | `f5a9-66a7-bb69-533f` | 140           | 140                  |
| Sunblood Pack                                | `1cbd-7a3b-323b-827e` | 150           | 150                  |

The owner's 200 for the Carnosaur already includes the Armour Cruncher's 10 (190 + 10). Only the Being of the Stars and Incandescent Rectrices have no points in our data, and the list gives none either.

## Regiment 2

| Unit as supplied        | BSData id             | Points (ours) | Points (list) |
| ----------------------- | --------------------- | ------------- | ------------- |
| Saurus Astrolith Bearer | `4b2-de6c-326c-97b6`  | 100           | 100           |
| Saurus Warriors         | `f5a9-66a7-bb69-533f` | 140           | 140           |

## Terrain

| Item               | BSData id             | Points                    |
| ------------------ | --------------------- | ------------------------- |
| Realmshaper Engine | `dbb9-da98-e92e-b31e` | none (faction terrain, 0) |

## Points total

- From our data, units and enhancements: 1110 (general's regiment) + 630 (regiment 1) + 240 (regiment 2) = **1980**.
- The Morbid Conjuration manifestation lore costs 20 points. `data/lores.json` has no points field, but the Seraphon faction file prices the lore at 20 and the owner ruled that lores are priced as the faction data gives them (I124). With it, the total is 2000, which is legal (the limit is 2000).
- The owner's figures add up to 2010 only if the Armour Cruncher's 10 is counted on top of the Carnosaur's 200. As supplied, the Carnosaur's 200 already includes it, so the list is 2000.

## Missing from our data

- Points for enhancements (Being of the Stars, Incandescent Rectrices): none in our data, and none on the list.

## M5v check against the pinned data (2026-11-29)

Checked with `checkList` (`src/rules/army/legality.ts`): the list is **legal at 2000 points** (units 1970, enhancements 10, lores 20) under the pinned data (BSData 28ca9405), with no change from the list above. It ships as the built-in "Seraphon – Sunclaw Starhost (Kroak)" (id `seraphon-sunclaw-kroak`). The pin has been in use since at least 2026-10-23; whether it includes the post-OTTD points adjustment cannot be confirmed without a data sync (`pnpm data:sync` in BSData-parser, then `pnpm data:extract`). `legality.test.ts` fails the build if a data update makes the list illegal.
