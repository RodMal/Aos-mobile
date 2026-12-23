# Nighthaunt: plan

The ninth faction (owner, 2026-12-22: "Add nighthaunt as the next faction"). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Khazalite Holds plan (`docs/factions/khazalite-holds.md`); this file lists only what is specific to Nighthaunt. Tasks NH0 to NH9 are done (2026-12-22): PRs 287 and 290, then the NPC with this close-out.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Nighthaunt. No refresh: no other faction file changed and `lores.json` gained only this faction's two lores.
- **Full range**: every warscroll (the Legends units included), battle trait, formation, enhancement and lore. No Regiments of Renown and no Armies of Renown (The Eternal Nightmare, The Clattering Procession), as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every NH task.
- **Readings** take I-numbers I900 to I949. Until the rulings file is split (PR 261) they are kept in this file, under "Readings".
- **Points** are the pinned data's (November 2026), but for two units the owner's list prices (I901). December's come with FW1.

## What the data holds

86 abilities: 4 battle traits, 3 on the Nexus of Grief faction terrain, 4 formations (one each), 12 enhancements (3 Heroic Traits, 6 Artefacts of Power, 3 Crimes of the Condemned for non-Hero units), 3 spells (Lore of the Underworlds), 3 summon spells and 5 abilities on the manifestations (Infernal Sorceries), 52 on the other 32 warscrolls. The audit with every id is in `docs/ABILITIES.md`.

### What the faction needs from the engine

- **Up to three Nexuses of Grief**: more faction terrain set up in the deployment phase (Sepulchral Apparitions), one more mid-battle (Tome of the Restless Crypts), and one that moves (Hungry Crypts).
- **Taking a unit off and setting it up again** more than 9" from every enemy: Ethereal Translocation, Nimbus of Power, Phantasmal Discorporation, and two together for Passage Through the Underworlds.
- **Moving through combat** (Vanish and Reappear) and moves in odd places (Wrench Souls, Drifting on Spectral Tides, Black-hearted Lackeys, Urn of Despondency, Cowards and Deserters).
- **Marks on enemies**: condemned for the battle (There Is No Escape), condemned for a turn (Furious Indictment) and Sentenced.
- **Fighting straight after** another unit (Infantry Overseer, Cavalry Overseer), **making an enemy fight for you** (Deathly Possessor), and shooting in the charge phase (Hail Kurdoss!).
- **Replacement units** (Evocation of Death, Supreme Lord of the Undead) and units destroyed outright (Ghastly Descent, Hand of Dust).
- **Commands taken away** (Screams of the Penitent, both Ghostly Howls) or made dearer (If I Cannot Rule, None Shall Rule!).

Several exist for other factions already.

## The list

The owner's default list (2026-12-22): `NIGHTHAUNT_QUICKSILVER_GHEISTS`, "Nighthaunt: Quicksilver Gheists". `checkList`: legal, 1960/2000 points, 82 models, as the owner's list builder prints it.

- Quicksilver Gheists (20); Lore of the Underworlds; Krondspine Incarnate; Siege of Ashes and Scorched Earth; the free Nexus of Grief, which the list as sent did not name.
- General's Regiment: Krulghast Cruciator (General; Lightshard of the Harvest Moon, Ruler of the Spectral Hosts); reinforced Chainrasps; two more Chainrasps.
- Regiment 1: Awlrach the Drowner; Bladegheist Revenants. Regiment 2: Reikenor the Grimhailer; reinforced Dreadscythe Harridans (Cowards and Deserters); Guardian of Souls. Regiment 3: Scriptor Mortis; two Spirit Hosts (Scourge of Aqshy). Regiment 4: Lord Vitriolic.

## Phases

| Phase             | Tasks   | Result                                                                                 |
| ----------------- | ------- | -------------------------------------------------------------------------------------- |
| 0. Plan           | NH0     | This file and the NH tasks                                                             |
| 1. Data           | NH1     | `data/factions/nighthaunt.json` at the pin; catalog; every warscroll playable          |
| 2. Audit and list | NH2     | `docs/ABILITIES.md` section for the full range with batches; a legal built-in list     |
| 3. A list to play | NH3     | The list built in; a sim against each faction to the end; e2e on phone and desktop     |
| 4. Abilities      | NH4-NH7 | Traits, Nexus, formations, enhancements; heroes; other units; lores and manifestations |
| 5. NPC            | NH8     | The NPC uses the faction's abilities; self-play recorded in `docs/NPC-HISTORY.md`      |
| 6. Close out      | NH9     | Docs say nine factions; the owner plays a game on a phone                              |

## Readings

Awaiting the owner's ruling; the most literal reading is in the code until then.

- **I900** (settled 2026-12-22): the Nexus of Grief has no size in the data ("Use model"). The owner sent approximate sizes for the three pieces of the kit: 5.5" by 3.5" (elevated chapel), 4.5" by 3.5" (broken-open mausoleum) and 3.5" by 2.5" (low chapel). The first Nexus is the elevated chapel; each further one is a piece not in use, in that order. All are taken as rectangles.
- **I901**: the owner's list prints the Krulghast Cruciator at 160 and the Bladegheist Revenants at 190; the pinned data says 150 and 200. The list's prices are used (`src/data/pointsUpdate.ts`), as for Khazalite Holds (I720). The total is the same either way. The rest of the faction keeps November's points.
- **I902** (settled 2026-12-22): the owner's list names the battle tactic card Scorched Earth, which the pinned data does not have. The owner supplied a picture of the card (December 2026 update) and asked for it: it is in `src/data/extraTactics.ts`, for every army (SE1).
- **I903**: Ethereal ("ignore negative modifiers to save rolls") also ignores Rend, which is a negative modifier to the save roll.
- **I904**: the Deployment Phase abilities (Sepulchral Apparitions, Chilling Horde) are asked once both armies are set up, before the first turn. Without a first Nexus on the battlefield there are no further ones.
- **I905**: the Mirror of Echoing Failures is used by itself on the first enemy spell or prayer near its bearer each phase, as it costs nothing. A prayer that is not answered counts as failed, points kept or not.
- **I906**: a move "as if it were your movement phase" (Wrench Souls, Drifting on Spectral Tides) is a Normal Move, or a Retreat when the unit is in combat. A unit that retreats this way, or by Black-hearted Lackeys, cannot charge that turn.
- **I907**: If I Cannot Rule, None Shall Rule! is used by itself on the first enemy command near Kurdoss each turn. On a 3+ the opponent pays the extra command point whenever they have one; otherwise the command does nothing.
- **I908**: hiding a dice in one of two hands (Hand of Dust) is an even chance, so a dice is rolled: on an even roll the target is destroyed.
- **I909**: Light a Pyre has no phase in the data ("Once Per Turn (Army)" only). It is used in any combat phase.
- **I910**: Curse of Loyalty adds 3 to control scores once, however many Dreadblade Harrows charged.
- **I911**: Corrosive Mist hurts the other enemy units in the target's combat range, not the target itself.
- **I912**: while the Briar Queen lives she is the last model of her unit to be slain.
- **I913** (Scorched Earth): Set Ablaze is asked after the player's other end-of-turn abilities and before tactics are scored. Each unit sets one thing ablaze, and two units cannot pick the same one. A terrain feature with any part in friendly territory is within it, and so is an objective whose centre is (as the other cards count them). A unit in combat that did not attack can be picked. An objective that has left the battlefield no longer counts. Ignite needs at least one Place of Power on the battlefield.

## What only the owner can provide

1. Rulings on the readings above.
