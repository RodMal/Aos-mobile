# Abilities on the owner's two lists

Audit of 2026-11-18 (task M4a, at `origin/main` 4e02d28). It covers every ability on the two lists in `src/data/lists.ts`: Sylvaneth **Lords of the Clan** and Seraphon **Sunclaw Starhost** (the Seraphon placeholder list is not audited). Rows are the abilities of the warscrolls, battle traits, formation, enhancements, spell lores, prayer lore, manifestation lores, the manifestations they summon and the faction terrain. Printed text is in `data/factions/{sylvaneth,seraphon}.json` and `data/lores.json`, found by the BSData id.

Status, judged from the code and the tests:

- **Implemented**: code exists and a test exercises it.
- **Partly**: code exists but a clause is missing or simplified (the gap is named).
- **Missing**: no code. The ability is on the warscroll data but the engine ignores it.

Abilities are looked up by id: spells, prayers and summons are registered in `src/engine/abilities/lores.ts`; the Sylvaneth battle traits live in `src/rules/factions/{sylvaneth,seasons}.ts` and `src/engine/{overgrowth,wyldwood}.ts`. No warscroll ability (passive, activated or command) other than those is read by the engine. Simplifications recorded in `docs/RULES-DECISIONS.md` are cited as S/I numbers.

Counts: **32 implemented, 5 partly, 57 missing** (94 rows). Ability-only counts, leaving out the four battle tactic cards: **30 implemented, 3 partly, 57 missing**.

The "Task" column names the backlog task that closes each gap.

## Sylvaneth: Lords of the Clan

### Battle traits, formation and faction terrain

