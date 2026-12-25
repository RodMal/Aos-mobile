# Blades of Khorne: plan

The sixth faction (owner, 2026-12-16: "add a new agent that adds new factions, implementing all their rules. Start with ogor mawtribes, then blades of khorne, then disciples of tzeench"). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Ogor Mawtribes plan (`docs/factions/ogor-mawtribes.md`); this file lists only what is specific to Blades of Khorne. Tasks BK0 to BK9 are done by the `aos-faction` agent.

## Constraints that shape the plan

- **Data pin.** Blades of Khorne is extracted at the same commit as every other faction: the owner's fork RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc` (2026-11-27), built with BSData-parser `1d8e554` (`data/SOURCE.md`). `pnpm data:extract` runs without `--refresh`, so no existing faction file can change; `lores.json` may only gain the faction's lores.
- **Full range** (owner's words: "implementing all their rules"): every warscroll, battle trait, formation, enhancement and lore, as for Cities of Sigmar and Ogor Mawtribes, not only the built-in list's.
- **No Regiments of Renown**, as for the other factions (the data holds 17; the extract prunes them).
- **Scourge of Ghyran** warscrolls are pruned on extract (owner, 2026-12-14, I220); the Scourge of Aqshy ones stay.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every BK task.
- **Readings** for Blades of Khorne take I-numbers from I400 up, under "Awaiting the owner's ruling" in `docs/RULES-DECISIONS.md`.

## What the data holds

`blades-of-khorne.json` at `7dc28bc`, after the Scourge of Ghyran prune (Mighty Lord of Khorne and Bloodcrushers lose their Scourge of Ghyran versions): 43 warscrolls with 83 warscroll abilities. They include Blood Warriors and Bloodletters (Scourge of Aqshy), the four Bloodthirsters (Wrath of Khorne, Unfettered Fury, Insensate Rage, Skarbrand), Khorgos Khul and Khul Ascended, the named warbands (Garrek's Reavers, Magore's Fiends, Kamandora's Blades, Gorechosen of Dromm, Claws of Karanak), the Skull Altar faction terrain (4 abilities) and the three Judgements of Khorne manifestations (Wrath-axe, Hexgorger Skulls, Bleeding Icon; 4 abilities).

- **Battle traits** (11): Blood for the Blood God (blood tithe points), Skulls for the Skull Throne (unlock a Blood Tithe ability), Blood-drenched, and eight Blood Tithe abilities (Murderlust, Divine Scorn, Punish the Pacifist, Murder the Mystic, Glorious Combat or Naught, Revel in Battle, Slaughter Triumphant, Cleave Wide the Grin of Khorne).
- **Formations** (4): Brass Stampede, Khornate Legion, Murderhost, Bloodbound Warhorde, one ability each.
- **Enhancements** (3 tables, 9 options): Heroic Traits, Artefacts of Power, Brazen Mutations (for non-Hero Infantry or Cavalry units).
- **Lores**: no spell lore; two prayer lores, Proclamations of Murder and Blood Blessings of Khorne (3 prayers each); the faction's own manifestation lore, Judgements of Khorne (3 summon prayers); and the universal manifestation lores, which are shared and already implemented.
- **Faction terrain**: Skull Altar (Words of Hate, Ascend the Altar, Hatred of Sorcery, Descend the Altar).

116 abilities in all: 11 battle traits, 4 Skull Altar, 4 formation, 9 enhancement, 75 warscroll (the 39 units), 6 prayers and the 7 of Judgements of Khorne (3 summons and the 4 manifestation abilities). BK2 lists them in `docs/ABILITIES.md`.

## The list

The owner's tournament list (2026-12-16), from the GW app (`tests/fixtures/lists/blades-of-khorne-khornate-legion.txt`), built in as `BLADES_OF_KHORNE_KHORNATE_LEGION` titled "Blades of Khorne: Khornate Legion" (BK3). `checkList`: legal, 2000/2000 points at the December 2026 points (1980 for the units, 10 for Scorpion Tails, 10 for Ar'gath), 77 models.

- Khornate Legion; Proclamations of Murder (the app's "(Scourge of Aqshy)", the only version in the data: I471); Judgements of Khorne; Burning for Vengeance and Siege of Ashes; Skull Altar.
- General's Regiment: Bloodsecrator (General; Ar'gath, the King of Blades; Frenzied Taskmaster); 3 reinforced Blood Warriors (Scourge of Aqshy), the first with Scorpion Tails.
- Regiment 1: Realmgore Ritualist, 2 Wrathmongers. Regiment 2: Skulltaker, Bloodcrushers. Regiment 3: Karanak.

## Phases

| Phase             | Tasks      | Result                                                                                        |
| ----------------- | ---------- | --------------------------------------------------------------------------------------------- |
| 0. Plan           | BK0 (this) | This file                                                                                     |
| 1. Data           | BK1        | `data/factions/blades-of-khorne.json` at the pin; catalog; every warscroll playable           |
| 2. Audit and list | BK2        | `docs/ABILITIES.md` section for the full range with batches; the owner's list when given      |
| 3. A list to play | BK3        | The list built in; a sim against each faction to round 5; e2e on phone and desktop            |
| 4. Abilities      | BK4-BK7    | Battle traits and Skull Altar, formations and enhancements, warscrolls, lores; lettered (BK2) |
| 5. NPC            | BK8        | The NPC uses the faction's abilities; self-play against each faction recorded                 |
| 6. Close out      | BK9        | Docs say six factions; the owner plays a game on a phone                                      |

## What only the owner can provide

1. **The list**: given (above).
2. **Rulings** on readings the text cannot settle, recorded in `docs/RULES-DECISIONS.md`.
