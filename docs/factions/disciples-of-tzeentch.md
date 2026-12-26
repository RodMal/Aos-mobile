# Disciples of Tzeentch: plan

The seventh faction (owner, 2026-12-16: "add a new agent that adds new factions, implementing all their rules. Start with ogor mawtribes, then blades of khorne, then disciples of tzeench"). It follows `docs/factions/ADDING-A-FACTION.md` and the shape of the Blades of Khorne plan (`docs/factions/blades-of-khorne.md`); this file lists only what is specific to Disciples of Tzeentch. Tasks DT1 to DT9 are in the "Faction work" section of `docs/BACKLOG.md`, done by the `aos-faction` agent.

## Constraints that shape the plan

- **Data pin.** Disciples of Tzeentch is extracted at the same commit as every other faction: the owner's fork RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc` (2026-11-27), built with BSData-parser `1d8e554` (`data/SOURCE.md`). `pnpm data:extract` runs without `--refresh`, so no existing faction file can change; `lores.json` may only gain the faction's lores.
- **Full range** (owner's words: "implementing all their rules"): every warscroll, battle trait, formation, enhancement and lore, as for Ogor Mawtribes and Blades of Khorne, not only the built-in list's.
- **No Regiments of Renown**, as for the other factions (the extract prunes them; the Change-cult Uprising, Pyrofane Cult and Oracles of Fate catalogues are not read).
- **Scourge of Ghyran** warscrolls are pruned on extract (owner, 2026-12-14, I220): Ogroid Thaumaturge (Scourge of Ghyran) and Kairic Acolytes (Scourge of Ghyran) go; the Scourge of Aqshy ones (Ogroid Thaumaturge, Screamers of Tzeentch) stay.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every DT task.
- **Readings** for Disciples of Tzeentch take I-numbers from I500 up, in `docs/rulings/`, and are listed there under "Awaiting the owner's ruling".

## What the data holds

`disciples-of-tzeentch.json` at `7dc28bc`: 39 warscrolls, 37 after the Scourge of Ghyran prune, with 73 warscroll abilities. They are 33 units (68 abilities), the Argent Shard faction terrain (2 abilities) and the three Manifestations of Tzeentch (Burning Sigil of Tzeentch, Daemonic Simulacrum, Tome of Eyes; 1 ability each).

- **Units.** Arcanite heroes: Magister, Magister on Disc of Tzeentch, Fatemaster, Fatemaster on Disc of Tzeentch, Curseling, Eye of Tzeentch, Tzaangor Shaman, Ogroid Thaumaturge and Ogroid Thaumaturge (Scourge of Aqshy). Arcanite units: Kairic Acolytes, Tzaangors, Tzaangor Enlightened, Tzaangor Enlightened on Foot, Tzaangor Skyfires, Jade Obelisk, Eyes of the Nine. Daemon heroes: Lord of Change, Kairos Fateweaver, Gaunt Summoner and Gaunt Summoner on Disc of Tzeentch, Changecaster, Fluxmaster and Fateskimmer (Heralds of Tzeentch), The Changeling, The Blue Scribes. Daemon units: Pink Horrors, Blue Horrors and Brimstone Horrors, Flamers of Tzeentch, Exalted Flamer of Tzeentch, Screamers of Tzeentch and Screamers of Tzeentch (Scourge of Aqshy), Burning Chariot of Tzeentch, Ephilim's Pandaemonium. And Chaos Spawn of Tzeentch.
- **Battle traits** (7): Eldritch Illusions (up to 3 units deploy in reserve **masked by illusion**, destroyed at the end of the fifth round instead of the start of the fourth), All Part of the Plan (the army's **fate points**, 0 to 9, and how they are gained), Smoke and Mirrors (swap a unit on the battlefield for one masked by illusion), Silver Simulacrum (a second Argent Shard), and three fate abilities: Destined to Serve (spend fate points to remove damage points), Destined Arcana (add to a casting roll), Destined for Battle (add to a charge roll).
- **Formations** (4): Fated Blades (Cometh the Hour), Malevolent Schemers (Inevitable Ending), Denizens of the Silver Tower (Twist of Fate), Mutants and Mad Things (Hideous Unpredictability), one ability each.
- **Enhancements** (3 tables, 12 options): Heroic Traits (Silver Summoner, Grand Illusionist, Devolving Aura), Artefacts of Power (Tome of Scorched Insight, The Searing Eye, The Five Verses of Volarian, Kairic Tome, Fate Slicer, Cloaked in Wyrdflame) and Visions of Fate (Vision of Defiant Supremacy, Vision of Destined Conquest, Vision of Arcane Sacrifice).
- **Lores**: two spell lores, the Lore of Fate (Shield of Fate, Wyrdflame Haze, Infernal Gateway) and the Lore of Change (Bolt of Tzeentch, Fold Reality, Transformed to Spawn); no prayer lore; the faction's own manifestation lore, Manifestations of Tzeentch (3 summon spells); and the universal manifestation lores, which are shared and already implemented.
- **Faction terrain**: Argent Shard (Magical Focus, Sorcerous Duplication).

105 abilities in all: 7 battle traits, 2 Argent Shard, 4 formation, 12 enhancement, 68 warscroll (the 33 units), 6 spells and the 6 of Manifestations of Tzeentch (3 summons and the 3 manifestation abilities). DT2 lists them in `docs/ABILITIES.md`.

### What the faction needs from the engine

Abilities that need a new engine hook get a task of their own (playbook step 4). Known from the text:

- **Fate points**: a per-player counter (0 to 9) gained by the triggers of All Part of the Plan and many abilities, and spent before damage is allocated, on a casting roll and on a charge roll.
- **Masked by illusion**: a reserve that units enter at deployment (Eldritch Illusions, A Twisted Fate), mid-battle (Smoke and Mirrors, Fold Reality, Long in the Planning, Waves of Mutation) and leave through several abilities, with its own end-of-battle rule (destroyed at the end of round 5).
- **Spell reactions**: changing, re-rolling or replacing a casting roll (Destined Arcana, Tome of Scorched Insight, Kairic Tome, The Searing Eye, Arcane Tome, Mastery of Magic, Scrolls of Sorcery), unbinding a friendly spell (Spellmaster), miscasts on 4 or less (Vision of Arcane Sacrifice) and casting from another point (Magical Focus, Arch-Deceiver).
- **Engineer the outcome** (Kairos Fateweaver's Master of Destiny): replacing a casting, unbinding, banishment, hit, wound or save roll with a fixed value once a round.
- **Replacement units** (Summon Daemons of Tzeentch, Silver Summoner, Waves of Mutation), returned models (Split Again, Lunatic Demise, Keeper of the Pandaemonium) and two tokens (the Jade Obelisk's Idolarc, the Eyes of the Nine's Brimstone Horror). The data gives Blue Horrors and Brimstone Horrors a single model type ("Blue Horror or Brimstone Horror", 10 models of Health 1), so the engine tracks the two kinds itself (`src/engine/addedModels.ts`, I1050): the unit starts with Blue Horrors, and the Brimstone Horrors stand in places of their own beyond its starting size.
- **The Burning keyword** (Capricious Wyrdflame, Lingering Burns), the **underdog** (Vision of Destined Conquest) and the **rage dice and fury level** of The Searing Eye (`src/rules/core/fury.ts`).
- A **second Argent Shard** and moving it (Silver Simulacrum, Sorcerous Duplication); **demolished** Argent Shards give fate points.

DT4 (`src/rules/factions/disciplesOfTzeentch.ts`) built the hooks the battle traits need: the fate points (I502); masked by illusion, kept in reserve past round 4 by `registerReserveKeeper` and destroyed by an `endOfRound` hook (I501); the question before damage is allocated (`src/engine/damagePool.ts`, I504); roll reactions with an amount, also from battle traits (`rollReaction.amounts`, `traitRollReaction`, I504); the charging army's own reactions to its charge (`ownChargeOptions`, I504); casting from another point (`effectSpellFocus`, I506); and setting faction terrain up (`terrainSetUp` relocation, I505).

## The list

The owner's tournament list (2026-12-16), from the GW app (General's Handbook 2026-27, 3 drops): `tests/fixtures/lists/disciples-of-tzeentch-malevolent-schemers.txt` (verbatim), built in as `DISCIPLES_OF_TZEENTCH_MALEVOLENT_SCHEMERS` titled "Disciples of Tzeentch: Malevolent Schemers" (DT3) less the Regiment 1 Chaos Spawn of Tzeentch (owner's ruling, I500, below). At the December 2026 points it also drops the Kairic Acolytes (owner, 2026-12-25, I1251). `checkList`: legal, 1980/2000 points (1930 for the units, 50 for the enhancements), 52 models.

- Malevolent Schemers; Lore of Fate; Manifestations of Tzeentch; Burning for Vengeance and Flanking Firestorm; Argent Shard.
- General's Regiment: Lord of Change (General; Fate Slicer); reinforced Blue Horrors and Brimstone Horrors; Chaos Spawn of Tzeentch; Fatemaster; reinforced Tzaangors.
- Regiment 1: Curseling, Eye of Tzeentch; Chaos Spawn of Tzeentch (dropped from the built-in list, I500); Kairic Acolytes.
- Regiment 2: Fateskimmer, Herald of Tzeentch on Burning Chariot (Silver Summoner); Burning Chariot of Tzeentch (Vision of Arcane Sacrifice); 2 Screamers of Tzeentch (Scourge of Aqshy).

**Points.** The export totals 2000 with the enhancements at no cost and four units at points the pinned data does not have: Lord of Change 390 (data 380), Fateskimmer 140 (data 150), Burning Chariot of Tzeentch 140 (data 130), Screamers of Tzeentch (Scourge of Aqshy) 110 each (data 120). At the data's points (BSData `Disciples of Tzeentch.cat` at `7dc28bc`, for example entry link 746a-8ba2-2a6b-3a95: Burning Chariot 130) the units are 2010 and the three enhancements 40 (Fate Slicer 10, Silver Summoner 10, Vision of Arcane Sacrifice 20), 2050 in all, over the 2000 limit. The export's points are another battlescroll's; the prices in force are December 2026's (I1250). Imported with `importList` (`src/data/listImport.test.ts`), the export matches every line (nothing unmatched, no warnings) and `checkList` finds one problem only: "2050 points is over the 2000-point limit."

**The owner's ruling** (2026-12-16, I500): "Drop a Chaos Spawn". The built-in list drops the Regiment 1 Chaos Spawn of Tzeentch (60), which brought it to 1990 at the pinned data; the fixture stays the owner's export, 2140 at the December 2026 points.

## Phases

| Phase             | Tasks      | Result                                                                                                 |
| ----------------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| 0. Plan           | DT0 (this) | This file and the DT tasks                                                                             |
| 1. Data           | DT1        | `data/factions/disciples-of-tzeentch.json` at the pin; catalog; every warscroll playable               |
| 2. Audit          | DT2        | `docs/ABILITIES.md` section for the full range with batches                                            |
| 3. A list to play | DT3        | The list built in; a sim against each faction to the end; e2e on phone and desktop                     |
| 4. Abilities      | DT4-DT7    | Battle traits and Argent Shard, formations and enhancements, warscrolls, lores; lettered from DT2      |
| 5. NPC            | DT8        | The NPC uses the faction's abilities (fate points, masked by illusion); self-play against each faction |
| 6. Close out      | DT9        | Docs say seven factions; the owner plays a game on a phone                                             |

## The NPC

DT8 adds a pack hook like `BLADES_OF_KHORNE_NPC`: when to spend fate points (Destined to Serve before a unit would be destroyed, Destined Arcana when a cast would otherwise fail, Destined for Battle when a charge would otherwise fail), which units to mask by illusion at deployment and when to bring them back (Smoke and Mirrors, Hideous Unpredictability, Bound Retinue, Fold Reality), and the spells, Argent Shard and warscroll abilities of the built-in list first.

Done in DT8 (2026-12-17): `DISCIPLES_OF_TZEENTCH_NPC` in `src/rules/factions/disciplesOfTzeentch.ts`, readings I571 to I574, tests in `disciplesOfTzeentchDt8.test.ts` and `tests/sim/disciples-of-tzeentch-dt8.test.ts`; `pnpm selfplay` takes `LISTS=tzeentch`, and the self-play against each faction is recorded in `docs/HANDOVER.md` (DT8 result).

## What only the owner can provide

1. **The list**: given (above); its points disagree with the data, and the owner ruled to drop a Chaos Spawn (I500).
2. **Rulings** on readings the text cannot settle, recorded in `docs/RULES-DECISIONS.md`.

DT6f and DT6g (`tzeentchHorrors.ts`, `tzeentchDestiny.ts`; readings I1050 to I1062) built the last five abilities and these hooks: models added to a unit beyond its starting size (`addedModels.ts`); a reaction by the attacker's own army before its attacks are rolled (`ownAttackOptions`, `beginAttacks`); a hit, wound or save roll set to 6 (`setRolls` on the `resolve` frame); roll reactions to banishment rolls and set values for unbinding rolls; and a spell cast by a Wizard in reserve from another unit's model (`effectCastsFromReserve`, `castPoint`, `treatedAsCaster`).
