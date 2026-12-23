# Idoneth Deepkin: plan

The eleventh faction (owner, 2026-12-23: "start Lumineth Realmlords, followed by Idoneth Deepkin", merged on green). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Lumineth plan (`docs/factions/lumineth-realm-lords.md`); this file lists only what is specific to Idoneth.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Idoneth. No refresh: no other faction file changed and `lores.json` gained only this faction's two lores.
- **Full range**: every warscroll (the two Legends units included), the battle traits, formations, enhancements and lores. No Regiments of Renown and no Armies of Renown (The First Phalanx of Ionrach, Wardens of the Chorrileum), as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every ID task.
- **Readings** take I-numbers from I975. Until the rulings file is split (PR 261) they are kept in this file, under "Readings".
- **Points** are the pinned data's (November 2026). December's come with FW1, or on the owner's yes.

## What the data holds

78 abilities: 7 battle traits (six tides and Twin Tides), 3 on the Gloomtide Shipwreck, 4 formations (one each), 12 enhancements (6 Heroic Traits, 3 Artefacts of Power, 3 Ethersea Companions for units that are not Heroes), 3 spells (Lore of the Deeps), 1 summon spell and 5 abilities on the manifestations (Lore of the Abyss), 43 on the other warscrolls. The audit with every id is in `docs/ABILITIES.md`.

### What the faction needs from the engine

- **The tides**: which tide each battle round had, since each one depends on the tide of the round before.
- **Fights and shots in a row** (Twin Tides, Thrallmaster, Storm of Blades).
- **Terrain in two pieces**: one terrain feature of 14 Health or two of 7.
- **Rituals and lurelight rolls** that other abilities change (Wisdom of the Deep).
- **Moves in odd places**: Unpredictable Tide, Steed of Tides and Finder of Ways, which changes both.
- **A manifestation with its own** (the Incarnate of the Deep's Abyssal Tendrils).

## The list

`IDONETH_AKHELIAN_BEASTMASTERS`, "Idoneth Deepkin: Akhelian Beastmasters". The owner has no list and asked for a top tournament result (2026-12-23). This one won its group 4-0 and finished 17th of 325 players, with 6 wins of 8, at the World Championships of 3 to 6 December 2026; four of the event's five other Idoneth lists are nearly the same. `checkList`: legal, 1990/2000 points, 47 models.

- Akhelian Beastmasters (20); Lore of the Deeps; Lore of the Abyss; Blazing Onslaught and Burning for Vengeance; the free Gloomtide Shipwreck.
- General's Regiment: Mathaela, Oracle of the Abyss (General); six Akhelian Ishlaen Guard (Ironshell Barnacles, 20); Akhelian Leviadon; six Akhelian Morrsarr Guard; Isharann Tidecaster.
- Regiment 1: Ikon of the Storm (Abyssal Dweller, Dritchleech); Akhelian Allopex (Razorshell Harpoon); twenty and ten Namarti Reavers (Scourge of Aqshy).

At the December 2026 prices it is 130 points over; without the ten Reavers it is exactly 2000.

## Phases

| Phase             | Tasks   | Result                                                                                    |
| ----------------- | ------- | ----------------------------------------------------------------------------------------- |
| 0. Plan           | ID0     | This file and the ID tasks                                                                |
| 1. Data           | ID1     | `data/factions/idoneth-deepkin.json` at the pin; catalog; every warscroll playable        |
| 2. Audit and list | ID2     | `docs/ABILITIES.md` section for the full range with batches; a legal built-in list        |
| 3. A list to play | ID3     | The list built in; a sim against each faction to the end; e2e on phone and desktop        |
| 4. Abilities      | ID4-ID7 | Tides, Shipwreck, formations, enhancements; heroes; other units; lores and manifestations |
| 5. NPC            | ID8     | The NPC uses the faction's abilities; self-play in `docs/NPC-HISTORY.md`; docs close-out  |

## Readings

Awaiting the owner's ruling; the most literal reading is in the code until then.

- **I975**: the Gloomtide Shipwreck has no size in the data ("Use model"). It is the data's stand-in, a 6" by 4" rectangle, until the owner measures one.

## What only the owner can provide

1. The size of the Gloomtide Shipwreck, and rulings on the readings above.
