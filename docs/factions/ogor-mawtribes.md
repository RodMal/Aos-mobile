# Ogor Mawtribes: plan

The fifth faction (owner, 2026-12-16: "add a new agent that adds new factions, implementing all their rules. Start with ogor mawtribes, then blades of khorne, then disciples of tzeench"). It follows `docs/factions/ADDING-A-FACTION.md`; this file lists only what is specific to Ogor Mawtribes. Tasks OM1 to OM9 are in the "Faction work" section of `docs/BACKLOG.md`, done by the `aos-faction` agent.

## Constraints that shape the plan

- **Data pin.** D1a (PR 190) moves every faction to the owner's fork RodMal/aos-data-ogp, branch `seraphon`, commit `7dc28bc` (2026-11-27). Ogor Mawtribes is extracted at that same commit, so OM1 waits for D1a to merge. A trial run (2026-12-16) of BSData-parser `1d8e554` on the fork, with `ogor-mawtribes` added to `FACTIONS`, wrote `ogor-mawtribes.json` and left every existing faction file unchanged; `lores.json` gained only the Ogor lores. The parser's own build gate fails on three unrelated items in the fork (two Seraphon base sizes, one Khazalite Holds link), so the curated output is written by a small driver that skips the gate, as D1a did.
- **Full range** (owner's words: "implementing all their rules"): every warscroll, formation, enhancement and lore, as Cities of Sigmar did, not only the built-in list's.
- **No Regiments of Renown**, as for the other factions.
- **No change to existing games**: `pnpm game-hashes` IDENTICAL after every OM task.

## What the data holds

`ogor-mawtribes.json` at `7dc28bc`: 42 warscrolls (98 warscroll abilities), including the 2026 range (Maulbeast Cavalry and Raiders, Ironguts, Gluttons, Cleavers, Gorger Mawpack, Tyrant on Glutthorn, Redd the Maw, Morga the Mighty), Kragnos, the Mawpit faction terrain, two Scourge of Aqshy and two Scourge of Ghyran variants (the Ghyran ones are pruned on extract); 4 battle traits (Eat 'Em Alive, Bull Charge, Jaws of the Beast, Closing the Jaws); 4 formations (Hunger-Filled Tribe, Vanguard of the Mawpath, Hinterland Hunters, Maw-Cult Fanatics); 3 enhancement tables (Heroic Traits, Artefacts of Power, Monstrous Traits; 12 options); the Lore of Gut Magic and the Lore of the Everwinter, plus the universal manifestation lores. About 130 abilities in all.

## The list

The owner chose to supply their own list (2026-12-16) over three AoS Coach lists (Warhammer Community, 2026-08-12) fitted to the data's points. OM2 checks it with `checkList` and records it here.

## Phases

| Phase             | Tasks      | Result                                                                             |
| ----------------- | ---------- | ---------------------------------------------------------------------------------- |
| 0. Plan           | OM0 (this) | This file, the playbook, the `aos-faction` agent and the tasks                     |
| 1. Data           | OM1        | `data/factions/ogor-mawtribes.json` at the pin; catalog; every warscroll playable  |
| 2. Audit and list | OM2        | `docs/ABILITIES.md` section for the full range with batches; the owner's list      |
| 3. A list to play | OM3        | The list built in; a sim against each faction to round 5; e2e on phone and desktop |
| 4. Abilities      | OM4-OM7    | Battle traits, formations and enhancements, warscrolls, lores; lettered from OM2   |
| 5. NPC            | OM8        | The NPC uses the faction's abilities; self-play against each faction recorded      |
| 6. Close out      | OM9        | Docs say five factions; the owner plays a game on a phone                          |

## What only the owner can provide

1. **The list**: their own export (asked 2026-12-16).
2. **Rulings** on readings the text cannot settle, recorded in `docs/RULES-DECISIONS.md`.
