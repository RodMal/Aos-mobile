# Flesh-eater Courts: plan

The twelfth faction (owner, 2026-12-23: "Go with flesh eater courts if you have nothing"). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Idoneth plan (`docs/factions/idoneth-deepkin.md`); this file lists only what is specific to Flesh-eater Courts.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Flesh-eater Courts. No refresh: no other faction file changed and `lores.json` gained only this faction's three lores.
- **Full range**: every warscroll (the three Legends units included), the battle traits, formations, enhancements and lores. No Regiments of Renown and no Armies of Renown (New Summercourt, The Equinox Feast), as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every FE task.
- **Readings** take I-numbers from I1000 and are kept in this file, under "Readings".
- **Points** are the pinned data's (November 2026) until the owner extends the I299 exception to this faction.

## What the data holds

104 abilities: 7 battle traits (two of them Delusions), 4 on the Charnel Throne, 4 formations (one each), 12 enhancements (3 Heroic Traits, 6 Artefacts of Power, 3 Noble Pursuits for units that are not Heroes), 3 spells (Lore of Madness), 3 prayers (Rites of Delusion), 3 summon spells and 3 abilities on the manifestations (Manifested Insanity), 65 on the other warscrolls. The audit with every id is in `docs/ABILITIES.md`.

### What the faction needs from the engine

- **A Kingdom Deluded**: one Delusion a turn, for both players' turns, from a list that grows with the warscrolls on the battlefield, with a roll that can bind the choice to last turn's.
- **The Steward**: a Hero on the Charnel Throne, as the Shrine Guardian of Lumineth stands on the Shrine Luminor.
- **Fights in a row** started by a Hero's Fight ability (five warscrolls).
- **Models back**: returned by six abilities, and a formation that adds to each return.
- **Prayers**: the first faction since Khorne and Khaine whose Priest can be made by an artefact.
- **Units set up patrolling the borders** together with their Hero.

## The list

`FLESH_EATER_COURTS_ROYAL_HUNT`, "Flesh-eater Courts: The Royal Hunt". The owner has no list; as for Lumineth and Idoneth it is a top tournament result. This one won its group 4-0 and finished 18th of 325 players, with 6 wins of 8, at the World Championships of 3 to 6 December 2026, the best of the event's eight Flesh-eater Courts lists. `checkList`: legal, 2000/2000 points, 130 models.

- The Royal Hunt; Lore of Madness; Rites of Delusion; Manifested Insanity; Siege of Ashes and Burning for Vengeance; the Charnel Throne (10).
- General's Regiment: Ushoran, Mortarch of Delusion (General); forty Crypt Ghouls (Homage and Fealty, 10); three Morbheg Knights; three Morbheg Knights; Royal Decapitator (Scourge of Aqshy; Charnel Vestments, 20).
- Regiment 1: Abhorrant Cardinal; Abhorrant Gorewarden (Cruel Taskmaster); forty Crypt Ghouls; forty Crypt Ghouls.

## Phases

| Phase             | Tasks   | Result                                                                                                 |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------ |
| 0. Plan           | FE0     | This file and the FE tasks                                                                             |
| 1. Data           | FE1     | `data/factions/flesh-eater-courts.json` at the pin; catalog; every warscroll playable                  |
| 2. Audit and list | FE2     | `docs/ABILITIES.md` section for the full range with batches; a legal built-in list                     |
| 3. A list to play | FE3     | The list built in; a sim against each faction to the end; e2e on phone and desktop                     |
| 4. Abilities      | FE4-FE7 | Battle traits, Charnel Throne, formations, enhancements; heroes; other units; lores and manifestations |
| 5. NPC            | FE8     | The NPC uses the faction's abilities; self-play in `docs/NPC-HISTORY.md`; docs close-out               |

## Readings

Awaiting the owner's ruling; the most literal reading is in the code until then.

- **I1000**: the Charnel Throne and the Cadaverous Barricade have no size in the data ("Use model"). Both are the data's stand-ins until the owner measures them.

## What only the owner can provide

1. The sizes of the Charnel Throne and the Cadaverous Barricade, and rulings on the readings above.
