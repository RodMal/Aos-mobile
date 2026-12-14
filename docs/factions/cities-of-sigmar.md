# Cities of Sigmar: plan

The owner's fourth faction (owner, 2026-12-13: "If you finish daughters of khaine, go with cities of Sigmar next"). It follows the Daughters of Khaine plan (`docs/factions/daughters-of-khaine.md`), whose section "How a faction gets into the app" still describes the path; this file lists only what differs. Tasks CS1 to CS9 are in `docs/BACKLOG.md`.

## Constraints that shape the plan

- **Same data pin.** RodMal/BSData-parser at `1d8e554` already holds `cities-of-sigmar.json` at BSData `28ca9405`, the pin of the other three factions (checked 2026-12-13), so CS1 extracts it with no `data:sync`. Seraphon's refresh (D1) still holds the pin.
- **Released content only**, as for Daughters of Khaine.
- **Playable first.** After CS3 the owner can play Cities of Sigmar against any of the three factions before any ability is written.
- **No behaviour change for existing games.** No CS task may move `pnpm game-hashes`; adding a faction is not a reason to bump `RULES_VERSION`.
- **No Regiments of Renown.** The engine has no allied units from other factions. The built-in list leaves them out; supporting them is a separate task if the owner asks.

## What the data holds

`cities-of-sigmar.json` at BSData `28ca9405`: 70 warscrolls (Freeguild, Ironweld, Dispossessed duardin, Scourge Privateers and Shadowblade aelves, the named heroes, and Scourge of Aqshy and Scourge of Ghyran versions), 5 battle traits (Form Up, Take Aim, Sound the Attack, Into Them, You Dogs!, Hurl Them Back!), 6 battle formations (Stalwart Guardians, Collegiate Exemplars, Zealous Hordes, Swift Reinforcements, Thrall Warhost, Grudgebound War Throng), 4 enhancement tables (Heroic Traits, Artefacts of Power, Decorations for Valour, Ironweld Innovations), 8 lores (Spells of the Collegiate Arcane, Scriptures of Sigmar, and six manifestation lores) and 25 Regiments of Renown. The variant files (`cities-of-sigmar-the-iron-march.json`, the Legends files) are not extracted.

## The list (CS3)

The owner asked for lists from recent tournament results (2026-12-13). The model is Fabien Barbusse's Cities of Sigmar list that won the Cherokee Open in February 2026 (Woehammer, "Inside the List", 2026-02-27): Fusil-Major on Ogor Warhulk as general, reinforced Freeguild Cavaliers, four Freeguild Command Corps, an Ironweld Great Cannon, two Freeguild Marshal and Relic Envoy, a Battlemage, Spells of the Collegiate Arcane, Scriptures of Sigmar and Forbidden Power. Three things need the owner's approval before CS3: the event played the General's Handbook 2025-26 while the app plays 2026-27; its formation (Fearless Exemplars) and the single Freeguild Command Corps warscroll are not in the data at the pin, which splits the corps into Auxiliaries, Adjutants and Whisperblade and has Collegiate Exemplars; and its 350-point Regiment of Renown (Sky-Port Profiteers with Grundstok Thunderers) is replaced by Cities of Sigmar units of the same points. CS2 proposed the legal list below; the owner asked for the full range on 2026-12-14 without picking, so CS3 builds this list as `CITIES_OF_SIGMAR_COLLEGIATE_EXEMPLARS` until they send their own GW app export.

**Proposed list (CS2, 2026-12-13): Collegiate Exemplars, 1920 points**, legal by `checkList`. Spells of the Collegiate Arcane, Scriptures of Sigmar, Forbidden Power; tactic cards Burning for Vengeance and Blazing Onslaught. Each Freeguild Command Corps is the data's three warscrolls together: Adjutants (200 points) with Auxiliaries and Whisperblade (0 points each).

- General's regiment: Fusil-Major on Ogor Warhulk (general, Cosmopolitan Leader), Freeguild Cavaliers (reinforced), a Freeguild Command Corps, Ironweld Great Cannon.
- Regiment 1: Freeguild Marshal and Relic Envoy (Bones of Saint Ignifus), two Freeguild Command Corps.
- Regiment 2: Freeguild Marshal and Relic Envoy, a Freeguild Command Corps, Ironweld Great Cannon.
- Regiment 3: Battlemage.

Changes from the Cherokee Open list: the formation is Collegiate Exemplars; Brazier of Holy Flame is not in the data, so the artefact is Bones of Saint Ignifus; the Regiment of Renown (Sky-Port Profiteers and two Grundstok Thunderers) is replaced by a second Ironweld Great Cannon, leaving 80 points unspent; the handbook's tactic cards replace Intercept and Recover and Master the Paths. The audit is in `docs/ABILITIES.md`, section "Cities of Sigmar: Collegiate Exemplars".

## Phases

| Phase             | Tasks           | Result                                                                                                      |
| ----------------- | --------------- | ----------------------------------------------------------------------------------------------------------- |
| 0. Plan           | CS0 (done)      | This file and the backlog                                                                                   |
| 1. Data           | CS1 (done)      | `data/factions/cities-of-sigmar.json` at the pin; catalog wiring; every warscroll builds a playable profile |
| 2. Audit and list | CS2 (done)      | `docs/ABILITIES.md` section for the proposed list, with batches; the list proposed to the owner             |
| 3. A list to play | CS3 (done)      | The approved list built in; a full game against each faction plays to the end in a sim                      |
| 4. Abilities      | CS4-CS11 (done) | The full range (owner, 2026-12-14): the list's abilities, then every other warscroll, by group              |
| 5. NPC            | CS12 (done)     | The NPC uses the faction's abilities; self-play against each faction recorded                               |
| 6. Close out      | CS13 (done)     | Docs say four factions; the owner plays a game on a phone                                                   |

## What only the owner can provide

1. **The list**: approval of the CS2 proposal, or a GW app export of their own.
2. **Rulings** on readings the text cannot settle, recorded in `docs/RULES-DECISIONS.md`.