| Ability                 | BSData id           | Status      | Evidence and gaps                                                                                                                                                      | Task |
| ----------------------- | ------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| The Creeping Overgrowth | bf2f-f70a-be1e-4d63 | Implemented | `src/engine/overgrowth.test.ts` (range by token count, spells use it, shading); I37, I66, I68                                                                          |      |
| Endless Growth          | 3ff5-8812-c55e-7f5a | Implemented | `sylvaneth.test.ts`. The player chooses heal or return per target (I112); the NPC picks automatically                                                                  |      |
| The Land Awakens        | dcad-fc9a-65a3-b46f | Implemented | `sylvaneth-commands.test.ts` (destroyed Dryads or Revenant Infantry, half the models, overgrowth and 9" limits, cancel refunds); I99                                   |      |
| Fury of The Forest      | 081a-ebf2-6a79-c4db | Implemented | `sylvaneth-commands.test.ts` (reaction at the start of the enemy combat phase, 1 enemy, wholly within the overgrowth); I99                                             |      |
| Reclaimed By Nature     | cea9-4cb0-e5fb-bd3e | Implemented | `src/engine/wyldwood.test.ts` (limits, three-piece cap, NPC); I46, I61                                                                                                 |      |
| Creeping Dread          | c9cf-21d7-880d-e59f | Implemented | `seasons.test.ts` (offer, 3 targets under Everdusk, no Hero, +1 CP unless within 12" of a Hero); I54, I63. An unaffordable command is not offered rather than "wasted" |      |
| Nature's Titans         | 470d-dce9-5e70-29fb | Implemented | `sylvaneth.test.ts` (Heal 3 on a Monster, no roll)                                                                                                                     |      |
| Budding Forest          | 3885-ae8f-a0ed-7b62 | Implemented | `wyldwood.test.ts` ("carries its owner's overgrown token")                                                                                                             |      |
| Ever Growing            | 8c86-1655-c6c7-be0b | Implemented | `overgrowth.test.ts` (closest feature, enemy control, enemy faction terrain, per-Wyldwood Burgeoning); I66, I71, I73                                                   |      |
| Vengeful Forest Spirits | 5dd6-a023-8cdb-5cb1 | Implemented | `factionTerrainActive.test.ts` (start-of-combat window, 3", once a turn per army, NPC); I74, I113                                                                      |      |

### Warscrolls

| Ability                     | Unit                    | BSData id           | Status      | Evidence and gaps                                                                                                                                        | Task |
| --------------------------- | ----------------------- | ------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Metamorphosis (spell)       | Alarielle the Everqueen | b4bf-ef71-9dfe-e837 | Implemented | `magic.test.ts` (token, splash, Fight Through the Pain); I29. Visible target needed (I75, `visibility.test.ts`)                                          |      |
| Seasons Of War              | Alarielle the Everqueen | d584-62b7-8083-8f63 | Implemented | `seasons.test.ts` (never last round's, Reaping, Dwindling, Burgeoning per Wyldwood, Everdusk); I54, I71                                                  |      |
| Battle Damaged              | Alarielle the Everqueen | 135b-afc5-4fd9-3460 | Implemented | `sylvaneth.test.ts` (Antlers Attacks 4 from 10 damage points); I95                                                                                       |      |
| Lifebloom                   | Alarielle the Everqueen | e4b4-8e4d-5f0-eb6a  | Implemented | `sylvanethActive.test.ts`: Heal (2D6), once per turn per army, your own hero phase and, after the active player has finished, the opponent's (R13); I106 |
| Living Battering Ram        | Alarielle the Everqueen | 5abd-6507-dbee-ed76 | Implemented | `sylvanethActive.test.ts`: after a charge, a visible enemy within 1", 3+ is mortal damage equal to the roll, in either charge phase (R13); I106          |
| The Goddess Of Life         | Alarielle the Everqueen | 4f7c-2ca1-ae3f-d2d3 | Implemented | `sylvaneth-commands.test.ts` (8 damage points, no ward rolls, once per battle, 2 CP, cancel); I99                                                        |      |
| Huntmaster's Strike         | Belthanos               | 61d2-55e1-7873-e100 | Implemented | `relocate.test.ts` (end of any turn, charged units; wholly within the overgrowth, more than 6" from enemies; decline); I103                              |      |
| Kurnothi War-horn           | Belthanos               | 59e8-f376-a5df-144c | Implemented | `sylvaneth.test.ts` (+2" for Belthanos himself, in the move allowance, card and ring); I91                                                               |      |
| Rhythm of the Chase         | Belthanos               | b29c-dd1a-502d-27c4 | Implemented | `relocate.test.ts` (D3, mortal damage on 2+, then within 1" of the target; once per turn); I103                                                          |      |
| Battle Damaged              | Belthanos               | c6b8-a8fd-b2-59fa   | Implemented | `sylvaneth.test.ts` (Mandibles Attacks 3 from 10 damage points); I95                                                                                     |      |
| Groundshaker                | Spirit of Durthu        | 7124-769a-aafd-7b38 | Implemented | `sylvanethActive.test.ts`: start-of-combat window, 3+ gives Strike-last for the turn, never while a fighter is picked (R14); the keyword reading is I107 |
| Battle Damaged              | Spirit of Durthu        | 2eb1-9bd5-1544-36d9 | Implemented | `sylvaneth.test.ts` (Guardian Sword Attacks 3 from 10 damage points); I95                                                                                |      |
| Guardian Of The Glades      | Spirit of Durthu        | ea9f-5c5b-8b97-78aa | Implemented | `relocate.test.ts` (+2 to the charge roll, must end within 1/2" of an enemy in combat with another friendly Sylvaneth Hero); I103                        |      |
| Glamourweave (artefact)     | Spirit of Durthu        | cafd-9cf1-871c-f47e | Implemented | `sylvaneth.test.ts` (one re-roll each of hit, wound and save per phase). Offered to the player at each failed roll; the NPC takes the first (I96)        |      |
| Terror Of The Deep Woods    | Drycha Hamadreth        | a1f-39fd-6570-f3d5  | Implemented | `sylvaneth.test.ts` (no Run or Retreat within 9"); I93                                                                                                   |      |
| Enrage The Spites (spell)   | Drycha Hamadreth        | a924-fd6e-9278-4d4c | Implemented | `magic.test.ts` (up to 3 picked targets, overgrowth, NPC); I62                                                                                           |      |
| Merciless Ambush            | Drycha Hamadreth        | 77b2-7e2-ba0c-83a1  | Implemented | `relocate.test.ts` (command, charge roll X, within 1/2" of an enemy and wholly within X" of a feature with an overgrown token, has charged); I103        |      |
| Shadowcreep                 | Spite-Revenants         | 76b2-ce61-8aec-f6c1 | Implemented | `relocate.test.ts` (wholly within 3" of terrain, more than 9" from enemies, +1 to charge rolls); I103                                                    |      |
| Wyldwood Revenants          | Warsong Revenant        | dc61-1f39-51f9-52da | Implemented | `sylvanethActive.test.ts`: a reaction to an unmodified chanting roll of 1, once per turn per army; I106                                                  |      |
| Alarielle's Song            | Warsong Revenant        | 3f73-3ee4-8f6b-b16b | Implemented | `sylvaneth.test.ts` (Ward 6+ within 12", -1 to enemy ward rolls); I92                                                                                    |      |
| Realmroot Guide (trait)     | Warsong Revenant        | c133-8f0c-936d-30d3 | Implemented | `relocate.test.ts` (this unit and up to 1 other, wholly within the overgrowth, more than 9" from enemies, once per battle); I103                         |      |
| One With The Forest         | Dryads                  | f62f-75b0-48cd-101e | Implemented | `sylvaneth.test.ts` (-1 to hit and wound wholly within the overgrowth); I94                                                                              |      |
| Aspect of Heartwood (trait) | Dryads                  | 0770-09a1-99c6-1a99 | Implemented | `sylvanethActive.test.ts`: D6, Heal 6 or a returned Kurnothi model, once per battle; the player chooses per target (I112), the NPC picks automatically   |      |

### Spell, prayer and manifestation lores

| Ability                    | Lore                      | BSData id           | Status      | Evidence                                       | Task |
| -------------------------- | ------------------------- | ------------------- | ----------- | ---------------------------------------------- | ---- |
| Jade Thorns                | Lore of the Deepwood      | 97df-e136-9fb4-5aca | Implemented | `magic.test.ts`; I27                           |      |
| Zephyrspite Rush           | Lore of the Deepwood      | 4ea1-b08a-3684-8d35 | Implemented | `magic.test.ts`; I27                           |      |
| Grasping Roots             | Lore of the Deepwood      | 77cf-59bd-fc8e-f6c7 | Implemented | `magic.test.ts`; I27                           |      |
| Song Of The Lost           | Lore of the Spirit-Song   | a865-102f-ce95-480c | Implemented | `magic.test.ts`, `modifiers.test.ts`; I27, I48 |      |
| Song Of Dread              | Lore of the Spirit-Song   | 4c37-4bd5-f9d5-170a | Implemented | `magic.test.ts`, `overgrowth.test.ts`; I49     |      |
| Song Of War                | Lore of the Spirit-Song   | 1b5b-a2e8-6dd3-17fb | Implemented | `magic.test.ts`; I27                           |      |
| Summon Aethervoid Pendulum | Aetherwrought Machineries | 678b-96e1-66bb-1de8 | Implemented | `magic.test.ts` (set-up, range, 9" gap); I24   |      |
| Summon Chronomantic Cogs   | Aetherwrought Machineries | c402-d205-c59f-e84b | Implemented | `magic.test.ts`, `summon-setup.test.ts`        |      |
| Summon Quicksilver Swords  | Aetherwrought Machineries | d4da-e543-192d-84ae | Implemented | `magic.test.ts`                                |      |

## Seraphon: Sunclaw Starhost

### Battle traits, formation and faction terrain

The four Asterism abilities (Itzl, Quetzl, Sotek, Tepok) can be used only once prophesied by The Great Plan (deployment) and Further the Great Plan (start of each round after the first); both are implemented (M4b).

| Ability                               | BSData id           | Status      | Gap                                                                                             | Task |
| ------------------------------------- | ------------------- | ----------- | ----------------------------------------------------------------------------------------------- | ---- |
| The Great Plan                        | 9db2-50c6-6181-fc51 | Implemented | `seraphon.test.ts`, `session.test.ts` (old saves); I76                                          |      |
| Further the Great Plan                | 4d17-ddf6-7d2a-9889 | Implemented | `seraphon.test.ts`, `asterism.spec.ts`; I77, I78                                                |      |
| Itzl the Tamer                        | 360d-fd80-f153-269f | Implemented | `seraphon.test.ts`; I80                                                                         |      |
| Quetzl the Preserver                  | 5089-fe1e-4dd7-5eb4 | Implemented | `seraphon.test.ts`; I80                                                                         |      |
| Sotek the Deliverer                   | 6960-effd-2a46-d7d4 | Implemented | `seraphon.test.ts`, `asterism.spec.ts`; I79                                                     |      |
| Tepok the Seer                        | 90ae-3432-b3f3-4727 | Implemented | `seraphon.test.ts`; I79                                                                         |      |
| Vengeance of Azyr (Sunclaw Starhost)  | 7c7e-3757-9881-5bd7 | Implemented | `kroak.test.ts`, `session.test.ts` (old saves), `kroak.spec.ts`; I85 to I88                     |      |
| Fierce Guardians (Realmshaper Engine) | bf4d-2061-b8d1-193  | Implemented | `factionTerrainActive.test.ts` (+1 to hit, Saurus/Kroxigor, within 9"); I113                    |      |
| Power Unleashed (Realmshaper Engine)  | aa75-204a-4256-8c68 | Implemented | `factionTerrainActive.test.ts` (Wizard within 3", up to 3 targets round one feature, NPC); I113 |      |

### Warscrolls

| Ability                       | Unit                         | BSData id           | Status      | Evidence and gaps                                            | Task |
| ----------------------------- | ---------------------------- | ------------------- | ----------- | ------------------------------------------------------------ | ---- |
| Arcane Vassal                 | Lord Kroak                   | 6bfc-5f30-ec02-307  | Implemented | `kroak.test.ts`; I83                                         |      |
| Supreme Master of Order       | Lord Kroak                   | 244b-f6f2-322d-5345 | Implemented | `kroak.test.ts`; I82                                         |      |
| Dead for Innumerable Ages     | Lord Kroak                   | c5a7-920c-9ff8-652  | Implemented | `kroak.test.ts`; I84                                         |      |
| Celestial Deliverance (spell) | Lord Kroak                   | f7bf-5a9-2828-a74   | Implemented | `magic.test.ts`; I29                                         |      |
| Brutal Blows                  | Kroxigor                     | 786b-b219-e23-42f8  | Implemented | `seraphon.test.ts`; I100                                     |      |
| Starspawned                   | Sunblood Pack                | f571-744e-c103-8568 | Implemented | `seraphon.test.ts`; I101                                     |      |
| Venomite Swarm                | Sunblood Pack                | cf2e-d237-9320-1105 | Implemented | `seraphonActive.test.ts` (start-of-combat window, R14); I104 |      |
| Scaled Protectors             | Sunblood Pack                | 3ffa-e9b3-901b-8d06 | Implemented | `seraphon.test.ts`; I100                                     |      |
| Beastmaster (trait)           | Sunblood Pack                | 5e50-d938-39d2-19a6 | Implemented | `seraphon.test.ts`; I102                                     |      |
| Selfless Protectors           | Saurus Guard                 | e49d-3d7e-2eee-a5e0 | Implemented | `seraphon.test.ts`; I102                                     |      |
| Celestial Conduit             | Saurus Astrolith Bearer      | 153d-3737-615b-b904 | Implemented | `seraphonActive.test.ts`; I104                               |      |
| Revivifying Energies          | Saurus Astrolith Bearer      | 15e-ebba-9386-bd1a  | Implemented | `seraphon.test.ts`; I102                                     |      |
| Ordered Cohorts               | Saurus Warriors              | 4181-bbd5-a4d8-1f59 | Implemented | `seraphon.test.ts`; I102                                     |      |
| Scry the Stars                | Skink Starseer               | b8a5-8e24-ad08-d213 | Implemented | `seraphonActive.test.ts`; I104                               |      |
| Celestial Doom (spell)        | Skink Starseer               | 2209-9b15-d3f-15ed  | Implemented | `magic.test.ts`; I29                                         |      |
| Coatl Familiar (artefact)     | Skink Starseer               | 2302-6d4-c346-7bc6  | Implemented | `seraphonActive.test.ts`; I104                               |      |
| Ark of Sotek                  | Bastiladon with Ark of Sotek | 714c-4cb6-fce8-6ef9 | Implemented | `seraphonActive.test.ts` (start-of-combat window, R14); I104 |      |
| Armour Cruncher (trait)       | Bastiladon with Ark of Sotek | f6fe-3e8d-dd90-00b8 | Implemented | `seraphonActive.test.ts` (start-of-combat window, R14); I105 |      |
| Hidden Hunters                | Hunters of Huanchi           | c78e-71e9-a948-fb09 | Implemented | `reserve.test.ts`, `ai/reserve.test.ts`; I109                |      |
| Star-venom                    | Hunters of Huanchi           | c71d-2217-fcf1-6110 | Implemented | `seraphonActive.test.ts`; I104                               |      |
| Chameleon Ambush              | Hunters of Huanchi           | 4a89-1c50-df0e-4b2b | Implemented | `reserve.test.ts`, `ai/reserve.test.ts`; I109                |      |

### Spell and manifestation lores

| Ability                      | Lore                   | BSData id           | Status      | Evidence                                | Task |
| ---------------------------- | ---------------------- | ------------------- | ----------- | --------------------------------------- | ---- |
| Comet's Call                 | Celestial Manipulation | 78d-5a7e-a6c9-7674  | Implemented | `magic.test.ts`; I28                    |      |
| Mystical Unforging           | Celestial Manipulation | e0c2-6f59-3b19-9e51 | Implemented | `magic.test.ts`; I28                    |      |
| Speed of Huanchi             | Celestial Manipulation | 6086-ce9b-38be-28b2 | Implemented | `magic.test.ts`; I28                    |      |
| Summon Purple Sun of Shyish  | Morbid Conjuration     | 1b29-60f4-48d2-a6bb | Implemented | `magic.test.ts` (summons the warscroll) |      |
| Summon Malevolent Maelstrom  | Morbid Conjuration     | 1f2c-ca29-2c5b-24ba | Implemented | `magic.test.ts`                         |      |
| Summon Soulsnare Shackles    | Morbid Conjuration     | ee70-f212-c079-a752 | Implemented | `magic.test.ts` (18" range, no 9" gap)  |      |
| Summon Suffocating Gravetide | Morbid Conjuration     | 36e0-4b94-aeb-67ac  | Implemented | `magic.test.ts`                         |      |

## Daughters of Khaine: Coven of Blood (built-in list)

Audit of 2026-12-13 (task DK2), from `data/factions/daughters-of-khaine.json` at BSData `28ca9405`. It covers the list planned for DK3: a Coven of Blood army modelled on a tournament list from the AoS Madrid Championship 2026 (the owner pointed to recent tournament results): Morathi-Khaine with The Shadow Queen, Blood Sisters, Khinerai Heartrenders, Khinerai Lifetakers, Hag Queen (Hand of Khaine), Slaughter Queen (Witchbrew), Blood Hags, High Gladiatrix and Khainite Shadowstalkers, with the Shrine of Dark Tribute and the faction's three lores. DK3 settles the exact list against the data's points (the published list is over 2000 points at the pinned points).

Counts: **39 implemented, 0 partly, 0 missing** (39 rows). These rows are not in the Counts line at the top, which covers the two lists above.

Every row is Missing: units play on their profiles (stats, weapons and weapon abilities) until their batch lands. New army state the batches need, all additive to `src/engine/types.ts`: blood rites performed, which units are **anointed**, which Blessings of Khaine are **active**, units in **dark communion**, and **constricted** units.

### Battle traits, formation and faction terrain

| Ability              | BSData id           | Status      | Gap                                                                                                                                    | Task |
| -------------------- | ------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Blood Rites          | b2e7-4a1d-66ea-7f25 | Implemented | `daughtersOfKhaine.test.ts` (the five kinds of destruction, one rite per unit, Place of Power snapshot); I151                          |      |
| Anointed Ritualist   | 948c-50c9-18a0-6cff | Implemented | `daughtersOfKhaine.test.ts` (asked in round 1, non-Unique heroes); I152; Exalted abilities pass to anointed units (`hasExalted`, I160) |      |
| Bloody Succession    | da12-e0a7-269e-adb3 | Implemented | `daughtersOfKhaine.test.ts` (asked again once no anointed unit is on the battlefield); I152                                            |      |
| Strident War Cry     | c19d-2494-b627-4745 | Implemented | `daughtersOfKhaine.test.ts` (asked once the anointed unit's charge is made; failed charge roll re-rolled); I157                        |      |
| Blessings of Khaine  | d9a6-6eaf-8458-401b | Implemented | `daughtersOfKhaine.test.ts` (asked at the end of a turn with a blood rite; each blessing's effect); I153                               |      |
| The Breath of Khaine | 0dbf-063e-65b5-3879 | Implemented | `daughtersOfKhaine.test.ts` (hidden beyond 9" while holding an objective you control); I155                                            |      |
| In Dark Communion    | 2d88-1c36-2e54-f934 | Implemented | `daughtersOfKhaine.test.ts` (Wizard or Priest within 3"; failed casting roll or chanting roll of 1 re-rolled once a turn); I156        |      |
| Call to Murder       | f446-3f19-4fb8-cc45 | Implemented | `daughtersOfKhaine.test.ts` (Shrine of Dark Tribute, your hero phase, once per turn); I154                                             |      |

### Warscrolls

| Ability                       | Unit                    | BSData id           | Status      | Gap                                                                                                                         | Task |
| ----------------------------- | ----------------------- | ------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------- | ---- |
| Surge of Hatred               | Morathi-Khaine          | 2925-df8c-f180-1ab2 | Implemented | `daughtersOfKhaine.test.ts` (D3 mortal damage on each enemy in combat; the Shadow Queen piles in and attacks); I158         |      |
| The Iron Heart of Khaine      | Morathi-Khaine          | f064-3a5e-fb26-e0bc | Implemented | After each blood rite pick 1: unseen, Heal (D6), Shadow Queen moves, set up again, Control 5/15 (I163)                      | DK5c |
| Divine Matriarch              | Morathi-Khaine          | ff03-c010-4749-0b58 | Implemented | `daughtersOfKhaine.test.ts` (+1 casting and chanting for a Priest or Wizard wholly within 12"); I159                        |      |
| Coils of the Shadow           | The Shadow Queen        | 45b1-996a-ba6-aef1  | Implemented | Start-of-combat window, 3+: constricted until your next turn; crits on 5+ against it (I161)                                 | DK5b |
| Battle Damaged                | The Shadow Queen        | 4a6f-037a-8356-36f9 | Implemented | `daughtersOfKhaine.test.ts` (Heartrender 5 attacks at 10 damage points)                                                     |      |
| Crown of Serpents             | The Shadow Queen        | deb0-8004-bd3d-3e2f | Implemented | Start-of-combat window; 5 dice, +2 against a constricted target, pick effects (I162)                                        | DK5b |
| Two Bodies, One Soul          | The Shadow Queen        | 69ea-11cf-7610-62bb | Implemented | Hero phase, once per battle after 3 Blessings: replacement within 3" of Morathi-Khaine or the Shadow Queen (I164)           | DK5c |
| Fanatical Blademaster         | Slaughter Queen         | d5b5-053a-4b14-e10b | Implemented | `daughtersOfKhaine.test.ts` (3+: blessings for the target until your next turn; 2 after 3 uses of Blessings; Exalted); I160 |      |
| Fire and Flight               | Khinerai Heartrenders   | a454-bea2-61a4-a2c0 | Implemented | Move 2D6" after shooting                                                                                                    | DK6b |
| Fight and Flight              | Khinerai Lifetakers     | 73b1-d6ce-3015-d404 | Implemented | Move 12" out of combat in a combat phase                                                                                    | DK6b |
| Catechisms of Violence        | Hag Queen               | 14e2-ceb9-c771-8206 | Implemented | Combat-phase aura for the rest of the turn                                                                                  | DK6b |
| Paragon of Slaughter          | High Gladiatrix         | 5a00-c86a-30ba-19c0 | Implemented | Hero phase, once per turn for the army: +1 Rend this turn, on a 3+ unless in combat; Exalted (I165)                         | DK6  |
| Shadow Leap                   | Khainite Shadowstalkers | 1e1a-84ff-c9f6-9f05 | Implemented | Your movement phase, once per turn for the army: set up again more than 9" from enemies (I165)                              | DK6  |
| Wicked Wardens                | Blood Hags              | c80d-5335-62e3-479c | Implemented | Anti-charge (+1 Rend) wholly within 12" of a Cauldron of Blood or the Shrine of Dark Tribute (I165)                         | DK6  |
| Crimson Offerings             | Blood Hags              | 863b-54a7-0844-dbeb | Implemented | Reaction to Blessings of Khaine                                                                                             | DK6b |
| Crystal Touch                 | Blood Sisters           | 2b25-1514-4bd8-1438 | Implemented | Start-of-combat window, once per turn for the army: Strike-last on a roll up to Health (I165)                               | DK6  |
| Hand of Khaine (heroic trait) | Hag Queen               | dba4-17a7-3f99-7253 | Implemented | 2D6 against a Hero's Health; two fights                                                                                     | DK6b |
| Witchbrew (artefact)          | Slaughter Queen         | 4966-071f-46db-2e0e | Implemented | Hero phase, 3+: negative save modifiers and Rend ignored until your next turn (I165)                                        | DK6  |

### Spell and prayer lores

| Ability                    | Lore                         | BSData id           | Status      | Gap                                 | Task |
| -------------------------- | ---------------------------- | ------------------- | ----------- | ----------------------------------- | ---- |
| Steed of Shadows           | Lore of Shadows              | dd4e-5747-8540-1cda | Implemented | Charge after running                | DK7  |
| Mindrazor                  | Lore of Shadows              | 369e-cd86-ce81-6e   | Implemented | Charge (+1 Damage) on melee weapons | DK7  |
| Black Horror of Ulgu       | Lore of Shadows              | 92c2-a6ed-cab3-1aa1 | Implemented | Targets cannot run                  | DK7  |
| Covenant of the Iron Heart | Prayers of the Khainite Cult | 53de-3171-59b5-71ac | Implemented | +10 control score and more          | DK7  |
| Catechism of Murder        | Prayers of the Khainite Cult | a2fe-655d-a868-0f44 | Implemented | Crit (Auto-wound) on melee weapons  | DK7  |
| Dance of Doom              | Prayers of the Khainite Cult | e7bd-f4e3-ed88-24b6 | Implemented | +1 Attacks on melee weapons         | DK7  |

### Manifestations of Khaine

| Ability                 | Lore or manifestation    | BSData id           | Status      | Gap                   | Task |
| ----------------------- | ------------------------ | ------------------- | ----------- | --------------------- | ---- |
| Summon Bladewind        | Manifestations of Khaine | 493d-2026-920c-4789 | Implemented | Summon spell          | DK7b |
| Summon Bloodwrack Viper | Manifestations of Khaine | da66-3e89-b90a-a1bf | Implemented | Summon spell          | DK7b |
| Summon Heart of Fury    | Manifestations of Khaine | 1331-7d9d-0431-044f | Implemented | Summon spell          | DK7b |
| Unnatural Edge          | Bladewind                | 691a-d5ae-709-24cb  | Implemented | Manifestation ability | DK7b |
| Crushing Coils          | Bloodwrack Viper         | abf4-806d-a81e-92e4 | Implemented | Manifestation ability | DK7b |
| Bind and Bite           | Bloodwrack Viper         | dd01-00e4-35dc-2d36 | Implemented | Manifestation ability | DK7b |
| Locus of the Murder God | Heart of Fury            | cdc6-d70f-4f4a-8f50 | Implemented | Manifestation ability | DK7b |

### Daughters of Khaine: the rest of the range

Audit of 2026-12-14 (the owner asked for the full range), from `data/factions/daughters-of-khaine.json` at BSData `28ca9405`: every formation, enhancement and warscroll ability not in the rows above. Counts: **43 implemented, 0 partly, 0 missing** (43 rows; the five Scourge of Ghyran rows went with those units on 2026-12-14, I220). Tests for DK10 to DK15b are in `src/rules/factions/daughtersOfKhaineDk10.test.ts`, `daughtersOfKhaineDk11.test.ts`, `daughtersOfKhaineDk12.test.ts`, `daughtersOfKhaineDk13.test.ts`, `daughtersOfKhaineDk13b.test.ts`, `daughtersOfKhaineDk14.test.ts`, `daughtersOfKhaineDk15.test.ts` and `daughtersOfKhaineDk15b.test.ts`; readings I171 to I206.

| Ability                                                      | Unit or group                              | BSData id           | Status      | Task  |
| ------------------------------------------------------------ | ------------------------------------------ | ------------------- | ----------- | ----- |
| Heretic's Bane                                               | Frenzied Devotees (formation)              | c41e-7f4c-74b8-0227 | Implemented | DK10  |
| Bloody-Handed Worshippers                                    | Cold-Hearted Murderers (formation)         | 4b6f-c471-9ca3-9813 | Implemented | DK10  |
| Final Frenzy                                                 | Fervent Ritualists (formation)             | 7791-117b-28d4-bc4a | Implemented | DK10  |
| Shadow-Blooded                                               | Heroic Traits                              | 5aa7-571c-650e-163f | Implemented | DK10  |
| Murderous Duellist                                           | Heroic Traits                              | b195-c019-848e-623c | Implemented | DK10  |
| Murder Manifested                                            | Heroic Traits                              | 3f6d-6cdf-0c23-0943 | Implemented | DK13b |
| Loyal Unto Death                                             | Heroic Traits                              | e431-4017-ce60-06fb | Implemented | DK10  |
| Honoured Among Sects                                         | Heroic Traits                              | 59e3-9378-5f61-5318 | Implemented | DK10  |
| Crimson Draught                                              | Artefacts of Power                         | 22f2-cf35-15a5-2c6f | Implemented | DK10  |
| Darkling Elixir                                              | Artefacts of Power                         | 5465-2004-d248-90f1 | Implemented | DK10  |
| Ulguan Reactions                                             | Boons of Shadow                            | b477-f5f7-e023-5f86 | Implemented | DK11  |
| Talismans of Shadow                                          | Boons of Shadow                            | 283d-e0bd-3f39-c068 | Implemented | DK11  |
| Tenebrous Aura                                               | Boons of Shadow                            | 6213-a05c-ccfc-4e7c | Implemented | DK11  |
| Dance of Death                                               | Sisters of Slaughter                       | 1c60-805d-725e-7ed2 | Implemented | DK12  |
| Consecrated Revulsion                                        | Slaughter Queen on Cauldron of Blood       | 0caa-e1d5-64e7-a67d | Implemented | DK13  |
| Icon of Slaughter                                            | Slaughter Queen on Cauldron of Blood       | 1bc5-76b1-223d-8394 | Implemented | DK13  |
| Acrobatic Bloodshed                                          | Gryselle's Arenai                          | 0b4a-e3e9-278a-f17c | Implemented | DK15  |
| Heartseekers                                                 | Blood Stalkers                             | f16d-95a0-bfc6-b0e7 | Implemented | DK12  |
| Frenzied Slaughter                                           | Melusai Ironscale (Scourge of Aqshy)       | f867-1ae2-c487-1e5c | Implemented | DK11  |
| Outmanoeuvre                                                 | Doomfire Warlocks                          | 7691-e6cc-d272-6d02 | Implemented | DK12  |
| Hidden Agent                                                 | Maleneth Witchblade                        | 5fc0-6950-3c0a-e660 | Implemented | DK15b |
| Strike from the Shadows                                      | Maleneth Witchblade                        | 5e7f-2e70-8933-5403 | Implemented | DK15b |
| Vial of Secrets                                              | Maleneth Witchblade                        | f378-e436-3f43-6557 | Implemented | DK15  |
| Rituals of Prophecy                                          | Knives of the Crone                        | 932c-d8b9-92a1-6e79 | Implemented | DK15  |
| The Croneseer                                                | Krethusa the Croneseer                     | bd85-101f-cb5e-6fd2 | Implemented | DK14  |
| Omens of Doom                                                | Krethusa the Croneseer                     | 3fb5-216c-67ab-895e | Implemented | DK14  |
| Morgwaeth the Bloodied                                       | Morgwaeth's Blade-coven                    | 8426-7a64-2ab4-dd45 | Implemented | DK15  |
| Witchbrew                                                    | Morgwaeth's Blade-coven                    | 8c8e-6da2-618c-3421 | Implemented | DK15  |
| Wrathful Repulsion                                           | Hag Queen on Cauldron of Blood             | 556d-e927-533f-1b86 | Implemented | DK13  |
| Roaring Idol                                                 | Hag Queen on Cauldron of Blood             | f16c-01bc-b26c-c34d | Implemented | DK13  |
| Lord of Murder Incarnate                                     | Avatar of Khaine                           | f592-56ee-d945-b9c4 | Implemented | DK13  |
| Wrath of Khaine                                              | Avatar of Khaine                           | 0706-e010-8165-e043 | Implemented | DK13  |
| Exsanguinating Glare                                         | Bloodwrack Medusa                          | c9e5-4ff8-bf47-fc58 | Implemented | DK12  |
| Arcane Resonance                                             | Bloodwrack Medusa                          | 734f-48a5-13ca-61e0 | Implemented | DK12  |
| Mask of Shadowed Mirrors                                     | The Shadeborn                              | 681f-98d5-f154-1943 | Implemented | DK15  |
| Shadow Leap                                                  | The Shadeborn                              | c888-c4dc-7003-80f2 | Implemented | DK15  |
| Shadow Lariat                                                | Khainite Shadowstalkers (Scourge of Aqshy) | f1ba-8868-3655-6ce5 | Implemented | DK11  |
| Aura of Agony                                                | Bloodwrack Shrine                          | 93af-9bbf-edc6-456e | Implemented | DK13b |
| Born of Slaughter                                            | Bloodwrack Shrine                          | b21f-9739-5c53-7860 | Implemented | DK13b |
| Agonising Spasms                                             | Bloodwrack Shrine                          | 43ce-1903-7fc9-bf04 | Implemented | DK13  |
| Ironscale's Fury                                             | Melusai Ironscale                          | 0abd-128d-c3c6-bd17 | Implemented | DK12  |
| Frenzied Fervour                                             | Witch Aelves                               | 1f03-da3d-a7b1-f0e6 | Implemented | DK12  |
| Forbidden Power, Krondspine, Twilit Sorceries, Primal Energy | Shared manifestation lores                 | (several)           | Implemented | DK16c |

Shared manifestation lores: all four are in (DK16, DK16b and DK16c, rows under Summoned manifestations). Forbidden Power was also CS7 and CS7b, so those rows below are Implemented.

## Cities of Sigmar: Collegiate Exemplars (proposed list)

Audit of 2026-12-13 (task CS2), from `data/factions/cities-of-sigmar.json` at BSData `28ca9405`. It covers the list proposed in `docs/factions/cities-of-sigmar.md` (The list), awaiting the owner's approval before CS3.

Counts: **19 implemented, 0 partly, 9 missing** (28 rows; six came with CS4 and the four Forbidden Power rows with DK16c, and the Forbidden Power manifestation warscrolls' own abilities named in their summon rows). These rows are not in the Counts line at the top.

Every row is Missing: units play on their profiles until their batch lands. New army state: which units are **under orders** this battle round (Form Up), used by most rows; it goes in CS4 first.

### Battle traits, formation and enhancements

| Ability                | BSData id           | Status      | Gap                                                                                                                                                   | Task |
| ---------------------- | ------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Form Up                | ba11-eaf6-71e9-213  | Implemented | `citiesOfSigmarCs4.test.ts`: Start of the battle round, offered again while a legal trio remains; **under orders** is an effect shown as a chip; I221 | CS4  |
| Take Aim               | 11c5-c994-64df-350a | Implemented | `citiesOfSigmarCs4.test.ts`: one option per ranged weapon; I221                                                                                       | CS4  |
| Sound the Attack       | 7b07-d086-b6a7-c4a0 | Implemented | Reaction to a charge by a unit under orders: lowest charge die matches the highest                                                                    | CS4c |
| Into Them, You Dogs!   | c8e5-fb20-1bc4-bb45 | Missing     | Combat phase, once per turn: a field officer's first fight may target a unit that has not fought                                                      | CS4  |
| Hurl Them Back!        | 61f3-1539-8aa3-9e05 | Implemented | `citiesOfSigmarCs4.test.ts`: offered at the start of the combat phase; I222                                                                           | CS4  |
| Masters of the Arcane  | df89-8c5c-57fa-fd29 | Implemented | `citiesOfSigmarCs4.test.ts`: +1 to banishment for Wizards under orders; arcane manipulation comes with the warscrolls that use it (CS5)               | CS4  |
| Cosmopolitan Leader    | f5f0-74f8-04db-e9f0 | Implemented | `citiesOfSigmarCs4.test.ts`: 1 rage die per target, fury catch-up as for Armour Cruncher; I224                                                        | CS4  |
| Bones of Saint Ignifus | ff-fea1-9cae-7fdf   | Implemented | `citiesOfSigmarCs4b.test.ts`: a roll reaction, once per phase; the bearer counts as within 12" of itself (I225)                                       | CS4  |

### Warscrolls

| Ability                | Unit                                 | BSData id           | Status      | Gap                                                                                                                | Task |
| ---------------------- | ------------------------------------ | ------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------ | ---- |
| Coordinate Attacks     | Fusil-Major on Ogor Warhulk          | cd9f-99d3-f8e8-d966 | Implemented | Your shooting phase: +1 to hit for Sigmarite units under orders against one enemy                                  | CS5  |
| Storm of Steel         | Freeguild Cavaliers                  | c70-e671-f193-3c85  | Missing     | Charge phase: this unit and a friendly target act together (3+ unless under orders)                                | CS5c |
| Freeguild Adjutants    | Freeguild Command Corps Adjutants    | 88cf-5414-c11d-9bac | Implemented | Your hero phase: +5 control score (3+ unless in combat)                                                            | CS5  |
| Seize the Souls        | Freeguild Command Corps Auxiliaries  | b071-044d-17c9-c221 | Implemented | Your hero phase, 3+: the target cannot be healed or have models returned                                           | CS5  |
| Field Surgery          | Freeguild Command Corps Auxiliaries  | 3bae-2d21-ca5f-f064 | Implemented | End of any turn, 3+: return slain models (D3 Infantry, 1 Cavalry)                                                  | CS5  |
| Lurking Spymaster      | Freeguild Command Corps Whisperblade | 9859-f9c6-1dc3-e6a0 | Implemented | Passive: never in Form Up; cannot be attacked within combat range of a Sigmarite Infantry unit of 3+ models (I232) | CS5b |
| Relentless Bombardment | Ironweld Great Cannon                | 81a9-6f2b-e63b-d6df | Implemented | Shooting phase, 3+ (+1 under orders): -2 to the target's charge and run rolls                                      | CS5b |
| Front-line Commander   | Freeguild Marshal and Relic Envoy    | 3bce-aa90-96d2-acc9 | Missing     | Once per battle, reaction to its fight: a nearby Sigmarite Infantry or Monster fights too                          | CS5c |
| Attendant Relic Envoy  | Freeguild Marshal and Relic Envoy    | 2112-548a-2352-e516 | Implemented | Your hero phase: the Relic Envoy token goes next to a target, which is under orders while the Marshal is (I232)    | CS5b |
| Protective Focus       | Battlemage                           | 6df7-9a6c-1b90-ddad | Implemented | Asked at the start of the game: no miscast damage for one chosen spell (I232)                                      | CS5b |

### Lores

| Ability                         | Lore                            | BSData id           | Status      | Gap                                                                             | Task  |
| ------------------------------- | ------------------------------- | ------------------- | ----------- | ------------------------------------------------------------------------------- | ----- |
| Curse of Scorched Metal         | Spells of the Collegiate Arcane | 2e13-d3dd-9a26-e85  | Missing     | Spell: hit rolls of 1 hurt the target on its next attack                        | CS6   |
| High Star's Light               | Spells of the Collegiate Arcane | f997-75c4-5486-233  | Missing     | Spell: +1 Attacks on the target's melee weapons                                 | CS6   |
| Speed of the Twin-tailed Comet  | Spells of the Collegiate Arcane | 1304-72b7-5ee2-2f3d | Missing     | Spell: +3" Move for non-War Machine units wholly within 12"                     | CS6   |
| Holy Aegis                      | Scriptures of Sigmar            | e699-1a18-62bd-dafe | Missing     | Prayer: ignore the first damage point each phase; second target on 7+           | CS6   |
| Benediction of the High Heavens | Scriptures of Sigmar            | 23be-1f50-f64d-968d | Missing     | Prayer: Heal (D3) the target and the chanter; more on 7+                        | CS6   |
| Reckoning of Sinners            | Scriptures of Sigmar            | c46c-f2e-df0d-f8ec  | Missing     | Prayer: enemy units get a maximum on a roll; second target on 10+               | CS6   |
| Summon Horrorghast              | Forbidden Power                 | fa9f-9111-a3e2-cdcd | Implemented | Summon; Harbinger of Horror (a59-1e45-94a8-3c90)                                | DK16c |
| Summon Lauchon the Soulseeker   | Forbidden Power                 | eba-b6d2-203a-8ba3  | Implemented | Summon; Traverse the Tides of Death (2e3f-3b03-af72-7a50)                       | DK16c |
| Summon Shards of Valagharr      | Forbidden Power                 | da-661d-5e6c-46dc   | Implemented | Summon a two-part manifestation; Phantasmal Translocation, Ensnaring Soul-drain | DK16c |
| Summon Soulscream Bridge        | Forbidden Power                 | c400-fd73-7e04-eade | Implemented | Summon a two-part manifestation; Deathly Passage                                | DK16c |

### Cities of Sigmar: the rest of the range

Audit of 2026-12-14 (the owner asked for the full range), from `data/factions/cities-of-sigmar.json` at BSData `28ca9405` after the Scourge of Ghyran prune (I220): every formation, enhancement and warscroll ability not in the rows above. Counts: **15 implemented, 0 partly, 113 missing** (128 rows). Batches: CS4 formations and enhancements, CS8 war machines and monsters, CS9 duardin, the Devoted of Sigmar and the Freeguild, CS10 the Darkling Covens and the Scourge Privateers, CS11 named heroes and the rest.

| Ability                                         | Unit or group                                                      | BSData id           | Status                                                                      | Task |
| ----------------------------------------------- | ------------------------------------------------------------------ | ------------------- | --------------------------------------------------------------------------- | ---- |
| To the Last                                     | Stalwart Guardians (formation)                                     | b49a-35fc-1cf5-7848 | Implemented (`citiesOfSigmarCs4.test.ts`)                                   | CS4  |
| Throngs of the Faithful                         | Zealous Hordes (formation)                                         | f184-caa1-5d57-f9be | Implemented (`citiesOfSigmarCs4c.test.ts`)                                  | CS4c |
| Dawnbringer Crusade                             | Swift Reinforcements (formation)                                   | f462-cd42-adfd-a4ac | Implemented (`citiesOfSigmarCs4c.test.ts`)                                  | CS4c |
| Have No Mercy                                   | Thrall Warhost (formation)                                         | c28c-0093-550a-d7d0 | Implemented (`citiesOfSigmarCs4b.test.ts`; asked before Form Up)            | CS4  |
| I've Seen Worse and Killed Better               | Grudgebound War Throng (formation)                                 | f1d5-c4b2-abe2-7a7c | Implemented (`citiesOfSigmarCs4b.test.ts`; start of the enemy combat phase) | CS4  |
| Stentorian General                              | Heroic Traits                                                      | 4959-5ede-1b79-3ce1 | Implemented (`citiesOfSigmarCs4.test.ts`; I223)                             | CS4  |
| Beloved Leader                                  | Heroic Traits                                                      | 50bc-2de2-fd14-7f25 | Implemented (`citiesOfSigmarCs4c.test.ts`)                                  | CS4c |
| Grizzled Drillmaster                            | Heroic Traits                                                      | 64bf-6ab8-2a48-192  | Implemented (`citiesOfSigmarCs4.test.ts`; I223)                             | CS4  |
| Pious Veteran                                   | Heroic Traits                                                      | 8e0d-979a-de56-2489 | Missing                                                                     | CS4  |
| Bristling Attitude                              | Heroic Traits                                                      | c6d2-baa2-0a6e-bbf3 | Implemented (`citiesOfSigmarCs4c.test.ts`)                                  | CS4c |
| The Last Blade of Embergard                     | Artefacts of Power                                                 | 96b7-38d0-c137-856  | Implemented (`citiesOfSigmarCs4b.test.ts`)                                  | CS4  |
| The Sphere Celestial                            | Artefacts of Power                                                 | d4cf-cc63-c61c-4f4d | Missing                                                                     | CS4  |
| Twin-tailed Comet of Honour                     | Decorations for Valour                                             | a8dc-1c3e-5c04-e9bf | Implemented (`citiesOfSigmarCs4b.test.ts`; objectives only (I227))          | CS4  |
| The Living City Cross                           | Decorations for Valour                                             | 15a0-434e-936f-4a6c | Implemented (`citiesOfSigmarCs4b.test.ts`)                                  | CS4  |
| Aqshian Order of Merit                          | Decorations for Valour                                             | 153b-7b1e-a4e2-1d46 | Implemented (`citiesOfSigmarCs4c.test.ts`)                                  | CS4c |
| Prototype Arco-Combustor Uninhibitor            | Ironweld Innovations                                               | 052d-bf63-8151-b10d | Implemented (`citiesOfSigmarCs4b.test.ts`)                                  | CS4  |
| Emergency Bellows                               | Ironweld Innovations                                               | db76-e7a6-9847-877d | Missing                                                                     | CS4  |
| Grapple-net Launcher                            | Ironweld Innovations                                               | 5926-de73-f84a-465b | Implemented (`citiesOfSigmarCs4b.test.ts`; I226)                            | CS4  |
| Runic Crucible                                  | Alchemite Warforger                                                | 9494-ad55-d1f4-e146 | Missing                                                                     | CS8  |
| Crucible of Rage                                | Alchemite Warforger (Scourge of Aqshy)                             | 6456-4a7a-d0e4-b3c8 | Missing                                                                     | CS8  |
| Incandescent Incineration                       | Aqshian Pyrocaster                                                 | f726-3695-c3c0-458c | Missing                                                                     | CS8  |
| The Flames of Aqshy                             | Aqshian Pyrocaster                                                 | 18a1-61b5-2577-80dd | Missing                                                                     | CS8  |
| Storm of Shemtek                                | Battlemage on Celestial Hurricanum                                 | 590e-ea03-6f45-eb7f | Missing                                                                     | CS8  |
| Portents of Battle                              | Battlemage on Celestial Hurricanum                                 | 3e84-9072-f8af-e91d | Missing                                                                     | CS8  |
| Ghurish Ferocity                                | Battlemage on Griffon                                              | 6eb1-8714-3982-1690 | Missing                                                                     | CS8  |
| Battle Damaged                                  | Battlemage on Griffon                                              | e944-5a45-a99-3bce  | Missing                                                                     | CS8  |
| Searing Beam of Light                           | Battlemage on Luminark of Hysh                                     | 3acd-4979-35ef-2dd9 | Missing                                                                     | CS8  |
| Aura of Protection                              | Battlemage on Luminark of Hysh                                     | 492a-3d01-ab36-6409 | Missing                                                                     | CS8  |
| Battle Damaged                                  | Cannonade Cogfort                                                  | 98a3-ec31-ff23-06ad | Missing                                                                     | CS8  |
| Full Power!                                     | Cannonade Cogfort                                                  | 88ee-cf5d-d383-f720 | Missing                                                                     | CS8  |
| Overheating                                     | Cannonade Cogfort                                                  | aad1-f68c-09fc-a9ae | Missing                                                                     | CS8  |
| Special Ammunition                              | Cannonade Cogfort                                                  | 40ea-2bd3-30ac-511e | Missing                                                                     | CS8  |
| Storm of Shemtek                                | Celestial Hurricanum                                               | 3d36-c99d-6221-d9fd | Missing                                                                     | CS8  |
| Portents of Battle                              | Celestial Hurricanum                                               | 2ad4-9e95-8cb8-a74c | Missing                                                                     | CS8  |
| Direct the Gyrocorps                            | Cogsmith                                                           | eed6-7-7562-e58a    | Missing                                                                     | CS8  |
| Battle Damaged                                  | Conqueror Cogfort                                                  | 5678-54a5-4957-02ea | Missing                                                                     | CS8  |
| Full Charge!                                    | Conqueror Cogfort                                                  | 4e71-1c15-438d-85b4 | Missing                                                                     | CS8  |
| Overheating                                     | Conqueror Cogfort                                                  | 9d85-fad5-328f-0e82 | Missing                                                                     | CS8  |
| All Aboard!                                     | Conqueror Cogfort                                                  | a24a-0a0a-4abf-6c6b | Missing                                                                     | CS8  |
| Sally Forth                                     | Conqueror Cogfort                                                  | 7e00-4344-45b2-25cf | Missing                                                                     | CS8  |
| 'For Sigmar, For Glory!'                        | Freeguild Cavalier-Marshal                                         | 9d2f-f3d6-2668-108c | Missing                                                                     | CS8  |
| Run Down the Foe                                | Freeguild Cavalier-Marshal                                         | b1f7-272d-c217-cb7c | Missing                                                                     | CS8  |
| Battle Damaged                                  | Freeguild Marshal on Griffon                                       | 644e-a351-447b-1552 | Missing                                                                     | CS8  |
| Tactical Acumen                                 | Freeguild Marshal on Griffon                                       | 2402-bae6-698b-bd1  | Missing                                                                     | CS8  |
| Piercing Bloodroar                              | Freeguild Marshal on Griffon                                       | fa49-a1dc-a44e-95c4 | Missing                                                                     | CS8  |
| Grudgebuster Bombs                              | Gyrobomber                                                         | 63ec-904c-b04d-116f | Missing                                                                     | CS8  |
| Guild Bombs                                     | Gyrocopter                                                         | a4-12f1-9264-1ccb   | Missing                                                                     | CS8  |
| Searing Beam of Light                           | Luminark of Hysh                                                   | a7df-d760-56f5-6443 | Missing                                                                     | CS8  |
| Aura of Protection                              | Luminark of Hysh                                                   | e1f4-90e5-462c-541  | Missing                                                                     | CS8  |
| More Pressure!                                  | Steam Tank                                                         | 6224-23ad-e7b2-152c | Missing                                                                     | CS8  |
| Division Commander                              | Steam Tank Commander                                               | 149d-21e8-ee37-ede  | Missing                                                                     | CS8  |
| More Pressure!                                  | Steam Tank Commander                                               | 321e-760e-c267-6548 | Missing                                                                     | CS8  |
| Pater Filius                                    | Brethren of the Bolt                                               | 2288-e899-d70f-8856 | Missing                                                                     | CS9  |
| Crackling with Faith                            | Brethren of the Bolt                                               | cc19-4eab-a306-e92d | Missing                                                                     | CS9  |
| Bolt from the Blue                              | Brethren of the Bolt                                               | e4fe-770f-7c25-5bc8 | Missing                                                                     | CS9  |
| Hauled to War                                   | Dawner's Triumph                                                   | 9233-1d25-f3ba-22b7 | Missing                                                                     | CS9  |
| Fury of the Faithful                            | Dawner's Triumph                                                   | 2eca-8671-d0bf-9d12 | Missing                                                                     | CS9  |
| Glorious Martyrs                                | Flagellants                                                        | e283-1b5c-f063-7bbe | Missing                                                                     | CS9  |
| Blackpowder Squire                              | Freeguild Fusiliers                                                | 2214-ac5-b7da-48db  | Missing                                                                     | CS9  |
| Fortified Position                              | Freeguild Fusiliers                                                | 9a99-6613-4950-9725 | Missing                                                                     | CS9  |
| Not One Step Back                               | Freeguild Gallants                                                 | 9995-6b0e-9171-90a3 | Missing                                                                     | CS9  |
| Break Them Upon the Walls                       | Freeguild Gallants                                                 | ccc8-16f8-f643-24bd | Missing                                                                     | CS9  |
| Cinders and Ashes                               | Freeguild Grenadiers                                               | b8f0-9e29-abce-6515 | Missing                                                                     | CS9  |
| Steel of Helm and Heart                         | Freeguild Steelhelms                                               | 39c2-986b-b2ea-3032 | Missing                                                                     | CS9  |
| Aggressive Defenders                            | Gate Gargants                                                      | 9d6f-bfcc-2fcf-8f91 | Missing                                                                     | CS9  |
| Open the Gates!                                 | Gate Gargants                                                      | a0f1-03ef-6a56-5862 | Missing                                                                     | CS9  |
| Oathsworn                                       | Hammerers                                                          | 113d-37a8-29ee-d117 | Missing                                                                     | CS9  |
| Gromril Shieldwall                              | Ironbreakers                                                       | b3cc-aaa3-2bbc-adb  | Missing                                                                     | CS9  |
| Cinderblast Bomb                                | Irondrakes                                                         | 2459-ce75-84d5-99b6 | Missing                                                                     | CS9  |
| 'I Thought Duardin Were Made of Sterner Stuff!' | Longbeards                                                         | d7bb-dcf-51b7-4ca3  | Missing                                                                     | CS9  |
| Consecrate the Land                             | Mallus Forgepriest                                                 | 8557-65b2-78d9-cb1b | Missing                                                                     | CS9  |
| The Great Wheel Turns                           | Pontifex Zenestra, Matriarch of the Great Wheel                    | c3e7-338c-f601-da40 | Missing                                                                     | CS9  |
| Vessel of Sigmar                                | Pontifex Zenestra, Matriarch of the Great Wheel                    | ff25-d46d-a55f-3561 | Missing                                                                     | CS9  |
| Sigmar's Blessing                               | Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy) | 716c-d583-050d-5534 | Missing                                                                     | CS9  |
| Unquenchable Faith                              | Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy) | b319-9e7a-b5c1-48a6 | Missing                                                                     | CS9  |
| Runes of Spellbreaking                          | Runelord                                                           | 2b08-4cd-6cbe-7479  | Missing                                                                     | CS9  |
| Forgefire                                       | Runelord                                                           | f804-1d1d-1d46-ace3 | Missing                                                                     | CS9  |
| Fearless Leader                                 | Warden King                                                        | d11f-d74d-dcf7-d97e | Missing                                                                     | CS9  |
| Ancestral Grudgebearer                          | Warden King                                                        | e357-61bc-2b75-d574 | Missing                                                                     | CS9  |
| Expert Pathfinders                              | Wildercorps Hunters                                                | 4493-25a0-a260-4032 | Missing                                                                     | CS9  |
| Prepared Arrival                                | Wildercorps Hunters                                                | 999-bad3-ee40-5bca  | Missing                                                                     | CS9  |
| Hidden Murderer                                 | Assassin                                                           | 6fb9-29a3-16c5-2851 | Missing                                                                     | CS10 |
| In for the Kill                                 | Assassin                                                           | 35d1-d1c0-3364-d5da | Missing                                                                     | CS10 |
| Swift Shots                                     | Black Ark Corsairs                                                 | 489-b25-9937-e4e9   | Missing                                                                     | CS10 |
| 'At Them, You Curs!'                            | Black Ark Fleetmaster                                              | 2fd4-93a5-1c52-261d | Missing                                                                     | CS10 |
| Steel and Sorcery                               | Black Guard                                                        | fc1c-a4bf-aef4-7514 | Missing                                                                     | CS10 |
| Merciless Conquerors                            | Bleakswords                                                        | 8df-c63e-2224-9798  | Missing                                                                     | CS10 |
| Sow Havoc                                       | Dark Riders                                                        | 21b3-c72b-7455-2c76 | Missing                                                                     | CS10 |
| Storm of Iron-tipped Bolts                      | Darkshards                                                         | 6b8c-ca35-d898-5d86 | Missing                                                                     | CS10 |
| Scythed Runners                                 | Drakespawn Chariot                                                 | e7e-9463-722-f0b9   | Missing                                                                     | CS10 |
| Bestial Instincts                               | Drakespawn Knights                                                 | 1017-ea7d-e224-1a96 | Missing                                                                     | CS10 |
| Battle Damaged                                  | Dreadlord on Black Dragon                                          | 650b-d27b-8a3a-6a9  | Missing                                                                     | CS10 |
| Indiscriminate Slaughter                        | Dreadlord on Black Dragon                                          | 5ef-778e-b78-43b5   | Missing                                                                     | CS10 |
| Under the Shadow of Black Wings                 | Dreadlord on Black Dragon                                          | b90a-83db-3f89-431d | Missing                                                                     | CS10 |
| Coven Guard                                     | Dreadspears                                                        | d41d-3e44-4917-1095 | Missing                                                                     | CS10 |
| Severing Strike                                 | Executioners                                                       | e76c-cdd0-eb05-9ae1 | Missing                                                                     | CS10 |
| Goaded and Whipped                              | Kharibdyss                                                         | 9fcb-40dd-c4b9-deed | Missing                                                                     | CS10 |
| Abyssal Howl                                    | Kharibdyss                                                         | 0b9d-2620-aa0c-0e4f | Missing                                                                     | CS10 |
| Prize Specimens                                 | Scourgerunner Chariot                                              | e867-d4c3-7101-bc1d | Missing                                                                     | CS10 |
| Cruel Sacrifice                                 | Sorceress                                                          | ee9f-911b-b02f-dcbb | Missing                                                                     | CS10 |
| Word of Pain                                    | Sorceress                                                          | d5c4-3344-ed34-3a3f | Missing                                                                     | CS10 |
| Battle Damaged                                  | Sorceress on Black Dragon                                          | a54a-5d5e-a32e-7921 | Missing                                                                     | CS10 |
| Command Underlings                              | Sorceress on Black Dragon                                          | 34e3-2b10-ba1f-34d2 | Missing                                                                     | CS10 |
| Feed on Life Force                              | Sorceress on Black Dragon                                          | dfe-3402-3fce-d63f  | Missing                                                                     | CS10 |
| Dark Sorcery                                    | Sorceress on Black Dragon                                          | 7883-3890-cdaa-e2df | Missing                                                                     | CS10 |
| Impossible To Destroy                           | War Hydra                                                          | 88c1-736c-9c99-3ec5 | Missing                                                                     | CS10 |
| Six-headed Strike                               | War Hydra                                                          | f183-fbad-6a6e-27dd | Missing                                                                     | CS10 |
| Deathly Candlelight                             | Amethyst Knellmage                                                 | 352b-b850-4fd5-eca5 | Missing                                                                     | CS11 |
| Ominous Presence                                | Amethyst Knellmage                                                 | 0cda-e71a-a2a1-dd6e | Missing                                                                     | CS11 |
| Relentless Hunters                              | Callis and Toll                                                    | ad1e-dc0e-d0d4-9016 | Missing                                                                     | CS11 |
| Right Tools for the Job                         | Callis and Toll                                                    | 913d-a159-a223-9eb9 | Missing                                                                     | CS11 |
| Lantern of All-Knowledge                        | Erasmus Zonn, the Enlightened One                                  | 9d71-50e8-f139-29c7 | Missing                                                                     | CS11 |
| Realmsphere Mastery                             | Erasmus Zonn, the Enlightened One                                  | c1b4-a293-388c-ac8e | Missing                                                                     | CS11 |
| The Four Corners of the Realms                  | Erasmus Zonn, the Enlightened One                                  | a5c0-28d2-cb52-6395 | Missing                                                                     | CS11 |
| Guardian and Mentor                             | Galen and Doralia ven Denst                                        | 554-45f7-4ec0-53e2  | Missing                                                                     | CS11 |
| Weapons of Banishment                           | Galen and Doralia ven Denst                                        | 79d9-79cb-1fab-684e | Missing                                                                     | CS11 |
| Flamewood Stakes                                | Hexbane's Hunters                                                  | 5305-45e1-e7dc-2500 | Missing                                                                     | CS11 |
| Hunt with Conviction                            | Hexbane's Hunters                                                  | 89c2-f7db-3ae0-9e44 | Missing                                                                     | CS11 |
| Harrying Attacks                                | Jorvan Kreel, Heir of the Kraken                                   | 0758-9662-bc46-755e | Missing                                                                     | CS11 |
| Prowling Ash Panther                            | Jorvan Kreel, Heir of the Kraken                                   | ebde-a75b-562f-c7fb | Missing                                                                     | CS11 |
| Fluid Combat Style                              | Jorvan Kreel, Heir of the Kraken                                   | 109d-d64b-fe8b-49e0 | Missing                                                                     | CS11 |
| Battle Damaged                                  | Tahlia Vedra, Lioness of the Parch                                 | 19b1-3b68-557a-23f0 | Missing                                                                     | CS11 |
| Combat Tactician                                | Tahlia Vedra, Lioness of the Parch                                 | b2eb-5ea1-28d9-2b4e | Missing                                                                     | CS11 |
| Lead from the Front                             | Tahlia Vedra, Lioness of the Parch                                 | 537e-11a5-8592-b785 | Missing                                                                     | CS11 |
| Paralysing Venom                                | Tahlia Vedra, Lioness of the Parch                                 | d0cd-c950-586e-dd44 | Missing                                                                     | CS11 |
| Hidden Agents                                   | Toll's Companions                                                  | ec0d-61fe-e091-53c8 | Missing                                                                     | CS11 |
| Emerge from the Shadows                         | Toll's Companions                                                  | cae9-c53e-5937-cec3 | Missing                                                                     | CS11 |
| Saviours of Cinderfall                          | Toll's Companions                                                  | 8d00-d4df-22fd-5950 | Missing                                                                     | CS11 |

## Summoned manifestations

Summoning is tested (above). The movement abilities of the Pendulum, the Purple Sun and the Gravetide are implemented (I115, `manifestation-moves.test.ts`); the other manifestation abilities are implemented too (I116 to I118, `manifestation-abilities.test.ts`). Their statlines and weapons are used; I24 covers movement, no objective control and no commands.

| Ability                       | Manifestation           | BSData id           | Status      | Gap                                                                                                                                                                                                                     | Task  |
| ----------------------------- | ----------------------- | ------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Scything Blade                | Aethervoid Pendulum     | 54d0-e6a1-c6e8-46a7 | Implemented | `manifestation-moves.test.ts` (own turn and the enemy's movement phase, M4o); I115. Targets are picked for the player                                                                                                   |       |
| The Pendulum Swings           | Aethervoid Pendulum     | 9ec5-1011-c05e-5045 | Implemented | `manifestation-moves.test.ts` (straight line along the blade), `magic.test.ts` (no charge or fight); I115                                                                                                               |       |
| Mechanisms of Time            | Chronomantic Cogs       | ad92-932-6f56-1d97  | Implemented | `manifestation-abilities.test.ts` (two choices, once a turn, Wizard within 3"; -1 to hit against Wizards, charge re-roll once, within 12", until your next turn); I116. The player chooses; the NPC picks automatically |       |
| Dancing Blades                | Quicksilver Swords      | 7b11-c623-fc14-4639 | Implemented | `manifestation-abilities.test.ts` (no ward rolls against its attacks); I117                                                                                                                                             |       |
| End Given Form                | Purple Sun of Shyish    | 42b5-c322-7e12-371c | Implemented | `manifestation-moves.test.ts`; I115. Targets are picked for the player                                                                                                                                                  |       |
| Pull of the Nadir             | Purple Sun of Shyish    | c99-9240-9da1-d029  | Implemented | `manifestation-abilities.test.ts` (-1 to save rolls within 3", friendly and enemy, not the Sun itself); I117                                                                                                            |       |
| Morbid Detonation             | Malevolent Maelstrom    | b8a4-541-b62-cf62   | Implemented | `manifestation-abilities.test.ts` (6 points, end of any turn, a dice per unit within 9", then destroyed); I117                                                                                                          |       |
| Necrotic Vortex               | Malevolent Maelstrom    | c711-ce6-1fb6-7abc  | Implemented | `manifestation-abilities.test.ts` (set-up, casts and slain models within 12", at most 6); I117                                                                                                                          |       |
| Bound for the Great Oubliette | Soulsnare Shackles      | 6817-e507-443e-1ff4 | Implemented | `manifestation-abilities.test.ts` (own hero phase, and the opponent's as a reaction; D3 on 2+, -Move; one unit once a turn); I118. The player picks the targets; the NPC picks automatically                            |       |
| Multiple Parts                | Soulsnare Shackles      | 9e13-160b-4a87-da4e | Implemented | `manifestation-abilities.test.ts` (three parts, each within 3" of another, destroyed together); S13, I118                                                                                                               |       |
| Pulled to the Grave           | Suffocating Gravetide   | 1fa3-5209-8869-8d58 | Implemented | `manifestation-moves.test.ts`; I115. The target is picked for the player                                                                                                                                                |       |
| Burning Up                    | The Burning Head        | c08-79dc-f4d5-dc9f  | Implemented | `primal-energy.test.ts`; I207                                                                                                                                                                                           | DK16  |
| Restored Vigour               | Emerald Lifeswarm       | 2899-7afa-38bc-a40e | Implemented | `primal-energy.test.ts`; I207                                                                                                                                                                                           | DK16  |
| Bounteous Healing             | Emerald Lifeswarm       | 5d6d-9bfb-60e3-db42 | Implemented | `primal-energy.test.ts`; I208. The NPC heals the most damaged unit                                                                                                                                                      | DK16  |
| Ravening Hunger               | Ravenak's Gnashing Jaws | 9b8b-617a-3c69-2af9 | Implemented | `primal-energy.test.ts`; I208                                                                                                                                                                                           | DK16  |
| Devourer of Magics            | Krondspine Incarnate    | 61af-1ae8-5d5e-d349 | Implemented | `primal-energy.test.ts`; I209                                                                                                                                                                                           | DK16  |
| Wild Form                     | Krondspine Incarnate    | 4f4-6041-9f7e-2585  | Implemented | `primal-energy.test.ts`; I209                                                                                                                                                                                           | DK16  |
| Arcane Predator               | Krondspine Incarnate    | 9456-22b9-7885-e464 | Implemented | `twilit-sorceries.test.ts`; I214. Used whenever an enemy manifestation is within 18"                                                                                                                                    | DK16b |
| Tendrils of Light and Shadow  | Geminids of Uhl-Gysh    | 7752-7084-5da1-812b | Implemented | `twilit-sorceries.test.ts`; I211                                                                                                                                                                                        | DK16b |
| Multiple Parts                | Geminids of Uhl-Gysh    | 7f8e-f2c5-2638-f35d | Implemented | `twilit-sorceries.test.ts` (2 parts within 9", destroyed together); I210                                                                                                                                                | DK16b |
| Blinding Light                | Prismatic Palisade      | fc0c-9252-758c-533c | Implemented | `twilit-sorceries.test.ts`; I212 (the base is the 32mm the data gives, awaiting the owner)                                                                                                                              | DK16b |
| Arcane Passage                | Umbral Spellportal      | b327-e576-8829-814d | Implemented | `twilit-sorceries.test.ts`; I213. The NPC does not use it                                                                                                                                                               | DK16b |
| Harbinger of Horror           | Horrorghast             | a59-1e45-94a8-3c90  | Implemented | `forbidden-power.test.ts`; I215                                                                                                                                                                                         | DK16c |
| Traverse the Tides of Death   | Lauchon the Soulseeker  | 2e3f-3b03-af72-7a50 | Implemented | `forbidden-power.test.ts`; I216. The NPC does not use it                                                                                                                                                                | DK16c |
| Phantasmal Translocation      | Shards of Valagharr     | 425b-721a-d7a1-26d4 | Implemented | `forbidden-power.test.ts`; I218. The NPC does not use it                                                                                                                                                                | DK16c |
| Ensnaring Soul-drain          | Shards of Valagharr     | 9d0c-ae55-1df5-ec0e | Implemented | `forbidden-power.test.ts`; I217                                                                                                                                                                                         | DK16c |
| Multiple Parts                | Shards of Valagharr     | 86da-767f-a1d7-9b8a | Implemented | I210                                                                                                                                                                                                                    | DK16c |
| Deathly Passage               | Soulscream Bridge       | f4c4-3de7-898a-b7d8 | Implemented | `forbidden-power.test.ts`; I219. The NPC does not use it                                                                                                                                                                | DK16c |
| Multiple Parts                | Soulscream Bridge       | 676c-91fa-8432-ee8d | Implemented | I210                                                                                                                                                                                                                    | DK16c |
| Multiple Parts                | Umbral Spellportal      | ba4a-41ff-85b6-17e7 | Implemented | `twilit-sorceries.test.ts`; I210                                                                                                                                                                                        | DK16b |

## Battle tactic cards

Not BSData abilities, listed because the lists name them. Rules in `src/rules/core/tactics/`, tests in `src/rules/core/battleTactics.test.ts`.

| Card                  | Status      | Evidence and gaps                                 | Task |
| --------------------- | ----------- | ------------------------------------------------- | ---- |
| Flanking Firestorm    | Implemented | Strike and Domination tested                      |      |
| Burning for Vengeance | Implemented | Strike and Domination tested; fugitive pick (I41) |      |
| Siege of Ashes        | Implemented | All three tiers tested (`tacticTiers.test.ts`)    |      |
| Legend of the Parch   | Implemented | All three tiers tested (`tacticTiers.test.ts`)    |      |

## Not counted

- Weapon abilities (Crit, Companion, Anti-X and so on) are core rules, in `src/data/profile.ts` and `src/rules/core/modifiers.ts`. The weapon choice per model is S8.
- Core commands (Rally, At the Double and the rest) and Fight Through the Pain, Eruption of Fury, Place of Power: core rules, tested (`commands.test.ts`, `magic.test.ts`, `fury-pain.test.ts`, `eruption.test.ts`).
- Enhancements and abilities of units only on the Seraphon placeholder list (Skink Starpriest, Spawn of Chotec, Aggradon Lancers, Saurus Scar-Veteran, Realmshaper Engine apart from its terrain abilities).
- Visibility is ruled (I75): every targeted spell above needs a visible target except through the creeping overgrowth. Enrage The Spites' overgrowth branch is awaiting the owner.
