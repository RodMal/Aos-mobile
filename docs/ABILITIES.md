# Abilities on the owner's two lists

Audit of 2026-11-18 (task M4a, at `origin/main` 4e02d28). It covers every ability on the two lists in `src/data/lists.ts`: Sylvaneth **Lords of the Clan** and Seraphon **Sunclaw Starhost** (the Seraphon placeholder list is not audited). Rows are the abilities of the warscrolls, battle traits, formation, enhancements, spell lores, prayer lore, manifestation lores, the manifestations they summon and the faction terrain. Printed text is in `data/factions/{sylvaneth,seraphon}.json` and `data/lores.json`, found by the BSData id.

Status, judged from the code and the tests:

- **Implemented**: code exists and a test exercises it.
- **Partly**: code exists but a clause is missing or simplified (the gap is named).
- **Missing**: no code. The ability is on the warscroll data but the engine ignores it.

Abilities are looked up by id: spells, prayers and summons are registered in `src/engine/abilities/lores.ts`; the Sylvaneth battle traits live in `src/rules/factions/{sylvaneth,seasons}.ts` and `src/engine/{overgrowth,wyldwood}.ts`. No warscroll ability (passive, activated or command) other than those is read by the engine. Simplifications recorded in `docs/RULES-DECISIONS.md` are cited as S/I numbers.

Counts: **94 implemented, 0 partly, 0 missing** (94 rows: the two lists, their 11 summoned manifestation rows and the four battle tactic cards). Ability-only counts, leaving out the four battle tactic cards: **90 implemented, 0 partly, 0 missing**. The 19 manifestation rows added for Daughters of Khaine and Cities of Sigmar are not in this line.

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

### Sylvaneth: the rest of the range

Audit of 2026-12-22 (tasks SY1 to SY4), from `data/factions/sylvaneth.json` at the fork commit `7dc28bc` and the Manifestations of the Deepwood in `data/lores.json`: every ability outside the built-in list. With the rows above, no Sylvaneth ability is left without code. The plan is `docs/factions/sylvaneth.md`.

Counts: **58 implemented, 0 partly, 0 missing** (58 rows, not in the Counts line at the top). SY1 are the always-on ones (22), SY2 those used in the hero, shooting and combat phases (19), SY3 the moves, set-ups, spells, prayers and summons (17). SY4 is the computer opponent.

| Ability                     | Unit or group                                               | BSData id           | Status                  | Task |
| --------------------------- | ----------------------------------------------------------- | ------------------- | ----------------------- | ---- |
| Fear of The Deepwoods       | Outcasts (formation)                                        | f18a-6e1-a8c9-c743  | Implemented (SY1)       | SY1  |
| Spellsinger                 | Heroic Traits                                               | 8895-1649-9758-bb80 | Implemented (SY1)       | SY1  |
| Aspect of Harvestboon       | Aspects of the Deepwoods                                    | dde3-2eee-c142-a925 | Implemented (SY1)       | SY1  |
| Hunter's Endurance          | Kurnoth Hunters with Kurnoth Scythes                        | ed9e-7392-f36e-3260 | Implemented (SY1, I800) | SY1  |
| Ylthari                     | Ylthari's Guardians                                         | 101e-5567-db50-0559 | Implemented (SY1, I801) | SY1  |
| Bitterness of the Soul      | Ylthari's Guardians                                         | a840-8d30-6631-0323 | Implemented (SY1)       | SY1  |
| Graceful Leaps              | Kurnoth's Heralds                                           | 66e3-fc63-291a-5e1b | Implemented (SY1)       | SY1  |
| Pain-Induced Frenzy         | The Twistweald                                              | 3fa7-6b88-bc43-4613 | Implemented (SY1)       | SY1  |
| Battle Damaged              | Treelord Ancient                                            | 5146-6142-ca4d-8e   | Implemented (SY1)       | SY1  |
| Forest Fighters             | Gossamid Archers                                            | cef9-71fd-e86b-d0cc | Implemented (SY1)       | SY1  |
| Hunter's Endurance          | Kurnoth Hunters with Kurnoth Greatswords                    | 2f9d-273b-980e-b172 | Implemented (SY1, I800) | SY1  |
| Forest Fighters             | Revenant Seekers                                            | c2a3-ddfb-c07e-afc8 | Implemented (SY1)       | SY1  |
| Vengeful Terrors            | Vengeful Skullroot (manifestation)                          | 5bcb-ab51-54de-ea16 | Implemented (SY1)       | SY1  |
| Forest Fighters             | Spiterider Lancers                                          | 68bd-9bd4-adf8-d92b | Implemented (SY1)       | SY1  |
| Battle Damaged              | Treelord Ancient (Scourge of Aqshy)                         | 7976-8eb8-5085-9928 | Implemented (SY1)       | SY1  |
| Hunter's Endurance          | Kurnoth Hunters with Kurnoth Greatbows                      | 9219-635f-351c-f331 | Implemented (SY1, I800) | SY1  |
| Hunter's Endurance          | Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy) | 1758-fc91-da9f-235d | Implemented (SY1, I800) | SY1  |
| Battle Damaged              | Treelord                                                    | 72ad-d57-fafa-aacb  | Implemented (SY1)       | SY1  |
| Karthaen                    | Skaeth's Wild Hunt                                          | e2b7-4be7-f3aa-66ed | Implemented (SY1, I801) | SY1  |
| Fleet of Foot               | Skaeth's Wild Hunt                                          | 6701-0849-f9de-e747 | Implemented (SY1)       | SY1  |
| Waypiper's Dance            | Tree-Revenants                                              | cfe2-4d56-64ae-1b9a | Implemented (SY1)       | SY1  |
| Feed on Eldritch Energy     | Gladewyrm (manifestation)                                   | 53a0-e0ae-79f3-a625 | Implemented (SY1)       | SY1  |
| Sacred Quarry               | Followers Of Kurnoth (formation)                            | c880-7052-a9f5-e4dd | Implemented (SY2, I802) | SY2  |
| Memories Of The Fallen      | Glade Defenders (formation)                                 | 5e1f-17c8-15aa-6e7f | Implemented (SY2, I803) | SY2  |
| Spirit of The Dark Forest   | Heroic Traits                                               | 36d8-51ba-515f-9e13 | Implemented (SY2, I804) | SY2  |
| Seed of Rebirth             | Artefacts of Power                                          | 903-c2e1-8982-3ae6  | Implemented (SY2, I809) | SY2  |
| Amberglade Nectar           | Artefacts of Power                                          | 95a9-63d1-425c-7b7e | Implemented (SY2, I804) | SY2  |
| Wychwood Glaive             | Artefacts of Power                                          | f04-8155-a9be-9320  | Implemented (SY2, I807) | SY2  |
| Amulet of Resonance         | Artefacts of Power                                          | 36b2-9890-eb18-e9a1 | Implemented (SY2, I808) | SY2  |
| Aspect of Ironbark          | Aspects of the Deepwoods                                    | d760-0fd5-6026-bdfe | Implemented (SY2, I808) | SY2  |
| Soulshriek                  | Grove Guardian                                              | 59a8-f26c-1cfe-79dc | Implemented (SY2)       | SY2  |
| Tanglethorn Thicket         | Kurnoth Hunters with Kurnoth Scythes                        | f8bc-87ef-48a3-3228 | Implemented (SY2)       | SY2  |
| Latching Paraspites         | The Twistweald                                              | 2d25-2464-ce12-1c8a | Implemented (SY2, I806) | SY2  |
| Eldest Of Elders            | Treelord Ancient                                            | e098-e999-62c9-9fdb | Implemented (SY2)       | SY2  |
| Crashing Impact             | Kurnoth Hunters with Kurnoth Greatswords                    | e345-a493-20a8-a099 | Implemented (SY2)       | SY2  |
| Deafening Drone             | Revenant Seekers                                            | 5619-8dcb-deb0-fc9  | Implemented (SY2)       | SY2  |
| Steady Aim                  | Kurnoth Hunters with Kurnoth Greatbows                      | ff9f-8de9-ac4b-806f | Implemented (SY2)       | SY2  |
| Strangling Grasp            | Treelord                                                    | 8fb-4487-5931-ee4   | Implemented (SY2)       | SY2  |
| Lash And Tangle             | Treelord                                                    | 34c7-4f3e-b37f-8155 | Implemented (SY2, I805) | SY2  |
| Anger The Hive              | Spiteswarm Hive (manifestation)                             | 78bc-c21d-2d75-b7e7 | Implemented (SY2)       | SY2  |
| Slay The Trespassers!       | Branchwych                                                  | b66d-c010-9494-b5b4 | Implemented (SY2)       | SY2  |
| Dancing Mystiflies          | Artefacts of Power                                          | 5a9b-9618-4c4a-ffde | Implemented (SY3, I823) | SY3  |
| Regenesis                   | Grove Guardian                                              | 4b21-6a1c-2faf-d1a3 | Implemented (SY3, I817) | SY3  |
| Awaken Slumbering Spirits   | Treelord Ancient                                            | 3cca-f963-57d-c0a8  | Implemented (SY3, I815) | SY3  |
| Verdian Crown               | The Lady of Vines                                           | 43d-79ea-b852-4898  | Implemented (SY3, I819) | SY3  |
| Protection Of The Everqueen | The Lady of Vines                                           | b3f2-fbf6-5483-7d40 | Implemented (SY3, I818) | SY3  |
| Hands Of The Everqueen      | The Lady of Vines                                           | 95a7-7f72-7aee-d38c | Implemented (SY3, I820) | SY3  |
| Zephyrspites                | Gossamid Archers                                            | 6a6c-3a09-92e2-5df3 | Implemented (SY3, I810) | SY3  |
| Strike And Fade             | Spiterider Lancers                                          | c97f-e7c2-ff91-af51 | Implemented (SY3, I813) | SY3  |
| Jade Abjuration             | Treelord Ancient (Scourge of Aqshy)                         | 785b-fba3-5f14-325b | Implemented (SY3, I821) | SY3  |
| Arcane Osmosis              | Treelord Ancient (Scourge of Aqshy)                         | 36d9-3025-a8eb-ff1f | Implemented (SY3, I822) | SY3  |
| Vital Rangers               | Kurnoth Hunters with Kurnoth Greatswords (Scourge of Aqshy) | 6d8e-c7a1-5544-d5f4 | Implemented (SY3, I814) | SY3  |
| Fight And Fly               | Arch-Revenant                                               | 465e-7bf0-f33a-e29  | Implemented (SY3, I811) | SY3  |
| Gossamid Commander          | Arch-Revenant                                               | 6dfc-e0b8-16a-f3bb  | Implemented (SY3, I812) | SY3  |
| Eldritch Hunters            | Gladewyrm (manifestation)                                   | c76b-8e54-c8b2-6081 | Implemented (SY3, I816) | SY3  |
| Summon Gladewyrm            | Manifestations of the Deepwood                              | 1c26-1011-7945-e83b | Implemented (SY3, I824) | SY3  |
| Summon Spiteswarm Hive      | Manifestations of the Deepwood                              | d13f-a446-86b8-7e66 | Implemented (SY3, I824) | SY3  |
| Summon Vengeful Skullroot   | Manifestations of the Deepwood                              | 7395-d2db-354b-7576 | Implemented (SY3, I824) | SY3  |

## Seraphon: Sunclaw Starhost

### Battle traits, formation and faction terrain

The 2026 battle traits (D1c): the Great Plan's 3 stages are picked before the first turn, and each asterism, once witnessed (Will of the Old Ones, Heed the Stars, Tepok's Will), unlocks its ability once per battle round. The old battletome's Great Plan, asterisms and Vengeance of Azyr went with D1a.

