# Khazalite Holds: plan

The eighth faction (owner, 2026-12-22: "Khazalite Holds needs to be priority and fully implemented."). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Disciples of Tzeentch plan (`docs/factions/disciples-of-tzeentch.md`); this file lists only what is specific to Khazalite Holds. Tasks KH0 to KH9 are in the "Faction work" section of `docs/BACKLOG.md`, first in its order.

## Constraints that shape the plan

- **Data pin.** The owner's fork RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc` (2026-11-27), the pin every faction uses (`data/SOURCE.md`), already holds Khazalite Holds with its battletome supplement (fork commit `bce805b`, "Nov 18"). So no data refresh is needed: `pnpm data:extract` runs without `--refresh`, no existing faction file may change, and `lores.json` may only gain the faction's lores. The parser's own build gate fails on three unrelated items in the fork, one of them a Khazalite Holds link (`docs/factions/ogor-mawtribes.md`), so the curated output is written without the gate, as for the other factions. That link (KH1) is a zero-value cost whose cost type was removed upstream, the same stale entry the parser already accepts for other factions: not points, and nothing the app reads is missing.
- **Full range** (owner: "fully implemented"): every warscroll, battle trait, formation, enhancement and lore, the Legends unit included, as for the other factions, not only the built-in list's.
- **Out of scope**, as for the other factions: Regiments of Renown and the Armies of Renown. The fork holds four Armies of Renown as catalogues of their own (Fyrd of Fyrepeak, Lofnir Drothkeepers, Throng of Valankrom, Throngankor Alliance), with their own battle traits; no faction in the app has one yet.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every KH task.
- **Readings** for Khazalite Holds take I-numbers from I700 up, in the "New factions (I300 onward)" table of `docs/RULES-DECISIONS.md` and under "Awaiting the owner's ruling".
- **Points** are the pinned data's (November 2026). The December 2026 battlescroll is not in the fork; any change to Khazalite Holds comes with FW1, unless the owner extends the I299 exception to this faction.

## What the data holds

Counted from the catalogues at `7dc28bc` (`Khazalite Holds.cat`, `Khazalite Holds - Library.cat`, `Lores.cat`); KH1 confirmed them on the extracted file. 36 units (87 abilities), the Magmic Battleforge faction terrain (2) and three manifestations (1 each).

- **Kromdron** (holds): Clanshields, Valayan Guardians with Runic Halberds, Valayan Guardians with Rune Axes and Shields, Clangunners with Thrundok Rifles, Clangunners with Thrundrin Shotcannons, Stonebreaker Mortar, Oathkeeper Cannon, Thrynn, Thrynn on War Throne, Runewright (Wizard), Hjulda Drakkblud, High Kyng Valankrom (Warmaster). And the Gholems of Gazul and of Valaya, which are neither Duardin nor Kromdron.
- **Grimmdron** (Fyreslayers): Vulkite Berzerkers with Bladed Slingshields and with Fyresteel Weapons, Hearthguard Berzerkers, Auric Hearthguard, Vulkyn Flameseekers and Vulkyn Flameseekers (Scourge of Aqshy), The Chosen Axes (Legends), Grimhold Exile, Doomseeker, Grimwrath Berzerker, Battlesmith, Auric Runemaster and Auric Runesmiter (Priests), Auric Flamekeeper, Auric Runeson, Auric Runefather, Ormyr and Ashtongue; on Magmadroth: Auric Runeson, Auric Runeson (Scourge of Aqshy), Auric Runesmiter, Auric Runefather. And Gotrek Gurnisson, who has neither keyword.
- **Battle traits** (9): Thorgrim's Beard! There Are Grudges to Be Settled!, Reclaim the Karaks and Let It Be Known! (how units gain and lose **grudge marks**), Gazul, Remember the Fallen!, and five **Ancestral Vows**, each once per battle and only one per battle round (We Honour Valaya!, Inghilde, Our Light in the Darkness, By Grungni, Stand Firm!, Grimnir's Wrath Will Burn Bright!, Enlighten Us with Your Wisdom, Grombrindal!).
- **Formations** (4, one ability each): War Callers, Hearthsworn Defenders, Unyielding Anvil, Wayfarer Nomads.
- **Enhancements** (3 tables, 9 options): Heroic Traits (Long of Beard or Braid, Innate Resonance, Sworn to Vengeance), Artefacts of Power (Hearthflares, Flamescale Rune Cloak, Deep-earth Runic Weapon), Marks of Vulcatrix for Grimmdron Monsters (Aureate Hide, Intense Fyrestream, Thickened Scales).
- **Lores** (18 rows): spells, Reverberations of the Runes and Resonance of the Runes (3 each); prayers, Ancestor God Recitations and Vulkyn Gifts (3 each); Magmic Invocations (3 summon prayers, and the abilities of the Molten Infernoth, Runic Fyrewall and Zharrgron Flame-spitter). The universal manifestation lores are shared and already implemented.

