# Roadmap

Each milestone ends with something playable on a phone.

| #   | What you can do                                                                                                                                                                                                                                                            | Status                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| M0  | Open the deployed app and see both armies on Into the Fire                                                                                                                                                                                                                 | done                                                                                                       |
| M1  | Pinch and pan the table; move units (drag, re-form, adjust single models) with legality feedback; pass phases through five rounds                                                                                                                                          | done                                                                                                       |
| M2  | Play a full five-round game against a baseline NPC: shoot, charge, pile in, fight, casualties, objectives, scoring, priority, command points, four commands, save and resume                                                                                               | playable; awaiting the owner's first game                                                                  |
| M3  | Magic, manifestations, reaction commands, battle tactics, cover, line of sight, Fly, Start of Battle Round / Start of Turn steps, Places of Power, Fury season rules (Eruption of Fury, Rage dice, Fight Through the Pain), alternating deployment, offline install (done) | done (M3a abilities/magic/manifestations/commands and M3b deployment/terrain/fury/battle tactics complete) |
| M4  | Every rule on both army lists (including Start of Battle Round / Start of Turn abilities such as Endless Growth, Alarielle's round/turn abilities, and Creeping Dread)                                                                                                     | done (every ability on both lists implemented, see docs/ABILITIES.md)                                      |
| M5  | One NPC that gets stronger over time: search, self-play training, a champion gate in CI, then adapting to the owner's games (no difficulty levels)                                                                                                                         | done                                                                                                       |
| M6  | More battleplans, list import, more units, data refresh                                                                                                                                                                                                                    | planned                                                                                                    |

## Toward a full version (proposed 2026-12-10)

Small sessions in order, one backlog task and one PR each, run through `aos-loop` one task at a time to stay inside the owner's usage:

1. F1 docs refresh (M4 is done).
2. F2 top bar names whose decision it is.
3. F3 Adjust mode drags a model directly.
4. F4 How to play screen.
5. F5 About screen with versions.
6. The owner plays one game on a phone; each issue becomes a backlog task.
7. D1 Seraphon data refresh, after the book's official release (owner, 2026-12-10; see D1 in `docs/BACKLOG.md`).
8. Learning from real players' games: store them on Vercel and Neon, find what beats the NPC and train against it (owner, 2026-12-21). Plan in `docs/NPC-LEARNING.md`, tasks RG2 to RG8.
9. M6 third faction: data, ability audit, abilities in batches of about 8 per PR, built-in list, NPC plan and gate. The owner picks the faction. The owner picked Daughters of Khaine (2026-12-13): plan in `docs/factions/daughters-of-khaine.md`, tasks DK1 to DK9. **Done 2026-12-13**: all 39 abilities implemented, the NPC plays it (DK8). The owner picked Cities of Sigmar as the fourth faction (CS0).
10. Cities of Sigmar, the fourth faction: plan in `docs/factions/cities-of-sigmar.md`, tasks CS1 to CS13 (CS0 done 2026-12-13). **Done 2026-12-14**: the full range (every warscroll, formation, enhancement and lore, 128 audited abilities) implemented, the NPC plays it (CS12).
11. New factions with all their rules (owner, 2026-12-16): Ogor Mawtribes, then Blades of Khorne, then Disciples of Tzeentch, by the `aos-faction` agent (`docs/factions/ADDING-A-FACTION.md`). Ogor plan in `docs/factions/ogor-mawtribes.md`, tasks OM1 to OM9.
12. Khazalite Holds, the eighth faction (owner, 2026-12-22: "needs to be priority and fully implemented"): plan in `docs/factions/khazalite-holds.md`, tasks KH1 to KH9, ahead of the other faction work. **Done 2026-12-22**: all 129 audited abilities implemented, the owner's Boats and Hoes list built in, the NPC plays it (KH8). The owner plays one game with it on a phone; each issue becomes a backlog task.
13. Nighthaunt, the ninth faction (owner, 2026-12-22: "Add nighthaunt as the next faction"): plan in `docs/factions/nighthaunt.md`, tasks NH1 to NH9, beside Seraphon. **Done 2026-12-22**: all 86 audited abilities implemented, the owner's Quicksilver Gheists list built in, the NPC plays it (NH8). With it came the battle tactic card Scorched Earth (December 2026 update, SE1), for every army. The owner plays one game with it on a phone; each issue becomes a backlog task.
14. Lumineth Realm-lords, the tenth faction (owner, 2026-12-23: "start Lumineth Realmlords, followed by Idoneth Deepkin"): plan in `docs/factions/lumineth-realm-lords.md`, tasks LR1 to LR9. **Done 2026-12-23**: all 95 audited abilities implemented, a tournament winner's Aelementor Guardians list built in, the NPC plays it (LR8). The owner plays one game with it on a phone; each issue becomes a backlog task.
15. Idoneth Deepkin, the eleventh faction (owner, 2026-12-23: "followed by Idoneth Deepkin"): plan in `docs/factions/idoneth-deepkin.md`, tasks ID1 to ID8. **Done 2026-12-23**: all 78 audited abilities implemented, a tournament list built in, the NPC plays it (ID8). The owner plays one game with it on a phone; each issue becomes a backlog task.
16. Flesh-eater Courts, the twelfth faction (owner, 2026-12-23: "Go with flesh eater courts if you have nothing"): plan in `docs/factions/flesh-eater-courts.md`, tasks FE1 to FE8. **Done 2026-12-24**: all 104 audited abilities implemented, a tournament list built in, the NPC plays it (FE8). The owner plays one game with it on a phone; each issue becomes a backlog task.
17. Ironjawz, the thirteenth faction (owner, 2026-12-25: "And add Ironjawz and Kruleboyz"): plan in `docs/factions/ironjawz.md`, tasks IJ1 to IJ8. **Done 2026-12-26**: all 75 audited abilities implemented, a tournament list built in, the NPC plays it (IJ8). The owner plays one game with it on a phone; each issue becomes a backlog task.
18. Kruleboyz, the fourteenth faction (owner, 2026-12-25: "And add Ironjawz and Kruleboyz"): plan in `docs/factions/kruleboyz.md`, tasks KB1 to KB8. **Done 2026-12-26**: all 87 audited abilities implemented, a tournament list built in, the NPC plays it (KB8). The owner plays one game with it on a phone; each issue becomes a backlog task.

## Army lists

- **Sylvaneth:** the owner's Lords of the Clan list (2000 points). In `src/data/lists.ts`.
- **Seraphon:** the owner's Sunclaw Starhost list (2000 points, 43 models). In `src/data/lists.ts`.
- **Daughters of Khaine:** Coven of Blood (2000 points, DK3). In `src/data/lists.ts`.
- **Cities of Sigmar:** Collegiate Exemplars (CS3). In `src/data/lists.ts`.
- **Khazalite Holds:** the owner's Boats and Hoes list (1990 points, 46 models). In `src/data/lists.ts`.
- **Nighthaunt:** the owner's Quicksilver Gheists list (1960 points, 82 models). In `src/data/lists.ts`.
- **Lumineth Realm-lords:** Aelementor Guardians, an undefeated tournament list of late October 2026 (2000 points, 40 models). In `src/data/lists.ts`.
- **Idoneth Deepkin:** Akhelian Beastmasters, 6 wins of 8 at the World Championships of early December 2026, less ten Namarti Reavers to fit the December 2026 points (2000 points, 37 models). In `src/data/lists.ts`.
- **Flesh-eater Courts:** The Royal Hunt, 6 wins of 8 at the World Championships of early December 2026 (1920 points at the December 2026 prices, 130 models). In `src/data/lists.ts`.
- **Ironjawz:** Ironjawz Brawl, 6 wins of 8 at the World Championships of early December 2026 (2000 points at the December 2026 prices, 36 models). In `src/data/lists.ts`.
- **Kruleboyz:** Trophy Finga, 5 wins of 8 at the World Championships of early December 2026 (2000 points at the December 2026 prices, 21 models). In `src/data/lists.ts`.
