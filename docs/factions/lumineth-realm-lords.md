# Lumineth Realm-lords: plan

The tenth faction (owner, 2026-12-23: "start Lumineth Realmlords, followed by Idoneth Deepkin", merged on green). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Nighthaunt plan (`docs/factions/nighthaunt.md`); this file lists only what is specific to Lumineth. Tasks LR0 to LR9 are done (2026-12-23): PRs 299, 301 and 303, then the NPC with this close-out.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Lumineth. No refresh: no other faction file changed and `lores.json` gained only this faction's three lores.
- **Full range**: every warscroll (the two Legends units included), the battle trait, formations, enhancements and lores. No Regiments of Renown and no Armies of Renown (Aelementiri Conclave, Vanari Paragons), as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every LR task.
- **Readings** take I-numbers I950 to I999. Until the rulings file is split (PR 261) they are kept in this file, under "Readings".
- **Points** are the pinned data's (November 2026), with December's on top in `src/data/pointsUpdate.ts` (owner, 2026-12-23: "Yes, do both"; I299). The built-in list costs the same.

## What the data holds

95 abilities: 1 battle trait (Depict Rune, with five runes and eight enhanced effects), 4 on the Shrine Luminor, 4 formations (one each), 12 enhancements (6 Heroic Traits, 3 Artefacts of Power, 3 Flawless Manoeuvres for units that are neither Heroes nor Monsters), 6 spells (Lore of Hysh, Lore of the Awakened Realms), 3 summon spells and 5 abilities on the manifestations (Manifestations of Hysh), 60 on the other 29 warscrolls. The audit with every id is in `docs/ABILITIES.md`.

### What the faction needs from the engine

