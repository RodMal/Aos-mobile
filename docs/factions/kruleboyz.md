# Kruleboyz: plan

Owner, 2026-12-25: "And add Ironjawz and Kruleboyz". It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Flesh-eater Courts plan (`docs/factions/flesh-eater-courts.md`); this file lists only what is specific to Kruleboyz.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Kruleboyz. No refresh: no other faction file changed and `lores.json` gained only this faction's lores.
- **Full range**: every warscroll (the two Legends units included), the battle traits, formations, enhancements and lores. No Regiments of Renown and no Armies of Renown, as for the other factions.
- **Shared with the Ironjawz**: Kragnos, the Manifestations of Gorkamorka and the Shouty Boss of the faction terrain are written once, in `src/rules/factions/warclans.ts`.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every KB task.
- **Readings** take I-numbers from I1200, in `docs/rulings/I1200-I1249.md`.
- **Points** are the December 2026 battlescroll's (I299), in `src/data/pointsUpdate.ts`.

## What the data holds

87 abilities: 5 battle traits (Dirty Tricks and the four tricks), 4 on the Skaregob Totem, 4 formations (one each), 12 enhancements (3 Heroic Traits, 6 Artefacts of Power, 3 Monstrous Traits), 3 spells (Lore of the Swamp), 3 summon spells, and 56 on the other warscrolls, the manifestations included. The audit with every id is in `docs/ABILITIES.md`.

### What the faction needs from the engine

- **Weapons a unit picks one of**: the Man-skewer Boltboyz shoot with Hasty Shot or Aimed Shot (`registerExclusiveWeapons` in `src/engine/modelWeapons.ts`).
- **A reaction to a Rampage ability** that can stop it: A Tough Grot to Swallow (`src/engine/rampage.ts`).
- **Dirty Tricks**: a roll that gets harder with each trick of the battle round.

## The list

`KRULEBOYZ_TROPHY_FINGA`, "Kruleboyz: Trophy Finga". The owner has no list; as for Lumineth, Idoneth and Flesh-eater Courts it is a strong tournament result: 5 wins of 8 at the World Championships of 3 to 6 December 2026, against the hardest opponents of the event's Kruleboyz. `checkList`: legal, 2000 points at the December 2026 prices, 21 models.

- Trophy Finga; Lore of the Swamp; Manifestations of Gorkamorka; Blazing Onslaught and Burning for Vengeance; the Skaregob Totem.
- General's Regiment: Kragnos, the End of Empires (General); Breaka-boss on Mirebrute Troggoth (Sly 'Un, 20; Mork's Eye Pebble); Hobgrot Slittaboss; ten Hobgrot Slittaz; three Man-skewer Boltboyz.
- Regiment 1: Gobsprakk, the Mouth of Mork; Breaka-boss on Mirebrute Troggoth.
- Regiment 2: Killaboss on Corpse-rippa Vulcha (Slippery Skumbag).
- Regiment 3: Breaka-boss on Mirebrute Troggoth.
- Regiment 4: Killaboss on Great Gnashtoof (Scourge of Aqshy).

## Phases

| Phase             | Tasks   | Result                                                                                                                |
| ----------------- | ------- | --------------------------------------------------------------------------------------------------------------------- |
| 0. Plan           | KB0     | This file and the KB tasks                                                                                            |
| 1. Data           | KB1     | `data/factions/kruleboyz.json` at the pin; catalog; every warscroll playable                                          |
| 2. Audit and list | KB2     | `docs/ABILITIES.md` section for the full range with batches; a legal built-in list                                    |
| 3. A list to play | KB3     | The list built in; a sim against each faction to the end; e2e on phone and desktop                                    |
| 4. Abilities      | KB3-KB7 | Battle traits, Skaregob Totem, formations, enhancements; heroes; other units; lores; what is shared with the Ironjawz |
| 5. NPC            | KB8     | The NPC uses the faction's abilities; self-play in `docs/NPC-HISTORY.md`; docs close-out                              |

## What only the owner can provide

1. The sizes of a part of the Foot of Gork and of the Morkspit Marsh (guesses, I1150), and rulings on the readings.
