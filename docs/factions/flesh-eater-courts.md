# Flesh-eater Courts: plan

The twelfth faction (owner, 2026-12-23: "Go with flesh eater courts if you have nothing"). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Idoneth plan (`docs/factions/idoneth-deepkin.md`); this file lists only what is specific to Flesh-eater Courts.

## Constraints that shape the plan

- **Data pin.** RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc`, the pin every faction uses, holds Flesh-eater Courts. No refresh: no other faction file changed and `lores.json` gained only this faction's three lores.
- **Full range**: every warscroll (the three Legends units included), the battle traits, formations, enhancements and lores. No Regiments of Renown and no Armies of Renown (New Summercourt, The Equinox Feast), as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every FE task.
- **Readings** take I-numbers from I1000 and are kept in this file, under "Readings".
- **Points** are the December 2026 battlescroll's (I299; owner, 2026-12-23: "Put them live", to going live at December prices), in `src/data/pointsUpdate.ts`.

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

`FLESH_EATER_COURTS_ROYAL_HUNT`, "Flesh-eater Courts: The Royal Hunt". The owner has no list; as for Lumineth and Idoneth it is a top tournament result. This one won its group 4-0 and finished 18th of 325 players, with 6 wins of 8, at the World Championships of 3 to 6 December 2026, the best of the event's eight Flesh-eater Courts lists. `checkList`: legal, 1920 points at the December 2026 prices (2000 when it was played), 130 models.

- The Royal Hunt; Lore of Madness; Rites of Delusion; Manifested Insanity; Siege of Ashes and Burning for Vengeance; the Charnel Throne.
- General's Regiment: Ushoran, Mortarch of Delusion (General); forty Crypt Ghouls (Homage and Fealty, 10); three Morbheg Knights; three Morbheg Knights; Royal Decapitator (Scourge of Aqshy; Charnel Vestments, 10).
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

- **I1000** (settled 2026-12-24): the Charnel Throne and the Cadaverous Barricade have no size in the data ("Use model"). The owner sent approximate sizes, found online: the Charnel Throne 4.5" by 2.5" at its widest (it narrows by about half an inch a side towards the stairs), the Cadaverous Barricade 165 by 45mm. Both are taken as rectangles.

- **I1001** (A Kingdom Deluded): the roll is made, and the Delusion picked, at the start of every turn, yours and your opponent's. The one picked in the turn just before counts as "last turn". Ushoran's plus or minus 1 is chosen after the roll by offering every Delusion that any of the three results allows; when both "the same" and "a different one" are open, any can be picked. A Delusion from a warscroll needs a unit with it on the battlefield, unless the roll repeats it.
- **I1002** (A Splendid Pageant): a Run roll of 1 to 3 always becomes a 4.
- **I1003** (Raise the Banners): any ability that returns slain models counts, each action by itself, and the extra model comes back without a question.
- **I1004** (Savage Beyond Reason): "the previous turn" is the turn just before this one, whoever's it was. The 2 extra Attacks last until the unit's first Fight ability of the turn has been resolved.
- **I1005** (Defenders of the Kingdom): it works for a Gorewarden that has been destroyed as if it stood on the battlefield, and does nothing while the Gorewarden is in reserve.
- **I1006** (Felgryn's Grype): it stays on its unit until that unit is destroyed, and can then be placed again.
- **I1007** (Wicked Predator): the game does not mark command models. They are counted as the champion and, for each standard bearer and musician the warscroll prints (for example 1 in 3), one for each full share of the unit's starting size, but never more than its living models.
- **I1008** (Marrowscroll Herald): several Heralds roll once for each ability the enemy declares.
- **I1009** (Loyal Squires): the charge must end within 1/2" of the enemy unit picked. As with Storm of Steel, a charge at any other unit is not allowed.
- **I1010** (Fool's Cap): "if possible" is judged by the distance and the charge roll. A unit whose roll cannot reach its bearer charges as it likes.
- **I1011** (Glimpse of Delusion): the spell picks a unit; which of its models and weapons strikes is the best one, its champion's first.
- **I1012** (Rampage): a Monster uses one Rampage a turn (I437). Indulge, My Pretties only lifts the limit of one unit for each Rampage ability.
- **I1013** (Trespassers!): asked as your movement phase starts. The units that patrol the borders with the Gorewarden are picked when it is deployed.
- **I1014** (Steward of the Realm): the Hero stands on the Charnel Throne and goes with it as a Shrine Guardian does (I953, I955).
- **I1015** (The King's Entreaty): offered at the end of the enemy charge phase.
- **I1016** (The Grymwatch and The Skinnerkin): each model has the weapon printed in its place on the warscroll. Prime Cuts counts the critical hits of every combat attack the unit makes, up to 6 points in all.
- **I1017** (Predator Knights): the retreat follows the damage even if the enemy unit was destroyed, at the unit's full Move. A unit that cannot retreat only does the damage.
- **I1018** (Royal Bodyguard): the Cryptguard have the ward while at least one Hero that is not a Monster is wholly within 3" of them.
- **I1019** (To Our Liege, On Winged Steeds): the Crypt Flayers cannot use it in combat, and not after they were set up in a way that bars it.
- **I1020** (Victory Feast): only models slain by the Varghulf's own combat attacks count. In combat its move must end in combat with the same enemy units; out of combat it cannot enter it.
- **I1021** (The Howling Saint): +1 to the target's next chanting roll of the phase, and its range is measured from the Varghulf as well as from the Priest.
- **I1022** (Shriek of Terror): the three damage points are counted after wards.
- **I1023** (Soaring Terror): the enemy units it passes across are those under the straight line of its move; you pick one of them.
- **I1024** (The Summerking's Favour): Renowned Might does not raise the Damage of Companion weapons. With Righteous Tenacity both fights happen in the same combat phase.
- **I1025** (Charnel Feast): the raised ranks are picked once the spell is cast, and return a model for each damage point left after wards.
- **I1026** (Miasma of Madness): the hit rolls of 1 are added up over the whole Fight ability and their damage comes at its end, Companion attacks included.
- **I1027** (Grasping Hands): the halved Move is judged by where the unit stands. The Move is rounded up.
- **I1028** (Overflowing Gore): the enemy unit's player picks the effect after the roll. Faction terrain can be the target.
- **I1029** (Trampled Underfoot): it can move in any direction, since every straight line ends at a battlefield edge. The roll grows by 1D6 for each battle round after the one it was summoned in, and the extra Attacks last for the turn it charged in.

## What only the owner can provide

1. Rulings on the readings above.
