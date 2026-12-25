# Ironjawz: plan

The thirteenth faction (owner, 2026-12-25: "And add Ironjawz and Kruleboyz"). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Flesh-eater Courts plan (`docs/factions/flesh-eater-courts.md`); this file lists only what is specific to Ironjawz. Kruleboyz has a plan of its own and builds on `src/rules/factions/warclans.ts`.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Ironjawz. No refresh: no other faction file changed.
- **Full range**: every warscroll (the Legends units Ironskull's Boyz and Morgok's Krushas included), the battle traits, formations, enhancements and lores. No Regiments of Renown and no Armies of Renown, as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every IJ task.
- **Readings** are in `docs/rulings/I1150-I1199.md`.
- **Points** are the December 2026 battlescroll's (I299), in `src/data/pointsUpdate.ts`.

## What the data holds

75 abilities: 2 battle traits, 4 on the Bossrokk Tower, 4 formations (one each), 12 enhancements (3 Heroic Traits, 6 Artefacts of Power, 3 Monstrous Traits), 26 on the Heroes, 13 on the other units, 3 spells (Lore of the Weird), 3 prayers (Warbeats), 3 summon spells and 5 abilities on the manifestations (Manifestations of Gorkamorka). The audit with every id is in `docs/ABILITIES.md`.

### Shared with Kruleboyz

`src/rules/factions/warclans.ts` holds what both armies print: Kragnos, the Manifestations of Gorkamorka (the same ids in both), and the Shouty Boss of their faction terrain (ids of its own in each).

### What the faction needs from the engine

- **Barred from contesting**: an aura of the enemy's that stops a unit contesting an objective (You Messin'?).
- **Moving through models**: a move that passes through every model (Carve a Path).
- **A manifestation in two parts**: one part set up again within 9" of the other, right beside enemy units (Foot of Gork).

## The list

`IRONJAWZ_BRAWL`, "Ironjawz: Ironjawz Brawl". The owner has no list; as for the last three factions it is a top tournament result: 6 wins of 8 and 40th of 325 players at the World Championships of 3 to 6 December 2026. `checkList`: legal, 2000 points at the December 2026 prices, 36 models.

- Ironjawz Brawl; Lore of the Weird; Warbeats; Manifestations of Gorkamorka; Burning for Vengeance and Siege of Ashes; the Bossrokk Tower.
- General's Regiment: Kragnos, the End of Empires (General); ten Brutes (Scourge of Aqshy); ten Brutes (Scourge of Aqshy); Zoggrok Anvilsmasha (Grunta-tongs).
- Regiment 1: Weirdnob Shaman.
- Regiment 2: Warchanter (An Eye for da Fight, Trophy Skulls); six Weirdbrute Wrekkaz; three Weirdbrute Wrekkaz; three Weirdbrute Wrekkaz.

## Phases

| Phase             | Tasks   | Result                                                                                                 |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| 0. Plan           | IJ0     | This file                                                                                              |
| 1. Data           | IJ1     | `data/factions/ironjawz.json` at the pin; catalog; every warscroll playable                            |
| 2. Audit and list | IJ2     | `docs/ABILITIES.md` section for the full range; a legal built-in list                                  |
| 3. A list to play | IJ3     | The list built in; a sim against each faction to the end; e2e on phone and desktop; Kragnos            |
| 4. Abilities      | IJ4-IJ7 | Battle traits, Bossrokk Tower, formations, enhancements; heroes; other units; lores and manifestations |
| 5. NPC            | IJ8     | The NPC uses the faction's abilities; self-play in `docs/NPC-HISTORY.md`; docs close-out               |

IJ0 to IJ7 are done. IJ8 is next.

## What only the owner can provide

1. Rulings on the readings listed under "Awaiting" in `docs/rulings/I1150-I1199.md`.
2. The real sizes of the Foot of Gork and the Morkspit Marsh (I1150).