- **The battle scripture**: the runes depicted so far, in order and with repeats, kept for the battle; the round's rune, its targets and its enhanced effects. Extra instances near a unit (Call of the Winds, Call of the Mountains, Champion of the Lord Phoenix), a rune replaced (Realmscribe), one added (Discs of the Aelementiri), one barred (Scholar of the Sigils).
- **A shrine that carries a Hero** and moves with them (Shrine Guardian, Enter the Shrine, Exit the Shrine), with shots at the Hero hitting the shrine.
- **Two fights in a row** (Strike as One) and damage points ignored (Ancient Spirits).
- **Moves in odd places**: Flawless Commander, Perfect Footwork, Spirit of the Wind, Relentless as the Driving Current, Elemental Push, Valorous Intervention, Transporting Vortex.
- **A token** (the Zephyrites' Tzul) and a **ring** of three parts that hides whoever stands in it (Sanctum of Amyntok).

## The list

`LUMINETH_AELEMENTOR_GUARDIANS`, "Lumineth Realm-lords: Aelementor Guardians". The owner has no list and asked for a top tournament result (2026-12-23). This one won a 34-player, five-game event undefeated in late October 2026. The faction's best result since, 8 wins of 9 at the World Championships (December 2026), takes a Regiment of Renown, which the app does not have. `checkList`: legal, 2000/2000 points, 40 models.

- Aelementor Guardians (10); Lore of the Awakened Realms; Manifestations of Hysh; Siege of Ashes and Burning for Vengeance; the free Shrine Luminor.
- General's Regiment: Sevireth, Lord of the Seventh Wind (General); The Light of Eltharion; Hurakan Spirit of the Wind; Hurakan Windchargers (Perfect Footwork); Vanari Auralan Wardens.
- Regiment 1: Ellania and Ellathor, Eclipsian Warsages; Scinari Calligrave (Silver Wand, Acolyte of the Runes); two Ydrilan Riverblades.

## Phases

| Phase             | Tasks   | Result                                                                                  |
| ----------------- | ------- | --------------------------------------------------------------------------------------- |
| 0. Plan           | LR0     | This file and the LR tasks                                                              |
| 1. Data           | LR1     | `data/factions/lumineth-realm-lords.json` at the pin; catalog; every warscroll playable |
| 2. Audit and list | LR2     | `docs/ABILITIES.md` section for the full range with batches; a legal built-in list      |
| 3. A list to play | LR3     | The list built in; a sim against each faction to the end; e2e on phone and desktop      |
| 4. Abilities      | LR4-LR7 | Trait, Shrine, formations, enhancements; heroes; other units; lores and manifestations  |
| 5. NPC            | LR8     | The NPC uses the faction's abilities; self-play recorded in `docs/NPC-HISTORY.md`       |
| 6. Close out      | LR9     | Docs say ten factions; the owner plays a game on a phone                                |

## Readings

Awaiting the owner's ruling; the most literal reading is in the code until then.

- **I950**: the Shrine Luminor has no size in the data ("Use model"). It is the data's stand-in, a 6" by 4" rectangle, until the owner measures one.
- **I951** (Depict Rune): it is used at the start of every battle round, with the battle trait's other questions, before it is known who takes the first turn (where the engine asks every faction's start-of-round questions). Its targets are any friendly Lumineth units on the battlefield, at any range.
- **I952** (Champion of the Lord Phoenix, Call of the Mountains, Call of the Winds): the enhanced effect a Hero lends holds while the target is wholly within 12" of that Hero, not for the whole battle round.
- **I953** (Shrine Guardian): the Guardian stands on the Shrine and every range to and from it is measured to the Shrine's edge. It makes no pile-in moves, cannot be set up elsewhere by another ability, and enemy attacks can only pick the Shrine. Enemy spells and other abilities can still pick it.
- **I954** (Shrine Guardian): the Shrine's move is one button. Out of combat it is a run (6" and a D6), since a run costs the Shrine nothing; in combat it is a retreat, with a retreat's D3 mortal damage on the Shrine.
- **I955** (Shrine Guardian): when the Shrine is destroyed its Guardian suffers D3 mortal damage, then is set up wholly within 3" of where the Shrine stood and not in combat (as I410 for the Skull Altar).
- **I956** (Strike as One): the second unit is picked when the first is, and fights straight after it if it still can.
- **I957** (Sanctum of Amyntok): its three parts are one ring, 5½" across inside and 7" outside. That size is a guess, as the data gives none. Attacks, spells and shooting cannot pick a unit wholly inside it; they can pick the ring.
- **I958** (Cleansing Rituals): a casting roll that would fail or miscast is re-rolled by itself, the first time each turn (as I156 for In Dark Communion).
- **I959** (Arcane Focus): "the same unit" is the unit picked as the target. A spell with no target, like Realmshield, can be cast by every Wizard.
- **I960** (Turn to Stone): a roll of 3 gives Strike-last, whatever the unit's ward then saves.
- **I961** (Raise the Earth, Dazzling Light): the objective is picked once the spell is cast, not before the casting roll. Raise the Earth hurts a unit that contested the objective as its move began, wherever it ends; Dazzling Light sees every objective within 18".
- **I962** (Earth's Grip): the dice is rolled when the gripped unit is about to make its move (a charge: once its charge roll is good enough). A failed roll uses the move up. A unit of several models with one left can be gripped.
- **I963** (Rune of Enthlai): the second cast picks its target again, and the opponent may unbind it like any spell. A reaction used on a spell that fails is used up for the turn.
- **I964** (Masters of the Zephyr): when the enemy unit Tzul is next to leaves the battlefield, Tzul is back with the Zephyrites.
- **I965** (The Living Gale): the Lumineth player makes both moves. The enemy unit's move may pass through and end in combat ranges.
- **I966** (Spirit of the Wind, and the Zephyrites' own move): the move may start in combat and pass through combat ranges, and cannot end in combat.
- **I967** (Total Eclipse): it is the first command only, and the opponent pays the extra command point whenever they have one (as I907).
- **I968** (Leashed Fury): only an Eruption of Fury with exactly 1 rage dice counts it as 3, so the app always spends 1.
- **I969** (Arcane Nullification): the artefact's own ability stops; effects it has already put on units last as they would.
- **I970** (Wall of Blades): you pick the enemy unit, and the wall of blades is the Wardens unit with the most models within 3" of it.
- **I971** (Hunters of Majestic Beasts, Fortitude of the Earth): a changed Damage or Save characteristic replaces the printed one; other modifiers still apply on top.
- **I972** (With the Force of a Landslide while Battle Damaged): the damaged Attacks characteristic first, then 1 more for each rune.
- **I973** (Realmscribe, Discs of the Aelementiri): both are asked just before this round's rune is picked, the Discs first. The rune a Scholar of the Sigils has taken cannot be picked for either.
- **I974** (Thyrielle's Zephyrites, Myari's Purifiers): each model has the weapons the warscroll lists beside its name; Senaela has the bow. Thyrielle and Myari are removed last.

## What only the owner can provide

1. The size of the Shrine Luminor, and rulings on the readings above.
