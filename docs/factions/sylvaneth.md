# Sylvaneth: the rest of the range

The owner's first faction. The built-in list (Lords of the Clan) had all its rules from the start; the other warscrolls, formations and enhancements could be picked in the list builder but 58 of their abilities had no code. The owner's order (2026-12-22): Khazalite Holds, then Sylvaneth, then Seraphon.

## What was built

| Task | What                                                                                                                                        | Where                                                       |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| SY1  | 22 always-on abilities                                                                                                                      | `src/rules/factions/sylvanethWarscrolls.ts`                 |
| SY2  | 19 abilities used in the hero, shooting and combat phases and at the end of a turn                                                          | `src/rules/factions/sylvanethActivated.ts`                  |
| SY3  | 17: moves, set-ups and units brought back; spells, a prayer, summons and the overgrown-token abilities                                      | `src/rules/factions/sylvanethMoves.ts`, `sylvanethMagic.ts` |
| SY4  | The computer opponent uses them                                                                                                             | `src/ai/sylvanethNpc.ts`                                    |
| SY5  | Endless Growth shows in the turn's summary and the log, and says when a hurt unit is passed over                                            | `src/rules/factions/sylvaneth.ts`, `src/ui/hud`             |
| SY6  | Rhythm of the Chase can target enemy faction terrain (owner ruling, I827)                                                                   | `src/engine/relocate.ts`                                    |
| SY7  | The reaches of all overgrown features are one area (I829); Crashing Impact and Living Battering Ram can target enemy faction terrain (I831) | `src/engine/overgrowth.ts`                                  |
| SY8  | Enemy faction terrain can be shot at, for every army (I832)                                                                                 | `src/engine/combat.ts`                                      |
| SY9  | Combat phase abilities can pick enemy faction terrain where it is a valid target, for every army (I833)                                     | `combatTargets` in `src/engine/query.ts`                    |

`src/rules/factions/sylvanethExtension.ts` hooks them into the engine (pack id `sylvaneth`). The built-in list's own abilities stay core code. The rows are in `docs/ABILITIES.md` ("Sylvaneth: the rest of the range"), the readings are I800 to I825 in `docs/RULES-DECISIONS.md`.

## Engine hooks added

- `wizardLevel`, `coherencyRange`, `pileInBonus`, `pilesInThroughEnemyModels`, `keepsModel` and the `maxMove` grant (SY1, SY2).
- `castingRollBonus`, the `castingRollD3` grant, `allowFactionTerrain` on a target spec, `effectSpellShield` (Jade Abjuration) and a spell focus that is a terrain feature (`effectSpellFocusFrom`).
- The `fade` and `eldritch` relocations, `endInOvergrowth` on a move, a replacement set up by a terrain `feature`, and `removeOvergrownToken`.

## Tests

One test per ability, in the `.test.ts` beside each file. `sylvaneth.fixtures.ts` has the test list with every warscroll and a small arena. `src/ai/sylvanethNpc.test.ts` covers the computer opponent and plays a whole game.

## Left

- The Gladewyrm's real base size (the data says "Use model").
- The computer opponent has simple rules for these units, no search of its own.