| Ability                               | BSData id           | Status      | Gap                                                                                             | Task |
| ------------------------------------- | ------------------- | ----------- | ----------------------------------------------------------------------------------------------- | ---- |
| Interpret the Great Plan              | cfd4-6dbc-d475-69c4 | Implemented | `seraphonD1c.test.ts`; I274, I276                                                               |      |
| Will of the Old Ones                  | 6498-b246-9217-a3f8 | Implemented | `seraphonD1c.test.ts`; I275                                                                     |      |
| Heed the Stars                        | b4c7-d7c7-1dd2-7a16 | Implemented | `seraphonD1c.test.ts`; I275                                                                     |      |
| Coils of Sotek                        | ad6e-39a8-64f3-e455 | Implemented | `seraphonD1c.test.ts`; I277                                                                     |      |
| Rays of Chotec                        | e23e-7430-3971-1d3d | Implemented | `seraphonD1c.test.ts`; I277                                                                     |      |
| Jaws of Itzl                          | 0960-2e31-49c3-fe19 | Implemented | `seraphonD1c.test.ts`; I277                                                                     |      |
| Eye of Tepok                          | a880-a12a-f46f-2823 | Implemented | `seraphonD1c.test.ts`; I277                                                                     |      |
| Living Bastions (Thunderquake)        | cd60-e9a9-e00c-9116 | Implemented | `seraphonD1c.test.ts`; I279                                                                     |      |
| Expert Beasthandlers (Brightfang)     | cff3-3702-ebb0-2096 | Implemented | `seraphonD1d.test.ts`; I285                                                                     |      |
| Stealthy Stalkers (Shadowstrike)      | ad6-40ed-51a7-3d20  | Implemented | `seraphonD1d.test.ts`; I286                                                                     |      |
| Agile Skirmishers (Swiftfeather)      | 7c7e-3757-9881-5bd7 | Implemented | `seraphonD1d.test.ts`; I287 (the NPC passes)                                                    |      |
| Fierce Guardians (Realmshaper Engine) | bf4d-2061-b8d1-193  | Implemented | `factionTerrainActive.test.ts` (+1 to hit, Saurus/Kroxigor, within 9"); I113                    |      |
| Power Unleashed (Realmshaper Engine)  | aa75-204a-4256-8c68 | Implemented | `factionTerrainActive.test.ts` (Wizard within 3", up to 3 targets round one feature, NPC); I113 |      |

### Warscrolls

| Ability                       | Unit                             | BSData id           | Status      | Evidence and gaps                                            | Task |
| ----------------------------- | -------------------------------- | ------------------- | ----------- | ------------------------------------------------------------ | ---- |
| Arcane Vassal                 | Lord Kroak                       | 6bfc-5f30-ec02-307  | Implemented | `kroak.test.ts`; I83                                         |      |
| Supreme Master of Order       | Lord Kroak                       | 244b-f6f2-322d-5345 | Implemented | `kroak.test.ts`; I82                                         |      |
| Dead for Innumerable Ages     | Lord Kroak                       | c5a7-920c-9ff8-652  | Implemented | `kroak.test.ts`; I84                                         |      |
| Will of the Slann             | Slann Starmaster                 | 3a3d-394c-07e9-3488 | Implemented | `seraphonD1g.test.ts`; I615                                  | D1g  |
| Guided by the Stars           | Slann Starmaster                 | 52b7-c6ec-1f31-ff0b | Implemented | `seraphonD1g.test.ts`; I616                                  | D1g  |
| Cupped Hands of the Old Ones  | Saurus Astrolith Bearer          | 2cad-29f2-e37d-1135 | Implemented | `seraphonD1g.test.ts`; I617                                  | D1g  |
| Might of the Old Ones         | Lord Kroak                       | 00d9-68ba-7b3f-cf5d | Implemented | `seraphonD1g.test.ts`; I618                                  | D1g  |
| Focused Realmshaping          | Realmshaper Engine               | 83f4-174c-3046-e642 | Implemented | `seraphonD1g.test.ts`; I619                                  | D1g  |
| Leaping Horror                | Saurus Scar-Veteran on Aggradon  | 26bd-f1e8-795f-dabf | Implemented | `seraphonD1g.test.ts`; I620                                  | D1g  |
| Bloodroar                     | Saurus Oldblood on Carnosaur     | ced0-83f5-fd69-0717 | Implemented | `seraphonD1g.test.ts`; I621                                  | D1g  |
| Crimson Frenzy                | Saurus Oldblood on Carnosaur     | 2fba-6486-7873-86a9 | Implemented | `seraphonD1g.test.ts`; I622                                  | D1g  |
| Troglodon Regeneration        | Skink Oracle on Troglodon        | d3ec-2018-cb91-2257 | Implemented | `seraphonD1g.test.ts`; I623                                  | D1g  |
| Geomantic Divination          | Skink Oracle on Troglodon        | d88a-19dc-9425-6395 | Implemented | `seraphonD1g.test.ts`; I624                                  | D1g  |
| Noxious Roar                  | Skink Oracle on Troglodon        | b0fb-1c1d-b6db-22ff | Implemented | `seraphonD1g.test.ts`; I625                                  | D1g  |
| Dispersed Formation           | Ripperdactyl Riders              | 2a4a-fc23-c6f9-1c38 | Implemented | `seraphonD1g.test.ts`; I626                                  | D1g  |
| Dispersed Formation           | Terradon Riders                  | 69d8-ac46-c1c8-a464 | Implemented | `seraphonD1g.test.ts`; I626                                  | D1g  |
| Blot Toad                     | Ripperdactyl Riders              | e96a-443-8349-b1cd  | Implemented | `seraphonD1g.test.ts`; I627                                  | D1g  |
| Toad Rage                     | Ripperdactyl Riders              | b5fb-c29c-1140-d1c5 | Implemented | `seraphonD1g.test.ts`; I628                                  | D1g  |
| Toad Rage                     | Ripperdactyl Chief               | 2432-1343-4a55-3210 | Implemented | `seraphonD1g.test.ts`; I628                                  | D1g  |
| Scent of Blot Toad            | Ripperdactyl Chief               | a789-4a3d-2c3e-c4eb | Implemented | `seraphonD1g.test.ts`; I628                                  | D1g  |
| Warspawned                    | Kroxigor Warspawned              | 4b8d-5203-19d1-fb32 | Implemented | `seraphonD1g.test.ts`; I629                                  | D1g  |
| Beast                         | Terrawings                       | 3961-babe-c5ae-12cc | Implemented | `seraphonD1g.test.ts`; I630                                  | D1g  |
| Wrath of the Seraphon         | Saurus Scar-Veteran              | cd82-656f-cde8-c931 | Implemented | `seraphonD1g.test.ts`; I631                                  | D1g  |
| Cosmic Engine                 | Engine of the Gods               | 69ed-2417-8e40-5d51 | Implemented | `seraphonD1g.test.ts`; I632                                  | D1g  |
| Deadly Cargo                  | Terradon Riders                  | f229-e28-bdb0-34f7  | Implemented | `seraphonD1g.test.ts`; I633                                  | D1g  |
| Chief's Deadly Cargo          | Terradon Chief                   | 23d3-573b-9a-2491   | Implemented | `seraphonD1g.test.ts`; I633                                  | D1g  |
| Commander of the Skies        | Terradon Chief                   | bfbb-42c0-2e30-f694 | Implemented | `seraphonD1g.test.ts`; I634                                  | D1g  |
| Residual Shocks               | Raptadon Chargers                | 6160-1086-1c7c-31c0 | Implemented | `seraphonD1g.test.ts`; I635                                  | D1g  |
| Arcane Determination          | Enhancement                      | 2a28-4f56-456c-33b9 | Implemented | `seraphonD1g.test.ts`; I636                                  | D1g  |
| Chameleonic Camouflage        | Enhancement                      | 0bac-bb8e-5b6d-57be | Implemented | `seraphonD1g.test.ts`; I637                                  | D1g  |
| Golden Almanac                | Enhancement                      | 44dc-e00b-4874-831a | Implemented | `seraphonD1g.test.ts`; I638                                  | D1g  |
| Lord of Space and Time        | Enhancement                      | 0fce-6b65-a981-2c08 | Implemented | `seraphonD1g.test.ts`; I639                                  | D1g  |
| Chosen Hunter                 | Enhancement                      | ec9-6cd1-3cd7-f94e  | Implemented | `seraphonD1g.test.ts`; I640                                  | D1g  |
| Starlight Summons             | Engine of the Gods               | 02a4-dfb7-e8e0-6f26 | Implemented | `seraphonD1g.test.ts`; I641                                  | D1g  |
| Circling Terrawings           | Terrawings                       | c081-ba54-782e-47e2 | Implemented | `seraphonD1g.test.ts`; I642                                  | D1g  |
| Deadly Cohesion               | Raptadon Hunters                 | cb9f-f073-e67b-14ec | Implemented | `seraphonD1g.test.ts`; I643                                  | D1g  |
| Swooping Assault              | Terradon Riders                  | 0e8d-b516-5b79-1eab | Implemented | `seraphonD1g.test.ts`; I644                                  | D1g  |
| Inspire Carnage               | Saurus Oldblood on Carnosaur     | 27f7-5ca3-66c9-15d6 | Implemented | `seraphonD1g.test.ts`; I645                                  | D1g  |
| Concentrated Beam             | Bastiladon with Solar Engine     | 8320-79b1-186e-4945 | Implemented | `seraphonD1g.test.ts`; I646                                  | D1g  |
| Celestial Unmaking            | Slann Starmaster (SoA)           | fa9b-a700-0af2-c065 | Implemented | `seraphonD1g.test.ts`; I647                                  | D1g  |
| Cometary Alignment            | Slann Starmaster (SoA)           | 97b2-78aa-57e5-54e4 | Implemented | `seraphonD1g.test.ts`; I648                                  | D1g  |
| Arcane Aureole                | Slann Starmaster (SoA)           | 7322-d7fb-285d-0535 | Implemented | `seraphonD1g.test.ts`; I649                                  | D1g  |
| The Hunt Begins               | Scar-Veteran on Aggradon (SoA)   | 77b9-e70d-a6b1-f446 | Implemented | `seraphonD1g.test.ts`; I850                                  | D1g  |
| Saurian Ambush                | Scar-Veteran on Aggradon (SoA)   | e1ca-8b7b-1cb1-a517 | Implemented | `seraphonD1g.test.ts`; I851                                  | D1g  |
| Reptilian Instincts           | Scar-Veteran on Aggradon (SoA)   | c670-c497-9b7f-c7ef | Implemented | `seraphonD1g.test.ts`; I852                                  | D1g  |
| Arcane Receptivity            | Heroic trait                     | 5e50-d938-39d2-19a6 | Implemented | `seraphonD1g.test.ts`; I853                                  | D1g  |
| Calm and Collected            | Heroic trait                     | c80c-5bca-cd5b-a7e7 | Implemented | `seraphonD1g.test.ts`; I854                                  | D1g  |
| Crest of Chotec               | Artefact                         | 9326-d3d7-11ca-be2c | Implemented | `seraphonD1g.test.ts`; I855                                  | D1g  |
| Battle Damaged                | Engine of the Gods               | fa62-d893-f4fe-2fd5 | Implemented | `seraphonD1g.test.ts`                                        | D1g  |
| Battle Damaged                | Skink Oracle on Troglodon        | eb1a-77ee-85cb-e72d | Implemented | `seraphonD1g.test.ts`                                        | D1g  |
| Astral Meditations            | Lord Kroak                       | f5aa-7210-8d78-21d1 | Implemented | `seraphonActive.test.ts`, `seraphonD1c.test.ts`; I280        |      |
| Celestial Deliverance (spell) | Lord Kroak                       | f7bf-5a9-2828-a74   | Implemented | `magic.test.ts`; I29                                         |      |
| Brutal Blows                  | Kroxigor                         | 786b-b219-e23-42f8  | Implemented | `seraphon.test.ts`; I100                                     |      |
| Thick Scales                  | Kroxigor, Kroxigor Warspawned    | c452-58ba-e612-df07 | Implemented | `seraphonD1g.test.ts`; I297 (also 0570-cf1b-37ea-1473)       | D1g  |
| Enforcer of the Great Plan    | Saurus Scar-Veteran (both)       | 61ac-f0b3-3667-7b0f | Implemented | `seraphonD1g.test.ts`; I298 (also 4a4c-b268-8ec0-3a38)       | D1g  |
| Devour                        | Saurus Scar-Veteran on Carnosaur | 5c88-899a-7a7b-c3c1 | Implemented | `seraphonD1g.test.ts`; I600                                  | D1g  |
| Wings of Tepok                | Skink Starpriest                 | 6ae0-72fc-04af-4b7b | Implemented | `seraphonD1g.test.ts`; I601                                  | D1g  |
| Starspawned                   | Sunblood Pack                    | f571-744e-c103-8568 | Implemented | `seraphon.test.ts`; I101                                     |      |
| Venomite Swarm                | Sunblood Pack                    | cf2e-d237-9320-1105 | Implemented | `seraphonActive.test.ts` (start-of-combat window, R14); I104 |      |
| Scaled Protectors             | Sunblood Pack                    | 3ffa-e9b3-901b-8d06 | Implemented | `seraphon.test.ts`; I100                                     |      |
| Beastmaster (trait)           | Sunblood Pack                    | 5e50-d938-39d2-19a6 | Implemented | `seraphon.test.ts`; I102                                     |      |
| Scaled Protectors (2026)      | Sunblood Pack                    | 0c76-2101-7a61-c56c | Implemented | `seraphonD1g.test.ts`; I603                                  | D1g  |
| Venomites (2026)              | Sunblood Pack                    | 0c9a-83a3-310f-ca7b | Implemented | `seraphonD1g.test.ts`; I604                                  | D1g  |
| Sacred Edifice                | Realmshaper Engine               | a2c5-1d2c-f359-001d | Implemented | `seraphonD1g.test.ts`; I605                                  | D1g  |
| Invigorated by Slaughter      | Aggradon Lancers                 | 368b-40e7-fe7b-884f | Implemented | `seraphonD1g.test.ts`; I606                                  | D1g  |
| Shredding Charge              | Aggradon Lancers                 | e9ee-bb96-f756-7cce | Implemented | `seraphonD1g.test.ts`; I607                                  | D1g  |
| Cunning Skirmishers           | Skinks                           | 28a3-27b7-edaf-4be2 | Implemented | `seraphonD1g.test.ts`; I608                                  | D1g  |
| Scorching Splash              | Spawn of Chotec                  | 9764-2d50-41d4-3c55 | Implemented | `seraphonD1g.test.ts`; I609                                  | D1g  |
| Sun Acolytes                  | Spawn of Chotec                  | 5eb9-96c3-95d5-dd6e | Implemented | `seraphonD1g.test.ts`; I610                                  | D1g  |
| Fury of the Pack              | Saurus Scar-Veteran on Aggradon  | ef31-fded-f0c3-5994 | Implemented | `seraphonD1g.test.ts`; I611                                  | D1g  |
| Chargebreakers                | Kroxigor                         | ec7a-f8c3-9283-3c03 | Implemented | `seraphonD1g.test.ts`; I612                                  | D1g  |
| Priestly Attendants           | Slann Starmaster                 | c2fa-66b5-490a-2a7c | Implemented | `seraphonD1g.test.ts`; I613                                  | D1g  |
| Dead for Innumerable Ages     | Lord Kroak                       | ce8a-f543-15c0-eea4 | Implemented | `seraphonD1g.test.ts`; I614                                  | D1g  |
| Selfless Protectors           | Saurus Guard                     | e49d-3d7e-2eee-a5e0 | Implemented | `seraphon.test.ts`; I102                                     |      |
| Celestial Conduit             | Saurus Astrolith Bearer          | 153d-3737-615b-b904 | Implemented | `seraphonActive.test.ts`; I104                               |      |
| Revivifying Energies          | Saurus Astrolith Bearer          | 15e-ebba-9386-bd1a  | Implemented | `seraphon.test.ts`; I102                                     |      |
| Ordered Cohorts               | Saurus Warriors                  | 4181-bbd5-a4d8-1f59 | Implemented | `seraphon.test.ts`; I102                                     |      |
| Scry the Stars                | Skink Starseer                   | b8a5-8e24-ad08-d213 | Implemented | `seraphonActive.test.ts`; I104, I266, I280                   |      |
| Celestial Doom (spell)        | Skink Starseer                   | 2209-9b15-d3f-15ed  | Implemented | `magic.test.ts`; I29                                         |      |
| Coatl Familiar (artefact)     | Skink Starseer, Stegadon Chief   | 2302-6d4-c346-7bc6  | Implemented | `seraphonActive.test.ts`, `seraphonD1e.test.ts`; I290        |      |
| Being of the Stars (trait)    | Stegadon Chief                   | 85e-a68a-6de9-2cc1  | Implemented | `seraphonD1e.test.ts`; I288                                  |      |
| Titanic Slam (trait)          | Stegadon Chief                   | 9f65-27f9-70d6-a530 | Implemented | `seraphonD1e.test.ts`; I289                                  |      |
| Ark of Sotek                  | Bastiladon with Ark of Sotek     | 714c-4cb6-fce8-6ef9 | Implemented | `seraphonActive.test.ts` (start-of-combat window, R14); I104 |      |
| Armour Cruncher (trait)       | Bastiladon with Ark of Sotek     | f6fe-3e8d-dd90-00b8 | Implemented | `seraphonActive.test.ts` (start-of-combat window, R14); I105 |      |
| Hidden Hunters                | Hunters of Huanchi               | c78e-71e9-a948-fb09 | Implemented | `reserve.test.ts`, `ai/reserve.test.ts`; I109                |      |
| Star-venom                    | Hunters of Huanchi               | c71d-2217-fcf1-6110 | Implemented | `seraphonActive.test.ts`; I104                               |      |
| Chameleon Ambush              | Hunters of Huanchi               | 4a89-1c50-df0e-4b2b | Implemented | `reserve.test.ts`, `ai/reserve.test.ts`; I109                |      |
| Envenomed and Entangled       | Hunters of Huanchi               | dc86-41e3-0076-73f1 | Implemented | `seraphonD1g.test.ts`; I602                                  | D1g  |

### Spell and manifestation lores

| Ability                      | Lore                    | BSData id           | Status      | Evidence                                | Task |
| ---------------------------- | ----------------------- | ------------------- | ----------- | --------------------------------------- | ---- |
| Comet's Call                 | Celestial Manipulation  | 78d-5a7e-a6c9-7674  | Implemented | `seraphonD1f.test.ts`; I295 (2026 text) | D1f  |
| Empower Celestite            | Celestial Manipulation  | e0c2-6f59-3b19-9e51 | Implemented | `seraphonD1f.test.ts`; I294             | D1f  |
| Celestial Reinforcements     | Celestial Manipulation  | 6086-ce9b-38be-28b2 | Implemented | `seraphonD1f.test.ts`; I296             | D1f  |
| Bite of Chotec               | Prayers to the Old Ones | 8fd4-abe8-9d27-7a89 | Implemented | `seraphonD1f.test.ts`; I291             | D1f  |
| Speed of Huanchi             | Prayers to the Old Ones | 4d0b-0923-3fed-981d | Implemented | `seraphonD1f.test.ts`; I293             | D1f  |
| Teachings of Tepok           | Prayers to the Old Ones | f90e-d966-2a14-1a2a | Implemented | `seraphonD1f.test.ts`; I292             | D1f  |
| Summon Purple Sun of Shyish  | Morbid Conjuration      | 1b29-60f4-48d2-a6bb | Implemented | `magic.test.ts` (summons the warscroll) |      |
| Summon Malevolent Maelstrom  | Morbid Conjuration      | 1f2c-ca29-2c5b-24ba | Implemented | `magic.test.ts`                         |      |
| Summon Soulsnare Shackles    | Morbid Conjuration      | ee70-f212-c079-a752 | Implemented | `magic.test.ts` (18" range, no 9" gap)  |      |
| Summon Suffocating Gravetide | Morbid Conjuration      | 36e0-4b94-aeb-67ac  | Implemented | `magic.test.ts`                         |      |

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

Counts: **25 implemented, 0 partly, 3 missing** (28 rows; six came with CS4 and the four Forbidden Power rows with DK16c, and the Forbidden Power manifestation warscrolls' own abilities named in their summon rows). These rows are not in the Counts line at the top.

Every row is Missing: units play on their profiles until their batch lands. New army state: which units are **under orders** this battle round (Form Up), used by most rows; it goes in CS4 first.

### Battle traits, formation and enhancements

| Ability                | BSData id           | Status      | Gap                                                                                                                                                   | Task  |
| ---------------------- | ------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Form Up                | ba11-eaf6-71e9-213  | Implemented | `citiesOfSigmarCs4.test.ts`: Start of the battle round, offered again while a legal trio remains; **under orders** is an effect shown as a chip; I221 | CS4   |
| Take Aim               | 11c5-c994-64df-350a | Implemented | `citiesOfSigmarCs4.test.ts`: one option per ranged weapon; I221                                                                                       | CS4   |
| Sound the Attack       | 7b07-d086-b6a7-c4a0 | Implemented | Reaction to a charge by a unit under orders: lowest charge die matches the highest                                                                    | CS4c  |
| Into Them, You Dogs!   | c8e5-fb20-1bc4-bb45 | Implemented | Combat phase, once per turn: a field officer's first fight lets the inspirited target fight next, then the emboldened one (I252)                      | CS11j |
| Hurl Them Back!        | 61f3-1539-8aa3-9e05 | Implemented | `citiesOfSigmarCs4.test.ts`: offered at the start of the combat phase; I222                                                                           | CS4   |
| Masters of the Arcane  | df89-8c5c-57fa-fd29 | Implemented | `citiesOfSigmarCs4.test.ts`: +1 to banishment for Wizards under orders; arcane manipulation comes with the warscrolls that use it (CS5)               | CS4   |
| Cosmopolitan Leader    | f5f0-74f8-04db-e9f0 | Implemented | `citiesOfSigmarCs4.test.ts`: 1 rage die per target, fury catch-up as for Armour Cruncher; I224                                                        | CS4   |
| Bones of Saint Ignifus | ff-fea1-9cae-7fdf   | Implemented | `citiesOfSigmarCs4b.test.ts`: a roll reaction, once per phase; the bearer counts as within 12" of itself (I225)                                       | CS4   |

### Warscrolls

| Ability                | Unit                                 | BSData id           | Status                    | Gap                                                                                                                                                                                   | Task  |
| ---------------------- | ------------------------------------ | ------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Coordinate Attacks     | Fusil-Major on Ogor Warhulk          | cd9f-99d3-f8e8-d966 | Implemented               | Your shooting phase: +1 to hit for Sigmarite units under orders against one enemy                                                                                                     | CS5   |
| Storm of Steel         | Freeguild Cavaliers                  | c70-e671-f193-3c85  | Partly                    | Your charge phase: this unit and a Cavalier-Marshal charge from combat, ending in combat with the target (3+ unless under orders); not offered in the enemy's charge phase yet (I253) | CS11k |
| Freeguild Adjutants    | Freeguild Command Corps Adjutants    | 88cf-5414-c11d-9bac | Implemented               | Your hero phase: +5 control score (3+ unless in combat)                                                                                                                               | CS5   |
| Seize the Souls        | Freeguild Command Corps Auxiliaries  | b071-044d-17c9-c221 | Implemented               | Your hero phase, 3+: the target cannot be healed or have models returned                                                                                                              | CS5   |
| Field Surgery          | Freeguild Command Corps Auxiliaries  | 3bae-2d21-ca5f-f064 | Implemented               | End of any turn, 3+: return slain models (D3 Infantry, 1 Cavalry)                                                                                                                     | CS5   |
| Lurking Spymaster      | Freeguild Command Corps Whisperblade | 9859-f9c6-1dc3-e6a0 | Implemented               | Passive: never in Form Up; cannot be attacked within combat range of a Sigmarite Infantry unit of 3+ models (I232)                                                                    | CS5b  |
| Relentless Bombardment | Ironweld Great Cannon                | 81a9-6f2b-e63b-d6df | Implemented               | Shooting phase, 3+ (+1 under orders): -2 to the target's charge and run rolls                                                                                                         | CS5b  |
| Front-line Commander   | Freeguild Marshal and Relic Envoy    | 3bce-aa90-96d2-acc9 | Implemented (CS11i, I251) | Once per battle, reaction to its fight: a nearby Sigmarite Infantry or Monster fights too                                                                                             | CS5c  |
| Attendant Relic Envoy  | Freeguild Marshal and Relic Envoy    | 2112-548a-2352-e516 | Implemented               | Your hero phase: the Relic Envoy token goes next to a target, which is under orders while the Marshal is (I232)                                                                       | CS5b  |
| Protective Focus       | Battlemage                           | 6df7-9a6c-1b90-ddad | Implemented               | Asked at the start of the game: no miscast damage for one chosen spell (I232)                                                                                                         | CS5b  |

### Lores

| Ability                         | Lore                            | BSData id           | Status      | Gap                                                                                           | Task  |
| ------------------------------- | ------------------------------- | ------------------- | ----------- | --------------------------------------------------------------------------------------------- | ----- |
| Curse of Scorched Metal         | Spells of the Collegiate Arcane | 2e13-d3dd-9a26-e85  | Implemented | Spell 7: after the target's next attacks, 1 mortal damage per unmodified hit roll of 1 (I233) | CS6   |
| High Star's Light               | Spells of the Collegiate Arcane | f997-75c4-5486-233  | Implemented | Spell 6: +1 Attacks on the target's melee weapons this turn                                   | CS6   |
| Speed of the Twin-tailed Comet  | Spells of the Collegiate Arcane | 1304-72b7-5ee2-2f3d | Implemented | Spell 6, Unlimited: +3" Move for non-War Machine units wholly within 12" this turn (I233)     | CS6   |
| Holy Aegis                      | Scriptures of Sigmar            | e699-1a18-62bd-dafe | Implemented | Prayer 3, Unlimited: first damage point each phase ignored; second target on 7+               | CS6   |
| Benediction of the High Heavens | Scriptures of Sigmar            | 23be-1f50-f64d-968d | Implemented | Prayer 3: Heal (D3) the target and chanter; on 7+ every unit wholly within 12" (I233)         | CS6   |
| Reckoning of Sinners            | Scriptures of Sigmar            | c46c-f2e-df0d-f8ec  | Implemented | Prayer 5: enemies in combat with the target control at most 1; second target on 10+           | CS6   |
| Summon Horrorghast              | Forbidden Power                 | fa9f-9111-a3e2-cdcd | Implemented | Summon; Harbinger of Horror (a59-1e45-94a8-3c90)                                              | DK16c |
| Summon Lauchon the Soulseeker   | Forbidden Power                 | eba-b6d2-203a-8ba3  | Implemented | Summon; Traverse the Tides of Death (2e3f-3b03-af72-7a50)                                     | DK16c |
| Summon Shards of Valagharr      | Forbidden Power                 | da-661d-5e6c-46dc   | Implemented | Summon a two-part manifestation; Phantasmal Translocation, Ensnaring Soul-drain               | DK16c |
| Summon Soulscream Bridge        | Forbidden Power                 | c400-fd73-7e04-eade | Implemented | Summon a two-part manifestation; Deathly Passage                                              | DK16c |

### Cities of Sigmar: the rest of the range

Audit of 2026-12-14 (the owner asked for the full range), from `data/factions/cities-of-sigmar.json` at BSData `28ca9405` after the Scourge of Ghyran prune (I220): every formation, enhancement and warscroll ability not in the rows above. Counts: **128 implemented, 0 partly, 0 missing** (128 rows). Batches: CS4 formations and enhancements, CS8 war machines and monsters, CS9 duardin, the Devoted of Sigmar and the Freeguild, CS10 the Darkling Covens and the Scourge Privateers, CS11 named heroes and the rest.

| Ability                                         | Unit or group                                                      | BSData id           | Status                                                                                                       | Task                                                                                 |
| ----------------------------------------------- | ------------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| To the Last                                     | Stalwart Guardians (formation)                                     | b49a-35fc-1cf5-7848 | Implemented (`citiesOfSigmarCs4.test.ts`)                                                                    | CS4                                                                                  |
| Throngs of the Faithful                         | Zealous Hordes (formation)                                         | f184-caa1-5d57-f9be | Implemented (`citiesOfSigmarCs4c.test.ts`)                                                                   | CS4c                                                                                 |
| Dawnbringer Crusade                             | Swift Reinforcements (formation)                                   | f462-cd42-adfd-a4ac | Implemented (`citiesOfSigmarCs4c.test.ts`)                                                                   | CS4c                                                                                 |
| Have No Mercy                                   | Thrall Warhost (formation)                                         | c28c-0093-550a-d7d0 | Implemented (`citiesOfSigmarCs4b.test.ts`; asked before Form Up)                                             | CS4                                                                                  |
| I've Seen Worse and Killed Better               | Grudgebound War Throng (formation)                                 | f1d5-c4b2-abe2-7a7c | Implemented (`citiesOfSigmarCs4b.test.ts`; start of the enemy combat phase)                                  | CS4                                                                                  |
| Stentorian General                              | Heroic Traits                                                      | 4959-5ede-1b79-3ce1 | Implemented (`citiesOfSigmarCs4.test.ts`; I223)                                                              | CS4                                                                                  |
| Beloved Leader                                  | Heroic Traits                                                      | 50bc-2de2-fd14-7f25 | Implemented (`citiesOfSigmarCs4c.test.ts`)                                                                   | CS4c                                                                                 |
| Grizzled Drillmaster                            | Heroic Traits                                                      | 64bf-6ab8-2a48-192  | Implemented (`citiesOfSigmarCs4.test.ts`; I223)                                                              | CS4                                                                                  |
| Pious Veteran                                   | Heroic Traits                                                      | 8e0d-979a-de56-2489 | Implemented                                                                                                  | The bearer is an extra target of the Scriptures of Sigmar whenever eligible (I233)   |
| Bristling Attitude                              | Heroic Traits                                                      | c6d2-baa2-0a6e-bbf3 | Implemented (`citiesOfSigmarCs4c.test.ts`)                                                                   | CS4c                                                                                 |
| The Last Blade of Embergard                     | Artefacts of Power                                                 | 96b7-38d0-c137-856  | Implemented (`citiesOfSigmarCs4b.test.ts`)                                                                   | CS4                                                                                  |
| The Sphere Celestial                            | Artefacts of Power                                                 | d4cf-cc63-c61c-4f4d | Implemented (CS11s)                                                                                          | CS4                                                                                  |
| Twin-tailed Comet of Honour                     | Decorations for Valour                                             | a8dc-1c3e-5c04-e9bf | Implemented (`citiesOfSigmarCs4b.test.ts`; objectives only (I227))                                           | CS4                                                                                  |
| The Living City Cross                           | Decorations for Valour                                             | 15a0-434e-936f-4a6c | Implemented (`citiesOfSigmarCs4b.test.ts`)                                                                   | CS4                                                                                  |
| Aqshian Order of Merit                          | Decorations for Valour                                             | 153b-7b1e-a4e2-1d46 | Implemented (`citiesOfSigmarCs4c.test.ts`)                                                                   | CS4c                                                                                 |
| Prototype Arco-Combustor Uninhibitor            | Ironweld Innovations                                               | 052d-bf63-8151-b10d | Implemented (`citiesOfSigmarCs4b.test.ts`)                                                                   | CS4                                                                                  |
| Emergency Bellows                               | Ironweld Innovations                                               | db76-e7a6-9847-877d | Implemented (CS8b)                                                                                           | CS4                                                                                  |
| Grapple-net Launcher                            | Ironweld Innovations                                               | 5926-de73-f84a-465b | Implemented (`citiesOfSigmarCs4b.test.ts`; I226)                                                             | CS4                                                                                  |
| Runic Crucible                                  | Alchemite Warforger                                                | 9494-ad55-d1f4-e146 | Implemented                                                                                                  | Arcane manipulation 3+: melee weapons have Crit (Mortal)                             | CS8a |
| Crucible of Rage                                | Alchemite Warforger (Scourge of Aqshy)                             | 6456-4a7a-d0e4-b3c8 | Implemented                                                                                                  | A rage die or a 3+: +1 to casting rolls wholly within 6" until your next turn        | CS8a |
| Incandescent Incineration                       | Aqshian Pyrocaster                                                 | f726-3695-c3c0-458c | Implemented                                                                                                  | D3 mortal and incandescent; on an incandescent target, 3 damage with no ward         | CS8a |
| The Flames of Aqshy                             | Aqshian Pyrocaster                                                 | 18a1-61b5-2577-80dd | Implemented                                                                                                  | Arcane manipulation 3+: Incandescent Incineration reaches 18"                        | CS8a |
| Storm of Shemtek                                | Battlemage on Celestial Hurricanum                                 | 590e-ea03-6f45-eb7f | Implemented                                                                                                  | Shooting phase: a D3 per battle round, each 2+ deals that much mortal damage         | CS8a |
| Portents of Battle                              | Battlemage on Celestial Hurricanum                                 | 3e84-9072-f8af-e91d | Implemented                                                                                                  | Hero phase, 3+: +1 to hit for combat attacks until your next turn                    | CS8a |
| Ghurish Ferocity                                | Battlemage on Griffon                                              | 6eb1-8714-3982-1690 | Implemented                                                                                                  | Start of combat, 2+: +1 Damage for the Griffon against Monsters                      | CS8a |
| Battle Damaged                                  | Battlemage on Griffon                                              | e944-5a45-a99-3bce  | Implemented                                                                                                  | From 10 damage points, the Griffon has 4 attacks                                     | CS8a |
| Searing Beam of Light                           | Battlemage on Luminark of Hysh                                     | 3acd-4979-35ef-2dd9 | Implemented (CS8c)                                                                                           | CS8                                                                                  |
| Aura of Protection                              | Battlemage on Luminark of Hysh                                     | 492a-3d01-ab36-6409 | Implemented                                                                                                  | Hero phase, 3+: Ward (6+) wholly within 12" until your next turn (I234)              | CS8a |
| Battle Damaged                                  | Cannonade Cogfort                                                  | 98a3-ec31-ff23-06ad | Implemented                                                                                                  | From 10 damage points, Crushing Iron Feet 3 attacks and Control 5                    | CS8a |
| Full Power!                                     | Cannonade Cogfort                                                  | 88ee-cf5d-d383-f720 | Implemented (CS8b, CS11q)                                                                                    | CS8                                                                                  |
| Overheating                                     | Cannonade Cogfort                                                  | aad1-f68c-09fc-a9ae | Implemented (CS8b)                                                                                           | CS8                                                                                  |
| Special Ammunition                              | Cannonade Cogfort                                                  | 40ea-2bd3-30ac-511e | Implemented (CS8c)                                                                                           | CS8                                                                                  |
| Storm of Shemtek                                | Celestial Hurricanum                                               | 3d36-c99d-6221-d9fd | Implemented                                                                                                  | Shooting phase: a D3 per battle round, each 2+ deals that much mortal damage         | CS8a |
| Portents of Battle                              | Celestial Hurricanum                                               | 2ad4-9e95-8cb8-a74c | Implemented                                                                                                  | Hero phase, 3+: +1 to hit for combat attacks until your next turn                    | CS8a |
| Direct the Gyrocorps                            | Cogsmith                                                           | eed6-7-7562-e58a    | Implemented                                                                                                  | Up to 3 Gyrocopters or Gyrobombers, 3+ each: +1 to hit, +2" Move (I234)              | CS8a |
| Battle Damaged                                  | Conqueror Cogfort                                                  | 5678-54a5-4957-02ea | Implemented                                                                                                  | From 10 damage points, Crushing Iron Feet 3 attacks and Control 5                    | CS8a |
| Full Charge!                                    | Conqueror Cogfort                                                  | 4e71-1c15-438d-85b4 | Implemented (CS8b, CS11t)                                                                                    | CS8                                                                                  |
| Overheating                                     | Conqueror Cogfort                                                  | 9d85-fad5-328f-0e82 | Implemented (CS8b)                                                                                           | CS8                                                                                  |
| All Aboard!                                     | Conqueror Cogfort                                                  | a24a-0a0a-4abf-6c6b | Implemented (CS11t)                                                                                          | CS8                                                                                  |
| Sally Forth                                     | Conqueror Cogfort                                                  | 7e00-4344-45b2-25cf | Implemented (CS11t)                                                                                          | CS8                                                                                  |
| 'For Sigmar, For Glory!'                        | Freeguild Cavalier-Marshal                                         | 9d2f-f3d6-2668-108c | Implemented (CS11r)                                                                                          | CS8                                                                                  |
| Run Down the Foe                                | Freeguild Cavalier-Marshal                                         | b1f7-272d-c217-cb7c | Implemented (CS11o): each target piles in, then D3 mortal damage on 2+ (I242, I257)                          | CS8                                                                                  |
| Battle Damaged                                  | Freeguild Marshal on Griffon                                       | 644e-a351-447b-1552 | Implemented                                                                                                  | From 10 damage points, the Griffon has 4 attacks                                     | CS8a |
| Tactical Acumen                                 | Freeguild Marshal on Griffon                                       | 2402-bae6-698b-bd1  | Implemented                                                                                                  | Aura: a Redeploy roll of 1 to 3 counts as 4 wholly within 12" (I235)                 | CS8a |
| Piercing Bloodroar                              | Freeguild Marshal on Griffon                                       | fa49-a1dc-a44e-95c4 | Implemented                                                                                                  | Start of combat: up to 3 enemies in combat, 4+ each, no commands this turn           | CS8a |
| Grudgebuster Bombs                              | Gyrobomber                                                         | 63ec-904c-b04d-116f | Implemented                                                                                                  | After a move: Tactical Bombing, or Drop It All! once per battle (I235)               | CS8a |
| Guild Bombs                                     | Gyrocopter                                                         | a4-12f1-9264-1ccb   | Implemented                                                                                                  | Once per battle, after a move: D3 on a non-Fly enemy it passed across (I235)         | CS8a |
| Searing Beam of Light                           | Luminark of Hysh                                                   | a7df-d760-56f5-6443 | Implemented (CS8c)                                                                                           | CS8                                                                                  |
| Aura of Protection                              | Luminark of Hysh                                                   | e1f4-90e5-462c-541  | Implemented                                                                                                  | Hero phase, 3+: Ward (6+) wholly within 12" until your next turn (I234)              | CS8a |
| More Pressure!                                  | Steam Tank                                                         | 6224-23ad-e7b2-152c | Implemented                                                                                                  | 2D6 under its damage: D3 mortal on it; otherwise Power the Wheels or the Guns (I234) | CS8a |
| Division Commander                              | Steam Tank Commander                                               | 149d-21e8-ee37-ede  | Implemented                                                                                                  | Once per battle: +1 to hit shooting for it and up to 2 Steam Tanks (I234)            | CS8a |
| More Pressure!                                  | Steam Tank Commander                                               | 321e-760e-c267-6548 | Implemented                                                                                                  | 2D6 under its damage: D3 mortal on it; otherwise Power the Wheels or the Guns (I234) | CS8a |
| Pater Filius                                    | Brethren of the Bolt                                               | 2288-e899-d70f-8856 | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Crackling with Faith                            | Brethren of the Bolt                                               | cc19-4eab-a306-e92d | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Bolt from the Blue                              | Brethren of the Bolt                                               | e4fe-770f-7c25-5bc8 | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Hauled to War                                   | Dawner's Triumph                                                   | 9233-1d25-f3ba-22b7 | Implemented (CS11u)                                                                                          | CS9                                                                                  |
| Fury of the Faithful                            | Dawner's Triumph                                                   | 2eca-8671-d0bf-9d12 | Implemented (CS11f, I247)                                                                                    | CS11                                                                                 |
| Glorious Martyrs                                | Flagellants                                                        | e283-1b5c-f063-7bbe | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Blackpowder Squire                              | Freeguild Fusiliers                                                | 2214-ac5-b7da-48db  | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Fortified Position                              | Freeguild Fusiliers                                                | 9a99-6613-4950-9725 | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Not One Step Back                               | Freeguild Gallants                                                 | 9995-6b0e-9171-90a3 | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Break Them Upon the Walls                       | Freeguild Gallants                                                 | ccc8-16f8-f643-24bd | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Cinders and Ashes                               | Freeguild Grenadiers                                               | b8f0-9e29-abce-6515 | Implemented (CS11p): objectives and terrain features, the one with the most enemy units contesting it (I258) | CS9                                                                                  |
| Steel of Helm and Heart                         | Freeguild Steelhelms                                               | 39c2-986b-b2ea-3032 | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Aggressive Defenders                            | Gate Gargants                                                      | 9d6f-bfcc-2fcf-8f91 | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Open the Gates!                                 | Gate Gargants                                                      | a0f1-03ef-6a56-5862 | Implemented (CS9a)                                                                                           | CS9                                                                                  |
| Oathsworn                                       | Hammerers                                                          | 113d-37a8-29ee-d117 | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| Gromril Shieldwall                              | Ironbreakers                                                       | b3cc-aaa3-2bbc-adb  | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| Cinderblast Bomb                                | Irondrakes                                                         | 2459-ce75-84d5-99b6 | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| 'I Thought Duardin Were Made of Sterner Stuff!' | Longbeards                                                         | d7bb-dcf-51b7-4ca3  | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| Consecrate the Land                             | Mallus Forgepriest                                                 | 8557-65b2-78d9-cb1b | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| The Great Wheel Turns                           | Pontifex Zenestra, Matriarch of the Great Wheel                    | c3e7-338c-f601-da40 | Implemented (CS11b, I243)                                                                                    | CS9                                                                                  |
| Vessel of Sigmar                                | Pontifex Zenestra, Matriarch of the Great Wheel                    | ff25-d46d-a55f-3561 | Implemented (CS11b, I243)                                                                                    | CS9                                                                                  |
| Sigmar's Blessing                               | Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy) | 716c-d583-050d-5534 | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| Unquenchable Faith                              | Pontifex Zenestra, Matriarch of the Great Wheel (Scourge of Aqshy) | b319-9e7a-b5c1-48a6 | Implemented (CS11h, I249)                                                                                    | CS11                                                                                 |
| Runes of Spellbreaking                          | Runelord                                                           | 2b08-4cd-6cbe-7479  | Implemented (CS11b, I243)                                                                                    | CS9                                                                                  |
| Forgefire                                       | Runelord                                                           | f804-1d1d-1d46-ace3 | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| Fearless Leader                                 | Warden King                                                        | d11f-d74d-dcf7-d97e | Implemented (CS11i, I251)                                                                                    | CS9                                                                                  |
| Ancestral Grudgebearer                          | Warden King                                                        | e357-61bc-2b75-d574 | Implemented (CS9b)                                                                                           | CS9                                                                                  |
| Expert Pathfinders                              | Wildercorps Hunters                                                | 4493-25a0-a260-4032 | Implemented (CS11e, I246)                                                                                    | CS11                                                                                 |
| Prepared Arrival                                | Wildercorps Hunters                                                | 999-bad3-ee40-5bca  | Implemented (CS11e, I246)                                                                                    | CS11                                                                                 |
| Hidden Murderer                                 | Assassin                                                           | 6fb9-29a3-16c5-2851 | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| In for the Kill                                 | Assassin                                                           | 35d1-d1c0-3364-d5da | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Swift Shots                                     | Black Ark Corsairs                                                 | 489-b25-9937-e4e9   | Implemented (CS11l): asked once an enemy unit has charged into the Corsairs (I254)                           | CS10                                                                                 |
| 'At Them, You Curs!'                            | Black Ark Fleetmaster                                              | 2fd4-93a5-1c52-261d | Implemented (CS11i, I251)                                                                                    | CS10                                                                                 |
| Steel and Sorcery                               | Black Guard                                                        | fc1c-a4bf-aef4-7514 | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Merciless Conquerors                            | Bleakswords                                                        | 8df-c63e-2224-9798  | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Sow Havoc                                       | Dark Riders                                                        | 21b3-c72b-7455-2c76 | Implemented (CS11m): on a 3+, you are asked whether the unit Retreats, unharmed (I255)                       | CS10                                                                                 |
| Storm of Iron-tipped Bolts                      | Darkshards                                                         | 6b8c-ca35-d898-5d86 | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Scythed Runners                                 | Drakespawn Chariot                                                 | e7e-9463-722-f0b9   | Implemented (CS11a, I242)                                                                                    | CS10                                                                                 |
| Bestial Instincts                               | Drakespawn Knights                                                 | 1017-ea7d-e224-1a96 | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Battle Damaged                                  | Dreadlord on Black Dragon                                          | 650b-d27b-8a3a-6a9  | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Indiscriminate Slaughter                        | Dreadlord on Black Dragon                                          | 5ef-778e-b78-43b5   | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Under the Shadow of Black Wings                 | Dreadlord on Black Dragon                                          | b90a-83db-3f89-431d | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Coven Guard                                     | Dreadspears                                                        | d41d-3e44-4917-1095 | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Severing Strike                                 | Executioners                                                       | e76c-cdd0-eb05-9ae1 | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Goaded and Whipped                              | Kharibdyss                                                         | 9fcb-40dd-c4b9-deed | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Abyssal Howl                                    | Kharibdyss                                                         | 0b9d-2620-aa0c-0e4f | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Prize Specimens                                 | Scourgerunner Chariot                                              | e867-d4c3-7101-bc1d | Implemented (CS10b)                                                                                          | CS10                                                                                 |
| Cruel Sacrifice                                 | Sorceress                                                          | ee9f-911b-b02f-dcbb | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Word of Pain                                    | Sorceress                                                          | d5c4-3344-ed34-3a3f | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Battle Damaged                                  | Sorceress on Black Dragon                                          | a54a-5d5e-a32e-7921 | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Command Underlings                              | Sorceress on Black Dragon                                          | 34e3-2b10-ba1f-34d2 | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Feed on Life Force                              | Sorceress on Black Dragon                                          | dfe-3402-3fce-d63f  | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Dark Sorcery                                    | Sorceress on Black Dragon                                          | 7883-3890-cdaa-e2df | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Impossible To Destroy                           | War Hydra                                                          | 88c1-736c-9c99-3ec5 | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Six-headed Strike                               | War Hydra                                                          | f183-fbad-6a6e-27dd | Implemented (CS10a)                                                                                          | CS10                                                                                 |
| Deathly Candlelight                             | Amethyst Knellmage                                                 | 352b-b850-4fd5-eca5 | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Ominous Presence                                | Amethyst Knellmage                                                 | 0cda-e71a-a2a1-dd6e | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Relentless Hunters                              | Callis and Toll                                                    | ad1e-dc0e-d0d4-9016 | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Right Tools for the Job                         | Callis and Toll                                                    | 913d-a159-a223-9eb9 | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Lantern of All-Knowledge                        | Erasmus Zonn, the Enlightened One                                  | 9d71-50e8-f139-29c7 | Implemented (CS11g, CS11v): Lambent Aura this turn (I250)                                                    | CS11                                                                                 |
| Realmsphere Mastery                             | Erasmus Zonn, the Enlightened One                                  | c1b4-a293-388c-ac8e | Implemented (CS11v)                                                                                          | CS11                                                                                 |
| The Four Corners of the Realms                  | Erasmus Zonn, the Enlightened One                                  | a5c0-28d2-cb52-6395 | Implemented (CS11g, I248)                                                                                    | CS11                                                                                 |
| Guardian and Mentor                             | Galen and Doralia ven Denst                                        | 554-45f7-4ec0-53e2  | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Weapons of Banishment                           | Galen and Doralia ven Denst                                        | 79d9-79cb-1fab-684e | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Flamewood Stakes                                | Hexbane's Hunters                                                  | 5305-45e1-e7dc-2500 | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Hunt with Conviction                            | Hexbane's Hunters                                                  | 89c2-f7db-3ae0-9e44 | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Harrying Attacks                                | Jorvan Kreel, Heir of the Kraken                                   | 0758-9662-bc46-755e | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Prowling Ash Panther                            | Jorvan Kreel, Heir of the Kraken                                   | ebde-a75b-562f-c7fb | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |
| Fluid Combat Style                              | Jorvan Kreel, Heir of the Kraken                                   | 109d-d64b-fe8b-49e0 | Implemented (CS11n): asked after the unit fights; set up wholly within 12" of Kreel, out of combat (I256)    | CS11                                                                                 |
| Battle Damaged                                  | Tahlia Vedra, Lioness of the Parch                                 | 19b1-3b68-557a-23f0 | Implemented (CS10a)                                                                                          | CS11                                                                                 |
| Combat Tactician                                | Tahlia Vedra, Lioness of the Parch                                 | b2eb-5ea1-28d9-2b4e | Implemented (CS11c, I244)                                                                                    | CS11                                                                                 |
| Lead from the Front                             | Tahlia Vedra, Lioness of the Parch                                 | 537e-11a5-8592-b785 | Implemented (CS10a)                                                                                          | CS11                                                                                 |
| Paralysing Venom                                | Tahlia Vedra, Lioness of the Parch                                 | d0cd-c950-586e-dd44 | Implemented (CS10a)                                                                                          | CS11                                                                                 |
| Hidden Agents                                   | Toll's Companions                                                  | ec0d-61fe-e091-53c8 | Implemented (CS11d, I245)                                                                                    | CS11                                                                                 |
| Emerge from the Shadows                         | Toll's Companions                                                  | cae9-c53e-5937-cec3 | Yes (CS11d, CS11w): more than 6" from the mark (I245)                                                        | CS11                                                                                 |
| Saviours of Cinderfall                          | Toll's Companions                                                  | 8d00-d4df-22fd-5950 | Implemented (CS11a, I242)                                                                                    | CS11                                                                                 |

## Ogor Mawtribes: the full range

Audit of 2026-12-16 (task OM2), from `data/factions/ogor-mawtribes.json` at the fork commit `7dc28bc` after the Scourge of Ghyran prune: every battle trait, the Mawpit, every formation and enhancement, every warscroll ability and the faction's spell and prayer lores (the owner asked for all their rules). The built-in list is the owner's Las Vegas Open 2026 list (`docs/factions/ogor-mawtribes.md`, The list); its warscrolls are batch OM6. The manifestation lores the faction can take are shared and already implemented (Summoned manifestations, below). An ability that two warscrolls share has a row on each.

Counts: **122 implemented, 0 partly, 0 missing** (122 rows). These rows are not in the Counts line at the top. Batches: OM4 battle traits and the Mawpit (7), OM5 formations and enhancements (16), OM6 the list's warscrolls (12), OM6b Gutbuster heroes (12), OM6c Gutbuster units and war machines (10), OM6d the Beastclaw Raiders (32), OM6e the 2026 range and named characters (27), OM7 Lore of Gut Magic and Lore of the Everwinter (6). Batches over about 8 rows are split into lettered PRs as they are built.

| Ability                         | Unit or group                               | BSData id           | Status                        | Task |
| ------------------------------- | ------------------------------------------- | ------------------- | ----------------------------- | ---- |
| Eat 'Em Alive                   | Battle traits                               | 9f51-0b9d-387e-f209 | Implemented (OM4, I300)       | OM4  |
| Bull Charge                     | Battle traits                               | af33-ad3b-ecfd-28aa | Implemented (OM4, I301)       | OM4  |
| Jaws of the Beast               | Battle traits                               | f64a-7291-75dd-646d | Implemented (OM4, I302)       | OM4  |
| Closing the Jaws                | Battle traits                               | 9488-ba78-79fe-da9a | Implemented (OM4, I302)       | OM4  |
| Hungry Sinkhole                 | Mawpit (faction terrain)                    | 4afc-abf2-4777-fa14 | Implemented (OM4, I303)       | OM4  |
| Feed the Maw                    | Mawpit (faction terrain)                    | 0856-aeb1-2830-2553 | Implemented (OM4, I304)       | OM4  |
| Step Away from the Maw          | Mawpit (faction terrain)                    | 35cf-4d00-b749-7096 | Implemented (OM4, I305)       | OM4  |
| Feast of Bloodshed              | Hunger-Filled Tribe (formation)             | 3c5d-5de4-0320-8913 | Implemented (OM5, I307)       | OM5  |
| Smash and Grab                  | Vanguard of the Mawpath (formation)         | c4de-f11d-f9ab-0f61 | Implemented (OM5, I310)       | OM5  |
| Prowling Predators              | Hinterland Hunters (formation)              | d82f-10d6-702a-eadc | Implemented (OM5, I310)       | OM5  |
| Grub's Up, Mateys!              | Maw-Cult Fanatics (formation)               | eb4f-7ba2-6a2d-988d | Implemented (OM5, I307)       | OM5  |
| Leave Not a Morsel              | Heroic Traits                               | aeac-1f3f-e463-c025 | Implemented (OM5, I316)       | OM5  |
| Dreaded Far and Wide            | Heroic Traits                               | ebcf-81b7-f136-b6db | Implemented (OM5, I308)       | OM5  |
| The Crusherguts                 | Heroic Traits                               | 21b3-86a4-4748-bcd5 | Implemented (OM5, I315)       | OM5  |
| A Choice Cut                    | Artefacts of Power                          | 7aab-3be9-e869-af49 | Implemented (OM5, I316)       | OM5  |
| Rusty Grater                    | Artefacts of Power                          | d002-15f5-a3e3-2289 | Implemented (OM5)             | OM5  |
| Key to the Larder               | Artefacts of Power                          | 0b6b-1c8b-3b3b-dc36 | Implemented (OM5, I309, I311) | OM5  |
| Trophy Rack                     | Artefacts of Power                          | f96f-c778-c701-56eb | Implemented (OM5, I309)       | OM5  |
| Carvalox Hide                   | Artefacts of Power                          | 0137-ba57-4ee0-7ae0 | Implemented (OM5)             | OM5  |
| Mantle of Entrails              | Artefacts of Power                          | 935a-8605-77e6-9a0f | Implemented (OM5, I312)       | OM5  |
| Extremely Obstinate             | Monstrous Traits                            | 5722-6058-41d1-56e4 | Implemented (OM5)             | OM5  |
| Horn Toss                       | Monstrous Traits                            | a94b-92dc-954f-df41 | Implemented (OM5, I313)       | OM5  |
| Grumpy Alpha                    | Monstrous Traits                            | 0fd4-da4f-3493-2dc8 | Implemented (OM5, I314)       | OM5  |
| Battle Damaged                  | Redd the Maw, High Slaughtermaster          | 2dc6-a7fb-47ce-0ae7 | Implemented (OM6)             | OM6  |
| Son of the Hungering One        | Redd the Maw, High Slaughtermaster          | 8cd5-b947-674b-cb98 | Implemented (OM6, I320)       | OM6  |
| From the Depths of the Cauldron | Redd the Maw, High Slaughtermaster          | 16c4-b037-5dfa-bfd1 | Implemented (OM6, I318)       | OM6  |
| The Maw Opens                   | Redd the Maw, High Slaughtermaster          | fe8a-8a18-cf2a-b806 | Implemented (OM6, I319)       | OM6  |
| Wall of Meat                    | Gluttons                                    | 307f-20ab-84cb-abb5 | Implemented (OM6)             | OM6  |
| Troglodytic Lurkers             | Gorger Mawpack                              | 71b8-0bc3-1a5b-3b2f | Implemented (OM6, I321)       | OM6  |
| Frenzied Hunters                | Gorger Mawpack                              | 0502-a40a-ffe2-a55c | Implemented (OM6, I321)       | OM6  |
| Battle Damaged                  | Huskard on Thundertusk (Scourge of Aqshy)   | 94ff-35a9-27d3-a266 | Implemented (OM6)             | OM6  |
| Everwinter's Ire                | Huskard on Thundertusk (Scourge of Aqshy)   | 6fd0-a3a9-ef60-38d8 | Implemented (OM6, I323)       | OM6  |
| Cool Tempers                    | Huskard on Thundertusk (Scourge of Aqshy)   | 4e74-8448-fee5-141f | Implemented (OM6, I323)       | OM6  |
| Through the Frosts              | Hunters with Sabrefangs                     | d498-c36b-110c-d63b | Implemented (OM6, I322)       | OM6  |
| Ferocious Sabrefangs            | Hunters with Sabrefangs                     | 96a7-2a08-f153-ec25 | Implemented (OM6, I324, I325) | OM6  |
| Big Name                        | Tyrant                                      | 67ef-f6b2-a976-c2ce | Implemented (OM6b, I327)      | OM6b |
| Brawlerguts                     | Tyrant                                      | 26f2-641a-ecbf-c706 | Implemented (OM6b, I328)      | OM6b |
| Trogg-Guts                      | Butcher                                     | 5492-983a-0f0b-2bf2 | Implemented (OM6b, I339)      | OM6b |
| More Meat for the Pot...        | Butcher                                     | 24c7-8ca3-0d43-930a | Implemented (OM6b, I329)      | OM6b |
| Fill the Pot                    | Slaughtermaster                             | 33e5-a60f-bd45-8223 | Implemented (OM6b, I330)      | OM6b |
| Great Cauldron                  | Slaughtermaster                             | 3b0e-b90f-3322-1c36 | Implemented (OM6b, I330)      | OM6b |
| Torrent of Flame                | Firebelly                                   | 8b2e-fc78-685-78b4  | Implemented (OM6b)            | OM6b |
| Battlebroth                     | Great Mawpot                                | 5d44-3637-a984-d185 | Implemented (OM6b, I331)      | OM6b |
| Vessel of the Gulping God       | Great Mawpot                                | 21dc-31c8-ec8a-48aa | Implemented (OM6b, I331)      | OM6b |
| Throw 'Em In                    | Great Mawpot                                | b0aa-620-8f45-ade0  | Implemented (OM6b, I331)      | OM6b |
| Arcane Contortions              | Gutseers                                    | e3e6-35db-faaf-bc6c | Implemented (OM6b, I332)      | OM6b |
| Conduits of Gut Magic           | Gutseers                                    | 1d0c-e5a8-4cf6-ff46 | Implemented (OM6b, I333)      | OM6b |
| Personal Enforcers              | Ironguts                                    | 5cd8-db3f-7f9a-d865 | Implemented (OM6c)            | OM6c |
| Displays of Might               | Ironguts                                    | c910-44a2-7095-5a2b | Implemented (OM6c, I339)      | OM6c |
| Been There, Done That           | Maneaters                                   | 250a-62aa-c07d-da93 | Implemented (OM6c, I334)      | OM6c |
| Firing from the Belly           | Leadbelchers                                | a8ab-ce71-ba62-3fc6 | Implemented (OM6c, I335)      | OM6c |
| Powder Gnoblars                 | Leadbelchers                                | 334f-de4c-6a85-bbd0 | Implemented (OM6c, I335)      | OM6c |
| A Taste for the Arcane          | Cleavers                                    | ed72-694d-b288-8152 | Implemented (OM6c, I336)      | OM6c |
| Nasty Traps and Tricks          | Gnoblars                                    | 7e21-a3f-d35e-eb57  | Implemented (OM6c, I339)      | OM6c |
| Gutless                         | Gnoblars                                    | 8387-2820-2b5e-1c53 | Implemented (OM6c, I339)      | OM6c |
| Obliterating Blast              | Ironblaster                                 | ebd9-7cae-8ad0-9c6f | Implemented (OM6c, I337)      | OM6c |
| Rain of Scrap                   | Gnoblar Scraplauncher                       | 4c55-c20f-acaa-0b12 | Implemented (OM6c, I338)      | OM6c |
| Stone Skeleton                  | Frostlord on Stonehorn                      | 8fed-f7ce-eda5-ebd9 | Implemented (OM6d)            | OM6d |
| Battle Damaged                  | Frostlord on Stonehorn                      | e18a-7ee6-3240-d7f4 | Implemented (OM6d)            | OM6d |
| Earth-Shattering Charge         | Frostlord on Stonehorn                      | ca37-732e-6739-65e5 | Implemented (OM6d, I343)      | OM6d |
| Enraged Roar                    | Frostlord on Stonehorn                      | 44bb-535d-e916-0b38 | Implemented (OM6d, I340)      | OM6d |
| Battle Damaged                  | Huskard on Stonehorn                        | f966-df5a-b463-5d8f | Implemented (OM6d)            | OM6d |
| Stone Skeleton                  | Huskard on Stonehorn                        | b772-aa70-7172-f460 | Implemented (OM6d)            | OM6d |
| Primal Bellow                   | Huskard on Stonehorn                        | bccf-3dcb-8a3c-cb98 | Implemented (OM6d, I348)      | OM6d |
| Battle Damaged                  | Frostlord on Thundertusk                    | 9513-e557-8a9d-8441 | Implemented (OM6d)            | OM6d |
| Blessed of the Old Ice          | Frostlord on Thundertusk                    | 296f-bf42-7edc-d487 | Implemented (OM6d, I348)      | OM6d |
| Sweeping Tusks                  | Frostlord on Thundertusk                    | 62e8-c626-390a-f782 | Implemented (OM6d, I350)      | OM6d |
| Battle Damaged                  | Frostlord on Thundertusk (Scourge of Aqshy) | 2833-b219-8437-0f7f | Implemented (OM6d)            | OM6d |
| Snow Plough                     | Frostlord on Thundertusk (Scourge of Aqshy) | 2ebd-54e4-9925-965e | Implemented (OM6d, I344)      | OM6d |
| Cold Fury                       | Frostlord on Thundertusk (Scourge of Aqshy) | 6837-849e-0bf3-6cc8 | Implemented (OM6d, I341)      | OM6d |
| Battle Damaged                  | Huskard on Thundertusk                      | d449-a92a-160f-82f4 | Implemented (OM6d)            | OM6d |
| Winter's Cruelty                | Huskard on Thundertusk                      | 87f1-d976-66b3-8d04 | Implemented (OM6d, I349)      | OM6d |
| Freezing Aura                   | Huskard on Thundertusk                      | c5e1-bb1c-3cf5-4ded | Implemented (OM6d, I348)      | OM6d |
| Battle Damaged                  | Stonehorn Beastriders                       | f460-f6d6-1391-ed7a | Implemented (OM6d)            | OM6d |
| Stone Skeleton                  | Stonehorn Beastriders                       | 70ba-d81e-d125-6477 | Implemented (OM6d)            | OM6d |
| Stonehorn Avalanche             | Stonehorn Beastriders                       | 1750-b4b1-9817-221b | Implemented (OM6d, I350)      | OM6d |
| Battle Damaged                  | Thundertusk Beastriders                     | 7e28-20b1-00ec-cb7e | Implemented (OM6d)            | OM6d |
| Plough the Icepath              | Thundertusk Beastriders                     | fb29-d25a-6e0a-a286 | Implemented (OM6d, I346)      | OM6d |
| Chilling Onslaught              | Thundertusk Beastriders                     | 6dbd-886e-7bcb-1579 | Implemented (OM6d, I348)      | OM6d |
| Alpha Cavalry                   | Mournfang Pack                              | aedb-3fcf-b1c9-b703 | Implemented (OM6d)            | OM6d |
| Hunters of the Frozen Wilds     | Frost Sabres                                | 4659-aaed-5769-40f3 | Implemented (OM6d, I342)      | OM6d |
| Gutless                         | Frost Sabres                                | d1be-af8c-2a56-92e3 | Implemented (OM6d)            | OM6d |
| Beast                           | Frost Sabres                                | 8e01-c681-8a44-8f44 | Implemented (OM6d, I342)      | OM6d |
| Masters of Ambush               | Icebrow Hunter                              | b4f2-dae1-5bcb-a57a | Implemented (OM6d, I347)      | OM6d |
| The Hunt Is On                  | Icebrow Hunter                              | 166-c7f0-b1cf-33e8  | Implemented (OM6d, I347)      | OM6d |
| Bounding Leaps                  | Icefall Yhetees                             | 4725-1412-71e9-fefb | Implemented (OM6d, I345)      | OM6d |
| Mantrapper's Accomplices        | Mantrapper                                  | 0ea7-78e3-8719-5a26 | Implemented (OM6d, I349)      | OM6d |
| Just a Little Closer...         | Mantrapper                                  | 9700-5486-35bc-f5c9 | Implemented (OM6d, I349)      | OM6d |
| Trapped!                        | Mantrapper                                  | 39fe-f779-c3bb-b055 | Implemented (OM6d, I349)      | OM6d |
| Ravenous Counter-Attack         | Maulbeast Cavalry                           | 9b43-27a2-c7c4-56cb | Implemented (OM6e, I351)      | OM6e |
| Shock and Gore                  | Maulbeast Cavalry                           | cde5-e306-dca0-60f2 | Implemented (OM6e, I362)      | OM6e |
| Relentless Predators            | Maulbeast Raiders                           | b585-77e2-65aa-e2f2 | Implemented (OM6e, I362)      | OM6e |
| Battle Damaged                  | Tyrant on Glutthorn                         | 8502-c265-41c9-1aa4 | Implemented (OM6e)            | OM6e |
| Pitiless Warlord                | Tyrant on Glutthorn                         | 0292-9118-39da-278d | Implemented (OM6e, I352)      | OM6e |
| Glutthorn Stampede              | Tyrant on Glutthorn                         | 5c15-8eab-cce0-78cb | Implemented (OM6e, I362)      | OM6e |
| An Ogor's Ogor                  | Morga the Mighty, Overtyrant                | 9336-7ae1-1aee-6b00 | Implemented (OM6e, I361)      | OM6e |
| Battle Damaged                  | Morga the Mighty, Overtyrant                | d1bc-32e6-3520-cf68 | Implemented (OM6e)            | OM6e |
| A Light Snack                   | Morga the Mighty, Overtyrant                | c777-41c0-4c51-013f | Implemented (OM6e, I362)      | OM6e |
| Been There, Ate That            | Morga the Mighty, Overtyrant                | b8bf-beab-38f4-5eac | Implemented (OM6e, I353)      | OM6e |
| The Right Motivation            | Morga the Mighty, Overtyrant                | c1c1-c7f4-8968-5372 | Implemented (OM6e, I361)      | OM6e |
| Rampaging Destruction           | Kragnos, the End of Empires                 | 342e-60c1-326e-b8ff | Implemented (OM6e, I354)      | OM6e |
| The End of Empires              | Kragnos, the End of Empires                 | 0046-d643-4257-2a49 | Implemented (OM6e, I362)      | OM6e |
| Battle Damaged                  | Kragnos, the End of Empires                 | 3aa4-b1cd-41ed-e200 | Implemented (OM6e)            | OM6e |
| The Shield Inviolate            | Kragnos, the End of Empires                 | 6fda-ed71-b85a-f97a | Implemented (OM6e, I355)      | OM6e |
| Avatar of Destruction           | Kragnos, the End of Empires                 | 2e13-c749-ccf0-13fa | Implemented (OM6e, I356)      | OM6e |
| Ogor-Made Ammunition            | Grell Firefist                              | b721-73b9-89b1-a6ff | Implemented (OM6e, I357)      | OM6e |
| Thunderous Diversion            | Grell Firefist                              | c3fc-3d83-0a08-6078 | Implemented (OM6e, I357)      | OM6e |
| Oi! Pay Attention, Slobs!       | Grell Firefist                              | 2dae-8e36-552a-c380 | Implemented (OM6e, I358)      | OM6e |
| Blackpowder's Buccaneers        | Gorlok Blackpowder                          | 8c0a-b7d6-70d1-00b5 | Implemented (OM6e, I359)      | OM6e |
| Tiny Braggarts                  | Gorlok Blackpowder                          | a778-73a2-942e-533b | Implemented (OM6e, I359)      | OM6e |
| Hunting Beast                   | Hrothgorn Mantrapper                        | ad57-3e8f-4e5d-f4be | Implemented (OM6e, I360)      | OM6e |
| Gnoblar Minions                 | Hrothgorn Mantrapper                        | f33d-5d4f-6a9c-d3d2 | Implemented (OM6e, I360)      | OM6e |
| Bushwakka's Trap                | Hrothgorn Mantrapper                        | 5550-14f4-0259-018d | Implemented (OM6e, I360)      | OM6e |
| Hrothgorn's Mantrappers         | Hrothgorn Mantrapper                        | d826-cefb-3ee6-6866 | Implemented (OM6e, I360)      | OM6e |
| Biggest-Game Hunter             | Bloodpelt Hunter                            | d37a-109c-5d74-6f43 | Implemented (OM6e)            | OM6e |
| The First Shot's Mine!          | Bloodpelt Hunter                            | 4072-b571-9ad7-a26f | Implemented (OM6e, I357)      | OM6e |
| Blood Feast                     | Lore of Gut Magic                           | aea6-b194-048f-9118 | Implemented (OM7, I363)       | OM7  |
| Shincruncher                    | Lore of Gut Magic                           | 30f0-cbdc-6471-88e4 | Implemented (OM7, I363)       | OM7  |
| Tallowflage                     | Lore of Gut Magic                           | 5edd-65a7-c6c5-918d | Implemented (OM7, I363)       | OM7  |
| Freezing Tailwinds              | Lore of the Everwinter                      | 3806-cf14-6e21-031e | Implemented (OM7, I363)       | OM7  |
| Pulverising Hailstorm           | Lore of the Everwinter                      | 6a91-c703-5deb-4785 | Implemented (OM7, I363)       | OM7  |
| Fortifying Hoarfrost            | Lore of the Everwinter                      | d373-2edb-e803-7270 | Implemented (OM7, I363)       | OM7  |

## Blades of Khorne: the full range

Audit of 2026-12-16 (task BK2), from `data/factions/blades-of-khorne.json` at the fork commit `7dc28bc` after the Scourge of Ghyran prune: every battle trait (with the eight Blood Tithe abilities), the Skull Altar, every formation and enhancement, every warscroll ability, the faction's two prayer lores and its own manifestation lore, Judgements of Khorne, with the abilities of its three manifestations (the owner asked for all their rules). The faction has no spell lore. The warscrolls are batched by kind; the owner's built-in list, Khornate Legion (`BLADES_OF_KHORNE_KHORNATE_LEGION`, BK3; `docs/factions/blades-of-khorne.md`, The list), uses the Bloodsecrator, Blood Warriors (Scourge of Aqshy), the Realmgore Ritualist, Wrathmongers, Skulltaker, Bloodcrushers and Karanak, Proclamations of Murder, Judgements of Khorne and the Skull Altar. The NPC's use of them is BK8 (`BLADES_OF_KHORNE_NPC`, `bladesOfKhorneBk8.test.ts`; I472). The universal manifestation lores the faction can take are shared and already implemented (Summoned manifestations, below). An ability that two warscrolls share has a row on each.

Counts: **116 implemented, 0 partly, 0 missing** (116 rows). These rows are not in the Counts line at the top. Batches: BK4 battle traits and the Skull Altar (15), BK5 formations and enhancements (13), BK6 Bloodbound heroes (14), BK6b Bloodbound units (9), BK6c daemon heroes, units and the Skull Cannon (12), BK6d the Bloodthirsters (13), BK6e named heroes (19), BK6f named warbands (8), BK7 Proclamations of Murder and Blood Blessings of Khorne (6), BK7b Judgements of Khorne and its manifestations (7). Batches over about 8 rows are split into lettered PRs as they are built.

| Ability                               | Unit or group                     | BSData id           | Status                   | Task |
| ------------------------------------- | --------------------------------- | ------------------- | ------------------------ | ---- |
| Blood-drenched                        | Battle traits                     | eb7f-4967-8702-afca | Implemented (BK4, I403)  | BK4  |
| Blood for the Blood God               | Battle traits                     | 394d-bccb-ffa4-118c | Implemented (BK4, I402)  | BK4  |
| Skulls for the Skull Throne           | Battle traits                     | 3c67-66e4-25ed-6b12 | Implemented (BK4, I401)  | BK4  |
| Murderlust                            | Battle traits (Blood Tithe)       | 6d28-b92b-4fb1-bb0e | Implemented (BK4, I404)  | BK4  |
| Divine Scorn                          | Battle traits (Blood Tithe)       | 4ad6-054b-9e41-1df8 | Implemented (BK4, I405)  | BK4  |
| Punish the Pacifist                   | Battle traits (Blood Tithe)       | 9fd3-0eec-9806-d3c8 | Implemented (BK4, I406)  | BK4  |
| Murder the Mystic                     | Battle traits (Blood Tithe)       | 8385-c7fa-9ff7-7b88 | Implemented (BK4, I407)  | BK4  |
| Glorious Combat or Naught             | Battle traits (Blood Tithe)       | 2b69-3316-d2c2-1441 | Implemented (BK4, I408)  | BK4  |
| Revel in Battle                       | Battle traits (Blood Tithe)       | 83d6-6dad-ffeb-c430 | Implemented (BK4, I408)  | BK4  |
| Slaughter Triumphant                  | Battle traits (Blood Tithe)       | 47d5-9e49-402b-b936 | Implemented (BK4, I408)  | BK4  |
| Cleave Wide the Grin of Khorne        | Battle traits (Blood Tithe)       | 4ec0-1c53-d054-99f3 | Implemented (BK4, I408)  | BK4  |
| Words of Hate                         | Skull Altar (faction terrain)     | 99dd-dc65-dad4-130b | Implemented (BK4, I409)  | BK4  |
| Ascend the Altar                      | Skull Altar (faction terrain)     | 514d-d4ea-c659-2b24 | Implemented (BK4, I409)  | BK4  |
| Hatred of Sorcery                     | Skull Altar (faction terrain)     | ee81-bb7a-1748-2d4d | Implemented (BK4, I410)  | BK4  |
| Descend the Altar                     | Skull Altar (faction terrain)     | e80d-c78e-1c20-8f9d | Implemented (BK4, I410)  | BK4  |
| Obliterating Charge                   | Brass Stampede (formation)        | d6d0-b1cf-2231-15b9 | Implemented (BK5, I414)  | BK5  |
| Butchers of Nations                   | Khornate Legion (formation)       | bc8a-d722-6a86-4161 | Implemented (BK5, I412)  | BK5  |
| Eager Killers                         | Murderhost (formation)            | 989c-d958-d667-7b15 | Implemented (BK5, I413)  | BK5  |
| Tireless Conquerors                   | Bloodbound Warhorde (formation)   | 8dab-6df3-1e4-5b29  | Implemented (BK5, I414)  | BK5  |
| Magical Scorn                         | Heroic Traits                     | 5b7-2469-41a5-fdd6  | Implemented (BK5, I414)  | BK5  |
| Skull Collector                       | Heroic Traits                     | e2dc-52bb-fc82-1e9d | Implemented (BK5, I415)  | BK5  |
| Frenzied Taskmaster                   | Heroic Traits                     | 5f0a-7fd8-8235-9604 | Implemented (BK5, I416)  | BK5  |
| Collar of Contempt                    | Artefacts of Power                | defa-ab8a-3572-9d77 | Implemented (BK5, I417)  | BK5  |
| Butcher's Blade                       | Artefacts of Power                | 3a4f-9b6b-b406-e3da | Implemented (BK5, I415)  | BK5  |
| Ar'gath, the King of Blades           | Artefacts of Power                | 6511-6823-aee9-e30c | Implemented (BK5, I417)  | BK5  |
| Brass Flesh                           | Brazen Mutations                  | 09ea-8035-8a85-f939 | Implemented (BK5, I417)  | BK5  |
| Blade-Limbs                           | Brazen Mutations                  | 0af5-0e0a-bee6-6995 | Implemented (BK5, I417)  | BK5  |
| Scorpion Tails                        | Brazen Mutations                  | dc9d-3a49-8734-5f56 | Implemented (BK5, I417)  | BK5  |
| Lord of the Bloodbound                | Mighty Lord of Khorne             | 7b84-c5e3-59f-7b48  | Implemented (BK6, I418)  | BK6  |
| 'Bring Me Their Skull!'               | Mighty Lord of Khorne             | 82c7-f740-e2fd-74c  | Implemented (BK6, I418)  | BK6  |
| Lord of the Brass Stampede            | Lord of Khorne on Juggernaut      | 1b61-fb90-f68a-a754 | Implemented (BK6, I418)  | BK6  |
| Slaughterous Charge                   | Lord of Khorne on Juggernaut      | d7c0-d49c-ff0c-f39d | Implemented (BK6, I419)  | BK6  |
| Scorn of Sorcery                      | Slaughterpriest                   | 42b8-7de1-1fce-438c | Implemented (BK6)        | BK6  |
| Blood Sacrifice                       | Slaughterpriest                   | 2f51-3ca9-a7cb-c3c3 | Implemented (BK6, I419)  | BK6  |
| Icon of the Blood God                 | Bloodsecrator                     | 3d7e-fb75-4135-ce68 | Implemented (BK6)        | BK6  |
| Rage of Khorne                        | Bloodsecrator                     | 515e-b04d-7594-7427 | Implemented (BK6, I422)  | BK6  |
| Whipped to Fury                       | Bloodstoker                       | 657e-8fc-1908-9580  | Implemented (BK6, I422)  | BK6  |
| Bone-crushing Strikes                 | Skullgrinder                      | e8b2-91c2-d917-3dcb | Implemented (BK6, I419)  | BK6  |
| Tempered by Fury                      | Skullgrinder                      | 89b8-b879-ca54-ec9b | Implemented (BK6, I420)  | BK6  |
| Trophies of Glorious Deaths           | Deathbringer                      | 46c3-b854-c929-9196 | Implemented (BK6, I421)  | BK6  |
| Killer of Kings                       | Deathbringer                      | 195b-e423-0ec6-28e6 | Implemented (BK6, I421)  | BK6  |
| Desecrating Blood Runes               | Realmgore Ritualist               | 4e2a-cf22-f69d-892f | Implemented (BK6, I422)  | BK6  |
| Blood for the Blood God!              | Bloodreavers                      | c6f2-92f-f1cb-2771  | Implemented (BK6b, I423) | BK6b |
| No Respite                            | Blood Warriors                    | 17ba-6833-2266-6f7c | Implemented (BK6b, I423) | BK6b |
| Only the Worthy                       | Blood Warriors (Scourge of Aqshy) | c5b1-5cf9-4359-0b23 | Implemented (BK6b, I423) | BK6b |
| Trial of Skulls                       | Skullreapers                      | a9bf-ea6e-83aa-b00a | Implemented (BK6b, I425) | BK6b |
| Bloodfury                             | Wrathmongers                      | b2c9-c7f6-dea1-637f | Implemented (BK6b, I426) | BK6b |
| Crimson Haze                          | Wrathmongers                      | 96b0-b748-91d7-118d | Implemented (BK6b, I424) | BK6b |
| Horrific Predators                    | Khorgorath                        | 53b4-20b2-dde4-d0c9 | Implemented (BK6b, I425) | BK6b |
| Feast Upon Their Bones                | Khorgorath                        | 26-4c15-b65b-fdc    | Implemented (BK6b, I425) | BK6b |
| Slaughterous Charge                   | Mighty Skullcrushers              | 4b5a-9b7e-b4db-9407 | Implemented (BK6b, I419) | BK6b |
| The Blood Must Flow                   | Bloodmaster, Herald of Khorne     | c54d-2571-272f-79b3 | Implemented (BK6c, I427) | BK6c |
| Slaughterous Charge                   | Skullmaster, Herald of Khorne     | 15b3-5960-41e5-9a52 | Implemented (BK6c, I428) | BK6c |
| Herald of Trampling Death             | Skullmaster, Herald of Khorne     | ca97-fd3e-772d-e23b | Implemented (BK6c, I428) | BK6c |
| Blood Marked                          | Herald of Khorne on Blood Throne  | 12d0-7ad0-b5ee-4012 | Implemented (BK6c, I435) | BK6c |
| Offering of Blood                     | Herald of Khorne on Blood Throne  | de94-f06a-2944-2c47 | Implemented (BK6c, I429) | BK6c |
| Ceaseless Violence                    | Bloodletters                      | 387f-a46e-145c-3e6c | Implemented (BK6c, I430) | BK6c |
| Drawn to Slaughter                    | Bloodletters (Scourge of Aqshy)   | edf4-7ea0-4726-ad35 | Implemented (BK6c, I431) | BK6c |
| Crushing Onslaught                    | Bloodcrushers                     | a25a-83c-23a5-d4c9  | Implemented (BK6c, I432) | BK6c |
| Hunters of Mystics                    | Flesh Hounds                      | ad19-7141-651d-26b9 | Implemented (BK6c, I434) | BK6c |
| Beast                                 | Flesh Hounds                      | 8e01-c681-8a44-8f44 | Implemented (BK6c, I436) | BK6c |
| Gruesome Bombardment                  | Skull Cannon                      | 88b9-89a9-cb26-7e69 | Implemented (BK6c, I436) | BK6c |
| Grind Their Bones, Seize Their Skulls | Skull Cannon                      | 186d-bc82-3631-6bba | Implemented (BK6c, I433) | BK6c |
| Battle Damaged                        | Wrath of Khorne Bloodthirster     | 8813-1cbf-a200-a1e0 | Implemented (BK6d, I439) | BK6d |
| Vengeance of Khorne                   | Wrath of Khorne Bloodthirster     | 34e9-d6e7-8745-b045 | Implemented (BK6d, I437) | BK6d |
| Commander of Tyrants                  | Wrath of Khorne Bloodthirster     | 7ab7-3451-fc0f-c995 | Implemented (BK6d, I438) | BK6d |
| Wrathful Dominance                    | Wrath of Khorne Bloodthirster     | c051-3a66-b8f3-94da | Implemented (BK6d, I439) | BK6d |
| Battle Damaged                        | Bloodthirster of Unfettered Fury  | ab73-a893-5f41-95bb | Implemented (BK6d, I439) | BK6d |
| Ensnaring Lash                        | Bloodthirster of Unfettered Fury  | 5dac-23eb-107b-660d | Implemented (BK6d, I440) | BK6d |
| Beckon the Hunt                       | Bloodthirster of Unfettered Fury  | 9105-a40c-f13-920c  | Implemented (BK6d, I441) | BK6d |
| Battle Damaged                        | Bloodthirster of Insensate Rage   | 2de3-10bd-1c27-c445 | Implemented (BK6d, I439) | BK6d |
| Shattering Charge                     | Bloodthirster of Insensate Rage   | 7014-cac0-86da-e7a2 | Implemented (BK6d, I442) | BK6d |
| Outrageous Carnage                    | Bloodthirster of Insensate Rage   | 7a75-67db-b858-1b30 | Implemented (BK6d, I443) | BK6d |
| Skarbrand's Rage                      | Skarbrand                         | 1da1-b47-89a6-db58  | Implemented (BK6d, I444) | BK6d |
| Roar of Total Rage                    | Skarbrand                         | 341e-7778-5a15-2647 | Implemented (BK6d, I445) | BK6d |
| Inescapable Wrath                     | Skarbrand                         | f1c8-2850-58c0-ebc8 | Implemented (BK6d, I441) | BK6d |
| Prey of the Blood God                 | Karanak                           | 3f27-b7c4-6efd-c774 | Implemented (BK6e, I447) | BK6e |
| Stalk the Prey                        | Karanak                           | cc0b-7545-3f68-8cbd | Implemented (BK6e, I447) | BK6e |
| First of the Pack                     | Karanak                           | bdda-4c1a-3bc5-7824 | Implemented (BK6e, I456) | BK6e |
| Heroes' Bane                          | Skulltaker                        | 2acf-4cab-11c6-caa3 | Implemented (BK6e)       | BK6e |
| The Eternal Duel                      | Skulltaker                        | 7e2-dae2-3133-1640  | Implemented (BK6e, I448) | BK6e |
| Drawn by Blood                        | Skulltaker                        | d6d5-c9c6-f562-8114 | Implemented (BK6e, I449) | BK6e |
| Borne on Wings of Blood               | Valkia the Bloody                 | f15c-3565-7b54-5c3b | Implemented (BK6e, I450) | BK6e |
| The Red Angel of Slaughter            | Valkia the Bloody                 | 0015-1e5f-9e5b-d311 | Implemented (BK6e, I450) | BK6e |
| The Gaze of Khorne                    | Valkia the Bloody                 | 902d-90cb-7d38-6c06 | Implemented (BK6e, I455) | BK6e |
| The Slaughterborn                     | Skarr Bloodwrath                  | e0eb-6e2d-e02f-b34  | Implemented (BK6e, I457) | BK6e |
| Murderous Paragon                     | Skarr Bloodwrath                  | e872-86a9-d886-36d3 | Implemented (BK6e)       | BK6e |
| Retinue of Blood                      | Khorgos Khul                      | e1e6-89d5-6e05-66da | Implemented (BK6e, I451) | BK6e |
| Master of the Goretide                | Khorgos Khul                      | 239e-10f4-182c-d82a | Implemented (BK6e, I457) | BK6e |
| Reality-Splitting Axe                 | Khorgos Khul                      | 95fd-aa4e-2236-ee2a | Implemented (BK6e, I452) | BK6e |
| Loathe the Arcane                     | Khul Ascended                     | d32c-d632-51a1-2a37 | Implemented (BK6e, I453) | BK6e |
| Ascended Warlord                      | Khul Ascended                     | c81d-d41d-2575-247e | Implemented (BK6e, I454) | BK6e |
| Reality-Splitting Axe                 | Khul Ascended                     | 4784-12e9-1097-166e | Implemented (BK6e, I452) | BK6e |
| Bestial Leap                          | Scyla Anfingrimm                  | 5b6e-69a8-75f1-692b | Implemented (BK6e, I457) | BK6e |
| Brass Collar of Khorne                | Scyla Anfingrimm                  | e874-77bc-e831-8ab0 | Implemented (BK6e)       | BK6e |
| Blood for the Blood God!              | Garrek's Reavers                  | 98ee-ea2c-89bf-997e | Implemented (BK6f)       | BK6f |
| Grisly Trophies                       | Garrek's Reavers                  | 7dd3-5e7f-47bd-9b86 | Implemented (BK6f, I458) | BK6f |
| No Respite                            | Magore's Fiends                   | c8d1-4ea0-87f7-3e14 | Implemented (BK6f, I459) | BK6f |
| Khornate Hound                        | Kamandora's Blades                | dc77-8585-a55d-1374 | Implemented (BK6f, I462) | BK6f |
| Gather the Skulls                     | Kamandora's Blades                | 2047-b9b2-3dfc-ca0f | Implemented (BK6f, I460) | BK6f |
| Grisly Trophies                       | Gorechosen of Dromm               | 77b1-3c62-b7ff-83f5 | Implemented (BK6f)       | BK6f |
| The Scent of Blood                    | Claws of Karanak                  | c5fc-a58e-9094-31d9 | Implemented (BK6f, I461) | BK6f |
| Pack Hunters                          | Claws of Karanak                  | af0-a85e-2565-c69f  | Implemented (BK6f)       | BK6f |
| Stoke the Flames                      | Proclamations of Murder           | 6abc-c075-8a94-29fe | Implemented (BK7, I463)  | BK7  |
| Gift of Apoplexy                      | Proclamations of Murder           | 77dd-c510-4ce8-092b | Implemented (BK7, I464)  | BK7  |
| Fetters of Blood                      | Proclamations of Murder           | 5418-a7a1-8d56-2f4b | Implemented (BK7, I465)  | BK7  |
| Blood Boil                            | Blood Blessings of Khorne         | 7110-35e0-803b-2487 | Implemented (BK7)        | BK7  |
| Uncontrollable Rage                   | Blood Blessings of Khorne         | ce16-4ab0-2908-305f | Implemented (BK7, I466)  | BK7  |
| Final Act of Violence                 | Blood Blessings of Khorne         | 3951-df2c-1c3a-2943 | Implemented (BK7, I467)  | BK7  |
| Summon Bleeding Icon                  | Judgements of Khorne              | bb76-cde-8439-1002  | Implemented (BK7b, I468) | BK7b |
| Summon Hexgorger Skulls               | Judgements of Khorne              | b6a5-476a-e7d5-9ceb | Implemented (BK7b, I468) | BK7b |
| Summon Wrath-axe                      | Judgements of Khorne              | fd45-a955-74b-78f   | Implemented (BK7b, I468) | BK7b |
| Hatred's Edge                         | Wrath-axe (manifestation)         | 6e6c-3b92-d121-14c8 | Implemented (BK7b, I468) | BK7b |
| Hexgorgers                            | Hexgorger Skulls (manifestation)  | fa7b-78ca-975e-58d3 | Implemented (BK7b, I470) | BK7b |
| Multiple Parts                        | Hexgorger Skulls (manifestation)  | 2885-e482-ada4-9ce2 | Implemented (BK7b, I210) | BK7b |
| Sigil of Doom                         | Bleeding Icon (manifestation)     | ad16-c968-9563-c280 | Implemented (BK7b, I469) | BK7b |

## Disciples of Tzeentch: the full range

Audit of 2026-12-16 (task DT2), from `data/factions/disciples-of-tzeentch.json` at the fork commit `7dc28bc` after the Scourge of Ghyran prune: every battle trait (with the three fate abilities), the Argent Shard, every formation and enhancement (Heroic Traits, Artefacts of Power and Visions of Fate), every warscroll ability, the faction's two spell lores and its own manifestation lore, Manifestations of Tzeentch, with the abilities of its three manifestations (the owner asked for all their rules). The faction has no prayer lore. DT6 is the warscrolls of the owner's list (`docs/factions/disciples-of-tzeentch.md`, The list: Lord of Change, Blue Horrors and Brimstone Horrors, Chaos Spawn of Tzeentch, Fatemaster, Tzaangors, Curseling, Kairic Acolytes, Fateskimmer, Burning Chariot of Tzeentch, Screamers of Tzeentch (Scourge of Aqshy)); the rest of the range is batched by kind. Beast (`8e01-c681-8a44-8f44`, on both Screamers warscrolls and the Chaos Spawn) is written for Ogor Mawtribes and keyed by id; DT6 lays it on the Disciples of Tzeentch units whose warscrolls have it. The universal manifestation lores the faction can take are shared and already implemented (Summoned manifestations, below). An ability that two warscrolls share has a row on each.

Counts: **105 implemented, 0 partly, 0 missing** (105 rows; the readings of DT6f and DT6g are I1050 to I1062). These rows are not in the Counts line at the top. Batches: DT4 battle traits and the Argent Shard (9), DT5 formations and enhancements (16), DT6 the list's warscrolls (18, and DT6f Split Again and Immolation, 2), DT6b Arcanite heroes (12), DT6c Arcanite units (8), DT6d Daemon heroes (17, and DT6g Master of Destiny and Arch-Deceiver, 2), DT6e Daemon units (8, and DT6f Lunatic Demise, 1), DT7 the Lore of Fate, the Lore of Change and Manifestations of Tzeentch with its manifestations (12). Batches over about 8 rows are split into lettered PRs as they are built.

| Ability                          | Unit or group                                      | BSData id           | Status                   | Task |
| -------------------------------- | -------------------------------------------------- | ------------------- | ------------------------ | ---- |
| Eldritch Illusions               | Battle traits                                      | 9aab-2117-d699-8eef | Implemented (DT4, I501)  | DT4  |
| All Part of the Plan             | Battle traits                                      | 90a7-fb66-4aaa-baee | Implemented (DT4, I502)  | DT4  |
| Smoke and Mirrors                | Battle traits                                      | cebd-703c-bccb-a5c3 | Implemented (DT4, I503)  | DT4  |
| Silver Simulacrum                | Battle traits                                      | f55e-9317-a160-9f0f | Implemented (DT4, I505)  | DT4  |
| Destined to Serve                | Battle traits (fate)                               | 3715-aebd-4cbf-119c | Implemented (DT4, I504)  | DT4  |
| Destined Arcana                  | Battle traits (fate)                               | 6083-1b1f-582a-16ee | Implemented (DT4, I504)  | DT4  |
| Destined for Battle              | Battle traits (fate)                               | 2f2b-6eac-02fb-0053 | Implemented (DT4, I504)  | DT4  |
| Magical Focus                    | Argent Shard (faction terrain)                     | 70b3-9ca8-4148-e08e | Implemented (DT4, I506)  | DT4  |
| Sorcerous Duplication            | Argent Shard (faction terrain)                     | f149-7071-dc56-90f9 | Implemented (DT4, I505)  | DT4  |
| Cometh the Hour                  | Fated Blades (formation)                           | c578-9f94-a67e-9f69 | Implemented (DT5, I507)  | DT5  |
| Inevitable Ending                | Malevolent Schemers (formation)                    | 5d4e-46d1-468b-9a7e | Implemented (DT5, I508)  | DT5  |
| Twist of Fate                    | Denizens of the Silver Tower (formation)           | 58c0-e1ca-5ae-5ff6  | Implemented (DT5, I509)  | DT5  |
| Hideous Unpredictability         | Mutants and Mad Things (formation)                 | 51d9-272f-f541-22d1 | Implemented (DT5, I510)  | DT5  |
| Silver Summoner                  | Heroic Traits                                      | 7ba6-cf74-8a9-c34d  | Implemented (DT5, I511)  | DT5  |
| Grand Illusionist                | Heroic Traits                                      | fe09-e45f-e8b6-2693 | Implemented (DT5, I512)  | DT5  |
| Devolving Aura                   | Heroic Traits                                      | e626-a0db-fca3-d781 | Implemented (DT5, I513)  | DT5  |
| Tome of Scorched Insight         | Artefacts of Power                                 | 5211-25a8-b5cb-0952 | Implemented (DT5, I514)  | DT5  |
| The Searing Eye                  | Artefacts of Power                                 | a146-fd5d-729e-2453 | Implemented (DT5, I515)  | DT5  |
| The Five Verses of Volarian      | Artefacts of Power                                 | d49c-367f-ade1-d9b9 | Implemented (DT5)        | DT5  |
| Kairic Tome                      | Artefacts of Power                                 | db0a-160b-6531-3502 | Implemented (DT5, I516)  | DT5  |
| Fate Slicer                      | Artefacts of Power                                 | 8dea-5426-44ad-d9ab | Implemented (DT5, I517)  | DT5  |
| Cloaked in Wyrdflame             | Artefacts of Power                                 | e686-c59b-db73-2b36 | Implemented (DT5)        | DT5  |
| Vision of Defiant Supremacy      | Visions of Fate                                    | 21ee-d30b-7e0c-6852 | Implemented (DT5, I518)  | DT5  |
| Vision of Destined Conquest      | Visions of Fate                                    | 02cf-b254-4f31-d244 | Implemented (DT5, I519)  | DT5  |
| Vision of Arcane Sacrifice       | Visions of Fate                                    | 62d7-0f55-833e-52ad | Implemented (DT5, I520)  | DT5  |
| Battle Damaged                   | Lord of Change                                     | b434-af4d-9572-8e93 | Implemented (DT6)        | DT6  |
| Summon Daemons of Tzeentch       | Lord of Change                                     | 54ed-e5a1-df72-8177 | Implemented (DT6, I521)  | DT6  |
| Temporal Manipulation            | Lord of Change                                     | 2591-cb94-c62f-6a73 | Implemented (DT6, I522)  | DT6  |
| Locus of Impossibility           | Lord of Change                                     | 767a-ee51-b8df-8906 | Implemented (DT6)        | DT6  |
| Split Again                      | Blue Horrors and Brimstone Horrors                 | 4f6d-2336-aa0a-8434 | Implemented (DT6f)       | DT6f |
| Immolation                       | Blue Horrors and Brimstone Horrors                 | c224-674c-4a9e-5cf0 | Implemented (DT6f)       | DT6f |
| A Twisted Fate                   | Chaos Spawn of Tzeentch                            | e95-6d4d-5ba6-1831  | Implemented (DT6, I523)  | DT6  |
| Waves of Mutation                | Chaos Spawn of Tzeentch                            | ffd1-2932-cb8-835e  | Implemented (DT6, I524)  | DT6  |
| Beast                            | Chaos Spawn of Tzeentch                            | 8e01-c681-8a44-8f44 | Implemented (DT6)        | DT6  |
| Bound Retinue                    | Fatemaster                                         | 51fa-9ee8-93ef-b276 | Implemented (DT6, I525)  | DT6  |
| Long in the Planning             | Fatemaster                                         | 16ec-7820-d137-e504 | Implemented (DT6, I526)  | DT6  |
| Eldritch Raiders                 | Tzaangors                                          | 21ba-e079-b3c5-ca5a | Implemented (DT6)        | DT6  |
| Armour-bane Curse                | Curseling, Eye of Tzeentch                         | 6773-1db-97-9e66    | Implemented (DT6)        | DT6  |
| With Spell and Sword             | Curseling, Eye of Tzeentch                         | e140-c6f7-53fd-280e | Implemented (DT6, I527)  | DT6  |
| Driven by Destiny                | Kairic Acolytes                                    | 4789-4b73-3cfb-5eca | Implemented (DT6, I528)  | DT6  |
| Fuel for the Flames              | Fateskimmer, Herald of Tzeentch on Burning Chariot | 3950-53af-2a88-b1a5 | Implemented (DT6, I529)  | DT6  |
| Spread the Inferno               | Fateskimmer, Herald of Tzeentch on Burning Chariot | 179f-c740-2a6a-44fb | Implemented (DT6, I530)  | DT6  |
| Fiery Death From Above           | Burning Chariot of Tzeentch                        | 905d-414-b123-f570  | Implemented (DT6, I531)  | DT6  |
| Imperilling Slashes              | Screamers of Tzeentch (Scourge of Aqshy)           | f1f1-2fc8-fbe1-71c3 | Implemented (DT6, I532)  | DT6  |
| Beast                            | Screamers of Tzeentch (Scourge of Aqshy)           | 8e01-c681-8a44-8f44 | Implemented (DT6)        | DT6  |
| Imbued with Arcane Fire          | Magister                                           | 3e6f-da68-d94c-4f51 | Implemented (DT6b, I534) | DT6b |
| Spellmaster                      | Magister                                           | 1a76-ffdf-fbdf-53e4 | Implemented (DT6b, I533) | DT6b |
| Fates Converge                   | Magister on Disc of Tzeentch                       | 4d85-25d8-a8b-e602  | Implemented (DT6b, I535) | DT6b |
| Spellmaster                      | Magister on Disc of Tzeentch                       | ecf1-d6ea-5105-440e | Implemented (DT6b, I533) | DT6b |
| Soulbound Shield                 | Fatemaster on Disc of Tzeentch                     | d869-3ff5-ffd9-4ae1 | Implemented (DT6b, I536) | DT6b |
| Lord of Fate                     | Fatemaster on Disc of Tzeentch                     | f101-9721-3aa1-3d94 | Implemented (DT6b, I535) | DT6b |
| Avian Swiftness                  | Tzaangor Shaman                                    | 2dad-e15d-3623-46d4 | Implemented (DT6b, I537) | DT6b |
| Wit of Beasts                    | Tzaangor Shaman                                    | 6d13-419c-32d2-feb2 | Implemented (DT6b, I538) | DT6b |
| Arcane Absorption                | Ogroid Thaumaturge                                 | 67ad-473b-124f-bbaf | Implemented (DT6b, I539) | DT6b |
| Thaumaturgic Hunger              | Ogroid Thaumaturge                                 | 265b-b879-3cf-7839  | Implemented (DT6b, I540) | DT6b |
| Soul-Deep Devotion               | Ogroid Thaumaturge (Scourge of Aqshy)              | cc34-50a3-2104-3991 | Implemented (DT6b, I541) | DT6b |
| Wrath of the Thaumaturge         | Ogroid Thaumaturge (Scourge of Aqshy)              | 769c-6c6c-9529-6a43 | Implemented (DT6b, I542) | DT6b |
| All Too Predictable              | Tzaangor Enlightened                               | 8da0-82ad-ff90-9756 | Implemented (DT6c, I543) | DT6c |
| Vicious Protectors               | Tzaangor Enlightened on Foot                       | 6b25-8516-5c2f-bee0 | Implemented (DT6c, I544) | DT6c |
| Guided by the Future             | Tzaangor Skyfires                                  | daa8-a3b2-fe1a-c8b  | Implemented (DT6c, I545) | DT6c |
| Destined Quarry                  | Tzaangor Skyfires                                  | bcc2-dfdb-3c7b-3c71 | Implemented (DT6c, I546) | DT6c |
| Silver Monoliths                 | Jade Obelisk                                       | 417c-a7e9-8173-8504 | Implemented (DT6c)       | DT6c |
| Idolarc                          | Jade Obelisk                                       | 4012-a5a1-b555-1e4f | Implemented (DT6c, I547) | DT6c |
| Chosen by the Stone              | Jade Obelisk                                       | a680-da5e-b884-307d | Implemented (DT6c, I547) | DT6c |
| Brimstone Horror                 | Eyes of the Nine                                   | d5f8-8f27-c239-f421 | Implemented (DT6c, I548) | DT6c |
| Battle Damaged                   | Kairos Fateweaver                                  | bb64-e4a2-79c-243c  | Implemented (DT6d)       | DT6d |
| Master of Destiny                | Kairos Fateweaver                                  | 632c-3ca6-184a-3150 | Implemented (DT6g)       | DT6g |
| Mastery of Magic                 | Kairos Fateweaver                                  | 3190-ba6f-d691-6ee7 | Implemented (DT6d, I549) | DT6d |
| Fateful Reverse                  | Kairos Fateweaver                                  | 4ea0-d922-2fce-abab | Implemented (DT6d, I550) | DT6d |
| Beacon of Sorcery                | Kairos Fateweaver                                  | fd9f-effb-821e-ae2c | Implemented (DT6d, I551) | DT6d |
| Leaden Limbs                     | Gaunt Summoner                                     | 80a-b87-549e-bb08   | Implemented (DT6d, I552) | DT6d |
| Masters of the Silver Towers     | Gaunt Summoner                                     | 52ed-0540-9465-91c0 | Implemented (DT6d)       | DT6d |
| All Belongs to Tzeentch          | Gaunt Summoner                                     | 156c-f17a-1a1d-eaea | Implemented (DT6d, I553) | DT6d |
| Masters of the Silver Towers     | Gaunt Summoner on Disc of Tzeentch                 | 65d7-7943-73eb-eff1 | Implemented (DT6d)       | DT6d |
| Arcane Imprisonment              | Gaunt Summoner on Disc of Tzeentch                 | bfd6-8c94-ffde-524c | Implemented (DT6d, I554) | DT6d |
| All Belongs to Tzeentch          | Gaunt Summoner on Disc of Tzeentch                 | 94eb-13e1-e74-a9b6  | Implemented (DT6d, I553) | DT6d |
| Locus of Command                 | Changecaster, Herald of Tzeentch                   | 11e7-b989-4a01-aa77 | Implemented (DT6d)       | DT6d |
| Weapon Curse                     | Changecaster, Herald of Tzeentch                   | 47c4-4f07-320b-2374 | Implemented (DT6d)       | DT6d |
| Arcane Tome                      | Fluxmaster, Herald of Tzeentch on Disc             | a74a-3a6a-39a9-e0f1 | Implemented (DT6d, I555) | DT6d |
| Arch-Deceiver                    | The Changeling                                     | 1c6b-97d0-ebea-f49c | Implemented (DT6g)       | DT6g |
| Puckish Misdirection             | The Changeling                                     | 2d39-8af0-b6f3-567e | Implemented (DT6d, I562) | DT6d |
| Whispers of Treachery            | The Changeling                                     | 1b63-b0b4-f62b-d5be | Implemented (DT6d)       | DT6d |
| Treacherous Bond                 | The Blue Scribes                                   | 447e-48cc-0bee-0e9c | Implemented (DT6d, I556) | DT6d |
| Scrolls of Sorcery               | The Blue Scribes                                   | 00b1-47b7-8351-0407 | Implemented (DT6d)       | DT6d |
| Lunatic Demise                   | Pink Horrors                                       | 3d6c-2e8b-dd95-ce35 | Implemented (DT6f)       | DT6f |
| Capricious Wyrdflame             | Flamers of Tzeentch                                | 42b3-f56-7cfc-732c  | Implemented (DT6e, I557) | DT6e |
| Lingering Burns                  | Flamers of Tzeentch                                | 8238-83a5-ff30-fc34 | Implemented (DT6e, I558) | DT6e |
| Unnatural Heat                   | Exalted Flamer of Tzeentch                         | d88d-41d0-d5a6-7a7a | Implemented (DT6e, I557) | DT6e |
| Heart of the Inferno             | Exalted Flamer of Tzeentch                         | 5a44-65da-9087-8d85 | Implemented (DT6e)       | DT6e |
| Drawn to Magic                   | Screamers of Tzeentch                              | c684-62c5-67a7-5254 | Implemented (DT6e, I559) | DT6e |
| Beast                            | Screamers of Tzeentch                              | 8e01-c681-8a44-8f44 | Implemented (DT6e)       | DT6e |
| Power Leech                      | Ephilim's Pandaemonium                             | e145-3ad5-f780-3624 | Implemented (DT6e, I560) | DT6e |
| Keeper of the Pandaemonium       | Ephilim's Pandaemonium                             | eacf-6ed8-4f05-6617 | Implemented (DT6e, I561) | DT6e |
| Shield of Fate                   | Lore of Fate                                       | 4312-c1f4-bd9-b99f  | Implemented (DT7, I563)  | DT7  |
| Wyrdflame Haze                   | Lore of Fate                                       | bb2c-e4ec-f732-bfe8 | Implemented (DT7, I567)  | DT7  |
| Infernal Gateway                 | Lore of Fate                                       | 8b94-2e2f-f247-3305 | Implemented (DT7, I565)  | DT7  |
| Bolt of Tzeentch                 | Lore of Change                                     | ccce-99b1-df36-6f2  | Implemented (DT7, I564)  | DT7  |
| Fold Reality                     | Lore of Change                                     | c824-1201-79f4-614c | Implemented (DT7, I566)  | DT7  |
| Transformed to Spawn             | Lore of Change                                     | 405e-94ad-65b3-c0c9 | Implemented (DT7, I568)  | DT7  |
| Summon Burning Sigil of Tzeentch | Manifestations of Tzeentch                         | a9ac-1823-79c8-6a43 | Implemented (DT7, I563)  | DT7  |
| Summon Daemonic Simulacrum       | Manifestations of Tzeentch                         | 9b00-03ef-247b-32c8 | Implemented (DT7, I563)  | DT7  |
| Summon Tome of Eyes              | Manifestations of Tzeentch                         | fcf4-d662-34f1-e76e | Implemented (DT7, I563)  | DT7  |
| Radiant Transmogrification       | Burning Sigil of Tzeentch (manifestation)          | 1410-170-6d8d-9dfe  | Implemented (DT7, I569)  | DT7  |
| Jaws of Fate                     | Daemonic Simulacrum (manifestation)                | 4e71-d4c4-4db6-dd47 | Implemented (DT7)        | DT7  |
| Compendium of Darkness           | Tome of Eyes (manifestation)                       | 199-21e8-f95c-535f  | Implemented (DT7, I570)  | DT7  |

## Khazalite Holds: the full range

Audit of 2026-12-22 (task KH2), from `data/factions/khazalite-holds.json` at the fork commit `7dc28bc`: every battle trait (with the five Ancestral Vows), the Magmic Battleforge, every formation and enhancement (Heroic Traits, Artefacts of Power and Marks of Vulcatrix), every warscroll ability, the faction's two spell lores, two prayer lores and its own manifestation lore, Magmic Invocations, with the abilities of its three manifestations (the owner asked for the faction "fully implemented"). The four Armies of Renown are out of scope (`docs/factions/khazalite-holds.md`). An ability that two warscrolls share has a row on each. The universal manifestation lores are shared and already implemented (Summoned manifestations, below).

Counts: **129 implemented, 0 partly, 0 missing** (129 rows). These rows are not in the Counts line at the top. Batches: KH4 battle traits and the Magmic Battleforge (11), KH5 formations and enhancements (13), KH6a Kromdron infantry and artillery (13), KH6b Kromdron heroes and the Gholems (21), KH6c Grimmdron infantry, the Grimhold Exile and Gotrek (17), KH6d Grimmdron heroes on foot (20), KH6e the Magmadroths (16), KH7 lores and manifestations (18). Batches over about 8 rows may be split into lettered PRs as they are built.

| Ability                                            | Unit or group                                  | BSData id           | Status                         | Task |
| -------------------------------------------------- | ---------------------------------------------- | ------------------- | ------------------------------ | ---- |
| Thorgrim's Beard! There Are Grudges to Be Settled! | Battle traits                                  | 4c4e-8d84-3e9a-b039 | Implemented (KH4, I703)        | KH4  |
| Reclaim the Karaks                                 | Battle traits                                  | eca0-ee4f-0567-6047 | Implemented (KH4, I703)        | KH4  |
| Let It Be Known!                                   | Battle traits                                  | 2e31-ed33-32fe-6155 | Implemented (KH4)              | KH4  |
| Gazul, Remember the Fallen!                        | Battle traits                                  | 7cb1-188a-3fcf-6773 | Implemented (KH4, I9)          | KH4  |
| We Honour Valaya!                                  | Battle traits                                  | 817a-ee17-bcf0-5b1f | Implemented (KH4, I705)        | KH4  |
| Inghilde, Our Light in the Darkness                | Battle traits                                  | b00a-6300-1e23-37b6 | Implemented (KH4, I706)        | KH4  |
| By Grungni, Stand Firm!                            | Battle traits                                  | 436b-d392-63ba-fc0a | Implemented (KH4, I704)        | KH4  |
| Grimnir's Wrath Will Burn Bright!                  | Battle traits                                  | 0142-f4f3-fe72-1c97 | Implemented (KH4, I704)        | KH4  |
| Enlighten Us with Your Wisdom, Grombrindal!        | Battle traits                                  | b976-01d8-5b6e-a613 | Implemented (KH4, I704)        | KH4  |
| Spending the Forge                                 | Magmic Battleforge (faction terrain)           | 1942-0170-ec96-0dfa | Implemented (KH4)              | KH4  |
| Molten Blessing                                    | Magmic Battleforge (faction terrain)           | 0358-d77b-3beb-2f85 | Implemented (KH4, I707)        | KH4  |
| Bellicose Belligerents                             | War Callers (formation)                        | a497-c98b-8b55-25ec | Implemented (KH5)              | KH5  |
| Lock Shields!                                      | Hearthsworn Defenders (formation)              | 45b1-a9bd-3c27-6dfb | Implemented (KH5, I708)        | KH5  |
| Stalwart Resolve                                   | Unyielding Anvil (formation)                   | 3617-7d31-0b4d-1cd2 | Implemented (KH5)              | KH5  |
| Well-travelled Roamers                             | Wayfarer Nomads (formation)                    | 9b46-b6ab-5dc9-379a | Implemented (KH5, I709)        | KH5  |
| Long of Beard or Braid                             | Heroic Traits                                  | b449-d615-518a-afb7 | Implemented (KH5, I708)        | KH5  |
| Innate Resonance                                   | Heroic Traits                                  | 98bd-6af7-c6e7-6157 | Implemented (KH5, I710)        | KH5  |
| Sworn to Vengeance                                 | Heroic Traits                                  | baad-d0fc-fc6a-e941 | Implemented (KH5, I711)        | KH5  |
| Hearthflares                                       | Artefacts of Power                             | b0bd-6160-aabc-d2c2 | Implemented (KH5)              | KH5  |
| Flamescale Rune Cloak                              | Artefacts of Power                             | e8ad-3ee8-2a8c-0ec8 | Implemented (KH5)              | KH5  |
| Deep-earth Runic Weapon                            | Artefacts of Power                             | b336-d97a-5a82-2331 | Implemented (KH5, I712)        | KH5  |
| Aureate Hide                                       | Marks of Vulcatrix                             | e9ae-32e3-46e3-fd7e | Implemented (KH5)              | KH5  |
| Intense Fyrestream                                 | Marks of Vulcatrix                             | 834a-01c7-424b-410d | Implemented (KH5, I713)        | KH5  |
| Thickened Scales                                   | Marks of Vulcatrix                             | a44d-d063-1c51-9e6c | Implemented (KH5)              | KH5  |
| Tough as Stone                                     | Clanshields                                    | 457e-868f-8215-30f1 | Implemented (KH6a)             | KH6a |
| Remember Their Names                               | Clanshields                                    | 384d-37d2-5abc-3959 | Implemented (KH6a)             | KH6a |
| Warriors of the Hearth                             | Valayan Guardians with Runic Halberds          | bcd3-995f-748b-539d | Implemented (KH6a, I714)       | KH6a |
| Shield Maidens                                     | Valayan Guardians with Rune Axes and Shields   | 3f38-2449-8bcc-9daf | Implemented (KH6a)             | KH6a |
| Protection of Valaya                               | Valayan Guardians with Rune Axes and Shields   | 0c6d-db7e-db7b-296a | Implemented (KH6a)             | KH6a |
| Thrundok Hail                                      | Clangunners with Thrundok Rifles               | f01f-989b-4d87-de67 | Implemented (KH6a)             | KH6a |
| Settled with a Bullet                              | Clangunners with Thrundok Rifles               | 9c4c-5d16-a033-a830 | Implemented (KH6a)             | KH6a |
| Blasted and Dazed                                  | Clangunners with Thrundrin Shotcannons         | 9ab6-cc38-9e46-96bf | Implemented (KH6a)             | KH6a |
| Grim Retaliation                                   | Clangunners with Thrundrin Shotcannons         | 2bb3-a98a-9ba2-cf61 | Implemented (KH6a)             | KH6a |
| Artillerist's Revenge                              | Stonebreaker Mortar                            | 88fa-d0dc-be16-97f4 | Implemented (KH6a)             | KH6a |
| Stonebreaker Apprentice Runestriker                | Stonebreaker Mortar                            | 5566-a867-41a4-8baf | Implemented (KH6a)             | KH6a |
| Artillerist's Revenge                              | Oathkeeper Cannon                              | 1a35-662d-cd6d-ccff | Implemented (KH6a)             | KH6a |
| Oathkeeper Apprentice Runestriker                  | Oathkeeper Cannon                              | 2e59-2ef3-4818-bc06 | Implemented (KH6a)             | KH6a |
| Steadfast Retribution                              | Thrynn                                         | 79e1-a049-280e-a34e | Implemented (KH6b)             | KH6b |
| Fight Shoulder to Shoulder                         | Thrynn                                         | 49c0-f310-4b87-fe31 | Implemented (KH6b, I715)       | KH6b |
| Grudgement of the Forge                            | Runewright                                     | 97e1-b905-4bd8-7852 | Implemented (KH6b)             | KH6b |
| Rhythmic Hammering                                 | Runewright                                     | 521b-7c6e-e8bb-e666 | Implemented (KH6b, I717)       | KH6b |
| Book of Fallen Holds                               | Hjulda Drakkblud                               | 8670-ada2-59da-a8f6 | Implemented (KH6b)             | KH6b |
| Talisman of the Lost Karak                         | Hjulda Drakkblud                               | ba60-9726-bbaa-be97 | Implemented (KH6b)             | KH6b |
| Last of Her Clan                                   | Hjulda Drakkblud                               | beba-290b-51b8-197d | Implemented (KH6b)             | KH6b |
| Battle Damaged                                     | Thrynn on War Throne                           | 51c5-7b2c-4b7b-e84c | Implemented (KH6b)             | KH6b |
| Defend the Throne!                                 | Thrynn on War Throne                           | 7821-32c9-2f83-45fb | Implemented (KH6b)             | KH6b |
| Karak War Council                                  | Thrynn on War Throne                           | 303f-3bcb-43a4-8913 | Implemented (KH6b)             | KH6b |
| Forge a Path                                       | Thrynn on War Throne                           | 2995-2839-d984-3db1 | Implemented (KH6b, I716)       | KH6b |
| Tectonic Impact                                    | Thrynn on War Throne                           | 6b88-9234-796e-c088 | Implemented (KH6b)             | KH6b |
| Battle Damaged                                     | High Kyng Valankrom                            | 7a09-7da1-3ddf-2577 | Implemented (KH6b)             | KH6b |
| Defend the High Throne!                            | High Kyng Valankrom                            | 4f9a-5a71-db8a-07c2 | Implemented (KH6b)             | KH6b |
| High Kyng's War Council                            | High Kyng Valankrom                            | f9e6-6ec4-f558-f944 | Implemented (KH6b)             | KH6b |
| Stirring the High Kyng's Ire                       | High Kyng Valankrom                            | cc0c-d7b6-0035-1c10 | Implemented (KH6b, I718)       | KH6b |
| Tide of Stone                                      | High Kyng Valankrom                            | 8be3-1e86-f39c-f737 | Implemented (KH6b, I719)       | KH6b |
| Runes of Gazul                                     | Gholems of Gazul                               | 772f-2164-abae-36db | Implemented (KH6b)             | KH6b |
| Armour-crushing Swings                             | Gholems of Gazul                               | 568e-10bc-8519-05ce | Implemented (KH6b)             | KH6b |
| Icons of Valaya                                    | Gholems of Valaya                              | 3e50-7d40-08d0-ad42 | Implemented (KH6b)             | KH6b |
| Shield Strike                                      | Gholems of Valaya                              | e96d-7bc9-bd95-8872 | Implemented (KH6b)             | KH6b |
| Berserk Fury                                       | Vulkite Berzerkers with Bladed Slingshields    | dd46-fa2b-4e2a-425f | Implemented (KH6c, I725)       | KH6c |
| Whirlwind of Destruction                           | Vulkite Berzerkers with Fyresteel Weapons      | 49a4-b378-9c61-e300 | Implemented (KH6c)             | KH6c |
| Duty unto Death                                    | Hearthguard Berzerkers                         | c981-8fcb-77ce-0175 | Implemented (KH6c)             | KH6c |
| Fury of Grimnir                                    | Hearthguard Berzerkers                         | b0d8-35e5-f3c0-0eb2 | Implemented (KH6c, I726)       | KH6c |
| Focused Ire                                        | Auric Hearthguard                              | bf8f-2a48-d2da-1503 | Implemented (KH6c)             | KH6c |
| Molten Rockbolts                                   | Auric Hearthguard                              | 9fac-26e2-72a9-3f4f | Implemented (KH6c)             | KH6c |
| Blunt Their Horns and Fangs!                       | Vulkyn Flameseekers                            | c016-87b7-3d05-74b2 | Implemented (KH6c, I727)       | KH6c |
| Drothmasters                                       | Vulkyn Flameseekers                            | 4179-503c-2141-c5e9 | Implemented (KH6c)             | KH6c |
| Fiery Disposition                                  | Vulkyn Flameseekers (Scourge of Aqshy)         | 570a-bade-ba41-75b0 | Implemented (KH6c)             | KH6c |
| Wrathful Wanderer                                  | Grimhold Exile                                 | ee4a-bbf7-9d7b-1b9b | Implemented (KH6c, I712)       | KH6c |
| Alone but Never Outnumbered                        | Grimhold Exile                                 | edfb-ab7b-4dbc-0df4 | Implemented (KH6c)             | KH6c |
| Relentless Wrath                                   | Grimhold Exile                                 | a529-fec1-3b51-c121 | Implemented (KH6c, I726)       | KH6c |
| Indifferent and Pragmatic                          | Gotrek Gurnisson                               | 86e3-0ff1-3da8-7602 | Implemented (KH6c)             | KH6c |
| Too Stubborn to Die                                | Gotrek Gurnisson                               | 9495-7a6c-bd13-3c1d | Implemented (KH7, I724)        | KH6c |
| A Glorious Doom                                    | Gotrek Gurnisson                               | ec75-89b8-4e9b-beed | Implemented (KH7, I724)        | KH6c |
| Berserk Fury                                       | The Chosen Axes (Legends)                      | 293d-b182-cd03-b142 | Implemented (KH6c, I725)       | KH6c |
| Fjul's Retinue                                     | The Chosen Axes (Legends)                      | 92cf-c84d-383f-a7bb | Implemented (KH6c)             | KH6c |
| Righteous Wrath                                    | Auric Runesmiter                               | ec48-f123-ba58-612a | Implemented (KH7)              | KH6d |
| Magmic Passage                                     | Auric Runesmiter                               | 7c29-1e80-83a3-e3de | Implemented (KH7)              | KH6d |
| Fire-fuelled Anger                                 | Auric Flamekeeper                              | 0277-ee19-a0d2-d50c | Implemented (KH6d, I729)       | KH6d |
| Relight the Fire                                   | Auric Flamekeeper                              | 62a4-251c-e11e-bbcb | Implemented (KH6d, I728)       | KH6d |
| Masterflame Rune                                   | Auric Flamekeeper                              | 248c-6c85-a8b3-f3f0 | Implemented (KH6d, I729)       | KH6d |
| Fearless Charge                                    | Auric Runeson                                  | bdff-c0b5-9b20-d84f | Implemented (KH6d, I708)       | KH6d |
| Dauntless Assault                                  | Auric Runeson                                  | e94f-9e58-3cf5-bc5e | Implemented (KH6d, I715)       | KH6d |
| Royal Retinue                                      | Auric Runefather                               | bd10-4cd6-0321-9e06 | Implemented (KH6d, I712)       | KH6d |
| Commanding Presence                                | Auric Runefather                               | 3db7-8f95-1912-ac91 | Implemented (KH6d)             | KH6d |
| High Priest of the Zharrgrim                       | Auric Runemaster                               | c6dd-9538-6a32-6caf | Implemented (KH6d)             | KH6d |
| Master of the Runes                                | Auric Runemaster                               | 76ea-5105-5f92-b035 | Implemented (KH6d)             | KH6d |
| Icon of Grimnir                                    | Battlesmith                                    | 584c-239c-7827-9917 | Implemented (KH6d)             | KH6d |
| Bard of the Lodge                                  | Battlesmith                                    | 6ede-4330-7744-88e4 | Implemented (KH6d)             | KH6d |
| Runic Power                                        | Doomseeker                                     | bcaf-b5e9-a0ed-7029 | Implemented (KH6d)             | KH6d |
| Oathbound                                          | Doomseeker                                     | 9ee5-34c9-0bd9-056a | Implemented (KH6d, I712, I728) | KH6d |
| Grimwrath Oaths                                    | Grimwrath Berzerker                            | 1f53-016c-e39e-d3ed | Implemented (KH6d, I728)       | KH6d |
| Battle-fury                                        | Grimwrath Berzerker                            | 3dda-c01e-4b62-5887 | Implemented (KH6d)             | KH6d |
| Vulcatrix's Fury                                   | Ormyr and Ashtongue                            | 5009-7584-9a6e-acc3 | Implemented (KH6d)             | KH6d |
| Drothmaster at Heart                               | Ormyr and Ashtongue                            | 07ea-1de9-417a-3f48 | Implemented (KH6d)             | KH6d |
| Smoke and Ash                                      | Ormyr and Ashtongue                            | 5999-0c49-ca4c-f481 | Implemented (KH6d, I727)       | KH6d |
| Battle Damaged                                     | Auric Runefather on Magmadroth                 | a639-ae9a-e13c-8aa8 | Implemented (KH6e)             | KH6e |
| Warrior-kings                                      | Auric Runefather on Magmadroth                 | cf4c-fa5b-4de6-d7b8 | Implemented (KH6e)             | KH6e |
| Raging Inferno                                     | Auric Runefather on Magmadroth                 | 1f23-5a5f-4eb0-4dd6 | Implemented (KH6e)             | KH6e |
| Volcanic Blood                                     | Auric Runefather on Magmadroth                 | ba56-25f9-f400-8bd2 | Implemented (KH6e)             | KH6e |
| Battle Damaged                                     | Auric Runesmiter on Magmadroth                 | 6894-a125-ad09-3624 | Implemented (KH6e)             | KH6e |
| Volcanic Blood                                     | Auric Runesmiter on Magmadroth                 | 35be-f798-d2ec-5021 | Implemented (KH6e)             | KH6e |
| Runic Empowerment                                  | Auric Runesmiter on Magmadroth                 | e89b-36e7-1f65-8ff1 | Implemented (KH6e)             | KH6e |
| Lashing Tail                                       | Auric Runesmiter on Magmadroth                 | 76df-fcd7-4867-63c8 | Implemented (KH6e)             | KH6e |
| Battle Damaged                                     | Auric Runeson on Magmadroth                    | 15b2-1dd7-ab77-9885 | Implemented (KH6e)             | KH6e |
| Volcanic Blood                                     | Auric Runeson on Magmadroth                    | d310-571d-ec8e-0554 | Implemented (KH6e)             | KH6e |
| Packdroth                                          | Auric Runeson on Magmadroth                    | 0d0b-192c-89fe-15d9 | Implemented (KH6e, I716)       | KH6e |
| Calamitous Crash                                   | Auric Runeson on Magmadroth                    | c348-537a-2eae-f904 | Implemented (KH6e)             | KH6e |
| Volcanic Blood                                     | Auric Runeson on Magmadroth (Scourge of Aqshy) | 29fd-d9d1-fbb5-4777 | Implemented (KH6e)             | KH6e |
| Battle Damaged                                     | Auric Runeson on Magmadroth (Scourge of Aqshy) | f9ef-6906-3fe8-27d8 | Implemented (KH6e)             | KH6e |
| Fire, Blood and Vengeance                          | Auric Runeson on Magmadroth (Scourge of Aqshy) | 00ad-f195-2c54-6f8a | Implemented (KH6e, I712)       | KH6e |
| Seeing Red                                         | Auric Runeson on Magmadroth (Scourge of Aqshy) | 84f8-3464-54eb-80ef | Implemented (KH6e)             | KH6e |
| Rune of Dismay                                     | Reverberations of the Runes                    | 24b1-ff27-f0f4-14cd | Implemented (KH7)              | KH7  |
| Rune of Courage                                    | Reverberations of the Runes                    | f4bf-03c0-aa4f-64ca | Implemented (KH7)              | KH7  |
| Rune of the Furnace                                | Reverberations of the Runes                    | 2292-2f84-362a-679f | Implemented (KH7)              | KH7  |
| Rune of Might                                      | Resonance of the Runes                         | ee0a-63f2-e4e5-2da9 | Implemented (KH7)              | KH7  |
| Rune of Sanctuary                                  | Resonance of the Runes                         | a445-bf6d-6d8a-9666 | Implemented (KH7)              | KH7  |
| Rune of Warding                                    | Resonance of the Runes                         | 200d-563d-8d04-f390 | Implemented (KH7)              | KH7  |
| Recitation to Valaya                               | Ancestor God Recitations                       | 5420-f97f-7e56-71e1 | Implemented (KH7)              | KH7  |
| Recitation to Gazul                                | Ancestor God Recitations                       | 6dfb-c535-0213-7da7 | Implemented (KH7)              | KH7  |
| Recitation to Grimnir                              | Ancestor God Recitations                       | 0841-2f14-ea7c-0310 | Implemented (KH7, I721)        | KH7  |
| Fury of Vulcatrix                                  | Vulkyn Gifts                                   | c658-f8c4-2b8b-80cf | Implemented (KH7)              | KH7  |
| Ichor of the Ur-Salamander                         | Vulkyn Gifts                                   | 55c3-be96-fd2d-d801 | Implemented (KH7)              | KH7  |
| Blazing Impetus                                    | Vulkyn Gifts                                   | 53d6-9419-fff1-4e76 | Implemented (KH7, I722)        | KH7  |
| Summon Molten Infernoth                            | Magmic Invocations                             | 72b6-bec1-46fa-a02d | Implemented (KH7, I468)        | KH7  |
| Summon Runic Fyrewall                              | Magmic Invocations                             | aa6f-7670-c51c-2cf  | Implemented (KH7, I468)        | KH7  |
| Summon Zharrgron Flame-spitter                     | Magmic Invocations                             | 77-e88f-355b-645f   | Implemented (KH7, I468)        | KH7  |
| Flamescarred                                       | Molten Infernoth (manifestation)               | 6786-1165-b1e6-b28f | Implemented (KH7, I723)        | KH7  |
| Roaring Rune-fire                                  | Runic Fyrewall (manifestation)                 | ceca-c01c-a505-e490 | Implemented (KH7, I723)        | KH7  |
| Magma Blast                                        | Zharrgron Flame-spitter (manifestation)        | 97c7-796b-448b-db56 | Implemented (KH7)              | KH7  |

## Nighthaunt: the full range

Audit of 2026-12-22 (NH2) at the pinned data. Counts: **86 implemented, 0 partly, 0 missing** (86 rows; not in the Counts line at the top). Readings from I900 are in `docs/factions/nighthaunt.md`. The universal manifestation lores are shared and already implemented.

### Battle traits and the Nexus of Grief

| Ability                 | Source         | BSData id           | Status                  | Evidence and gaps                          | Task |
| ----------------------- | -------------- | ------------------- | ----------------------- | ------------------------------------------ | ---- |
| Ethereal                |                | ca03-ec11-f370-b66d | Implemented (NH4, I903) | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Ethereal Translocation  |                | c6d2-2b92-5367-7b43 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Mounting Dread          |                | fc5b-13e9-6116-364b | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Sepulchral Apparitions  |                | 67e0-33db-1c0a-6797 | Implemented (NH4, I904) | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Awful Refashioning      | Nexus of Grief | 4b77-1a79-0b84-2646 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Screams of the Penitent | Nexus of Grief | 391a-f304-cc8f-56b0 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Hungry Crypts           | Nexus of Grief | 53a0-0c1a-5694-33a3 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |

### Battle formations

| Ability             | Formation           | BSData id           | Status            | Evidence and gaps                          | Task |
| ------------------- | ------------------- | ------------------- | ----------------- | ------------------------------------------ | ---- |
| Vanish and Reappear | Quicksilver Gheists | cdeb-961b-c43f-5603 | Implemented (NH4) | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| There Is No Escape  | Death Stalkers      | 4d0f-d04f-9fa4-4e8d | Implemented (NH4) | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Lethal Rancour      | Royal Procession    | 974a-2312-95e2-bfb2 | Implemented (NH4) | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Petrify             | Shrieker Host       | cd6d-ac39-652b-f9ee | Implemented (NH4) | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |

### Enhancements

| Ability                        | Table                   | BSData id           | Status                  | Evidence and gaps                          | Task |
| ------------------------------ | ----------------------- | ------------------- | ----------------------- | ------------------------------------------ | ---- |
| Deathly Possessor              | Heroic Traits           | 3803-8726-ccc5-b2a2 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Ruler of the Spectral Hosts    | Heroic Traits           | f5f1-dc77-3a1c-e173 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Shadowy Aura                   | Heroic Traits           | 1145-27b4-48a1-261b | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Tome of the Restless Crypts    | Artefacts of Power      | e16d-c57a-5652-128d | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Ethereal Fetters               | Artefacts of Power      | a1bc-5368-5f2d-b25f | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Urn of Despondency             | Artefacts of Power      | 04f0-d275-ecd9-b826 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Lightshard of the Harvest Moon | Artefacts of Power      | 186d-860-b630-de91  | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Mirror of Echoing Failures     | Artefacts of Power      | 2522-ecf2-4b2c-8fce | Implemented (NH4, I905) | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Brazier of Nagashizzar         | Artefacts of Power      | 33ec-3999-fe8b-9dce | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Vociferous Defamers            | Crimes of the Condemned | bff3-8aa6-bc06-97b8 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Backstabbing Betrayers         | Crimes of the Condemned | 2ec6-e947-a62c-2440 | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |
| Cowards and Deserters          | Crimes of the Condemned | eb55-58eb-4178-023f | Implemented (NH4)       | `src/rules/factions/nighthauntNh4.test.ts` | NH4  |

### Heroes

| Ability                            | Unit                                | BSData id           | Status                  | Evidence and gaps                          | Task |
| ---------------------------------- | ----------------------------------- | ------------------- | ----------------------- | ------------------------------------------ | ---- |
| Drifting on Spectral Tides         | Awlrach the Drowner                 | d455-67e0-aa4e-ad3a | Implemented (NH5, I906) | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Passage Through the Underworlds    | Awlrach the Drowner                 | 859a-f549-5b04-032d | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Eager Death-Dealers                | Cairn Wraith                        | aacb-5601-8d3f-91df | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Nightmare Lantern                  | Guardian of Souls                   | 9325-4f4a-2b34-573c | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Stolen Hours                       | Knight of Shrouds                   | 95a7-816e-af01-723  | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Infantry Overseer                  | Knight of Shrouds                   | 8ed9-aa42-dcb2-eeda | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Stolen Hours                       | Knight of Shrouds on Ethereal Steed | 9130-aa67-559c-e554 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Cavalry Overseer                   | Knight of Shrouds on Ethereal Steed | ce21-dbec-ab35-2b2f | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Empowered Through Excruciation     | Krulghast Cruciator                 | 3320-cf43-9061-7602 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Hail Kurdoss! King of Nothing!     | Kurdoss Valentian, the Craven King  | 7b27-efd7-5737-650a | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| If I Cannot Rule, None Shall Rule! | Kurdoss Valentian, the Craven King  | 20f8-9166-47fb-43d9 | Implemented (NH5, I907) | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| No Rest for the Wicked             | Lady Olynder, Mortarch of Grief     | f367-31f5-d9dc-6d28 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Mortarch of Grief                  | Lady Olynder, Mortarch of Grief     | 608b-2465-cbf2-96b5 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Grief-stricken                     | Lady Olynder, Mortarch of Grief     | ffa7-4783-5327-9adb | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Ghastly Descent                    | Lord Executioner                    | 992a-6d5c-2c0a-6089 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Staring Death in the Face          | Lord Executioner                    | d6e0-77e0-67c5-a989 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Spectral Alchemy                   | Lord Vitriolic                      | cce3-8b7f-aef3-62de | Implemented (NH5, I911) | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Battle Damaged                     | Nagash, Supreme Lord of the Undead  | 77fd-ea7b-a33a-8355 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| The Staff of Power                 | Nagash, Supreme Lord of the Undead  | a057-d767-3e60-ad7e | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Hand of Dust                       | Nagash, Supreme Lord of the Undead  | e02a-729c-d7f3-7445 | Implemented (NH5, I908) | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Supreme Lord of the Undead         | Nagash, Supreme Lord of the Undead  | c991-3cd3-fb95-b2ad | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Invocation of Nagash               | Nagash, Supreme Lord of the Undead  | 5a30-3bcf-8c86-14d  | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Corpse Candles                     | Reikenor the Grimhailer             | 3698-696e-ea48-4852 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Grim Justice                       | Reikenor the Grimhailer             | 4638-69e1-b541-7746 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Wraithstorm                        | Reikenor the Grimhailer             | d09b-1ffa-f0e5-636b | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Sentenced to Eternal Torment       | Scriptor Mortis                     | c18c-b122-75cf-8a50 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Judge, Jury and Executioner        | Scriptor Mortis                     | 66a6-ad62-8655-a1d2 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Captured Soul Energy               | Spirit Torment                      | 2b8c-5e87-fcec-9686 | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Cacophony of Sorrow                | Tomb Banshee                        | e3c-ba6c-2693-5bc8  | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |
| Ghostly Howl                       | Tomb Banshee                        | c836-c495-ab8-9bb0  | Implemented (NH5)       | `src/rules/factions/nighthauntNh5.test.ts` | NH5  |

### Other units

| Ability                   | Unit                            | BSData id           | Status                  | Evidence and gaps                             | Task |
| ------------------------- | ------------------------------- | ------------------- | ----------------------- | --------------------------------------------- | ---- |
| Runaway Coach             | Black Coach                     | 8e30-3a62-8d8d-689e | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Nimbus of Power           | Black Coach                     | bcd8-1993-c889-100b | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Evocation of Death        | Black Coach                     | 2e01-d5f2-5c3b-ff14 | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Spectral Attendants       | Black Coach (Scourge of Aqshy)  | a8c9-bdea-e8c8-1ab6 | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| One Stop, No Return       | Black Coach (Scourge of Aqshy)  | 9537-43c5-c74f-049c | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Spectral Carriage         | Black Coach (Scourge of Aqshy)  | 0f48-4421-1fee-2287 | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Thrashing Desperation     | Bladegheist Revenants           | e484-2485-5950-b4ba | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Another Link in the Chain | Chainghasts                     | ab3a-556-1d70-684   | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Chilling Horde            | Chainrasps                      | 6179-3fc4-8e4-7fcd  | Implemented (NH6, I904) | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Black-hearted Lackeys     | Craventhrone Guard              | 853d-cca-6173-554a  | Implemented (NH6, I906) | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Curse of Loyalty          | Dreadblade Harrows              | 3dff-20f4-7cb0-218e | Implemented (NH6, I910) | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Phantasmal Discorporation | Dreadblade Harrows              | f784-69a6-d7fa-a95d | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Harrowing Shrieks         | Dreadscythe Harridans           | 95cd-58f8-7af3-bfb1 | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Unerring Hunters          | Glaivewraith Stalkers           | 5def-dc87-cebd-f8bb | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Reaped Like Corn          | Grimghast Reapers               | 3925-6ca6-264e-4f4c | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Spectral Hunters          | Hexwraiths                      | 614a-65a5-911d-56f4 | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Spell-eaters              | Myrmourn Banshees               | 76fb-c07-6db8-e350  | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Light a Pyre              | Pyregheists                     | 7d8b-56c2-1f81-1c04 | Implemented (NH6, I909) | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Drawn to War              | Spirit Hosts                    | 9d67-fe07-c2b1-60ec | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Terrifying Spectres       | Spirit Hosts (Scourge of Aqshy) | 5b2b-6faa-8a05-a336 | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Furious Indictment        | The Headsmen's Curse            | b0e9-1970-20bf-402f | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| Ghostly Howl              | Thorns of the Briar Queen       | 78b3-2e70-8703-9144 | Implemented (NH6)       | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |
| The Briar Queen           | Thorns of the Briar Queen       | 5bcd-6381-e3d7-6c27 | Implemented (NH6, I912) | `src/rules/factions/nighthauntNh6a/b.test.ts` | NH6  |

### Lores and manifestations

| Ability                    | Source                  | BSData id           | Status                  | Evidence and gaps                          | Task |
| -------------------------- | ----------------------- | ------------------- | ----------------------- | ------------------------------------------ | ---- |
| Fell Blades                | Lore of the Underworlds | 304-da2-5490-bc0d   | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Wrench Souls               | Lore of the Underworlds | d1e3-4be0-e6ae-c935 | Implemented (NH7, I906) | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Chains of Death            | Lore of the Underworlds | 5b6a-4854-9dab-aca2 | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Summon Mortalis Terminexus | Infernal Sorceries      | a55e-78c4-f919-4da7 | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Summon Shyish Reaper       | Infernal Sorceries      | fdf9-753f-fa76-56f1 | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Summon Vault of Souls      | Infernal Sorceries      | 394a-a98e-993e-958  | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Keeper of Mortality        | Mortalis Terminexus     | 1b08-cd77-eb24-4648 | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Soulreaper                 | Shyish Reaper           | f8ec-75b-4aa5-6c26  | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Siphon Souls               | Vault of Souls          | e9c3-54ad-5080-a0f5 | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |
| Soul Eruption              | Vault of Souls          | baa8-76f2-219a-5778 | Implemented (NH7)       | `src/rules/factions/nighthauntNh7.test.ts` | NH7  |

## Lumineth Realm-lords: the full range

Audit of 2026-12-23 (LR2) at the pinned data. Counts: **95 implemented, 0 partly, 0 missing** (95 rows; not in the Counts line at the top). Readings from I950 are in `docs/factions/lumineth-realm-lords.md`. The universal manifestation lores are shared and already implemented.

### Battle traits and the Shrine Luminor

| Ability           | Source         | BSData id           | Status            | Evidence and gaps                        | Task |
| ----------------- | -------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Depict Rune       |                | d178-fd0d-9ed5-3975 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Shrine Guardian   | Shrine Luminor | 6eb5-ae9d-ad09-61fb | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Enter the Shrine  | Shrine Luminor | a2ab-632-ce34-d7e2  | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Cleansing Rituals | Shrine Luminor | 31ea-1ccc-4a0-fdc6  | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Exit the Shrine   | Shrine Luminor | ed5c-5b99-b41-a9f1  | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |

### Battle formations

| Ability            | Formation            | BSData id           | Status            | Evidence and gaps                        | Task |
| ------------------ | -------------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Arcane Focus       | Scinari Council      | 4593-d3fc-f5bb-b4e3 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Trick of the Light | Pilgrims of Haixiah  | c5c1-9ee-b41e-e2bb  | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Strike as One      | Warhost of Duality   | 58e9-8167-aa44-b500 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Ancient Spirits    | Aelementor Guardians | 7b6f-1ed6-7be5-a3e5 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |

### Enhancements

| Ability               | Table               | BSData id           | Status            | Evidence and gaps                        | Task |
| --------------------- | ------------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Flawless Commander    | Heroic Traits       | 424f-ecb-4817-2eb5  | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Masterful Tactician   | Heroic Traits       | c2ad-fd41-13a4-5261 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Acolyte of the Runes  | Heroic Traits       | 2bcf-44e6-e1e8-a4ff | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Scholar of the Sigils | Heroic Traits       | 4724-42c4-96b8-2c45 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Peerless Swordsman    | Heroic Traits       | 8512-bd9a-1660-d32d | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Dispassionate Soul    | Heroic Traits       | db00-c65d-3234-fd9c | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Silver Wand           | Artefacts of Power  | cd4e-d13b-7f73-c2f6 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Waystone              | Artefacts of Power  | bf55-c85d-6f2e-3371 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Phoenix Stone         | Artefacts of Power  | 7cdd-1a67-41c3-1518 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Perfect Footwork      | Flawless Manoeuvres | a3a5-6862-7d17-a3b4 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Patient Strike        | Flawless Manoeuvres | af99-e3d6-969e-cef5 | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |
| Dazzling Phalanx      | Flawless Manoeuvres | 643b-c2ac-cf89-82bc | Implemented (LR4) | `src/rules/factions/luminethLr4.test.ts` | LR4  |

### Heroes

| Ability                       | Unit                                         | BSData id           | Status            | Evidence and gaps                        | Task |
| ----------------------------- | -------------------------------------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Strength of Stone             | Alarith Stonemage                            | 900d-e16e-8651-9da4 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Raise the Earth               | Alarith Stonemage                            | 57b3-5b0e-fa2e-7d8c | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Elemental Endurance           | Alarith Stonemage (Scourge of Aqshy)         | 9755-b38b-e72b-63e1 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Earth's Grip                  | Alarith Stonemage (Scourge of Aqshy)         | 4e29-54e9-a97d-deb1 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Battle Damaged                | Archmage Teclis and Celennar, Spirit of Hysh | b80d-a5c8-40eb-e907 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Aura of Celennar              | Archmage Teclis and Celennar, Spirit of Hysh | e528-7901-d649-e45a | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Archmage                      | Archmage Teclis and Celennar, Spirit of Hysh | 29d1-1e69-16f6-d780 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Discs of the Aelementiri      | Archmage Teclis and Celennar, Spirit of Hysh | 599f-e356-c903-3bf1 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| The Light of Truth            | Archmage Teclis and Celennar, Spirit of Hysh | 70fe-927c-e02c-51c8 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Battle Damaged                | Avalenor, the Stoneheart King                | dc5b-fe73-4964-3e30 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Call of the Mountains         | Avalenor, the Stoneheart King                | 144b-b2e8-1747-bfb  | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Unbreakable Bulwark           | Avalenor, the Stoneheart King                | 9158-802e-d799-61b6 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| With the Force of a Landslide | Avalenor, the Stoneheart King                | 8336-535a-b79f-460e | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Total Eclipse                 | Ellania and Ellathor, Eclipsian Warsages     | f3bc-390c-fa13-42f1 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Equal Prodigies               | Ellania and Ellathor, Eclipsian Warsages     | 7554-33eb-d12a-df05 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Sudden Translocation          | Ellania and Ellathor, Eclipsian Warsages     | 819c-d248-d0cc-e6fa | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Windleap                      | Hurakan Windmage                             | 7627-b97a-d981-e139 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Transporting Vortex           | Hurakan Windmage                             | 91a9-ff0b-2090-d419 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Focused Fury                  | Lyrior Uthralle, Warden of Ymetrica          | 9488-f9c5-3b53-9c80 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Champion of the Lord Phoenix  | Lyrior Uthralle, Warden of Ymetrica          | 748e-d141-8078-193f | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Realmscribe                   | Scinari Calligrave                           | bc86-8dd5-7f16-d5cb | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Darkness of the Soul          | Scinari Cathallar                            | e0f9-31c-a32b-adc0  | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Rune of Enthlai               | Scinari Enlightener                          | 6c57-5aa5-62dc-3159 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Clarity of Thought            | Scinari Enlightener                          | c834-b51f-1c56-d710 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Arcane Discovery              | Scinari Loreseeker                           | 57de-a9ce-2216-b1ed | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Independent Operative         | Scinari Loreseeker                           | bd1-7b93-5cef-da    | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Arcane Nullification          | Scinari Loreseeker (Scourge of Aqshy)        | 92d3-dbc4-c430-6bdd | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Leashed Fury                  | Scinari Loreseeker (Scourge of Aqshy)        | c7a9-83a3-a796-8d4c | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Call of the Winds             | Sevireth, Lord of the Seventh Wind           | c11a-28a1-b9ae-21b3 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Searing Desert Winds          | Sevireth, Lord of the Seventh Wind           | b5d8-e3c9-dc3e-4839 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Spirit of the Wind            | Sevireth, Lord of the Seventh Wind           | a0c0-2a35-9c4e-77c3 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Supreme Swordmaster           | The Light of Eltharion                       | 74ce-4351-6098-e240 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Valorous Intervention         | The Light of Eltharion                       | ad4-642e-e6f1-aa39  | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| World Banner                  | Vanari Bannerblade                           | 1317-908b-4b7c-985a | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Shining Example               | Vanari Lord Regent                           | 6b0c-5e08-a9d0-0b64 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Wall of Blades                | Vanari Lord Regent                           | 58df-0773-db4d-95e3 | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Lead the Charge               | Vanari Lord Regent on Lightcourser           | 86ff-4710-5192-752e | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |
| Purest Aetherquartz           | Vanari Lord Regent on Lightcourser           | c2bf-62a8-5c30-a94c | Implemented (LR5) | `src/rules/factions/luminethLr5.test.ts` | LR5  |

### Other units

| Ability                           | Unit                           | BSData id           | Status            | Evidence and gaps                        | Task |
| --------------------------------- | ------------------------------ | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Battle Damaged                    | Alarith Spirit of the Mountain | ebe4-5140-d5bd-1f50 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Rain of Stone                     | Alarith Spirit of the Mountain | 6991-4501-7520-7dca | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| With the Force of a Landslide     | Alarith Spirit of the Mountain | 0405-956c-eb14-4cfe | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Fortitude of the Earth            | Alarith Stoneguard             | 5231-14f6-329-5ebf  | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Hunters of Majestic Beasts        | Hurakan Spirit of the Wind     | 965b-3fe1-c946-840  | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Spirit of the Wind                | Hurakan Spirit of the Wind     | bbae-ee18-f5c3-dcfb | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Hurricane Winds                   | Hurakan Spirit of the Wind     | 72a2-7f6c-d0f1-17ab | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Guided by the Winds               | Hurakan Windchargers           | 4fe5-37cf-a30c-9ccb | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Myari Lightcaller                 | Myari's Purifiers              | 64e8-a333-6ce7-6f27 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Dazzling Light                    | Myari's Purifiers              | e4ce-87d6-131f-0be6 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Masters of the Zephyr             | Thyrielle's Zephyrites         | 7aed-2f34-7736-ff5a | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| One with the Wind                 | Thyrielle's Zephyrites         | 7f0e-1612-ef0d-39c6 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| The Living Gale                   | Thyrielle's Zephyrites         | c870-8a19-5527-46b7 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Lofted Shots                      | Vanari Auralan Sentinels       | 2704-8af1-c649-a984 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Anticipated Strike                | Vanari Auralan Wardens         | b19f-515c-7a11-3fd9 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Masters of Combat                 | Vanari Bladelords              | 5147-da36-b105-675b | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Guardians of the Scinari          | Vanari Bladelords              | 3dd8-7bf5-1be7-fdac | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Dawnrider Charge                  | Vanari Dawnriders              | 9151-ceda-9ecf-de24 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Blinding Bolts                    | Vanari Starshard Ballista      | 828b-2328-c7a1-20aa | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Scryhawks                         | Vanari Starshard Ballista      | c482-2503-bb47-ebe6 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Relentless as the Driving Current | Ydrilan Riverblades            | d2a4-c3b8-7540-3ede | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |
| Travel the Waterways              | Ydrilan Riverblades            | dcb0-8779-2edb-4133 | Implemented (LR6) | `src/rules/factions/luminethLr6.test.ts` | LR6  |

### Lores and manifestations

| Ability                      | Source                      | BSData id           | Status            | Evidence and gaps                        | Task |
| ---------------------------- | --------------------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Overwhelming Heat            | Lore of Hysh                | 9f07-7aba-d200-7a8b | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Piercing Refraction          | Lore of Hysh                | f9f0-b8e9-fb88-492f | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Beacon of Hysh               | Lore of Hysh                | 140b-bb5e-46e-b863  | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Elemental Push               | Lore of the Awakened Realms | 3342-08e9-3f0e-8618 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Realmshield                  | Lore of the Awakened Realms | 2902-8773-bf13-1d72 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Focused Erosion              | Lore of the Awakened Realms | 25bd-1411-50ad-55f5 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Summon Hyshian Twinstones    | Manifestations of Hysh      | 5485-9ccc-165a-8cb0 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Summon Rune of Petrification | Manifestations of Hysh      | 58a2-484d-c4f4-e82  | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Summon Sanctum of Amyntok    | Manifestations of Hysh      | 9afc-11e3-b867-b8f5 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Reservoir of Power           | Hyshian Twinstones          | bcc3-492a-e846-cab3 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Release Arcane Charge        | Hyshian Twinstones          | de6f-2a80-b2af-97d0 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Turn to Stone                | Rune of Petrification       | 8d31-9528-3294-eb2f | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Multiple Parts               | Sanctum of Amyntok          | b3e9-77f2-4a1c-8d05 | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |
| Sigil of Yngra               | Sanctum of Amyntok          | 124f-cb83-7925-536d | Implemented (LR7) | `src/rules/factions/luminethLr7.test.ts` | LR7  |

## Idoneth Deepkin: the full range

Audit of 2026-12-23 (ID2) at the pinned data. Counts: **78 implemented, 0 partly, 0 missing** (78 rows; not in the Counts line at the top). Readings from I975 are in `docs/factions/idoneth-deepkin.md`. The universal manifestation lores are shared and already implemented.

### Battle traits and the Gloomtide Shipwreck

| Ability               | Source              | BSData id           | Status            | Evidence and gaps                       | Task |
| --------------------- | ------------------- | ------------------- | ----------------- | --------------------------------------- | ---- |
| Concealing Tide       |                     | be04-5479-f37e-a203 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Swift Tide            |                     | 0656-4279-7aec-d19b | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Sea's Embrace         |                     | 12ed-8fb6-93d4-18ac | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Unpredictable Tide    |                     | ad82-dde8-cdb2-9eb5 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Inexorable Tide       |                     | 6721-3e17-45cb-be45 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Storm's Wrath         |                     | 5c7e-29d4-002d-d8f9 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Twin Tides            |                     | 1fbe-750e-1ee9-8f54 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Rise from the Depths  | Gloomtide Shipwreck | 85e9-b38c-d016-840b | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Guardians of the Deep | Gloomtide Shipwreck | f97b-a741-5349-16e4 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Phantasmal Ruin       | Gloomtide Shipwreck | e135-2afc-f787-00c9 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |

### Battle formations

| Ability             | Formation             | BSData id           | Status            | Evidence and gaps                       | Task |
| ------------------- | --------------------- | ------------------- | ----------------- | --------------------------------------- | ---- |
| Fade Like Mist      | Soul-raid Ambushers   | 75ec-ad60-112f-f8d5 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Surge Forward       | Namarti Corps         | f4cc-a442-af58-79e3 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Wisdom of the Deep  | Isharann Council      | f7d1-e7a5-a821-195c | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Ferocious Predators | Akhelian Beastmasters | d772-f817-c14b-cc40 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |

### Enhancements

| Ability                | Table               | BSData id           | Status            | Evidence and gaps                       | Task |
| ---------------------- | ------------------- | ------------------- | ----------------- | --------------------------------------- | ---- |
| Form of the Fangmora   | Heroic Traits       | 747c-225e-79b5-2c16 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Nightmare Legacy       | Heroic Traits       | aa8e-356f-d05e-c83  | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Hunter of Souls        | Heroic Traits       | dd1b-63d0-f7bb-a019 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Abyssal Dweller        | Heroic Traits       | 833d-c45f-18dd-7233 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Cursed Lineage         | Heroic Traits       | 9509-14ba-a28f-9fb0 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Adherent of Kir-Nadarr | Heroic Traits       | 5184-cf50-543b-115c | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Lifekelp Pod           | Artefacts of Power  | d09c-a1b3-e4bc-6a34 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Dritchleech            | Artefacts of Power  | e5f2-76b5-1f9f-147  | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Armour of the Cythai   | Artefacts of Power  | 22dd-2e7f-97b6-7ecd | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Ironshell Barnacles    | Ethersea Companions | 32a8-214e-708a-8f7c | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Stonefoot Anemone      | Ethersea Companions | 91d1-e6ed-19c3-869c | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |
| Aqshian Sea Nettles    | Ethersea Companions | ed84-ee53-0b23-db94 | Implemented (ID4) | `src/rules/factions/idonethId4.test.ts` | ID4  |

### Heroes

| Ability                         | Unit                                     | BSData id           | Status            | Evidence and gaps                       | Task |
| ------------------------------- | ---------------------------------------- | ------------------- | ----------------- | --------------------------------------- | ---- |
| Wave Rider                      | Akhelian King                            | df2f-c342-ce81-6eb9 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Crest of the Wave               | Akhelian King                            | b5af-fe01-6e8c-7afd | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Thrallmaster                    | Akhelian Thrallmaster                    | 288-aa7c-ea43-2b67  | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Akhelian Insights               | Akhelian Thrallmaster                    | 25-a26-e82a-5d1a    | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Dormant Energies                | Eidolon of Mathlann, Aspect of the Sea   | ea29-2d7a-119b-1f55 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Tranquillity of the Abyss       | Eidolon of Mathlann, Aspect of the Sea   | bdc5-8eff-df89-9964 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Vengeful Waves                  | Eidolon of Mathlann, Aspect of the Sea   | e4e4-d59c-32a1-ed71 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Tsunami of Terror               | Eidolon of Mathlann, Aspect of the Sea   | d4b3-bede-2080-6771 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Drench With Hate                | Eidolon of Mathlann, Aspect of the Storm | b507-23d7-e519-69a0 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Crashing Upon the Foe           | Eidolon of Mathlann, Aspect of the Storm | 3e12-4a6f-5779-f168 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Pulled Into the Depths          | Eidolon of Mathlann, Aspect of the Storm | 916b-d72b-8ac8-efa3 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| The Surging Sea                 | Ikon of the Sea                          | ce62-bd37-6e12-5a87 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Rapid Approach                  | Ikon of the Sea                          | a726-0d53-4693-99cc | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Storm of Blades                 | Ikon of the Storm                        | 20f6-1028-da75-9e2b | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Whirlpool's Fury                | Ikon of the Storm                        | 2ebc-7312-3b2a-5b80 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Lurelight                       | Isharann Soulrender                      | 6822-231b-cd10-d7f0 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Hangman's Knot                  | Isharann Soulrender                      | 15ce-dda6-8aec-5f94 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Finder of Ways                  | Isharann Soulscryer                      | 56b0-5ffe-baa0-cc9f | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Master of the Ethersea          | Isharann Tidecaster                      | f8b2-2fb-40e5-2523  | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Master of the Ethersea          | Isharann Tidecaster (Scourge of Aqshy)   | 09c1-5b91-87c6-292c | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Fount of Willpower              | Lotann, Warden of the Soul Ledgers       | 9b53-a348-d9e3-1988 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Catalogue of Souls              | Lotann, Warden of the Soul Ledgers       | 2bdb-3ae0-8d10-2ab0 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Empowered by Memory             | Lotann, Warden of the Soul Ledgers       | 8df6-a78f-8299-c7c6 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Siren Song of The Abyss         | Mathaela, Oracle of the Abyss            | 50e1-8aa1-f3a6-c6c5 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Crushing Pressure               | Mathaela, Oracle of the Abyss            | ac62-c51d-02e8-6c17 | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| First Among Akhelians           | Volturnos, High King of the Deep         | 97b1-a57f-b683-7dcb | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Cealith, the High King's Shield | Volturnos, High King of the Deep         | 349-2ec8-553b-a79f  | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |
| Supreme Lord of Tides           | Volturnos, High King of the Deep         | 4a58-cfb1-b050-ea5f | Implemented (ID5) | `src/rules/factions/idonethId5.test.ts` | ID5  |

### Other units

| Ability                | Unit                               | BSData id           | Status            | Evidence and gaps                       | Task |
| ---------------------- | ---------------------------------- | ------------------- | ----------------- | --------------------------------------- | ---- |
| Bloodthirsty Predators | Akhelian Allopex                   | 18ca-bbfb-252e-5c71 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Ensnared               | Akhelian Allopex                   | cfad-ba76-9875-dd41 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Biovoltaic Barrier     | Akhelian Ishlaen Guard             | 67fa-3db5-3c43-c34f | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Galv-shields           | Akhelian Ishlaen Guard             | 4274-ed8e-5815-d0fe | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Battle Damaged         | Akhelian Leviadon                  | 83ec-58bc-6d33-84ac | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Crushing Charge        | Akhelian Leviadon                  | 7cb3-9008-5a96-65a7 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Void Drum              | Akhelian Leviadon                  | 90b2-7571-4a7c-ab17 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Biovoltaic Blast       | Akhelian Morrsarr Guard            | d3ed-4483-2a5c-a44a | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Phase Ink              | Cyreni's Razors                    | ce1e-533b-1fb6-8082 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Cyreni of the Abyss    | Cyreni's Razors                    | 70c4-30c9-c5eb-247b | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Elathain's Lurelight   | Elathain's Soulraid                | b043-a50b-d1ab-a517 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Soulnet                | Elathain's Soulraid                | 8c00-1552-e3f6-0e35 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Strike On the Move     | Namarti Reavers                    | da90-35ac-6d74-ccf4 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Merciless Hunters      | Namarti Reavers (Scourge of Aqshy) | 2963-3dad-2499-f244 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |
| Sweeping Blows         | Namarti Thralls                    | 3782-7a87-8350-a8d8 | Implemented (ID6) | `src/rules/factions/idonethId6.test.ts` | ID6  |

### Lores and manifestations

| Ability                      | Source                | BSData id           | Status            | Evidence and gaps                       | Task |
| ---------------------------- | --------------------- | ------------------- | ----------------- | --------------------------------------- | ---- |
| Counter-current              | Lore of the Deeps     | 778c-2469-85cc-1214 | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Pressure of the Deep         | Lore of the Deeps     | d6cf-bfd1-e0eb-86fb | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Steed of Tides               | Lore of the Deeps     | 87cb-8bfd-ab34-9bc3 | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Summon Incarnate of the Deep | Lore of the Abyss     | a3c1-5eef-3417-080f | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Crushing Coil                | Abyssal Tendril       | 3998-27ac-3099-5966 | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Watery Clutch                | Abyssal Tendril       | 6024-5e68-fd77-b0d2 | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Surrender to the Sea         | Incarnate of the Deep | 32a1-55c0-e4b3-fe71 | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Grasping Tendrils            | Incarnate of the Deep | 7496-ba44-98bd-da2f | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |
| Wild Form                    | Incarnate of the Deep | cf59-e609-1520-5a5c | Implemented (ID7) | `src/rules/factions/idonethId7.test.ts` | ID7  |

## Flesh-eater Courts: the full range

Audit of 2026-12-23 (FE2) at the pinned data. Counts: **104 implemented, 0 partly, 0 missing** (104 rows; not in the Counts line at the top). Readings from I1000 are in `docs/factions/flesh-eater-courts.md`. The universal manifestation lores are shared and already implemented.

### Battle traits and the Charnel Throne

| Ability                  | Source         | BSData id           | Status            | Evidence and gaps                          | Task |
| ------------------------ | -------------- | ------------------- | ----------------- | ------------------------------------------ | ---- |
| Royal Blood              |                | 553c-b735-f1c2-3160 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Summon Loyal Subjects    |                | 90f3-2f42-7021-6c34 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Muster Guard             |                | 4800-bf55-2c3e-a583 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Feeding Frenzy           |                | 1e44-2af5-e615-9adc | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| A Kingdom Deluded        |                | 616a-b307-3551-d5ee | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| A Glorious Banquet       |                | c124-d108-88cd-cc6f | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| A Splendid Pageant       |                | b76f-37ac-6e07-8d4e | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Steward of the Realm     | Charnel Throne | 823-22aa-15ae-dab6  | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Reigning Champion        | Charnel Throne | f90d-bef0-ea99-cb32 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Ruler of All They Survey | Charnel Throne | 80a3-549f-ab42-bda6 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Duty Calls               | Charnel Throne | d97e-2959-16ca-7c7f | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |

### Battle formations

| Ability              | Formation          | BSData id           | Status            | Evidence and gaps                          | Task |
| -------------------- | ------------------ | ------------------- | ----------------- | ------------------------------------------ | ---- |
| Indulge, My Pretties | Royal Menagerie    | 251-e2-1282-4e44    | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Sound the Charge     | Knightly Echelon   | ef22-66e4-2c51-1883 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Like Snapping Hounds | The Royal Hunt     | dd54-f265-45a3-561d | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Raise the Banners    | Lords of the Manor | 26f0-7ab2-5f8e-28fa | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |

### Enhancements

| Ability                     | Table              | BSData id           | Status            | Evidence and gaps                          | Task |
| --------------------------- | ------------------ | ------------------- | ----------------- | ------------------------------------------ | ---- |
| Cruel Taskmaster            | Heroic Traits      | 1e2e-6527-227e-9c12 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Stronger in Madness         | Heroic Traits      | a16b-19c-cacb-2d6e  | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Savage Beyond Reason        | Heroic Traits      | 16fd-e79c-b264-dc22 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Fool's Cap                  | Artefacts of Power | 786b-14e0-c9d8-c0bf | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Flayed Flags                | Artefacts of Power | 7737-007a-f7f3-443e | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Ring of Nightmarish Visions | Artefacts of Power | 4feb-2469-ed59-7494 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Charnel Vestments           | Artefacts of Power | 7118-9953-dcb9-ec3  | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| The Grisly Pennant          | Artefacts of Power | 1afe-7b26-f6c5-ab1d | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| The Splintered Femur        | Artefacts of Power | 96b4-989e-8ca0-5867 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Homage and Fealty           | Noble Pursuits     | bad6-4fb5-e79a-2c36 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Defenders of Chivalry       | Noble Pursuits     | 3ffa-8f3c-9827-5c77 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |
| Loyal Squires               | Noble Pursuits     | 3062-722d-a4c7-9db0 | Implemented (FE4) | `src/rules/factions/fleshEaterFe4.test.ts` | FE4  |

### Lores and manifestations

| Ability                     | Source               | BSData id           | Status            | Evidence and gaps                          | Task |
| --------------------------- | -------------------- | ------------------- | ----------------- | ------------------------------------------ | ---- |
| Summon Cadaverous Barricade | Manifested Insanity  | 4d2d-a175-8501-8810 | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Summon Chalice of Ushoran   | Manifested Insanity  | 4025-9e6d-8230-449b | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Summon Corpsemare Stampede  | Manifested Insanity  | e8dd-a418-d240-fa51 | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Excommunication             | Rites of Delusion    | c515-4f1c-c283-d27c | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Charnel Conviction          | Rites of Delusion    | a24f-fea1-66c8-3df  | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| The Summerking's Favour     | Rites of Delusion    | a51c-6b0e-b9d6-e4ab | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Charnel Feast               | Lore of Madness      | c331-211f-d9d-887b  | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Deranged Transformation     | Lore of Madness      | a80d-5b7e-37bb-e246 | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Miasma of Madness           | Lore of Madness      | 2f2b-8132-cfae-f92d | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Grasping Hands              | Cadaverous Barricade | 3c2b-4cd7-d9eb-21a0 | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Trampled Underfoot          | Corpsemare Stampede  | 62af-fefd-b71-618f  | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |
| Overflowing Gore            | Chalice of Ushoran   | 7f32-94af-b73d-8879 | Implemented (FE7) | `src/rules/factions/fleshEaterFe7.test.ts` | FE7  |

### Heroes

| Ability                    | Warscroll                                   | BSData id           | Status            | Evidence and gaps                          | Task |
| -------------------------- | ------------------------------------------- | ------------------- | ----------------- | ------------------------------------------ | ---- |
| Countless Servants         | Abhorrant Archregent                        | 4ced-13a-f87-f2e4   | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Musicians, Play!           | Abhorrant Archregent                        | 3bf4-5bf0-6739-68ff | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Insular Contemplations     | Abhorrant Cardinal                          | 2856-e35e-d2dc-9241 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Banishing Liturgy          | Abhorrant Cardinal                          | d5d4-b625-9673-80ba | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Vassals, to Arms!          | Abhorrant Ghoul King                        | 85af-67ff-23e7-b2fb | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Code of Honour             | Abhorrant Ghoul King                        | 8a5d-ac8-6b1-4248   | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Necromantic Limits         | Abhorrant Ghoul King on Royal Terrorgheist  | 5094-3614-8694-7a1e | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Wicked Predator            | Abhorrant Ghoul King on Royal Terrorgheist  | e85d-bb17-3072-5e55 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Ferocious Hunger           | Abhorrant Ghoul King on Royal Terrorgheist  | bf1b-63f8-a773-7305 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| A Majestic Menagerie       | Abhorrant Ghoul King on Royal Terrorgheist  | eaea-c407-37ea-0dd2 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Necromantic Limits         | Abhorrant Ghoul King on Royal Zombie Dragon | b2a-6b78-4f3c-50e9  | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Monstrous Hunger           | Abhorrant Ghoul King on Royal Zombie Dragon | 1c3-f4fe-657a-d595  | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Draconic Terror            | Abhorrant Ghoul King on Royal Zombie Dragon | 9d6b-e632-39f1-4b1b | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| For the Kingdom!           | Abhorrant Ghoul King on Royal Zombie Dragon | a76d-9719-4405-b0ce | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Lord of the Marches        | Abhorrant Gorewarden                        | 7577-bbdc-9dfd-5860 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Trespassers!               | Abhorrant Gorewarden                        | 4b69-8151-5ae5-a8f4 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Defenders of the Kingdom   | Abhorrant Gorewarden                        | 6d29-f54b-6066-392c | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Marshal of the Peasantry   | Crypt Ghast Courtier                        | 8bd9-8cd1-5095-df2a | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Knightly Exemplar          | Crypt Haunter Courtier                      | dbf8-5058-73b6-b674 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Blessed Blood              | Crypt Haunter Courtier                      | fd68-a431-db8f-6b77 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Mind-shattering Cacophony  | Crypt Infernal Courtier                     | eec2-25e0-52dd-c54d | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| On Winged Steeds           | Crypt Infernal Courtier                     | e681-b2b3-a842-597d | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Arrest those Miscreants    | Grand Justice Gormayne                      | 6eb7-28db-b87-d03   | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Accusations of Regicide    | Grand Justice Gormayne                      | 4922-0ec9-fac1-4b3f | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Be Mine Eyes               | High Falconer Felgryn                       | 5771-7434-855d-8d3c | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Winged Reconnoitrer        | High Falconer Felgryn                       | 4cba-3e08-1919-7290 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Sir Felgryn is Abroad!     | High Falconer Felgryn                       | 0bb1-dd2e-dad0-f89f | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Infected                   | Marrowscroll Herald                         | 1a3a-7639-c04-2aa8  | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| The King's Entreaty        | Marrowscroll Herald                         | a8fc-646f-b789-c54c | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Battle Damaged             | Nagash, Supreme Lord of the Undead          | e8cf-1618-d6be-a884 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| The Staff of Power         | Nagash, Supreme Lord of the Undead          | bfb8-ece1-f289-7057 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Hand of Dust               | Nagash, Supreme Lord of the Undead          | ed1e-5b4b-7b3d-133f | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Supreme Lord of the Undead | Nagash, Supreme Lord of the Undead          | c1ea-3098-8940-1e15 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Invocation of Nagash       | Nagash, Supreme Lord of the Undead          | 8a56-829c-c47b-40ec | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Utter Contempt             | Nagash, Supreme Lord of the Undead          | 0bf6-04e5-5a8c-d2e8 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Executioner's Entourage    | Royal Decapitator                           | c380-6fdd-ca11-1f5  | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Off With Their Head!       | Royal Decapitator                           | 770f-2e90-da03-17fa | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Executioner and Enforcer   | Royal Decapitator (Scourge of Aqshy)        | 9df6-3720-c64a-3adb | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Heads on Pikes             | Royal Decapitator (Scourge of Aqshy)        | 97d5-fb09-a091-6598 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Battle Damaged             | Ushoran, Mortarch of Delusion               | ad57-f96d-b74c-32ef | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Shroudcage Fragment        | Ushoran, Mortarch of Delusion               | f4e7-62d2-5c6-97ff  | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Epicentre of Delusion      | Ushoran, Mortarch of Delusion               | 83d6-2d7e-fbe8-1e41 | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| Glimpse of Delusion        | Ushoran, Mortarch of Delusion               | 510c-b21a-1880-adfd | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |
| The One True King          | Ushoran, Mortarch of Delusion               | f935-33a5-da35-3c7c | Implemented (FE5) | `src/rules/factions/fleshEaterFe5.test.ts` | FE5  |

### Other units

| Ability                   | Warscroll                            | BSData id           | Status            | Evidence and gaps                          | Task |
| ------------------------- | ------------------------------------ | ------------------- | ----------------- | ------------------------------------------ | ---- |
| To Our Liege              | Crypt Flayers                        | fe3f-6a86-5416-d351 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Royal Approval            | Crypt Ghouls                         | e9d9-c567-6a24-2531 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Holy Blades of Bone       | Crypt Horrors                        | 4afc-66af-5f93-93c6 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Royal Bodyguard           | Cryptguard                           | 592d-2d0-99bd-35cf  | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Elite Guardians           | Cryptguard                           | 1773-34d0-98c0-2136 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Predator Knights          | Morbheg Knights                      | 330c-8364-7d14-c770 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Hunter's Instincts        | Royal Beastflayers                   | 9c71-857a-1816-a766 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Shriek of Terror          | Royal Terrorgheist                   | ec49-1863-79f7-85f0 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Necromantic Limits        | Royal Terrorgheist                   | 81d8-888e-2a03-d4e6 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Wicked Predator           | Royal Terrorgheist                   | 8e6b-51f9-5c2e-9ea8 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Soaring Terror            | Royal Zombie Dragon                  | 375-ad1a-c0ec-cb9   | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| On Rotten Wings           | Royal Zombie Dragon                  | 3cc-184-3478-d347   | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Necromantic Limits        | Royal Zombie Dragon                  | 6888-4b30-b09c-17e6 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Quest to Slay the Monster | The Grymwatch                        | 007e-84e1-ce35-4324 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Prime Cuts                | The Skinnerkin                       | 178e-757b-e058-20ef | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Dinner is Served          | The Skinnerkin                       | 7c44-def8-c312-d5c8 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Victory Feast             | Varghulf Courtier                    | c391-9ffc-ac7a-a713 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Beast                     | Varghulf Courtier                    | 8e01-c681-8a44-8f44 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| The Howling Saint         | Varghulf Courtier (Scourge of Aqshy) | dd31-22bb-6160-61a4 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Beast                     | Varghulf Courtier (Scourge of Aqshy) | be82-468c-a7c1-dfdb | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |
| Beast                     | Varghulf Courtier (Scourge of Aqshy) | 8e01-c681-8a44-8f44 | Implemented (FE6) | `src/rules/factions/fleshEaterFe6.test.ts` | FE6  |

## Ironjawz: the full range

Audit of 2026-12-25 (IJ2) at the pinned data. Counts: **75 implemented, 0 partly, 0 missing** (75 rows; not in the Counts line at the top). Readings from I1150 are in `docs/rulings/I1150-I1199.md`. The universal manifestation lores are shared and already implemented.

### Battle traits and the Bossrokk Tower

| Ability            | Source         | BSData id           | Status            | Evidence and gaps                        | Task |
| ------------------ | -------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Ironjawz Waaagh!   |                | 618e-f241-f5d4-a04b | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Mighty Destroyers  |                | a85a-85d4-514a-44a3 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Man da Tower!      | Bossrokk Tower | f22e-a187-3eba-0a67 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Up We Go!          | Bossrokk Tower | d236-0df7-ff07-1e20 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Aggressively Bossy | Bossrokk Tower | 40ac-68ad-a4eb-ea6a | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| I'm Off!           | Bossrokk Tower | fb9e-5498-9c49-7f52 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |

### Battle formations

| Ability              | Source          | BSData id           | Status            | Evidence and gaps                        | Task |
| -------------------- | --------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Spirit of Gork       | Weirdfist       | ceee-4e37-3ed9-db91 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Natural Disaster     | Ironjawz Brawl  | 139f-8795-6ff6-1204 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| 'Ere We Come         | Grunta Stampede | 55e5-a125-a050-8f2e | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Smashin' and Bashin' | Ironfist        | f09a-2ca5-3a3c-3cc0 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |

### Enhancements

| Ability             | Source             | BSData id           | Status            | Evidence and gaps                        | Task |
| ------------------- | ------------------ | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Hulking Brute       | Heroic Traits      | 26e9-2561-78fd-e0cd | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Mega Bossy          | Heroic Traits      | a9bd-4aa3-da30-fa5e | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| An Eye for da Fight | Heroic Traits      | 1112-2947-e137-99f1 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Chimeric Mantle     | Artefacts of Power | 0038-efd1-8bb3-ffdb | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Weird Skullz        | Artefacts of Power | c91e-3aa7-01d7-d272 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Horn of Shattatusk  | Artefacts of Power | fa5b-e552-8790-76e7 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Trophy Skulls       | Artefacts of Power | 5883-f5fe-1170-3995 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Armour of Gork      | Artefacts of Power | 6d30-bd08-16b4-dd13 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Amberbone Whetstone | Artefacts of Power | f1a0-d4ca-7c79-caf  | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Big 'Un             | Monstrous Traits   | b4f3-ada5-ed55-061c | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Angry 'Un           | Monstrous Traits   | b902-3e3c-bad2-f51d | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |
| Fast 'Un            | Monstrous Traits   | 1d7a-9792-0b2c-35b4 | Implemented (IJ4) | `src/rules/factions/ironjawzIj4.test.ts` | IJ4  |

### Heroes

| Ability                      | Source                      | BSData id           | Status            | Evidence and gaps                        | Task |
| ---------------------------- | --------------------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Get In There And Wallop 'Em! | Megaboss (Scourge of Aqshy) | c29b-21ae-4345-b102 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| You Ain't Gonna Show Me Up   | Megaboss (Scourge of Aqshy) | 255f-26cc-9206-a954 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Battle Damaged               | Kragnos, the End of Empires | d590-353e-2fe2-e54d | Implemented (IJ3) | `src/rules/factions/warclans.test.ts`    | IJ3  |
| Avatar of Destruction        | Kragnos, the End of Empires | 1682-108e-330e-4da0 | Implemented (IJ3) | `src/rules/factions/warclans.test.ts`    | IJ3  |
| Rampaging Destruction        | Kragnos, the End of Empires | 1295-7f6e-c910-5c9d | Implemented (IJ3) | `src/rules/factions/warclans.test.ts`    | IJ3  |
| The End of Empires           | Kragnos, the End of Empires | e5b8-2d37-259d-87a6 | Implemented (IJ3) | `src/rules/factions/warclans.test.ts`    | IJ3  |
| The Shield Inviolate         | Kragnos, the End of Empires | ec2f-e8e-94ff-9aa0  | Implemented (IJ3) | `src/rules/factions/warclans.test.ts`    | IJ3  |
| Battle Damaged               | Tuskboss on Maw-grunta      | ac77-f712-7ad8-318c | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Head of the Stampede         | Tuskboss on Maw-grunta      | 106-2a7e-b0f5-d29c  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Unstoppable Momentum         | Tuskboss on Maw-grunta      | b59a-39f9-2271-db6e | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Lead da Brutes               | Megaboss                    | 8557-bf37-78c7-ea5d | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Strength From Victory        | Megaboss                    | fe7-6e6c-e3d5-cec8  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Rhythm of Destruction        | Warchanter                  | 1bd0-bd40-a9b8-eb02 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Battle Damaged               | Megaboss on Maw-krusha      | f3b4-1a52-be04-b724 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Destructive Bulk             | Megaboss on Maw-krusha      | 3f1a-a95a-2922-1a97 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Strength From Victory        | Megaboss on Maw-krusha      | 232-55a0-317f-f9cf  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Battle Damaged               | Gordrakk, the Fist of Gork  | d06b-5137-75b1-25a7 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Monster Grapple              | Gordrakk, the Fist of Gork  | 31ef-8175-88b-13c2  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Voice of Gork                | Gordrakk, the Fist of Gork  | e1e8-a426-8ad3-64a2 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Strength From Victory        | Gordrakk, the Fist of Gork  | 36e6-77c0-2f4-8cab  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Klonk                        | Zoggrok Anvilsmasha         | 2f1e-9a5-dca3-bac8  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Power of da Great Green God  | Zoggrok Anvilsmasha         | be8b-b8e0-cf66-346f | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Ward-smashing Choppa         | Zoggrok Anvilsmasha         | b182-de76-e880-783  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Iron-fisted Commander        | Ardboy Big Boss             | 4571-de81-edd8-8e28 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Get Bashin'!                 | Ardboy Big Boss             | 1cd9-9771-5fc7-bf76 | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |
| Brutal Power                 | Weirdnob Shaman             | 73a6-66b9-f6f-4cf7  | Implemented (IJ5) | `src/rules/factions/ironjawzIj5.test.ts` | IJ5  |

### Other units

| Ability                | Source                       | BSData id           | Status            | Evidence and gaps                        | Task |
| ---------------------- | ---------------------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Carve a Path           | Maw-grunta with Hakkin' Krew | f45e-d847-eee3-b38  | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Unstoppable Momentum   | Maw-grunta with Hakkin' Krew | 6d0e-a317-1196-8046 | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| In Their Element       | Morgok's Krushas             | 11d6-76d4-3745-26b0 | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| You Call Dat A Punch?  | Brutes (Scourge of Aqshy)    | 025a-75c4-304c-63fb | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Berserkers             | Weirdbrute Wrekkaz           | ad49-204b-11d9-ff4a | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Flattened into the Mud | Maw-grunta Gougers           | 5568-1889-ed04-f4e2 | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Unstoppable Momentum   | Maw-grunta Gougers           | d1fe-24f3-eecf-2a38 | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Berserkers             | Brute Ragerz                 | 36a5-7fc-75d-9580   | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Unleashed Rage         | Brute Ragerz                 | aacf-23e5-8cdb-69ee | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| You Messin'?           | Brutes                       | 84e0-ee80-ff6f-2999 | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Gore-grunta Charge     | Gore-gruntas                 | 3b53-623a-5b3d-8746 | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Shield Bash            | Ardboyz                      | bbd6-2236-da77-3f8b | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |
| Dead 'Ard              | Ironskull's Boyz             | e848-94c5-1e49-8a4d | Implemented (IJ6) | `src/rules/factions/ironjawzIj6.test.ts` | IJ6  |

### Lores and manifestations

| Ability                         | Source                       | BSData id           | Status            | Evidence and gaps                        | Task |
| ------------------------------- | ---------------------------- | ------------------- | ----------------- | ---------------------------------------- | ---- |
| Bash 'Em, Ladz                  | Lore of the Weird            | ea0c-5e7-77ba-167d  | Implemented (IJ7) | `src/rules/factions/ironjawzIj7.test.ts` | IJ7  |
| Da Great Big Green Hand of Gork | Lore of the Weird            | d612-3e23-847d-c58b | Implemented (IJ7) | `src/rules/factions/ironjawzIj7.test.ts` | IJ7  |
| Mighty 'Eadbutt                 | Lore of the Weird            | d016-5f8d-9e32-4df0 | Implemented (IJ7) | `src/rules/factions/ironjawzIj7.test.ts` | IJ7  |
| Fixin' Beat                     | Warbeats                     | 5606-7489-d49f-e84  | Implemented (IJ7) | `src/rules/factions/ironjawzIj7.test.ts` | IJ7  |
| Get 'Em Beat                    | Warbeats                     | 8b84-cf49-aa4c-7814 | Implemented (IJ7) | `src/rules/factions/ironjawzIj7.test.ts` | IJ7  |
| Killa Beat                      | Warbeats                     | 55b0-9f01-4604-6322 | Implemented (IJ7) | `src/rules/factions/ironjawzIj7.test.ts` | IJ7  |
| Summon Morkspit Marsh           | Manifestations of Gorkamorka | e7c6-5130-337a-e53a | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |
| Summon Foot of Gork             | Manifestations of Gorkamorka | bc27-b93a-7330-3b40 | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |
| Summon Gork-Roara               | Manifestations of Gorkamorka | 5404-e3c5-139c-3288 | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |
| Bellowing Waaagh!-Cries         | Gork-Roara                   | 501b-f7fc-4c78-df55 | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |
| Wandering Destruction           | Foot of Gork                 | c283-48bf-19e6-0911 | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |
| Multiple Parts                  | Foot of Gork                 | e24e-51c6-ebf9-ede1 | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |
| Tricksy Footing                 | Morkspit Marsh               | 46e3-fca7-bc5c-a2ef | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |
| Grasping Gunge                  | Morkspit Marsh               | e55b-cfd0-5ddf-3ef4 | Implemented (IJ7) | `src/rules/factions/warclans.test.ts`    | IJ7  |

## Kruleboyz: the full range

Audit of 2026-12-25 (KB2) at the pinned data. Counts: **87 implemented, 0 partly, 0 missing** (87 rows; not in the Counts line at the top). Readings from I1200 are in `docs/rulings/I1200-I1249.md`; the rows of Kragnos, the manifestations and the Shouty Boss are shared with the Ironjawz (`src/rules/factions/warclans.ts`, readings from I1150). The universal manifestation lores are shared and already implemented.

### Battle traits and the Skaregob Totem

| Ability                 | Source         | BSData id           | Status            | Evidence and gaps                         | Task |
| ----------------------- | -------------- | ------------------- | ----------------- | ----------------------------------------- | ---- |
| Dirty Tricks            |                | ea37-80a7-5d13-d70f | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Venom-encrusted Weapons |                | d85b-8581-433c-efdf | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Lethal Surprise         |                | 776e-e29d-64b8-2aa1 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Sneaky Sneakin'         |                | 5ffc-eff8-8d98-90bc | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Noisy Racket            |                | c77c-69ee-70f7-22e1 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Man da Tower!           | Skaregob Totem | c634-841d-23aa-0f5e | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Up We Go!               | Skaregob Totem | 3217-c0c2-95d5-ce9b | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Sinister Stare          | Skaregob Totem | 912f-1155-0af4-2a0b | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| I'm Off!                | Skaregob Totem | e0d9-25bd-1253-3468 | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |

### Battle formations

| Ability         | Formation      | BSData id           | Status            | Evidence and gaps                         | Task |
| --------------- | -------------- | ------------------- | ----------------- | ----------------------------------------- | ---- |
| Ded Sneaky      | Light Finga    | 5702-b33-7b98-e166  | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Meanest Beasts  | Trophy Finga   | b92a-887c-cad2-e41f | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Swamp Shroud    | Kruleboyz Klaw | c8cf-f1c4-ebc8-3999 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Far-killa Bolts | Middul Finga   | 91d7-bba-41e8-de66  | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |

### Enhancements

| Ability           | Table              | BSData id           | Status            | Evidence and gaps                         | Task |
| ----------------- | ------------------ | ------------------- | ----------------- | ----------------------------------------- | ---- |
| Slippery Skumbag  | Heroic Traits      | afbd-a16a-b92c-e487 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Egomaniak         | Heroic Traits      | 998a-1108-d792-10ae | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Backstabba        | Heroic Traits      | 7b8a-e08e-4c28-a277 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Tattermask        | Artefacts of Power | e6b4-66e7-8f29-7f3f | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Spell in a Rattle | Artefacts of Power | 6ed3-490a-1e11-6145 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Woggly Bogstikk   | Artefacts of Power | cee2-932d-6543-6091 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Swamp Staff       | Artefacts of Power | 1e3d-eb5d-76f1-abcc | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Mork's Eye Pebble | Artefacts of Power | d304-7a7a-aac2-c1a3 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Eye-biter Ash     | Artefacts of Power | dc45-4c14-ecee-474c | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Sly 'Un           | Monstrous Traits   | 712b-9ebc-431b-b599 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Quick 'Un         | Monstrous Traits   | 63ba-5003-8264-ceb7 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |
| Spittin' 'Un      | Monstrous Traits   | fdf0-6411-14ee-af20 | Implemented (KB3) | `src/rules/factions/kruleboyzKb3.test.ts` | KB3  |

### Lores

| Ability               | Lore                         | BSData id           | Status            | Evidence and gaps                         | Task |
| --------------------- | ---------------------------- | ------------------- | ----------------- | ----------------------------------------- | ---- |
| Summon Foot of Gork   | Manifestations of Gorkamorka | 47e8-a2b7-7c09-dd3f | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Summon Gork-Roara     | Manifestations of Gorkamorka | 0e8f-b4f9-3935-1b8c | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Summon Morkspit Marsh | Manifestations of Gorkamorka | 0b0b-c191-9cb2-6bbe | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Choking Mist          | Lore of the Swamp            | 1abd-510b-e57-abb9  | Implemented (KB6) | `src/rules/factions/kruleboyzKb5.test.ts` | KB6  |
| Da Black Pit          | Lore of the Swamp            | ac40-170e-df46-82eb | Implemented (KB6) | `src/rules/factions/kruleboyzKb5.test.ts` | KB6  |
| Mork's Kunnin'        | Lore of the Swamp            | 4541-8384-c6b0-23a5 | Implemented (KB6) | `src/rules/factions/kruleboyzKb5.test.ts` | KB6  |

### Warscrolls

| Ability                   | Warscroll                                       | BSData id           | Status            | Evidence and gaps                         | Task |
| ------------------------- | ----------------------------------------------- | ------------------- | ----------------- | ----------------------------------------- | ---- |
| Skewering Bolts           | Beast-skewer Killbow                            | 277f-ed6-3f9b-1e19  | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Pick 'Em Off              | Beast-skewer Killbow                            | dd15-94d4-b0fd-4888 | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Tear Limb From Limb       | Breaka-boss on Mirebrute Troggoth               | d00e-94c4-5a1d-1f0b | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Breaka-harness            | Breaka-boss on Mirebrute Troggoth               | 31be-22a2-7fc7-fd49 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Regeneration              | Breaka-boss on Mirebrute Troggoth               | a8eb-326-e2dc-155c  | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Easy Meat                 | Da Kunnin' Krew                                 | de3b-3124-d09c-48ea | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Roar of Kragnos           | Daggok's Stab-ladz                              | 07c7-4280-e92b-aa25 | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Wandering Destruction     | Foot of Gork                                    | c283-48bf-19e6-0911 | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Multiple Parts            | Foot of Gork                                    | e24e-51c6-ebf9-ede1 | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Battle Damaged            | Gobsprakk, the Mouth of Mork                    | ecaf-85de-8ed1-5873 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Screamin' Mandrakk        | Gobsprakk, the Mouth of Mork                    | 92db-5a9a-e94f-1358 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Crush to Death            | Gobsprakk, the Mouth of Mork                    | 8afa-479f-cabb-3389 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Mork Sez No!              | Gobsprakk, the Mouth of Mork                    | e791-1836-ae72-7ba2 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Strangle Hex              | Gobsprakk, the Mouth of Mork                    | 7bbe-474e-6d-c403   | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Bellowing Waaagh!-Cries   | Gork-Roara                                      | 501b-f7fc-4c78-df55 | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Scare Taktikz             | Gutrippaz                                       | f123-5770-3387-a197 | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Toxic Stash               | Hobgrot Slittaboss                              | 4eff-2023-8e44-9886 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Kompany Taktikz           | Hobgrot Slittaboss                              | f234-2bbf-4307-20f9 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Scrap-bang                | Hobgrot Slittaz                                 | c354-efa6-4436-3f28 | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Battle Damaged            | Killaboss on Corpse-rippa Vulcha                | 28be-296d-d307-d2a6 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Commanding View           | Killaboss on Corpse-rippa Vulcha                | a503-fb02-1b10-63d4 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Vulcha Dive               | Killaboss on Corpse-rippa Vulcha                | 9a83-ae52-a908-fe70 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| That's Ours, Ya Gitz      | Killaboss on Great Gnashtoof                    | 82eb-4034-2f5f-7e38 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| All Part of da Plan       | Killaboss on Great Gnashtoof                    | 302a-3890-a15-933f  | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Prowling the Flanks       | Killaboss on Great Gnashtoof (Scourge of Aqshy) | d9b0-7c66-0260-c4f5 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Drag 'Em Out              | Killaboss on Great Gnashtoof (Scourge of Aqshy) | 2649-d138-6ce6-4385 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Keep 'Em in Line          | Killaboss with Stab-grot                        | 7a89-1ae3-bc61-18af | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Unleash the Stab-grot!    | Killaboss with Stab-grot                        | 16be-7a64-3d36-29ad | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Stab-grot                 | Killaboss with Stab-grot                        | 68ce-eda-1202-2c09  | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Just Keep Stabbin'        | Killaboss with Stab-grot (Scourge of Aqshy)     | 97ed-b5da-5648-b006 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Jump 'Em, Ladz, Or Else!  | Killaboss with Stab-grot (Scourge of Aqshy)     | 5a7b-b023-56e6-373a | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Battle Damaged            | Kragnos, the End of Empires                     | d590-353e-2fe2-e54d | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Avatar of Destruction     | Kragnos, the End of Empires                     | 1682-108e-330e-4da0 | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Rampaging Destruction     | Kragnos, the End of Empires                     | 1295-7f6e-c910-5c9d | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| The End of Empires        | Kragnos, the End of Empires                     | e5b8-2d37-259d-87a6 | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| The Shield Inviolate      | Kragnos, the End of Empires                     | ec2f-e8e-94ff-9aa0  | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Klutcha-grot              | Kruleboyz Monsta-killaz                         | c0eb-bb8b-e980-51da | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Bait and Trap             | Kruleboyz Monsta-killaz                         | e436-a009-b0b4-d00c | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| A Tough Grot to Swallow   | Kruleboyz Monsta-killaz                         | 6eef-d172-7702-69c1 | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Man-skewer Crossbows      | Man-skewer Boltboyz                             | c563-5e53-cb13-50e8 | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Pick 'Em Off              | Man-skewer Boltboyz                             | f8a-df8a-b4fb-2217  | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| On da March               | Marshcrawla Sloggoth                            | dc87-5981-922e-94ac | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Regeneration              | Marshcrawla Sloggoth                            | c76d-54eb-1e64-fc7d | Implemented (KB5) | `src/rules/factions/kruleboyzKb5.test.ts` | KB5  |
| Tricksy Footing           | Morkspit Marsh                                  | 46e3-fca7-bc5c-a2ef | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Grasping Gunge            | Morkspit Marsh                                  | e55b-cfd0-5ddf-3ef4 | Implemented (KB7) | `src/rules/factions/kruleboyzKb7.test.ts` | KB7  |
| Power of Kragnos          | Murknob with Belcha-banna                       | e6a7-d54f-3591-683e | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Breath of the Mire-drakes | Murknob with Belcha-banna                       | 7c4e-3496-5fcb-7b90 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Battle Damaged            | Snatchaboss on Sludgeraker Beast                | 9f84-fee7-77d9-c7a7 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Festering Wounds          | Snatchaboss on Sludgeraker Beast                | 870a-823c-3227-9fd9 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Sludgeraker Venom         | Snatchaboss on Sludgeraker Beast                | 1330-92f4-62d7-e0fc | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Battle Damaged            | Swampboss Skumdrekk                             | ada7-b28b-85bc-63f0 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Kountin' Krew             | Swampboss Skumdrekk                             | 4fd8-d39b-7cf6-52cf | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Aggravate Wounds          | Swampboss Skumdrekk                             | bdd3-1da1-2cd9-4cd6 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Bet-master                | Swampboss Skumdrekk                             | d047-3e65-3f04-ee19 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Pot-grot                  | Swampcalla Shaman with Pot-grot                 | d363-4b83-3336-23e7 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |
| Foul Elixirs              | Swampcalla Shaman with Pot-grot                 | 1e3f-fdab-17f2-4d47 | Implemented (KB4) | `src/rules/factions/kruleboyzKb4.test.ts` | KB4  |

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
| Blinding Light                | Prismatic Palisade      | fc0c-9252-758c-533c | Implemented | `twilit-sorceries.test.ts`; I212 (a 7" by 1.5" wall, owner 2026-12-14)                                                                                                                                                  | DK16b |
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