129 abilities in all: 9 battle traits, 2 terrain, 4 formation, 9 enhancement, 87 warscroll, 18 lore and manifestation.

### What the faction needs from the engine

- **Grudge marks**: a counter per unit, public to both players, given and removed by battle traits and warscrolls, read by most of the range ("while this unit has any grudge marks"). Two sources only count as marks for a while: Let It Be Known! (1 additional until the start of the player's next turn) and Defend the High Throne! (a unit with none counts as having 1 this turn, within range). So the rules read one helper (marks held plus marks counted), and never the stored number. Gotrek cannot have any. The Runic Fyrewall, Molten Infernoth and Flame-spitter read the marks of the unit that summoned them.
- **One Ancestral Vow a round**: a shared once-per-round lock across five once-per-battle abilities.
- **Fight immediately after** (Dauntless Assault, Fight Shoulder to Shoulder), two Fight abilities in a phase (Battle-fury), and moves in the enemy movement phase (Relentless Wrath, Fury of Grimnir, Tide of Stone).
- **Carrying a unit along** with a move (Packdroth, Forge a Path) and setting two units up together (Inghilde, Our Light in the Darkness).
- **Save rolls of 1** counted per Fight ability (Volcanic Blood, Ichor of the Ur-Salamander), damage points ignored per phase (Last of Her Clan, Fjul's Retinue), a first destruction undone (Too Stubborn to Die) and critical hits switched off (Rune of Warding).
- **Casting that keeps rolling** (Rhythmic Hammering), a spell range that grows with it, visibility limits (Rune of Sanctuary, Smoke and Ash) and set-up bans (Recitation to Gazul).
- **Rage dice and fury level** (Intense Fyrestream, Seeing Red, Fiery Disposition): `src/rules/core/fury.ts` has them.

Several exist for other factions already; a row that needs a new hook too big for its batch gets a task of its own (playbook step 4).

## The list

Proposed (KH3, 2026-12-22), until the owner picks or sends their own: `KHAZALITE_HOLDS_THRONG_AND_LODGE`, "Khazalite Holds: Throng and Lodge". `checkList`: legal, 1950/2000 points, 69 models. It takes a bit of both halves, so most of the faction's mechanics show up in one game.

- War Callers; Resonance of the Runes (10); Vulkyn Gifts; Magmic Invocations; Burning for Vengeance and Flanking Firestorm; Magmic Battleforge.
- General's Regiment: High Kyng Valankrom (General); Runewright (Innate Resonance); reinforced Clanshields; Valayan Guardians with Rune Axes and Shields; reinforced Clangunners with Thrundok Rifles.
- Regiment 1: Auric Runefather on Magmadroth (Thickened Scales); Auric Runesmiter (Flamescale Rune Cloak); reinforced Hearthguard Berzerkers; Vulkite Berzerkers with Bladed Slingshields.

## Phases

| Phase             | Tasks      | Result                                                                                               |
| ----------------- | ---------- | ---------------------------------------------------------------------------------------------------- |
| 0. Plan           | KH0 (this) | This file and the KH tasks                                                                           |
| 1. Data           | KH1        | `data/factions/khazalite-holds.json` at the pin; catalog; every warscroll playable                   |
| 2. Audit and list | KH2        | `docs/ABILITIES.md` section for the full range with batches; the built-in list agreed with the owner |
| 3. A list to play | KH3        | The list built in; a sim against each faction to the end; e2e on phone and desktop                   |
| 4. Abilities      | KH4-KH7    | Grudge marks, battle traits and Magmic Battleforge; formations and enhancements; warscrolls; lores   |
| 5. NPC            | KH8        | The NPC uses the faction's abilities; self-play against each faction recorded                        |
| 6. Close out      | KH9        | Docs say eight factions; the owner plays a game on a phone                                           |

## The NPC

KH8 adds a pack hook like `BLADES_OF_KHORNE_NPC`: where the grudge marks go (the unit about to fight or shoot that gains most from one), which Ancestral Vow to say in which round, and the built-in list's activated abilities, spells and prayers first.

## What only the owner can provide

1. **The list**: the built-in one is a proposal (above).
2. **Rulings** on readings the text cannot settle, recorded in `docs/RULES-DECISIONS.md`.
