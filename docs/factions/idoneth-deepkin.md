# Idoneth Deepkin: plan

The eleventh faction (owner, 2026-12-23: "start Lumineth Realmlords, followed by Idoneth Deepkin", merged on green). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Lumineth plan (`docs/factions/lumineth-realm-lords.md`); this file lists only what is specific to Idoneth. Tasks ID0 to ID8 are done (2026-12-23): PRs 309 and 310, then the NPC with this close-out.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Idoneth. No refresh: no other faction file changed and `lores.json` gained only this faction's two lores.
- **Full range**: every warscroll (the two Legends units included), the battle traits, formations, enhancements and lores. No Regiments of Renown and no Armies of Renown (The First Phalanx of Ionrach, Wardens of the Chorrileum), as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every ID task.
- **Readings** take I-numbers from I975. Until the rulings file is split (PR 261) they are kept in this file, under "Readings".
- **Points** are the pinned data's (November 2026), with December's on top in `src/data/pointsUpdate.ts` (owner, 2026-12-23: "Yes, do both"; I299).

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

`IDONETH_AKHELIAN_BEASTMASTERS`, "Idoneth Deepkin: Akhelian Beastmasters". The owner has no list and asked for a top tournament result (2026-12-23). This one won its group 4-0 and finished 17th of 325 players, with 6 wins of 8, at the World Championships of 3 to 6 December 2026; four of the event's five other Idoneth lists are nearly the same. At the December 2026 points it would be 130 over, so it goes without its unit of ten Namarti Reavers (owner, 2026-12-23: "Yes, do both"). `checkList`: legal, 2000/2000 points, 37 models. The ID8 games were played with the Reavers.

- Akhelian Beastmasters (50); Lore of the Deeps; Lore of the Abyss; Blazing Onslaught and Burning for Vengeance; the free Gloomtide Shipwreck.
- General's Regiment: Mathaela, Oracle of the Abyss (General); six Akhelian Ishlaen Guard (Ironshell Barnacles, 30); Akhelian Leviadon; six Akhelian Morrsarr Guard; Isharann Tidecaster.
- Regiment 1: Ikon of the Storm (Abyssal Dweller, Dritchleech); Akhelian Allopex (Razorshell Harpoon); twenty Namarti Reavers (Scourge of Aqshy).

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

- **I976** (Tides of Death): the tide is a question at the start of your hero phase. One you pass on stays on your general's panel, and the Any Hero Phase tides are offered in the enemy hero phase too. The first two battle rounds' tides open the other four: Concealing, then Swift, then Sea's Embrace; or Unpredictable, then Inexorable, then Storm's Wrath.
- **I977** (Rise from the Depths): both pieces are always set up. Two within 3" of each other are 1 terrain feature with a Health of 14, and stand and fall together; two further apart are 2 features with 7 each.
- **I978** (Phantasmal Ruin): a move passes across the Shipwreck when the straight line of any of its models does, on foot or flying. Every kind of move counts, a charge and a pile-in included; being set up does not.
- **I979** (Twin Tides, Fight): the second unit is picked when the first is picked to fight. It fights next if it can and an enemy unit the first one damaged is still within 6" of it; otherwise it keeps its own fight for later, and Twin Tides is used up.
- **I980** (Twin Tides, Shoot): in your own shooting phase a second unit can shoot anyway, so it is offered only when an Akhelian unit shoots at another time, with Covering Fire.
- **I981** (Finder of Ways): the Soulscryer cannot guide itself. With two units set up by Unpredictable Tide, both come to it or neither does.
- **I982** (Abyssal Dweller): a unit contests the objective with any model, as for control.
- **I983** (Ironshell Barnacles): a fixed Damage characteristic of 1 stays 1 (as I226 for Attacks); a dice loses 1 from the roll.
- **I984** (Aqshian Sea Nettles): while the target is in combat with the bearer, all of its attacks must be at the bearer, not only those of the models within 3".
- **I985** (Master of the Ethersea): the two Tidecaster warscrolls have an ability of the same name, so an army uses one of them each turn.
- **I986** (Akhelian Insights): it costs nothing and has no choice, so it works by itself in every combat phase.
- **I987** (Whirlpool's Fury): a friendly unit must be wholly within 12" of the Ikon when it declares the retreat, wherever it ends.
- **I988** (Sweeping Blows): always used.
- **I989** (Surge Forward): a run roll of 1 to 3 is re-rolled by itself, and a charge roll that fails (as I157).
- **I990** (Counter-current): the roll is halved, rounding up, before anything is added to it.
- **I991** (Fount of Willpower): Lotann spends the token by itself when a casting roll would fail or miscast (as I156).
- **I992** (Merciless Hunters): it is offered once the shots are resolved. With no model slain, the effect is picked before the dice is rolled.
- **I993** (Wave Rider, Biovoltaic Blast, Crushing Charge): they cannot pick enemy faction terrain, which cannot be charged.
- **I994** (Grasping Tendrils): a Tendril can be set up in combat, as the text names no distance from enemy units.
- **I995** (Guardians of the Deep): two Shipwrecks near one unit give +1 to its saves, not +2.
- **I996** (Akhelian Allopex): it has the Razorshell Harpoon unless the list says the Retarius Net Launcher.
- **I997** (Storm's Wrath): Crit (Mortal) takes the place of a weapon's other Crit ability this turn.
- **I998** (Storm's Wrath, Torrent of Blows, Akhelian Insights): a weapon ability given to melee weapons reaches Companion weapons too (as I291). More Attacks or Rend, or +1 to hit or wound, does not, unless the text names Companion weapons.
- **I999** (Concealing Tide): a unit that declared a charge counts as having charged, even when the charge roll failed.

## What only the owner can provide

1. The size of the Gloomtide Shipwreck, and rulings on the readings above.
