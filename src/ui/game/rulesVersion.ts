/**
 * Bump `RULES_VERSION` whenever a change alters how recorded actions replay (a new decision, a
 * changed roll order or legality, new rules for existing actions) and no replay shim in
 * `replay` covers it. A saved game of an older version is not replayed: the start screen offers
 * a new game instead. See docs/HANDOVER.md. Kept import-free so e2e specs can read it.
 */
export const RULES_VERSION = 144;
// 69 — D1a: the 2026 Seraphon battletome replaces the old one.
// 70 — D1b: Raptadon Hunters units (2026 Seraphon).
// 71 — D1c/D1d: Seraphon battle traits and the Thunderquake formation (2026).
// 72 — D1h: the NPC plays the 2026 Seraphon; sims use the owner's Raptadon Hunters list.
// 73 — D1d: the Brightfang, Shadowstrike and Swiftfeather formations (2026 Seraphon).
// 74 — D1e: Being of the Stars (2026 Seraphon) ignores the bearer's save modifiers.
// 75 — D1e: Titanic Slam (2026 Seraphon) gives an enemy in combat Strike-last.
// 76 — D1e: Coatl Familiar (2026 Seraphon) sets a casting or chanting roll to 7.
// 77 — D1f: Bite of Chotec (2026 Seraphon prayer) gives melee weapons Crit (2 Hits).
// 78 — D1f: Teachings of Tepok (2026 Seraphon prayer) on a held objective.
// 79 — D1f: Speed of Huanchi (2026 Seraphon prayer) moves a Skink unit.
// 80 — D1f: Empower Celestite (2026 Seraphon spell) gives +1 Rend.
// 81 — D1f: Comet's Call (2026 text) hits the enemy units around a point for D3 each.
// 82 — D1f: Celestial Reinforcements brings back half of a destroyed Seraphon unit.
// 83 — D1g: Thick Scales and Enforcer of the Great Plan (2026 Seraphon warscrolls).
// 84 — December 2026 battlescroll points; the Sylvaneth and Daughters of Khaine lists drop a unit.
// 85 — D1g: Devour (Scar-Veteran on Carnosaur), Wings of Tepok (Skink Starpriest), Envenomed
//      and Entangled (Hunters of Huanchi) and Scaled Protectors (Sunblood Pack), 2026.
// 86 — D1g: Venomites (Sunblood Pack) and Sacred Edifice (Realmshaper Engine), 2026.
// 87 — D1g: Invigorated by Slaughter and Shredding Charge (Aggradon Lancers), 2026.
// 88 — D1g: Cunning Skirmishers (Skinks), Scorching Splash and Sun Acolytes (Spawn of Chotec),
//      2026.
// 89 — D1g: Fury of the Pack (Saurus Scar-Veteran on Aggradon), 2026.
// 90 — D1g: Chargebreakers (Kroxigor), 2026.
// 91 — December 2026: Glamourweave is once per turn; Paragon of Slaughter is a fight-pick choice.
// 92 — DT4 to DT7: Disciples of Tzeentch abilities, lores and manifestations; a unit set up
//      this turn cannot Redeploy (I562).
// 93 — D1g: Priestly Attendants (Slann Starmaster), 2026.
// 94 — D1g: Dead for Innumerable Ages (Lord Kroak), 2026.
// 95 — D1g: Will of the Slann (Slann Starmaster), 2026.
// 96 — Faction terrain has its own base sizes (the Shrine of Dark Tribute, Dawner's Triumph, the
//      Argent Shard, the Skull Altar, the Mawpit and the Great Mawpot).
// 97 — KH4 to KH8: Khazalite Holds abilities, lores, manifestations and list.
// 99 — D1g: Guided by the Stars (Slann Starmaster), 2026.
// 100 — D1g: Cupped Hands of the Old Ones (Saurus Astrolith Bearer), 2026.
// 101 — D1g: Might of the Old Ones (Lord Kroak), 2026.
// 102 — SY1 to SY4: the Sylvaneth abilities outside the built-in list.
// 105 — SY6: Rhythm of the Chase (Belthanos) can target enemy faction terrain.
// 106 — I826: models without FLY go round other models, spires and combat ranges, and suggested
//      charges and pile-ins use each model's whole move.
// 107 — SY7: the reaches of all overgrown terrain features are one area; Crashing
//      Impact and Living Battering Ram can target enemy faction terrain.
// 108 — SY8: enemy faction terrain can be shot at.
// 109 — SY9: combat phase abilities can pick enemy faction terrain.
// 110 — NH4 to NH7: the abilities of Nighthaunt.
// 111 — SE1: the Scorched Earth battle tactic card, in the Nighthaunt list.
// 112 — NH10: the three Nexuses of Grief have the sizes of the kit's pieces.
// 113 — LR4, LR7: Lumineth Realm-lords runes, Shrine Luminor, enhancements, lores and manifestations.
// 114 — LR5, LR6: the abilities of the Lumineth Realm-lords Heroes and units.
// 115 — ID4 to ID7: the abilities of the Idoneth Deepkin; the Gloomtide Shipwreck has two pieces.
// 116 — D1g: Focused Realmshaping (Realmshaper Engine) and Leaping Horror (Scar-Veteran on
//       Aggradon), 2026.
// 117 — D1g: Bloodroar and Crimson Frenzy (Oldblood on Carnosaur), and the Skink Oracle on
//       Troglodon's three abilities, 2026.
// 118 — D1g: Dispersed Formation, Blot Toad, Toad Rage and Scent of Blot Toad (Ripperdactyl and
//       Terradon Riders, Ripperdactyl Chief), 2026.
// 119 — D1g: Warspawned (Kroxigor Warspawned), Beast (Terrawings) and Wrath of the Seraphon
//       (Saurus Scar-Veteran), 2026.
// 120 — D1g: Cosmic Engine (Engine of the Gods), 2026.
// 121 — D1g: Deadly Cargo (Terradon Riders) and Chief's Deadly Cargo (Terradon Chief), 2026.
// 122 — D1g: Commander of the Skies (Terradon Chief), 2026.
// 123 — D1g: Residual Shocks (Raptadon Chargers), 2026.
// 124 — D1g: the Arcane Determination and Chameleonic Camouflage enhancements, 2026.
// 125 — D1g: the Golden Almanac enhancement, 2026.
// 126 — D1g: the Lord of Space and Time enhancement, 2026.
// 127 — D1g: the Chosen Hunter enhancement, 2026.
// 128 — D1g: the Engine of the Gods' Starlight Summons, 2026.
// 129 — D1g: the Terrawings' Circling Terrawings, 2026.
// 130 — D1g: Deadly Cohesion (Raptadon Hunters) and Swooping Assault (Terradon Riders), 2026.
// 131 — D1g: the Saurus Oldblood on Carnosaur's Inspire Carnage, 2026.
// 132 — D1g: the Bastiladon with Solar Engine's Concentrated Beam, 2026.
// 133 — D1g: the Scourge of Aqshy Slann's Celestial Unmaking and Cometary Alignment.
// 134 — D1g: the Scourge of Aqshy Slann's Arcane Aureole.
// 135 — D1g: the Scourge of Aqshy Scar-Veteran's The Hunt Begins and Saurian Ambush.
// 136 — D1g: the Scourge of Aqshy Scar-Veteran's Reptilian Instincts.
// 137 — D1g: the heroic traits Arcane Receptivity and Calm and Collected.
// 138 — D1g: Battle Damaged on the Engine of the Gods and the Skink Oracle on Troglodon.
// 139 — D1g: Crest of Chotec, and picking a point on the board for an ability.
// 140 — DT6f/DT6g: Split Again, Immolation, Lunatic Demise, Master of Destiny and Arch-Deceiver.
// 141 — I1000: the owner's sizes for the Charnel Throne and the Cadaverous Barricade.
// 142 — A re-roll of a Merciless Ambush is a new X for its set-up, not a charge;
//       Guardian Of The Glades is asked on a Counter-charge.
// 143 — The other reactions to a declared charge are offered on a Counter-charge.
// 144 — December 2026 battlescroll for Ogor Mawtribes, Blades of Khorne and Disciples of Tzeentch:
//       points, Grub's Up, Mateys! and Masters of the Silver Towers.

/** A record saved before versions existed (no `rules` field) is read as this one. */
export const LEGACY_RULES_VERSION = 1;
